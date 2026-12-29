"""Read explicit, one-to-one links provisioned on the Booking side."""
from sqlalchemy import text


def lookup(db, issuer, sub, role, namespace, owner, customer):
    row = db.execute(text("""
        SELECT native_id, lp_role, namespace, owner_key, customer_id
          FROM lp_booking_binding
         WHERE issuer = :issuer AND subject = :subject AND enabled
        """), {"issuer": issuer, "subject": sub}).one_or_none()
    if row and tuple(row[1:]) == (role, namespace, owner, customer):
        return row[0]
    return None
