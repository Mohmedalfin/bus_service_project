CREATE TABLE booking_operations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  operation_type VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_fingerprint BINARY(32) NOT NULL,
  request_payload JSON NOT NULL,
  status VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  result_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  result_evidence JSON NULL DEFAULT NULL,
  dispatched_at DATETIME(6) NULL DEFAULT NULL,
  completed_at DATETIME(6) NULL DEFAULT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_booking_operations_booking_type (booking_id, operation_type),
  KEY ix_booking_operations_status_updated (status, updated_at, id),
  CONSTRAINT chk_booking_operations_type CHECK (
    operation_type IN ('HOLD', 'PAYMENT_CLOSE', 'FINALIZE', 'RELEASE', 'ISSUE_TICKETS')
  ),
  CONSTRAINT chk_booking_operations_status CHECK (
    status IN ('PLANNED', 'DISPATCHED', 'APPLIED', 'REJECTED', 'UNCERTAIN')
  ),
  CONSTRAINT fk_booking_operations_booking FOREIGN KEY (booking_id)
    REFERENCES bookings (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE booking_events (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_type VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  from_status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  to_status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  state_version BIGINT UNSIGNED NOT NULL,
  operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  actor_user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  actor_service VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  details JSON NULL DEFAULT NULL,
  created_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY ix_booking_events_booking_created (booking_id, created_at, id),
  KEY ix_booking_events_booking_version (booking_id, state_version, id),
  KEY ix_booking_events_operation (operation_id),
  CONSTRAINT fk_booking_events_booking FOREIGN KEY (booking_id)
    REFERENCES bookings (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_booking_events_operation FOREIGN KEY (operation_id)
    REFERENCES booking_operations (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
