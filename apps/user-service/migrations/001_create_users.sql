CREATE TABLE users (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  email VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  password_hash VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  full_name VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  phone VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  role VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  disabled_at DATETIME(6) NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY ix_users_role_status_created (role, status, created_at, id),
  CONSTRAINT chk_users_full_name_nonblank CHECK (TRIM(full_name) <> ''),
  CONSTRAINT chk_users_role CHECK (role IN ('CUSTOMER', 'ADMIN', 'OPERATOR')),
  CONSTRAINT chk_users_status CHECK (status IN ('ACTIVE', 'DISABLED')),
  CONSTRAINT chk_users_disabled_at CHECK (
    (status = 'ACTIVE' AND disabled_at IS NULL)
    OR (status = 'DISABLED' AND disabled_at IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
