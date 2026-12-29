"""Local synthetic navigation demo. Never installed into either production app."""
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal


def seed_preview(db, user, name):
    """Insert display fixtures directly, with no carrier calls, jobs or payment events."""
    from sqlalchemy import select
    from app.models import Booking, BookingContainerItem, Quote, QuoteRun, QuoteTask

    task = db.scalars(select(QuoteTask).where(
        QuoteTask.owner_user_id == user.id, QuoteTask.name == name)).one()
    amount, days = {"CNSHA": (2150, 34), "CNTAO": (2380, 39), "CNNGB": (460, 7)}[task.origin_locode]
    now = datetime.now(timezone.utc)
    departure = now.date() + timedelta(days=10)
    run = QuoteRun(task_id=task.id, trigger="manual", started_at=now-timedelta(seconds=4),
                   finished_at=now, status="done", etd_from=departure, etd_to=departure)
    db.add(run)
    db.flush()
    amount = Decimal(amount)
    ref = f"DEMO-{task.origin_locode}-01"
    quote = Quote(run_id=run.id, task_id=task.id, carrier_code=task.carriers[0],
                  status="ok", price_usd=amount, converted_total_usd=amount,
                  container_code=task.container_code, container_qty=1, data_source="demo",
                  vessel="LP DEMO", voyage="001", service="联调样例", etd=departure,
                  eta=departure+timedelta(days=days), transit_days=days, raw={"demo":True})
    db.add(quote)
    db.flush()
    # A closed example cannot enter the booking execution or payment queue.
    order = Booking(owner_user_id=user.id, task_id=task.id, quote_id=quote.id,
                    carrier_code=quote.carrier_code, carrier_booking_no=ref,
                    status="cancelled", quoted_price_usd=amount, idempotency_key=ref,
                    created_by="本机联调")
    order.container_items.append(BookingContainerItem(
        container_code=task.container_code, quantity=1,
        weight_per_container_kg=task.weight_kg, quote_snapshot={"demo":True}))
    db.add(order)
    db.flush()


def can_view(path):
    # Some GET routes (e.g. FX refresh) have side effects. No prefix grants.
    return (path in {"/", "/tasks", "/tasks/new", "/tasks/carrier-availability",
                     "/compare", "/bookings", "/settings/master-data", "/help", "/help/"}
            or bool(re.fullmatch(r"/(?:tasks|compare|bookings)/[1-9][0-9]*", path)))


def install_identity_header():
    """Label the fixture with its actual LP identity instead of its demo DB role."""
    from app.main import templates
    from jinja2 import ChoiceLoader, DictLoader

    env = templates.env
    base = env.loader.get_source(env, "base.html")[0]
    badge = '<span class="user-role-pill">'
    if base.count(badge) != 1:
        raise RuntimeError("Unexpected original Auto-booking header")
    start = base.index(badge)
    end = base.index("</span>", start) + len("</span>")
    # Only the identity badge changes, in memory. All five original navigation
    # entries and their views are rendered by the upstream FastAPI app.
    header = """{% set lp = request.state.lp_profile %}
      <span class="user-role-pill">{{ lp.displayName | e }} · {{ lp.username | e }} ·
      LP {{ {'admin':'管理员', 'employee':'员工', 'customer':'客户'}[lp.role] }} · 本机只读</span>"""
    env.loader = ChoiceLoader([DictLoader({"base.html": base[:start]+header+base[end:]}), env.loader])
