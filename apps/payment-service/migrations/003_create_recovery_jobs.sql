CREATE TABLE recovery_jobs (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  job_type VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  resource_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  dedupe_key BINARY(32) NOT NULL,
  payload JSON NOT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
  next_run_at DATETIME(6) NOT NULL,
  lease_owner VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  lease_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  lease_until DATETIME(6) NULL DEFAULT NULL,
  last_error_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  completion_evidence JSON NULL DEFAULT NULL,
  completed_at DATETIME(6) NULL DEFAULT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payment_recovery_dedupe (dedupe_key),
  KEY ix_payment_recovery_due (status, next_run_at, id),
  KEY ix_payment_recovery_lease (status, lease_until, id),
  KEY ix_payment_recovery_resource (resource_id, job_type, status, id),
  KEY ix_payment_recovery_operation (operation_id),
  CONSTRAINT chk_payment_recovery_type CHECK (
    job_type IN (
      'CREATE_CHECKOUT',
      'RECONCILE_ATTEMPT',
      'RECONCILE_CLOSE',
      'DELIVER_PAYMENT_FACT',
      'INVESTIGATE_CASE'
    )
  ),
  CONSTRAINT chk_payment_recovery_status CHECK (
    status IN ('READY', 'RUNNING', 'RETRY', 'DONE', 'NEEDS_REVIEW')
  ),
  CONSTRAINT chk_payment_recovery_lease CHECK (
    (status = 'RUNNING' AND lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
    OR (status <> 'RUNNING' AND lease_owner IS NULL AND lease_token IS NULL AND lease_until IS NULL)
  ),
  CONSTRAINT chk_payment_recovery_done CHECK (
    (status = 'DONE' AND completed_at IS NOT NULL AND completion_evidence IS NOT NULL)
    OR (status <> 'DONE')
  ),
  CONSTRAINT fk_payment_recovery_fence FOREIGN KEY (resource_id)
    REFERENCES payment_fences (booking_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
