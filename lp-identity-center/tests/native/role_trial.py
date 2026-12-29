"""Disposable Spring/LP + original Booking trial. This fixture never runs on the server."""
from pathlib import Path
import secrets
from sqlalchemy import text, select
from app.db import SessionLocal
from app.models import QuoteTask
from app.services.users import create_user
from booking_adapter import client
from booking_adapter.native_entry import BookingEntry
from booking_adapter.role_scope import QuotePolicy
from sample import seed_task
import quote_lab


def make_business(native, state, secret):
    records = [
        ("internal:101","admin","admin","林远","admin",None),
        ("internal:102","employee","employee","周宁","user",None),
        ("customer:firm-1","customer","customer","云谷设备","quote_only","firm-1"),
        ("customer:firm-2","customer","consignee","远航设备","admin","firm-2"),
        ("internal:103","employee","chen","陈宇","user",None),
    ]
    # Native create_user commits each account before refreshing its ORM object.
    with SessionLocal() as db:
        for source in ('bindings.sql','role_scope.sql'):
            db.execute(text(Path(client.__file__).with_name(source).read_text("utf8")))
        for sub,role,mail,label,scenario,customer in records:
            owner = "logisticspluscn_"+customer if customer else (
                "logisticspluscn_staff-"+sub[9:] if role=="employee" else None)
            user=create_user(db,email=mail+"@example.org",password=secrets.token_urlsafe(32),
                             role="quote_only" if customer else "user",user_id="lab")
            db.execute(text("""
                INSERT INTO lp_booking_binding(issuer,subject,namespace,lp_role,owner_key,customer_id,native_id,enabled,display_name)
                VALUES (:iss,:sub,'logisticspluscn',:role,:owner,:cid,:uid,true,:label)
            """),dict(iss=client.ISSUER,sub=sub,role=role,owner=owner,cid=customer,uid=user.id,label=label))
            seed_task(db,user,scenario)
            task=db.scalar(select(QuoteTask).where(QuoteTask.owner_user_id==user.id))
            task.name=task.name.replace("演示 · ",label+" · ")
            db.flush()
            db.execute(text("""INSERT INTO lp_booking_task(task_id,native_id,issuer,subject)
                      VALUES(:id,:uid,:iss,:sub)"""),dict(id=task.id,uid=user.id,iss=client.ISSUER,sub=sub))
            if role=="admin":
                # The same account also owns a legacy inquiry from another source.
                legacy=seed_task(db,user,'quote_only')
                db.scalar(select(QuoteTask).where(QuoteTask.name==legacy)).name="原生历史 · 不属于 LP"
        pwd=state/"native-fallback"
        if pwd.exists():
            local=create_user(db,email="native@example.org",role="user",user_id="lab",
                              password=pwd.read_text(encoding='ascii'))
            raw=seed_task(db,local,"user")
            db.scalar(select(QuoteTask).where(QuoteTask.owner_user_id==local.id,QuoteTask.name==raw)).name="外部来源 · 独立账号"
        db.commit()
    quote_lab.install(native,state)
    return BookingEntry(native, state/"native-sessions", secret, policy=QuotePolicy(simulation=True))
