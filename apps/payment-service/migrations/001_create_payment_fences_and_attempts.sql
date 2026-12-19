CREATE TABLE payment_fences (
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  close_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  close_fingerprint BINARY(32) NULL DEFAULT NULL,
  close_reason VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  closed_at DATETIME(6) NULL DEFAULT NULL,
  close_outcome VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  outcome_evidence JSON NULL DEFAULT NULL,
  outcome_at DATETIME(6) NULL DEFAULT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (booking_id),
  UNIQUE KEY uq_payment_fences_close_op (close_operation_id),
  KEY ix_payment_fences_status_outcome (status, close_outcome, updated_at, booking_id),
  CONSTRAINT chk_payment_fences_status CHECK (status IN ('OPEN', 'CLOSED')),
  CONSTRAINT chk_payment_fences_close_outcome CHECK (
    close_outcome IS NULL
    OR close_outcome IN ('PENDING_RECONCILIATION', 'SAFE_TO_RELEASE', 'PAYMENT_SUCCESS')
  ),
  CONSTRAINT chk_payment_fences_state CHECK (
    (
      status = 'OPEN'
      AND close_operation_id IS NULL
      AND close_fingerprint IS NULL
      AND close_reason IS NULL
      AND closed_at IS NULL
      AND close_outcome IS NULL
    )
    OR (
      status = 'CLOSED'
      AND close_operation_id IS NOT NULL
      AND close_fingerprint IS NOT NULL
      AND close_reason IS NOT NULL
      AND closed_at IS NOT NULL
      AND close_outcome IS NOT NULL
    )
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE payment_attempts (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  customer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reservation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider_order_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider_transaction_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  amount BIGINT UNSIGNED NOT NULL,
  currency VARCHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_expires_at DATETIME(6) NOT NULL,
  provider_expires_at DATETIME(6) NULL DEFAULT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  dispatch_state VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  dispatch_operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  dispatch_claimed_at DATETIME(6) NULL DEFAULT NULL,
  provider_status VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  checkout_token_ciphertext VARBINARY(4096) NULL DEFAULT NULL,
  checkout_url_ciphertext VARBINARY(4096) NULL DEFAULT NULL,
  paid_at DATETIME(6) NULL DEFAULT NULL,
  verified_at DATETIME(6) NULL DEFAULT NULL,
  terminal_at DATETIME(6) NULL DEFAULT NULL,
  fact_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payment_attempts_booking (booking_id),
  UNIQUE KEY uq_payment_attempts_provider_order (provider, provider_order_id),
  UNIQUE KEY uq_payment_attempts_provider_tx (provider, provider_transaction_id),
  UNIQUE KEY uq_payment_attempts_dispatch_op (dispatch_operation_id),
  KEY ix_payment_attempts_status_updated (status, updated_at, id),
  KEY ix_payment_attempts_status_paid (status, paid_at, id),
  KEY ix_payment_attempts_customer_created (customer_id, created_at, id),
  KEY ix_payment_attempts_dispatch_updated (dispatch_state, updated_at, id),
  CONSTRAINT chk_payment_attempts_provider CHECK (provider = 'MIDTRANS_SANDBOX'),
  CONSTRAINT chk_payment_attempts_currency CHECK (currency = 'IDR'),
  CONSTRAINT chk_payment_attempts_amount CHECK (amount > 0 AND amount <= 9007199254740991),
  CONSTRAINT chk_payment_attempts_status CHECK (
    status IN ('INITIATING', 'PENDING', 'UNKNOWN', 'SUCCESS', 'FAILED', 'EXPIRED', 'CANCELLED')
  ),
  CONSTRAINT chk_payment_attempts_dispatch_state CHECK (
    dispatch_state IN ('NOT_DISPATCHED', 'MAY_HAVE_SENT', 'RESOLVED')
  ),
  CONSTRAINT chk_payment_attempts_provider_expiry CHECK (
    provider_expires_at IS NULL OR provider_expires_at <= booking_expires_at
  ),
  CONSTRAINT chk_payment_attempts_success_verified CHECK (
    status <> 'SUCCESS' OR verified_at IS NOT NULL
  ),
  CONSTRAINT chk_payment_attempts_dispatch_claimed CHECK (
    (dispatch_state = 'NOT_DISPATCHED' AND dispatch_claimed_at IS NULL)
    OR (dispatch_state IN ('MAY_HAVE_SENT', 'RESOLVED') AND dispatch_claimed_at IS NOT NULL)
  ),
  CONSTRAINT fk_payment_attempts_fence FOREIGN KEY (booking_id)
    REFERENCES payment_fences (booking_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
