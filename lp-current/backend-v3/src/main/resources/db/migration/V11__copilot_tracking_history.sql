-- Query-only receipts are independent of customer-facing snapshots and grants.
CREATE TABLE cp_copilot_tracking_receipts (
    actor_id BIGINT NOT NULL,
    customer_id BIGINT NOT NULL,
    shipment_public_id VARCHAR(80) NOT NULL,
    carrier_code VARCHAR(32) NOT NULL,
    reference_kind VARCHAR(24) NOT NULL,
    reference_number VARCHAR(35) NOT NULL,
    queried_ms BIGINT NOT NULL,
    result_status VARCHAR(16) NOT NULL,
    movement VARCHAR(180) NOT NULL,
    eta VARCHAR(80) NOT NULL,
    replay BOOLEAN NOT NULL,
    PRIMARY KEY (actor_id, customer_id, shipment_public_id, carrier_code, reference_kind, reference_number, queried_ms)
);
CREATE INDEX ix_copilot_query_day ON cp_copilot_tracking_receipts (actor_id, customer_id, queried_ms);
CREATE INDEX ix_copilot_expiry ON cp_copilot_tracking_receipts (queried_ms);
