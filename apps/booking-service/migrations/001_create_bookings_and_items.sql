CREATE TABLE bookings (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  customer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  idempotency_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_fingerprint BINARY(32) NOT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  issuance_status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seat_count SMALLINT UNSIGNED NOT NULL,
  contact_name VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  contact_email VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  contact_phone VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  unit_price BIGINT UNSIGNED NULL DEFAULT NULL,
  total_amount BIGINT UNSIGNED NULL DEFAULT NULL,
  currency VARCHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  trip_snapshot JSON NULL DEFAULT NULL,
  held_at DATETIME(6) NULL DEFAULT NULL,
  expires_at DATETIME(6) NULL DEFAULT NULL,
  departure_at DATETIME(6) NULL DEFAULT NULL,
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  verified_paid_at DATETIME(6) NULL DEFAULT NULL,
  close_reason VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  exception_reason VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  payment_case_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  confirmed_at DATETIME(6) NULL DEFAULT NULL,
  finalized_at DATETIME(6) NULL DEFAULT NULL,
  closed_at DATETIME(6) NULL DEFAULT NULL,
  state_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_bookings_customer_idemp (customer_id, idempotency_key),
  UNIQUE KEY uq_bookings_reservation_id (reservation_id),
  UNIQUE KEY uq_bookings_payment_id (payment_id),
  KEY ix_bookings_customer_created (customer_id, created_at, id),
  KEY ix_bookings_status_expires (status, expires_at, id),
  KEY ix_bookings_schedule_status (schedule_id, status, id),
  KEY ix_bookings_status_updated (status, updated_at, id),
  KEY ix_bookings_created (created_at, id),
  KEY ix_bookings_confirmed (confirmed_at, id),
  KEY ix_bookings_issuance_updated (issuance_status, updated_at, id),
  CONSTRAINT chk_bookings_status CHECK (
    status IN (
      'CREATING',
      'PENDING_PAYMENT',
      'CONFIRMING',
      'CLOSING',
      'CONFIRMED',
      'EXPIRED',
      'CANCELLED',
      'FAILED',
      'PAYMENT_EXCEPTION'
    )
  ),
  CONSTRAINT chk_bookings_issuance_status CHECK (
    issuance_status IN ('NOT_REQUESTED', 'PENDING', 'ISSUED', 'RETRY_REQUIRED')
  ),
  CONSTRAINT chk_bookings_seat_count CHECK (seat_count > 0),
  CONSTRAINT chk_bookings_currency CHECK (currency = 'IDR'),
  CONSTRAINT chk_bookings_close_reason CHECK (
    close_reason IS NULL
    OR close_reason IN ('EXPIRY', 'CUSTOMER_CANCEL', 'PAYMENT_FAILED', 'CREATE_FAILURE')
  ),
  CONSTRAINT chk_bookings_price_pair CHECK (
    (unit_price IS NULL AND total_amount IS NULL)
    OR (
      unit_price IS NOT NULL
      AND total_amount IS NOT NULL
      AND unit_price > 0
      AND unit_price <= 9007199254740991
      AND total_amount > 0
      AND total_amount <= 9007199254740991
      AND CAST(total_amount AS DECIMAL(20, 0)) = CAST(unit_price AS DECIMAL(20, 0)) * CAST(seat_count AS DECIMAL(20, 0))
    )
  ),
  CONSTRAINT chk_bookings_snapshot_required CHECK (
    status NOT IN ('PENDING_PAYMENT', 'CONFIRMING', 'CONFIRMED')
    OR (
      trip_snapshot IS NOT NULL
      AND unit_price IS NOT NULL
      AND total_amount IS NOT NULL
      AND held_at IS NOT NULL
      AND expires_at IS NOT NULL
      AND departure_at IS NOT NULL
    )
  ),
  CONSTRAINT chk_bookings_confirmed_evidence CHECK (
    status <> 'CONFIRMED'
    OR (
      payment_id IS NOT NULL
      AND verified_paid_at IS NOT NULL
      AND finalized_at IS NOT NULL
      AND confirmed_at IS NOT NULL
      AND verified_paid_at <= expires_at
      AND finalized_at < departure_at
    )
  ),
  CONSTRAINT chk_bookings_issuance_only_confirmed CHECK (
    issuance_status = 'NOT_REQUESTED' OR status = 'CONFIRMED'
  ),
  CONSTRAINT chk_bookings_closing_reason CHECK (
    status <> 'CLOSING' OR close_reason IS NOT NULL
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE booking_items (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  schedule_seat_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seat_label VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  passenger_name VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_booking_items_seat_id (booking_id, schedule_seat_id),
  UNIQUE KEY uq_booking_items_seat_label (booking_id, seat_label),
  CONSTRAINT chk_booking_items_passenger_nonblank CHECK (TRIM(passenger_name) <> ''),
  CONSTRAINT fk_booking_items_booking FOREIGN KEY (booking_id)
    REFERENCES bookings (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
