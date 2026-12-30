CREATE TABLE IF NOT EXISTS cp_shipment_inland_tracking_links (
  shipment_id BIGINT PRIMARY KEY,
  links_json LONGTEXT NOT NULL,
  CONSTRAINT fk_cp_inland_tracking_shipment FOREIGN KEY (shipment_id) REFERENCES cp_shipments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
