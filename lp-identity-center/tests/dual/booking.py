"""Local-only runner for the original e2e3886 app, without request or identity adapters."""
from decimal import Decimal
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sys
import threading

STATE = Path.cwd()
SOURCE = Path(__file__).resolve().parents[3] / "tmp" / "booking-pristine-e2e3886"
SITE = "https://127.0.0.1:19444"
PORT = int(os.environ.get("RP_PORT", "19444"))
assert PORT in (19444, 19446)
ISSUER = "https://localhost:19443/identity"
assert sys.dont_write_bytecode and sys.flags.isolated
assert re.fullmatch(r"lp-identity-contract-[A-Za-z0-9_-]{6}", STATE.name)
assert os.environ.get("LP_NATIVE_LAB") == "1" and not (STATE / ".env").exists()
assert re.fullmatch(r"postgresql\+psycopg://lp_native:[a-f0-9]{60}@127\.0\.0\.1:19483/lp_native", os.environ["DATABASE_URL"])
assert os.environ["BOOTSTRAP_USER"] == "admin@local.com" and len(os.environ["BOOTSTRAP_PASSWORD"]) >= 40
assert re.fullmatch("[a-f0-9]{64}", (STATE / "booking.key").read_text("ascii").strip())


def local_only(event, args):
    if event == "socket.getaddrinfo" and args[0] not in ("localhost", "127.0.0.1", "::1"):
        raise PermissionError("Nonlocal address disabled in Booking lab")
    if event == "socket.connect":
        target = args[1]
        # On Windows, asyncio's internal socketpair also uses an ephemeral loopback port.
        if not isinstance(target, tuple) or target[0] not in ("127.0.0.1", "::1"):
            raise PermissionError("Nonlocal destination disabled in Booking lab")


def check_source(files):
    for name, sha in files.items():
        target = (SOURCE / name).resolve()
        assert target.is_relative_to(SOURCE) and target.is_file()
        assert hashlib.sha256(target.read_bytes()).hexdigest() == sha
    assert all(p.relative_to(SOURCE).as_posix() in files
               for directory in ("app", "alembic") for p in (SOURCE / directory).rglob("*") if p.is_file())


sys.addaudithook(local_only)
files = json.loads((SOURCE / "verified.json").read_text("utf8"))
manifest = hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()
assert manifest == "8d636f072f1cdfe328d79fdb8a628449fa2d16378e7346dbc5b400efa96f08ec"
assert {"app/main.py", "app/security/lp_oidc/accounts.py", "alembic/env.py"}.issubset(files)
check_source(files)
os.environ.update(
    BOOKING_ENABLED="false", PAYMENT_ENABLED="false", SECRET_KEY=secrets.token_hex(32),
    QUOTE_PROGRESS_DIR=str(STATE / "quote-progress"), BACKUP_ROOT=str(STATE / "backups"),
    BOOKING_VIDEO_ROOT=str(STATE / "recordings"),
    REDIS_URL="redis://127.0.0.1:1/0", SSL_CERT_FILE=str(STATE / "localhost.crt"),
    REQUESTS_CA_BUNDLE=str(STATE / "localhost.crt"), NO_PROXY="127.0.0.1,localhost,::1",
    LP_OIDC_ENABLED="1", LP_OIDC_SITE=SITE, LP_OIDC_ISSUER=ISSUER,
    LP_OIDC_CLIENT_ID="auto-booking", LP_OIDC_CLIENT_SECRET_FILE=str(STATE / "booking.key"),
    LP_OIDC_STATE_DIR=str(STATE / "lp-oidc"),
)
sys.path.insert(0, str(SOURCE))

import uvicorn
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, select, text
from app.db import SessionLocal, engine
from app.main import app
from app.models import Carrier, ContainerType, Port, PortCmaMap, PortMaerskMap
from app.security.passwords import hash_password
from app.services import exchange_rates as fx

assert app.title == "Auto-booking" and Path(sys.modules["app.main"].__file__).resolve() == SOURCE / "app/main.py"
assert not inspect(engine).get_table_names()
cfg = Config()
cfg.set_main_option("script_location", str(SOURCE / "alembic"))

