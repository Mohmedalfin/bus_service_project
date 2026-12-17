CREATE TABLE account_operations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  operation_type VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  caller_scope VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  idempotency_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_fingerprint BINARY(32) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_account_operations_scope_key (operation_type, caller_scope, idempotency_key),
  KEY ix_account_operations_user_id (user_id),
  CONSTRAINT chk_account_operations_type CHECK (operation_type IN ('REGISTER_CUSTOMER', 'PROVISION_OPERATOR')),
  CONSTRAINT fk_account_operations_user FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
