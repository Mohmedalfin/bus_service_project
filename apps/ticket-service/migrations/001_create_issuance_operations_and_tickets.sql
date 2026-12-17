CREATE TABLE issuance_operations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fingerprint BINARY(32) NOT NULL,
  expected_count SMALLINT UNSIGNED NOT NULL,
  confirmation_evidence JSON NOT NULL,
  issued_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_issuance_operations_booking_id (booking_id),
  UNIQUE KEY uq_issuance_operations_id_booking (id, booking_id),
  CONSTRAINT chk_issuance_operations_expected_count CHECK (expected_count > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE tickets (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  issuance_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  customer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_seat_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ticket_number VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  qr_identifier BINARY(32) NOT NULL,
  passenger_name VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  seat_label VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  origin_city VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  destination_city VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  boarding_point VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  dropping_point VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  departure_at DATETIME(6) NOT NULL,
  arrival_at DATETIME(6) NOT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  issued_at DATETIME(6) NOT NULL,
  used_at DATETIME(6) NULL DEFAULT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tickets_booking_item_id (booking_item_id),
  UNIQUE KEY uq_tickets_booking_seat (booking_id, schedule_seat_id),
  UNIQUE KEY uq_tickets_ticket_number (ticket_number),
  UNIQUE KEY uq_tickets_qr_identifier (qr_identifier),
  UNIQUE KEY uq_tickets_id_schedule (id, schedule_id),
  KEY ix_tickets_customer_issued (customer_id, issued_at, id),
  KEY ix_tickets_booking_id (booking_id, id),
  KEY ix_tickets_schedule_status_seat (schedule_id, status, seat_label),
  KEY ix_tickets_issued_at (issued_at, id),
  KEY ix_tickets_used_at (used_at, id),
  CONSTRAINT chk_tickets_arrival_after_departure CHECK (arrival_at > departure_at),
  CONSTRAINT chk_tickets_status CHECK (status IN ('ISSUED', 'USED')),
  CONSTRAINT chk_tickets_used_at CHECK (
    (status = 'ISSUED' AND used_at IS NULL)
    OR (status = 'USED' AND used_at IS NOT NULL)
  ),
  CONSTRAINT fk_tickets_issuance_operation FOREIGN KEY (issuance_operation_id, booking_id)
    REFERENCES issuance_operations (id, booking_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
