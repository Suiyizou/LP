-- Booking integration example. Apply inside the disposable lab only.
-- Production migrations and native account assignment belong to Booking.
CREATE TABLE lp_booking_binding (
    issuer       text NOT NULL,
    subject      text NOT NULL,
    namespace    text NOT NULL,
    lp_role      text NOT NULL CHECK (lp_role IN ('admin', 'employee', 'customer')),
    owner_key    text,
    customer_id  text,
    native_id    bigint NOT NULL UNIQUE REFERENCES app_user(id) ON DELETE RESTRICT,
    enabled      boolean NOT NULL DEFAULT FALSE,
    PRIMARY KEY (issuer, subject),
    CHECK ((lp_role = 'customer' AND customer_id IS NOT NULL AND owner_key IS NOT NULL)
        OR (lp_role = 'employee' AND customer_id IS NULL AND owner_key IS NOT NULL)
        OR (lp_role = 'admin' AND customer_id IS NULL AND owner_key IS NULL))
);
