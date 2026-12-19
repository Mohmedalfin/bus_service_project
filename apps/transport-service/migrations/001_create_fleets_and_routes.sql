CREATE TABLE fleets (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fleet_code VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  vehicle_type VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  capacity SMALLINT UNSIGNED NOT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fleets_fleet_code (fleet_code),
  KEY ix_fleets_status_vehicle_id (status, vehicle_type, id),
  CONSTRAINT chk_fleets_vehicle_type CHECK (vehicle_type IN ('BUS', 'TRAVEL')),
  CONSTRAINT chk_fleets_capacity CHECK (capacity > 0),
  CONSTRAINT chk_fleets_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE fleet_seats (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  fleet_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seat_label VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fleet_seats_label (fleet_id, seat_label),
  UNIQUE KEY uq_fleet_seats_order (fleet_id, sort_order),
  CONSTRAINT chk_fleet_seats_sort_order CHECK (sort_order > 0),
  CONSTRAINT fk_fleet_seats_fleet FOREIGN KEY (fleet_id)
    REFERENCES fleets (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE routes (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  route_code VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  origin_city VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  destination_city VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  boarding_point VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  dropping_point VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_routes_route_code (route_code),
  KEY ix_routes_origin_dest_status (origin_city, destination_city, status, id),
  CONSTRAINT chk_routes_origin_dest_diff CHECK (LOWER(TRIM(origin_city)) <> LOWER(TRIM(destination_city))),
  CONSTRAINT chk_routes_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