# Migration 035 expects existing carrier codes. These are reference rows only,
# without credentials, live rates, query runs, payment authorizations or jobs.
command.upgrade(cfg, "034")
with SessionLocal.begin() as db:
    for code, name, kind in (
        ("OOCL", "东方海外", "oidc"), ("CMA", "达飞轮船", "cookie"), ("COSCO", "中远海运", "jwt"),
        ("HAPAG", "赫伯罗特", "azure_b2c"), ("MAERSK", "马士基", "oidc"),
        ("MSC", "地中海航运", "cookie"), ("ONE", "海洋网联船务", "oidc"),
    ):
        if db.get(Carrier, code) is None:
            db.add(Carrier(code=code, name_cn=name, auth_kind=kind, enabled=True))

# Exercise the original promotion migration on an isolated, randomly secured
# bootstrap account. The application still authenticates it via /login.
command.upgrade(cfg, "048")
with engine.begin() as conn:
    conn.execute(text("""
        INSERT INTO app_user (username, email, password_hash, enabled, role)
        VALUES (:username, :username, :hash, true, 'admin')
    """), {"username": os.environ["BOOTSTRAP_USER"], "hash": hash_password(os.environ["BOOTSTRAP_PASSWORD"])})
command.upgrade(cfg, "head")
with engine.connect() as conn:
    revision = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
    assert conn.execute(text("SELECT role FROM app_user WHERE username = :name"),
                        {"name": os.environ["BOOTSTRAP_USER"]}).scalar_one() == "super_admin"

with SessionLocal.begin() as db:
    for code, en, cn in (("CNSHA", "Shanghai", "上海"), ("CNNGB", "Ningbo", "宁波"),
                         ("CNTAO", "Qingdao", "青岛"), ("DEHAM", "Hamburg", "汉堡"),
                         ("NLRTM", "Rotterdam", "鹿特丹"), ("SGSIN", "Singapore", "新加坡")):
        if db.get(Port, code) is None:
            db.add(Port(locode=code, name_en=en, name_cn=cn, country=code[:2]))
    for code, name, teu in (("20GP", "20尺普柜", 1), ("40GP", "40尺普柜", 2), ("40HQ", "40尺高柜", 2)):
        if db.get(ContainerType, code) is None:
            db.add(ContainerType(code=code, name_cn=name, teu=Decimal(teu)))
    db.flush()
    # Only local fixture rows for the native task form. No rate fetcher, carrier
    # implementation, worker, route or middleware is replaced.
    for port in db.scalars(select(Port)):
        fields = dict(locode=port.locode, booking_status="disabled", source="local-fixture")
        if db.get(PortCmaMap, port.locode) is None:
            db.add(PortCmaMap(**fields, api_locode=port.locode, search_name=port.name_en))
        if db.get(PortMaerskMap, port.locode) is None:
            db.add(PortMaerskMap(**fields, geo_id="lab-" + port.locode, rkst_code=port.locode,
                                country_code=port.country, display_name=port.name_en))
    for code, value in {"CNY": "0.14", "USD": "1", "EUR": "1.08", "SGD": "0.74"}.items():
        fx.save_rate(db, code, value, fx.today(), "local-fixture")

check_source(files)
(STATE / "booking-proof.json").write_text(json.dumps({
    "app": app.title, "commit": "e2e3886", "schema": revision, "verifiedFiles": len(files),
    "nativeUiUnchanged": True, "unmodifiedNative": True, "manifestSha256": manifest,
}), encoding="utf8")
server = uvicorn.Server(uvicorn.Config(
    app, host="127.0.0.1", port=PORT, proxy_headers=False, timeout_graceful_shutdown=2,
    ssl_certfile="localhost.crt", ssl_keyfile="localhost.key", access_log=False, log_level="error",
))


def stop_on_parent_exit():
    # Windows venv launches a second process, so stop the actual server on pipe EOF.
    os.read(0, 1)
    server.should_exit = True


threading.Thread(target=stop_on_parent_exit, daemon=True).start()
server.run()
