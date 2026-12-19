CREATE TABLE provider_observations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  provider_order_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  observation_key BINARY(32) NOT NULL,
  source VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  verification_result VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider_status VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  provider_transaction_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  observed_amount BIGINT UNSIGNED NULL DEFAULT NULL,
  observed_currency VARCHAR(3) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  observed_paid_at DATETIME(6) NULL DEFAULT NULL,
  accepted_fact_version BIGINT UNSIGNED NULL DEFAULT NULL,
  result_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  evidence JSON NOT NULL,
  observed_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_obs_key (observation_key),
  UNIQUE KEY uq_provider_obs_payment_fact (payment_id, accepted_fact_version),
  KEY ix_provider_obs_payment_time (payment_id, observed_at, id),
  KEY ix_provider_obs_order_time (provider_order_id, observed_at, id),
  CONSTRAINT chk_provider_obs_source CHECK (
    source IN ('CREATE_RESPONSE', 'WEBHOOK', 'STATUS_QUERY', 'LOCAL_CLOSE')
  ),
  CONSTRAINT chk_provider_obs_verification CHECK (
    verification_result IN ('VERIFIED', 'MISMATCH', 'AMBIGUOUS', 'LOCAL_NOT_SENT')
  ),
  CONSTRAINT chk_provider_obs_amount CHECK (
    observed_amount IS NULL OR observed_amount <= 9007199254740991
  ),
  CONSTRAINT fk_provider_obs_payment FOREIGN KEY (payment_id)
    REFERENCES payment_attempts (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE payment_cases (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  booking_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  observation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  case_key BINARY(32) NOT NULL,
  reason VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount BIGINT UNSIGNED NULL DEFAULT NULL,
  evidence JSON NOT NULL,
  detected_at DATETIME(6) NOT NULL,
  resolved_at DATETIME(6) NULL DEFAULT NULL,
  resolution_evidence JSON NULL DEFAULT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payment_cases_key (case_key),
  KEY ix_payment_cases_booking_detected (booking_id, detected_at, id),
  KEY ix_payment_cases_status_detected (status, detected_at, id),
  KEY ix_payment_cases_payment (payment_id),
  KEY ix_payment_cases_observation (observation_id),
  CONSTRAINT chk_payment_cases_status CHECK (status IN ('OPEN', 'NEEDS_REVIEW', 'RESOLVED')),
  CONSTRAINT chk_payment_cases_amount CHECK (amount IS NULL OR amount <= 9007199254740991),
  CONSTRAINT chk_payment_cases_resolved CHECK (
    (status = 'RESOLVED' AND resolved_at IS NOT NULL AND resolution_evidence IS NOT NULL)
    OR (status <> 'RESOLVED')
  ),
  CONSTRAINT fk_payment_cases_fence FOREIGN KEY (booking_id)
    REFERENCES payment_fences (booking_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_payment_cases_payment FOREIGN KEY (payment_id)
    REFERENCES payment_attempts (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_payment_cases_observation FOREIGN KEY (observation_id)
    REFERENCES provider_observations (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
