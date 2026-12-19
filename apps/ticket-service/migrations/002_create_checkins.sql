CREATE TABLE checkins (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ticket_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  operator_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fingerprint BINARY(32) NOT NULL,
  checked_in_at DATETIME(6) NOT NULL,
  request_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  authorization_evidence JSON NOT NULL,
  created_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_checkins_ticket_id (ticket_id),
  KEY ix_checkins_schedule_checked (schedule_id, checked_in_at, id),
  KEY ix_checkins_operator_checked (operator_id, checked_in_at, id),
  KEY ix_checkins_ticket_schedule (ticket_id, schedule_id),
  CONSTRAINT fk_checkins_ticket_schedule FOREIGN KEY (ticket_id, schedule_id)
    REFERENCES tickets (id, schedule_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
