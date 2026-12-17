CREATE TABLE reservation_items (
  reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_seat_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seat_label VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL,
  PRIMARY KEY (reservation_id, schedule_seat_id),
  KEY ix_reservation_items_seat_sched (schedule_seat_id, schedule_id),
  KEY ix_reservation_items_res_sched (reservation_id, schedule_id),
  CONSTRAINT fk_reservation_items_res FOREIGN KEY (reservation_id, schedule_id)
    REFERENCES reservations (id, schedule_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_reservation_items_seat FOREIGN KEY (schedule_seat_id, schedule_id)
    REFERENCES schedule_seats (id, schedule_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE seat_operations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  operation_type VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  requested_reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  request_fingerprint BINARY(32) NOT NULL,
  outcome VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  result_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  result_evidence JSON NOT NULL,
  created_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY ix_seat_operations_booking_type (booking_id, operation_type, created_at, id),
  KEY ix_seat_operations_req_res (requested_reservation_id, operation_type),
  KEY ix_seat_operations_res (reservation_id),
  CONSTRAINT chk_seat_operations_type CHECK (operation_type IN ('HOLD', 'FINALIZE', 'RELEASE')),
  CONSTRAINT chk_seat_operations_outcome CHECK (outcome IN ('APPLIED', 'REJECTED')),
  CONSTRAINT fk_seat_operations_res FOREIGN KEY (reservation_id)
    REFERENCES reservations (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
