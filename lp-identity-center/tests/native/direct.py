"""Test fixtures only. Pre-bind disposable Booking accounts before the first request."""
import json
import re
import secrets
from pathlib import Path
from sqlalchemy import text, select

from app.db import SessionLocal
from app.models import QuoteTask
from app.services.users import create_user
from booking_adapter import client
from booking_adapter.native_entry import BookingEntry
from sample import seed_task


def make_app(native, state, secret):
    assert client.SITE == "https://127.0.0.1:19444" and client.ISSUER == "https://localhost:19443/identity"
    if (state / "role-mode").exists():
        from role_trial import make_business
        return make_business(native,state,secret)
    rows = [
        ("internal:101", "admin", "admin", None, None),
        ("internal:102", "employee", "user", "logisticspluscn_staff-102", None),
        ("customer:firm-1", "customer", "quote_only", "logisticspluscn_firm-1", "firm-1"),
    ]
    tasks = {}
    if (state / "native-fallback").exists():
        rows.append(("customer:firm-2", "customer", "user", "logisticspluscn_firm-2", "firm-2"))
    with SessionLocal() as db:
        schema = Path(client.__file__).with_name("bindings.sql")
        db.execute(text(schema.read_text(encoding="utf-8")))
        for sub, role, sample, owner, customer in rows:
            native_role = "quote_only" if role == "customer" else "user"
            mailbox = "consignee" if customer == "firm-2" else role
            user = create_user(db, email=mailbox+"@example.org", role=native_role,
                               password=secrets.token_urlsafe(48), user_id="lab")
            name = seed_task(db, user, sample)
            tasks[user.id] = (name, db.scalar(select(QuoteTask.id).where(QuoteTask.owner_user_id == user.id)))
            db.execute(text("""
                INSERT INTO lp_booking_binding
                       (issuer,subject,namespace,lp_role,owner_key,customer_id,native_id,enabled)
                VALUES (:issuer,:sub,'logisticspluscn',:role,:owner,:customer,:uid,true)
            """), dict(issuer=client.ISSUER,sub=sub,role=role,owner=owner,customer=customer,uid=user.id))
        # A separate password account is used only in the automated, isolated fallback test.
        if (state / "native-fallback").exists():
            create_user(db,email="native@example.org",role="user",user_id="lab",
                        password=(state / "native-fallback").read_text(encoding="ascii"))
        db.commit()

    async def observe(scope, receive, send):
        # Capture the same in-process request state used by the native app.
        # No diagnostic HTTP endpoint and no identity in response headers.
        await native(scope, receive, send)
        if scope["type"] != "http" or scope["path"] != "/":
            return
        req = scope.get("state", {})
        identity = req.get("lp_identity")
        if identity and "user_id" in req:
            tag = dict(scope["headers"]).get(b"x-lab-trace", b"")
            if re.fullmatch(rb"[a-f0-9]{32}", tag):
                actor = req["user_id"]
                proof = dict(identity, nativeId=actor, nativeRole=req["role"],
                             nativeUsername=req["username"], sampleTask=tasks[actor][0], taskId=tasks[actor][1])
                (state / tag.decode("ascii")).write_text(json.dumps(proof), encoding="utf8")

    return BookingEntry(observe, state/"native-sessions", secret)
