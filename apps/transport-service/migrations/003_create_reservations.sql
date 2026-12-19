CREATE TABLE reservations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seat_count SMALLINT UNSIGNED NOT NULL,
  held_at DATETIME(6) NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  finalized_at DATETIME(6) NULL DEFAULT NULL,
  released_at DATETIME(6) NULL DEFAULT NULL,
  unit_price BIGINT UNSIGNED NOT NULL,
  total_amount BIGINT UNSIGNED NOT NULL,
  currency VARCHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  trip_snapshot JSON NOT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reservations_booking_id (booking_id),
  UNIQUE KEY uq_reservations_id_schedule (id, schedule_id),
  UNIQUE KEY uq_reservations_id_schedule_booking (id, schedule_id, booking_id),
  KEY ix_reservations_schedule_status (schedule_id, status, id),
  KEY ix_reservations_status_expires (status, expires_at, id),
  CONSTRAINT chk_reservations_status CHECK (status IN ('HELD', 'RELEASED', 'SOLD')),
  CONSTRAINT chk_reservations_seat_count CHECK (seat_count > 0),
  CONSTRAINT chk_reservations_expires_after_held CHECK (expires_at > held_at),
  CONSTRAINT chk_reservations_state_timestamps CHECK (
    (status = 'HELD' AND finalized_at IS NULL AND released_at IS NULL)
    OR (status = 'SOLD' AND finalized_at IS NOT NULL AND released_at IS NULL)
    OR (status = 'RELEASED' AND released_at IS NOT NULL AND finalized_at IS NULL)
  ),
  CONSTRAINT chk_reservations_amounts CHECK (
    unit_price > 0 AND unit_price <= 9007199254740991
    AND total_amount > 0 AND total_amount <= 9007199254740991
    AND CAST(total_amount AS DECIMAL(20, 0)) = CAST(unit_price AS DECIMAL(20, 0)) * CAST(seat_count AS DECIMAL(20, 0))
  ),
  CONSTRAINT chk_reservations_currency CHECK (currency = 'IDR'),
  CONSTRAINT fk_reservations_schedule FOREIGN KEY (schedule_id) REFERENCES schedules (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
