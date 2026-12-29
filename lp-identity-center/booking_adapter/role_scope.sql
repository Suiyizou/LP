-- Apply after bindings.sql. A task without an explicit origin remains private to Booking.
ALTER TABLE lp_booking_binding ADD COLUMN display_name text;
ALTER TABLE lp_booking_binding ADD CONSTRAINT lp_actor_key UNIQUE (issuer, subject, native_id);
CREATE TABLE lp_booking_task (
    task_id bigint PRIMARY KEY REFERENCES quote_task(id) ON DELETE CASCADE,
    native_id bigint NOT NULL,
    issuer text NOT NULL,
    subject text NOT NULL,
    FOREIGN KEY (issuer,subject,native_id)
        REFERENCES lp_booking_binding(issuer,subject,native_id) ON DELETE RESTRICT
);
CREATE INDEX lp_booking_task_owner ON lp_booking_task(native_id, task_id);
