CREATE TABLE schedule_seats (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seat_label VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  expires_at DATETIME(6) NULL DEFAULT NULL,
  sold_at DATETIME(6) NULL DEFAULT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_schedule_seats_label (schedule_id, seat_label),
  UNIQUE KEY uq_schedule_seats_order (schedule_id, sort_order),
  UNIQUE KEY uq_schedule_seats_id_schedule (id, schedule_id),
  KEY ix_schedule_seats_status_order (schedule_id, status, sort_order),
  KEY ix_schedule_seats_res_fk (reservation_id, schedule_id, booking_id),
  KEY ix_schedule_seats_booking_status (booking_id, status),
  CONSTRAINT chk_schedule_seats_sort_order CHECK (sort_order > 0),
  CONSTRAINT chk_schedule_seats_status CHECK (status IN ('AVAILABLE', 'HELD', 'SOLD')),
  CONSTRAINT chk_schedule_seats_state_consistency CHECK (
    (status = 'AVAILABLE' AND reservation_id IS NULL AND booking_id IS NULL AND expires_at IS NULL AND sold_at IS NULL)
    OR (status = 'HELD' AND reservation_id IS NOT NULL AND booking_id IS NOT NULL AND expires_at IS NOT NULL AND sold_at IS NULL)
    OR (status = 'SOLD' AND reservation_id IS NOT NULL AND booking_id IS NOT NULL AND expires_at IS NOT NULL AND sold_at IS NOT NULL)
  ),
  CONSTRAINT fk_schedule_seats_schedule FOREIGN KEY (schedule_id) REFERENCES schedules (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_schedule_seats_reservation FOREIGN KEY (reservation_id, schedule_id, booking_id)
    REFERENCES reservations (id, schedule_id, booking_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
