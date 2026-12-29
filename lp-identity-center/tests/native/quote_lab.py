"""Loopback-only Booking fixture. Never import from the deployed adapter.

The native form, submission token, PostgreSQL, queue files, carrier parsers,
worker ingestion and comparison views remain in use. Only external I/O
(Redis wakeups, browser-backed carrier calls and foreign FX) is offline.
"""
from contextvars import Context
from datetime import timedelta
from decimal import Decimal
import json
import os
from pathlib import Path
import re
import sys
import threading


def _local_only(event, args):
    if event in ("socket.connect", "socket.sendto", "socket.getaddrinfo"):
        target = args[0] if event == "socket.getaddrinfo" else args[1]
        host = target[0] if isinstance(target, tuple) else target
        if host not in ("localhost", "::1", "127.0.0.1", None):
            raise PermissionError("The quote trial cannot use external network services")


def _seed_master_data(db):
    from sqlalchemy import select
    from app import models as m
    from app.resolve.containers import CONTAINER_TEUS
    from app.services import exchange_rates as fx

    for code, teu in CONTAINER_TEUS.items():
        if db.get(m.ContainerType, code) is None:
            db.add(m.ContainerType(code=code, name_cn=code, teu=Decimal(str(teu))))
    for port in db.scalars(select(m.Port)):
        fields = dict(locode=port.locode, booking_status="disabled", source="local-fixture")
        if db.get(m.PortCmaMap, port.locode) is None:
            db.add(m.PortCmaMap(**fields, api_locode=port.locode, search_name=port.name_en))
        if db.get(m.PortMaerskMap, port.locode) is None:
            db.add(m.PortMaerskMap(**fields, geo_id="lab-" + port.locode,
                                   rkst_code=port.locode, country_code=port.country,
                                   display_name=port.name_en))
    for code, value in {"CNY": "0.14", "USD": "1", "EUR": "1.08", "SGD": "0.74"}.items():
        fx.save_rate(db, code, value, fx.today(), "local-fixture")
    # An unsupported currency must never trigger an HTTP request.
    fx.fetch_rates = lambda currencies: {}


def _offline_request(db, carrier_code, req, **options):
    from app.carriers.cma.parser import parse_best_offer
    from app.carriers.maersk.parser import parse_product_offers
    from app.resolve.containers import resolve_container_code
    from app.schemas import QuoteResult

    code = carrier_code.upper()
    if code not in ("MAERSK", "CMA") or len(req.container_codes) != 1:
        return QuoteResult(carrier=code, status="failed", data_source="fixture",
                           error="本机联调仅支持 CMA 和 MAERSK 单箱型报价样例")
    ocean = req.dest_locode != "SGSIN"
    days = (32 if ocean else 7) + (2 if code == "MAERSK" else 0)
    etd = min(req.etd_to, req.etd_from + timedelta(days=2 if code == "MAERSK" else 1))
    eta = etd + timedelta(days=days)
    base = {"NLRTM": 2180, "DEHAM": 2250, "SGSIN": 630}.get(req.dest_locode, 1550)
    if req.container_code == "20GP":
        base -= 100
    if code == "CMA":
        body = {"QuoteLineAndRoutingHeaders": [{
            "DepartureDate": etd.isoformat() + "T04:00:00+00:00",
            "ArrivalDate": eta.isoformat() + "T12:00:00+00:00",
            "VesselName": "示例船 A", "Voyage": "LAB01", "TransitTime": days,
            "ScheduleDescription": "Service DEMO1",
            "Equipments": [{"EquipmentSizeType": resolve_container_code(req.container_code, "CMA"),
                            "OceanFreightRate": base, "OceanFreightCurrencyCode": "USD"}],
        }]}
        result = parse_best_offer(body, req)
    else:
        body = {"offers": [{"routeScheduleWithPrices": {
            "price": {"total": base + 80, "totalPriceCurrency": "USD"},
            "routeScheduleFull": {
                "fromLocation": {"date": etd.isoformat()}, "toLocation": {"date": eta.isoformat()},
                "vessel": {"name": "示例船 B"}, "voyageNumber": "LAB02", "routeCode": "DEMO2",
                "transitTime": days * 1440,
            },
        }}]}
        result = parse_product_offers(body, req)
    result.data_source = "fixture"
    result.raw = dict(result.raw or {}, bookable=False, local_synthetic=True)
    return result


class _OfflineWake:
    """Consume the native queue files with the upstream workers, no Redis daemon."""

    def __init__(self):
        self.lock = threading.Lock()

    def lpush(self, key, payload):
        from app.quote import queue
        if key != queue.QUEUE_KEY:
            raise RuntimeError("Unexpected queue")
        # Worker principals are resolved from task ownership, not the request.
        with self.lock:
            Context().run(self.drain, int(json.loads(payload)["run_id"]))
        return 1

    @staticmethod
    def drain(run_id):
        from app.quote import dispatch, progress_store as progress
        for code in progress.read_meta(run_id)["carriers"]:
            while (job := progress.claim_next_job(code)) is not None:
                dispatch._execute_job(job)
                dispatch._ingest_run(int(job["run_id"]))


def install(native, state):
    from app.db import SessionLocal, engine

    # Defense in depth against ever installing a simulated carrier on real data.
    if not (native.title == "Auto-booking" and os.environ.get("LP_NATIVE_LAB") == "1"
            and state.resolve() == Path.cwd().resolve()
            and re.fullmatch(r"lp-identity-contract-[A-Za-z0-9]{6}", state.name)
            and engine.url.host == "127.0.0.1" and engine.url.port == 19483
            and engine.url.database == "lp_native" and engine.url.username == "lp_native"
            and os.environ.get("BOOKING_ENABLED") == os.environ.get("PAYMENT_ENABLED") == "false"):
        raise RuntimeError("Refusing to enable local quote data outside the disposable trial")
    os.environ["QUOTE_PROGRESS_DIR"] = str(state / "quote-progress")
    sys.addaudithook(_local_only)
    from app.quote import queue, runner
    with SessionLocal.begin() as db:
        _seed_master_data(db)
    runner._quote_one_carrier_on_request = _offline_request
    wake = _OfflineWake()
    queue._client = lambda: wake
