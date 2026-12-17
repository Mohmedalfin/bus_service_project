CREATE TABLE payment_inbox (
  event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  claimed_booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fingerprint BINARY(32) NOT NULL,
  outcome VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  result_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  received_at DATETIME(6) NOT NULL,
  evidence JSON NOT NULL,
  PRIMARY KEY (event_id),
  KEY ix_payment_inbox_claimed (claimed_booking_id, received_at, event_id),
  KEY ix_payment_inbox_booking (booking_id),
  KEY ix_payment_inbox_payment (payment_id, received_at, event_id),
  CONSTRAINT chk_payment_inbox_outcome CHECK (
    outcome IN ('APPLIED', 'IGNORED_STALE', 'NEEDS_REVIEW')
  ),
  CONSTRAINT fk_payment_inbox_booking FOREIGN KEY (booking_id)
    REFERENCES bookings (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
