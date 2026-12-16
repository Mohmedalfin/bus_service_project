# PRD 04 — Database Architecture

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/prd/04-database-architecture.md` |
| Status | READY_FOR_REVIEW — physical schema proposal |
| Scope | MySQL logical databases, schema, data ownership, SQL transaction and migration specification |
| References | `AGENTS.md`, `README.md`, PRD-00, PRD-01, PRD-02, PRD-03 |
| Next | `05-api-contract.md` |
| Implementation phase | `docs/implementation/01-database-foundation.md` |

## 1. Objective and constraints

Dokumen ini menetapkan rancangan fisik database sebagai handoff kepada AI Agent. Tujuannya bukan membuat ERD semata, melainkan memastikan ownership data, operasi atomik, pemulihan kegagalan lintas service, dan query yang diperlukan fitur dapat diterapkan tanpa merancang ulang domain. Sistem single operator; admin menetapkan rute, armada, jadwal, dan harga. Pelanggan hanya memesan perjalanan terpublikasi. Backend Express.js, `mysql2/promise` raw SQL, MySQL InnoDB, REST API, Midtrans Sandbox. Tidak ada Redis, message broker, ORM, cross-schema JOIN atau distributed SQL transaction.

PRD-02 tetap menjadi acuan aturan bisnis, PRD-03 acuan service boundary. Nilai usulan (4 kursi, 15 menit hold/cutoff, check-in 60 menit, satu attempt pembayaran) belum menjadi persetujuan eksplisit hanya karena dirujuk di sini. Jika diubah, lakukan impact analysis pada schema, API, transaksi, dan test. Tidak ada SQL yang dijalankan dalam penyusunan dokumen ini.

## 2. Database ownership and decisions

| Database | Owner / port | Data authority |
|---|---|---|
| `user_db` | User Service / 3002 | Akun, kredensial, role, profil dan audit akun |
| `transport_db` | Transport Service / 3003 | Armada, layout, rute, jadwal, inventaris, reservasi, penugasan |
| `booking_db` | Booking Service / 3004 | Booking, penumpang, snapshot, orchestration, event dedupe dan recovery |
| `payment_db` | Payment Service / 3005 | Fence, attempt, fakta provider, kasus, delivery dan recovery |
| `ticket_db` | Ticket Service / 3006 | Tiket, penerbitan, QR, penggunaan dan bukti check-in |

API Gateway :3000, Auth :3001, Ticket Validation :3007, Aggregation :3008 tidak mempunyai database bisnis. Auth tidak mengambil password hash melalui SQL; User memverifikasi kredensial melalui kontrak internal. Aggregation hanya REST read projections. Satu instance MySQL :3306, lima schema dan kredensial berbeda; database test terpisah. Tidak ada akses lintas schema melalui SQL, termasuk FK, view, stored procedure, reporting atau migration.

```mermaid
flowchart LR
  A[User :3002] --> U[(user_db)]
  B[Transport :3003] --> R[(transport_db)]
  C[Booking :3004] --> K[(booking_db)]
  D[Payment :3005] --> P[(payment_db)]
  E[Ticket :3006] --> T[(ticket_db)]
  AU[Auth] -->|REST| A
  V[Ticket Validation] -->|REST| E
  V -->|REST| B
  Q[Aggregation] -->|REST read| A & B & C & D & E
  C -->|REST commands| B & D & E
  D -->|REST verified result| C
  D -->|HTTPS| M[Midtrans Sandbox]
```

| ID | Design decision | Status |
|---|---|---|
| DB-DEC-01 | InnoDB, 5 isolated schemas; MySQL 8.x target with enforced CHECK and row locking verified before migration | Baseline + proposed version target |
| DB-DEC-02 | Application-generated UUID v4, CHAR(36) ASCII binary collation | Proposed |
| DB-DEC-03 | Integer rupiah BIGINT UNSIGNED; safe JS/API range, no float | Proposed physical representation |
| DB-DEC-04 | DATETIME(6) UTC; connection session +00:00, DB-side guard time | Proposed |
| DB-DEC-05 | Local FK RESTRICT; cross-domain UUID reference only | Baseline |
| DB-DEC-06 | Separate durable reservation, operation, event and work records | Proposed |
| DB-DEC-07 | Payment fence row keyed by booking, one attempt per booking | PRD-02 proposal carried forward |
| DB-DEC-08 | QR opaque random value, stored only in Ticket DB, not authentication secret | Proposed |
| DB-DEC-09 | No destructive resets, domain-owned versioned migration and deterministic seeds | Baseline |
| DB-DEC-10 | READ COMMITTED transaction isolation proposed; explicit lock order and conditional mutations remain mandatory | Proposed |
| DB-DEC-11 | Durable records retained for MVP; retention/purge policy later approved | Proposed |
| DB-DEC-12 | Audit of account, transport, lifecycle and payment facts using structured columns/minimal JSON, no raw secrets | Proposed |

No decisions authorize source changes or DB execution before review. Do not add databases or service types to solve schema concerns.

## 3. Physical naming, types and integrity conventions

The dictionaries below are the normative design proposal; they are not executed DDL. Each row declares type, nullability/default and purpose. Agent translates them to explicit migrations after approval, verifies MySQL version, and reports any incompatibilities before changing design.

| Shorthand | SQL definition / rule |
|---|---|
| `ID` | `CHAR(36) CHARACTER SET ascii COLLATE ascii_bin`; lowercase canonical UUID v4 generated before first durable write; never recycle |
| `TS` | `DATETIME(6)` UTC; database guard uses `UTC_TIMESTAMP(6)`; compare timestamps in SQL or precise normalized representation |
| `MONEY` | `BIGINT UNSIGNED` with 0..9007199254740991 bound (JS safe integer); positive for fares, exact checked multiplication; mysql2 returns large ints as strings, validate before conversion |
| `HASH` | `BINARY(32)` SHA-256 digest of versioned canonical non-secret request payload; not password hashing |
| `CODE(n)` | `VARCHAR(n) CHARACTER SET ascii COLLATE ascii_bin`; normalized case as domain specifies |
| `TXT(n)` | `VARCHAR(n)` utf8mb4, reject blank when required |
| `STATE(...)` | `VARCHAR(32)` ASCII binary + named CHECK allowed set; no implicit new states |
| `N` | `NOT NULL`; `?` means nullable with default NULL |
| `PK / UQ / FK / IX` | Primary key / unique constraint / local foreign key / nonunique index |

All tables InnoDB; default charset utf8mb4, proposed `utf8mb4_0900_ai_ci` only if supported by target version; exact identifiers, normalized email, keys and seat labels have explicitly defined collation. Email normalization trim + lowercase, `VARCHAR(254)` with binary collation, validated before persistence; no implicit case/diacritic behavior. `created_at`, `updated_at` are `TS N` on mutable records (UTC written explicitly); append-only records use `created_at` unless stated. Table-specific timestamps are actual domain facts, not substitutes for created/updated. For nullable unique keys, MySQL allows multiple NULL: use NOT NULL when uniqueness must always hold. No implicit zero dates. Strict SQL mode and session timezone verified per pooled connection; mysql2 `dateStrings` and explicit timestamp formatting preserve UTC/microsecond precision, do not silently parse as local timezone. Expose ISO-8601 UTC via API; local dates convert Asia/Jakarta half-open range to UTC. No floating currency calculations; reject overflow and malformed numeric input, even if DB can represent a larger number.

Local FK default `ON DELETE RESTRICT ON UPDATE RESTRICT`; no cascade deleting historical data. Column checks cover local invariants; cross-row/remote checks require service transactions. All indexes below are ordered column lists; avoid duplicate indexes where PK/UQ already covers prefix. JSON only for bounded versioned snapshots/evidence or minimized payload, not replacing relational ownership keys or searchable state. JSON validation in application, schema version required inside snapshot/evidence; no raw secrets or unrestricted request dumps.

### 3.1 Common audit pattern

Two owner-local `audit_events` tables (User, Transport) follow this schema. Booking, Payment and Ticket use specialized append-only records below instead of extra generic audit table.

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| action | CODE(64) N | Explicit domain action |
| resource_type | CODE(32) N | Allowlisted |
| resource_id | ID N | Target identifier (polymorphic, no FK) |
| actor_user_id | ID ? | External user reference or local actor; system may be null |
| actor_service | CODE(64) N | Authenticated caller/service or system |
| request_id | CODE(128) N | Correlation identifier |
| details | JSON ? | Minimal allowlisted before/after or reason, no secrets |
| created_at | TS N | Append-only timestamp |

IX `(resource_type,resource_id,created_at,id)`, `(actor_user_id,created_at,id)`. No physical deletion via business API. State mutation and audit insert in same transaction whenever audit records a completed change. Denied requests may be logged outside transaction with restricted metadata.

## 4. `user_db` — User Service :3002

```mermaid
erDiagram
  USERS ||--o{ ACCOUNT_OPERATIONS : target
  USERS ||--o{ AUDIT_EVENTS : logical_actor_or_target
```

The audit relationship is logical only. `users` is sole source of credential/account state; role is single role per account for this project, not multi-role. Role and status from public register are ignored/rejected, never trusted.

### 4.1 `users`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| email | VARCHAR(254) utf8mb4 binary N | UQ normalized email |
| password_hash | VARCHAR(255) ASCII N | Argon2id encoded hash, never exposed |
| full_name | TXT(120) N | Nonblank |
| phone | CODE(32) ? | Normalized contact, not unique; required at booking if applicable |
| role | STATE N | CUSTOMER / ADMIN / OPERATOR |
| status | STATE N | ACTIVE / DISABLED |
| created_at, updated_at | TS N | UTC |
| disabled_at | TS ? | Required if DISABLED; cleared on reactivation |

UQ `(email)`; IX `(role,status,created_at,id)`. CHECK role and state, status/disabled_at consistency. Admin initial provisioning CLI/seed via secure environment, not public register. Public registration always CUSTOMER and ACTIVE. No credential cache in Auth or token store unless PRD-06 later approves. Never use user FK from other schema. Profile edits do not update booking snapshots. No hard delete.

### 4.2 `account_operations`

Durable successful registration/provisioning idempotency; no persistence of login password or reusable digest of plaintext credential.

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, operation identifier |
| operation_type | CODE(32) N | REGISTER_CUSTOMER / PROVISION_OPERATOR (initial admin via controlled provisioning) |
| caller_scope | CODE(128) N | Auth caller + scope derived by server, no untrusted role |
| idempotency_key | CODE(128) N | Stable high-entropy key, contract PRD-05 |
| user_id | ID N | FK users.id |
| request_fingerprint | HASH N | Canonical non-secret fields only; password replay semantics below |
| created_at | TS N | Original commit |

UQ `(operation_type,caller_scope,idempotency_key)`. IX `(user_id)`. Registration replay must verify supplied password against stored Argon2id hash before returning success (never issue token solely on key); changed non-secret fields or mismatching password conflict. No durable password-derived unsalted fingerprint. User insert, operation evidence and audit committed together. Duplicate email with different key follows generic conflict policy PRD-05/06. Login reads user by normalized email, verifies hash and active status, returns minimal identity internally. `audit_events` uses §3.1 for provisioning, status and profile mutations. Total 3 domain tables.

## 5. `transport_db` — Transport Service :3003

### 5.1 ERD

```mermaid
erDiagram
  FLEETS ||--o{ FLEET_SEATS : defines
  FLEETS ||--o{ SCHEDULES : operates
  ROUTES ||--o{ SCHEDULES : serves
  SCHEDULES ||--o{ SCHEDULE_SEATS : inventory
  SCHEDULES ||--o{ RESERVATIONS : receives
  RESERVATIONS ||--|{ RESERVATION_ITEMS : records
  SCHEDULE_SEATS ||--o{ RESERVATION_ITEMS : history
  RESERVATIONS o|--o{ SCHEDULE_SEATS : current_owner
  RESERVATIONS o|--o{ SEAT_OPERATIONS : evidence
  SCHEDULES ||--o{ OPERATOR_ASSIGNMENTS : assigns
```

Only local relationships above except operator/booking IDs are external references; audit omitted from ERD for clarity. Reservation item is immutable history, not a permanent exclusive claim on a seat. Current ownership exists only on schedule_seats and active reservation state.

### 5.2 `fleets`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| fleet_code | CODE(32) N | UQ, uppercase normalized |
| name | TXT(100) N | Display name |
| vehicle_type | STATE N | BUS / TRAVEL |
| capacity | SMALLINT UNSIGNED N | CHECK > 0 |
| status | STATE N | ACTIVE / INACTIVE |
| created_at, updated_at | TS N | UTC |

IX `(status,vehicle_type,id)`. Capacity equals number of current layout rows; enforce under lock in service (CHECK cannot count other rows). No license plate or GPS data required.

### 5.3 `fleet_seats`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| fleet_id | ID N | FK fleets.id |
| seat_label | CODE(16) N | Normalized uppercase, unique per fleet |
| sort_order | SMALLINT UNSIGNED N | Positive |
| created_at, updated_at | TS N | UTC |

UQ `(fleet_id,seat_label)`, `(fleet_id,sort_order)`. Layout edits replace only master layout under fleet lock; deletion of unreferenced master layout entries allowed as part of atomic replacement, never deletes schedule inventory. Schedule_seats contains copied labels and order, no FK to mutable layout row.

### 5.4 `routes`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| route_code | CODE(32) N | UQ, uppercase |
| origin_city | TXT(100) N | Canonical admin label |
| destination_city | TXT(100) N | Canonical admin label |
| boarding_point | TXT(200) N | Fixed pickup point |
| dropping_point | TXT(200) N | Fixed destination point |
| status | STATE N | ACTIVE / INACTIVE |
| created_at, updated_at | TS N | UTC |

CHECK origin and destination differ under agreed normalization. IX `(origin_city,destination_city,status,id)`. Reverse direction is a different route. Multiple distinct terminal pairs between the same cities allowed; route_code is unique. No free-form customer destination, no segment booking.

### 5.5 `schedules`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| route_id, fleet_id | ID N | FK routes.id, fleets.id |
| departure_at, arrival_at | TS N | CHECK arrival > departure |
| unit_price | MONEY N | CHECK positive and safe range |
| currency | CODE(3) N | CHECK IDR |
| status | STATE N | DRAFT / PUBLISHED / CANCELLED / DEPARTED / COMPLETED |
| origin_city, destination_city | TXT(100) N | Snapshot, indexed for search |
| boarding_point, dropping_point | TXT(200) N | Snapshot |
| fleet_code | CODE(32) N | Snapshot |
| fleet_name | TXT(100) N | Snapshot |
| vehicle_type | STATE N | BUS / TRAVEL snapshot |
| capacity | SMALLINT UNSIGNED N | Snapshot > 0 |
| published_at, cancelled_at | TS ? | Lifecycle evidence |
| created_at, updated_at | TS N | UTC |

IX `(origin_city,destination_city,status,departure_at,id)` for exact normalized search; `(fleet_id,departure_at,arrival_at,status)` for overlap; `(route_id,departure_at,id)`; `(status,departure_at,id)`; `(status,arrival_at,id)` for lifecycle scans. Enforce no overlapping non-CANCELLED schedules for same fleet via fleet row lock; ordinary index is not an interval exclusion constraint. PUBLISHED critical data immutable. Only DRAFT may rebuild inventory under guards. Verify snapshot and actual seat count before publish. Time eligibility is checked even if lifecycle scheduler lags.

### 5.6 `reservations`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, reservation ID supplied by Booking, stable |
| booking_id | ID N | External; UQ (one reservation per booking MVP) |
| schedule_id | ID N | FK schedules.id |
| status | STATE N | HELD / RELEASED / SOLD (technical aggregate mirror) |
| seat_count | SMALLINT UNSIGNED N | > 0, configurable max enforced in app |
| held_at, expires_at | TS N | Original authoritative hold time/deadline, expires > held |
| finalized_at, released_at | TS ? | Exactly matching terminal state |
| unit_price, total_amount | MONEY N | Positive; checked total = unit_price * seat_count |
| currency | CODE(3) N | IDR |
| trip_snapshot | JSON N | Versioned authoritative trip/price snapshot |
| created_at, updated_at | TS N | UTC |

UQ `(booking_id)`, `(id,schedule_id)`, `(id,schedule_id,booking_id)` (composite FK targets). IX `(schedule_id,status,id)`, `(status,expires_at,id)` for reconciliation/orphan inspection. CHECK state timestamps, total bound and arithmetic (use DECIMAL cast if needed to avoid overflow). Reservation state HELD includes expired awaiting safe release. Terminal records retained. Deadline never extended by retry. No reservation row for definitively rejected hold; rejection evidence in seat_operations.

### 5.7 `schedule_seats`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| schedule_id | ID N | FK schedules.id |
| seat_label | CODE(16) N | Copied layout label |
| sort_order | SMALLINT UNSIGNED N | Positive copied order |
| status | STATE N | AVAILABLE / HELD / SOLD |
| reservation_id, booking_id | ID ? | Both null iff AVAILABLE; both set for HELD/SOLD |
| expires_at | TS ? | Original deadline for HELD/SOLD, null AVAILABLE |
| sold_at | TS ? | Non-null iff SOLD |
| created_at, updated_at | TS N | UTC |

UQ `(schedule_id,seat_label)`, `(schedule_id,sort_order)`, `(id,schedule_id)`. Composite FK `(reservation_id,schedule_id,booking_id)` -> reservations `(id,schedule_id,booking_id)`, ensures local owner pairing when not null. IX `(schedule_id,status,sort_order)`, `(reservation_id,schedule_id,booking_id)` (FK support), `(booking_id,status)`. CHECK mutually consistent state/owner/deadline/sold_at; no owner for AVAILABLE, no sold_at for HELD. Cross-row match of deadline and reservation item set enforced in transaction. SOLD never released. Public seat projection excludes ownership and deadline.

### 5.8 `reservation_items`

| Column | Type | Constraints / meaning |
|---|---|---|
| reservation_id | ID N | Composite PK part |
| schedule_seat_id | ID N | Composite PK part |
| schedule_id | ID N | Match both local parents |
| seat_label | CODE(16) N | Snapshot |
| created_at | TS N | Original hold |

PK `(reservation_id,schedule_seat_id)`; FK `(reservation_id,schedule_id)` -> reservations `(id,schedule_id)`; FK `(schedule_seat_id,schedule_id)` -> schedule_seats `(id,schedule_id)`. IX `(schedule_seat_id,schedule_id)` and `(reservation_id,schedule_id)` as required. No global UQ on seat alone: after release, same seat may be reserved again while history remains. Item set immutable, count matches reservation.seat_count.

### 5.9 `seat_operations`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK stable operation ID from Booking |
| operation_type | CODE(16) N | HOLD / FINALIZE / RELEASE |
| booking_id, schedule_id | ID N | Request references; no FK on schedule_id so rejected nonexistent schedules can be recorded |
| requested_reservation_id | ID N | Stable reference even if hold rejected |
| reservation_id | ID ? | FK reservations.id for known reservation |
| request_fingerprint | HASH N | Versioned canonical input; caller bound |
| outcome | CODE(32) N | APPLIED / REJECTED (definitive only) |
| result_code | CODE(64) N | Stable domain result |
| result_evidence | JSON N | Original immutable result: deadline, ownership, finalize/release timestamp, close evidence reference where relevant |
| created_at | TS N | Committed outcome |

IX `(booking_id,operation_type,created_at,id)`, `(requested_reservation_id,operation_type)`, `(reservation_id)`. Caller Booking only; same ID + fingerprint returns original result; conflict if payload changed. Different hold ID for same booking cannot create a new reservation due UQ booking_id. Persist successful mutation + evidence in same local transaction; deterministic rejection recorded after guard check without partial mutation (savepoint if needed). Transient SQL/HTTP errors are not permanent rejection. Replay original result is historical, not statement that seat still held; read current evidence separately for eligibility. No stale replay mutates newly allocated seat.

### 5.10 `operator_assignments`

| Column | Type | Constraints / meaning |
|---|---|---|
| schedule_id | ID N | FK schedules.id, composite PK part |
| operator_id | ID N | External User reference, composite PK part |
| assigned_by | ID N | External admin ID |
| assigned_at | TS N | UTC |
| revoked_at | TS ? | Active when null |
| updated_at | TS N | UTC |

PK `(schedule_id,operator_id)`, IX `(operator_id,revoked_at,schedule_id)`. Assignment/reassignment validates active OPERATOR via User before mutation; revocation audited. Reassign same pair updates current row, historical actions retained in `audit_events`. Check-in authorization checks current assignment close to action. Audit via §3.1 captures master, schedule, assignment changes and recovery investigation actions. Total 10 tables.

## 6. `booking_db` — Booking Service :3004

```mermaid
erDiagram
  BOOKINGS ||--o{ BOOKING_ITEMS : contains
  BOOKINGS ||--o{ BOOKING_OPERATIONS : coordinates
  BOOKINGS ||--o{ BOOKING_EVENTS : history
  BOOKINGS o|--o{ PAYMENT_INBOX : receives
  BOOKINGS ||--o{ RECOVERY_JOBS : schedules
```

`payment_inbox` may store unmatched delivery with no local FK when necessary; booking_id is external claimed reference until matched. Booking is orchestration owner; no SQL query to Transport/Payment/Ticket.

### 6.1 `bookings`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, generated before hold |
| customer_id, schedule_id | ID N | External User/Transport references |
| reservation_id | ID N | UQ, generated before hold |
| idempotency_key | CODE(128) N | Scoped to customer create |
| request_fingerprint | HASH N | Canonical input including normalized passenger/seat pairs |
| status | STATE N | CREATING / PENDING_PAYMENT / CONFIRMING / CLOSING / CONFIRMED / EXPIRED / CANCELLED / FAILED / PAYMENT_EXCEPTION |
| issuance_status | STATE N | NOT_REQUESTED / PENDING / ISSUED / RETRY_REQUIRED |
| seat_count | SMALLINT UNSIGNED N | Positive; configured max validated |
| contact_name | TXT(120) N | Immutable contact snapshot |
| contact_email | VARCHAR(254) N | Validated snapshot |
| contact_phone | CODE(32) N | Validated snapshot |
| unit_price, total_amount | MONEY ? | Null before authoritative hold; thereafter positive and exact |
| currency | CODE(3) N | IDR |
| trip_snapshot | JSON ? | Versioned immutable route/fleet/seat price/time snapshot from Transport |
| held_at, expires_at, departure_at | TS ? | Transport-authoritative facts |
| payment_id | ID ? | External Payment reference; UQ when present |
| verified_paid_at | TS ? | Trusted Payment evidence; null if unknown |
| close_reason | STATE ? | EXPIRY / CUSTOMER_CANCEL / PAYMENT_FAILED / CREATE_FAILURE |
| exception_reason | CODE(64) ? | Stable PRD-02 reason |
| payment_case_id | ID ? | External case reference (primary if present) |
| confirmed_at, finalized_at, closed_at | TS ? | Evidence timestamps, finalized_at is Transport fact |
| state_version | BIGINT UNSIGNED N | Default 0, increment on domain mutations |
| created_at, updated_at | TS N | UTC |

UQ `(customer_id,idempotency_key)`, `(reservation_id)`, `(payment_id)`; IX `(customer_id,created_at,id)`, `(status,expires_at,id)`, `(schedule_id,status,id)`, `(status,updated_at,id)`, `(created_at,id)`, `(confirmed_at,id)`, `(issuance_status,updated_at,id)`. CHECK allowed states, price pair both null or valid and total = unit_price × seat_count; snapshot/deadline required in PENDING_PAYMENT/CONFIRMING/CONFIRMED; CONFIRMED requires payment ID, verified_paid_at, finalized_at, confirmed_at; `verified_paid_at <= expires_at`, `finalized_at < departure_at` when confirmed; issuance status not NOT_REQUESTED only when CONFIRMED. Early close/failed/exception may lack hold snapshot. Do not force non-null paid_at for PAYMENT_EXCEPTION. close_reason required in CLOSING. Domain transition table remains PRD-02; enforce transition and evidence in service, not only CHECK. `closed_at` records original terminal close; later correction retains history via booking_events.

### 6.2 `booking_items`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, stable booking item ID used by Ticket |
| booking_id | ID N | FK bookings.id |
| schedule_seat_id | ID N | External Transport seat ID |
| seat_label | CODE(16) N | Requested label, verified against hold snapshot before confirmation |
| passenger_name | TXT(120) N | One passenger per seat |
| created_at, updated_at | TS N | UTC |

UQ `(booking_id,schedule_seat_id)`, `(booking_id,seat_label)`. No UQ across all bookings on external seat ID; only Transport owns inventory. Intent rows created atomically before hold request. Hold response must match exactly the item set, labels and count; do not alter passenger/seat pairing after accepted intent. If mismatch, close/reconcile safely. Item count must match bookings.seat_count; enforce in transaction.

### 6.3 `booking_operations`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, generated before outbound command |
| booking_id | ID N | FK bookings.id |
| operation_type | CODE(32) N | HOLD / PAYMENT_CLOSE / FINALIZE / RELEASE / ISSUE_TICKETS |
| request_fingerprint | HASH N | Canonical immutable command |
| request_payload | JSON N | Minimal versioned command references; passenger payload reconstructed from items when possible |
| status | CODE(16) N | PLANNED / DISPATCHED / APPLIED / REJECTED / UNCERTAIN |
| result_code | CODE(64) ? | Definitive result or classified error |
| result_evidence | JSON ? | Immutable final evidence, or latest non-final observation; audit transition separately |
| dispatched_at, completed_at | TS ? | UTC |
| created_at, updated_at | TS N | UTC |

UQ `(booking_id,operation_type)` for one semantic effect of each type in MVP; close request has stable original reason; polling/technical retry uses same operation ID and unchanged payload, query latest provider facts separately. IX `(status,updated_at,id)`. No APPLIED/REJECTED without definitive evidence. DISPATCHED marks may-have-sent; do not infer remote success. FINALIZE and RELEASE decision guarded under booking lock; ambiguous finalize blocks controlled exception release until resolved; mutually exclusive scheduling unless definitive rejected finalize and permitted release. No new finalize after departure. Operation record retained after terminal booking. `booking_operations` is orchestration intent/evidence; `recovery_jobs` is execution scheduling, not duplicate authority.

### 6.4 `booking_events`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| booking_id | ID N | FK bookings.id |
| event_type | CODE(64) N | e.g. CREATED, STATE_CHANGED, ISSUANCE_CHANGED, PAYMENT_EXCEPTION |
| from_status, to_status | CODE(32) ? | State transition if applicable |
| state_version | BIGINT UNSIGNED N | Local booking version |
| operation_id | ID ? | Local operation reference, FK booking_operations.id where applicable |
| actor_user_id | ID ? | External actor |
| actor_service | CODE(64) N | Authenticated caller |
| request_id | CODE(128) N | Correlation |
| details | JSON ? | Minimal reason/evidence references |
| created_at | TS N | Append-only |

IX `(booking_id,created_at,id)`, `(booking_id,state_version,id)`, `(operation_id)`. Booking state/issuance change, event and required new work atomically committed. No secret, raw webhook or token in details.

### 6.5 `payment_inbox`

| Column | Type | Constraints / meaning |
|---|---|---|
| event_id | ID N | PK, stable Payment delivery ID |
| claimed_booking_id | ID N | External delivery claim |
| booking_id | ID ? | Local FK bookings.id after match |
| payment_id | ID N | External Payment reference |
| fingerprint | HASH N | Verified canonical event identity |
| outcome | CODE(24) N | APPLIED / IGNORED_STALE / NEEDS_REVIEW |
| result_code | CODE(64) N | Reason |
| received_at | TS N | First committed processing |
| evidence | JSON N | Minimal verified fact/reference, not raw provider payload |

IX `(claimed_booking_id,received_at,event_id)`, `(booking_id)`, `(payment_id,received_at,event_id)`. Same event ID/fingerprint replay returns recorded outcome; different fingerprint is security conflict, never overwrite. Validate caller Payment, matching amount, booking and known payment reference before mutation; if mismatch, preserve review evidence and avoid confirmation. Stale event does not regress state. Receipt + local transition + required work atomic. Acknowledgment means durable receipt, not fulfillment. `recovery_jobs` uses shared physical pattern in §10. Total 6 tables.

## 7. `payment_db` — Payment Service :3005

```mermaid
erDiagram
  PAYMENT_FENCES ||--o| PAYMENT_ATTEMPTS : serializes
  PAYMENT_ATTEMPTS o|--o{ PROVIDER_OBSERVATIONS : records
  PAYMENT_FENCES ||--o{ PAYMENT_CASES : investigates
  PAYMENT_FENCES ||--o{ RECOVERY_JOBS : schedules
  PROVIDER_OBSERVATIONS o|--o{ PAYMENT_CASES : evidence
```

Payment owns provider facts; Booking owns fulfillment. Provider status mapping, expiry support, timestamp and signature semantics are not invented here; verify official Midtrans contract in PRD-05/06 and Phase 06. `payment_fences.booking_id` is an external reference and local PK. A fence is created even without a payment attempt. Never store card data, server key, or raw sensitive notification.

### 7.1 `payment_fences`

| Column | Type | Constraints / meaning |
|---|---|---|
| booking_id | ID N | PK, external booking reference |
| status | CODE(16) N | OPEN / CLOSED (technical fence, not payment status) |
| close_operation_id | ID ? | UQ, stable Booking command |
| close_fingerprint | HASH ? | Canonical command identity |
| close_reason | CODE(32) ? | PRD-02 reason |
| closed_at | TS ? | Fence installation time |
| close_outcome | CODE(32) ? | PENDING_RECONCILIATION / SAFE_TO_RELEASE / PAYMENT_SUCCESS |
| outcome_evidence | JSON ? | Latest trusted evidence/references, versioned |
| outcome_at | TS ? | Last reconciliation |
| created_at, updated_at | TS N | UTC |

IX `(status,close_outcome,updated_at,booking_id)`. CHECK OPEN means no close fields; CLOSED requires close identity, fingerprint, reason, time and outcome. CLOSED never returns OPEN in MVP. A later verified success may correct previous safe evidence; append provider observation/case and deliver update; never erase original close proof recorded by Booking. Return close status as latest facts, not cached final result if evidence has changed. Same close operation + different payload conflicts. Close retry is poll of the same command. Do not treat absence of attempt as safe without locking and closing this row first.

### 7.2 `payment_attempts`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, stable attempt identity |
| booking_id | ID N | UQ, FK payment_fences.booking_id |
| customer_id | ID N | External User ID |
| reservation_id | ID N | External reservation evidence |
| provider | CODE(24) N | MIDTRANS_SANDBOX |
| provider_order_id | CODE(64) N | UQ with provider; length to verify in PRD-05 |
| provider_transaction_id | CODE(128) ? | UQ with provider when available |
| amount | MONEY N | Positive, from Booking |
| currency | CODE(3) N | IDR |
| booking_expires_at | TS N | Original deadline from Booking |
| provider_expires_at | TS ? | Trusted provider checkout expiry if confirmed |
| status | STATE N | INITIATING / PENDING / UNKNOWN / SUCCESS / FAILED / EXPIRED / CANCELLED |
| dispatch_state | CODE(24) N | NOT_DISPATCHED / MAY_HAVE_SENT / RESOLVED (technical evidence, not payment status) |
| dispatch_operation_id | ID N | UQ, stable provider create identity |
| dispatch_claimed_at | TS ? | Time before first possible request |
| provider_status | CODE(64) ? | Last accepted provider-specific status |
| checkout_token_ciphertext | VARBINARY(4096) ? | Optional protected resumable token, encryption key external |
| checkout_url_ciphertext | VARBINARY(4096) ? | Optional protected resumable URL |
| paid_at | TS ? | Trusted provider paid time, null when unavailable |
| verified_at | TS ? | Time accepted verified facts |
| terminal_at | TS ? | Last accepted terminal transition |
| fact_version | BIGINT UNSIGNED N | Default 0; increment on new accepted fact |
| created_at, updated_at | TS N | UTC |

UQ `(booking_id)`, `(provider,provider_order_id)`, `(provider,provider_transaction_id)`, `(dispatch_operation_id)`; IX `(status,updated_at,id)`, `(status,paid_at,id)`, `(customer_id,created_at,id)`, `(dispatch_state,updated_at,id)`. CHECK provider/currency/status, amount bound, `provider_expires_at <= booking_expires_at` when known. SUCCESS requires verified_at, not paid_at (unknown trusted time becomes exception, not invented). NOT_DISPATCHED requires null claimed_at; MAY_HAVE_SENT/RESOLVED require claimed_at unless never dispatched and cancelled (keep NOT_DISPATCHED for that case). Terminal failure may be local CANCELLED only when no dispatch possible; otherwise provider evidence required. Checkout fields are optional only if chosen integration needs resumable checkout and can be safely recovered; decide encryption format/key management in PRD-06, do not log ciphertext or plaintext. No raw payment credential. Order ID persisted before network; no second order on retry. If chosen provider order format/size differs, record design adjustment before migration.

### 7.3 `provider_observations`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, stable ID usable as internal delivery event ID |
| payment_id | ID ? | FK payment_attempts.id when matched |
| provider_order_id | CODE(64) N | Claimed provider reference |
| observation_key | HASH N | UQ, versioned dedupe key for accepted verified fact or sanitized review record |
| source | CODE(24) N | CREATE_RESPONSE / WEBHOOK / STATUS_QUERY / LOCAL_CLOSE |
| verification_result | CODE(24) N | VERIFIED / MISMATCH / AMBIGUOUS / LOCAL_NOT_SENT |
| provider_status | CODE(64) ? | Allowlisted/sanitized |
| provider_transaction_id | CODE(128) ? | Provider reference |
| observed_amount | MONEY ? | Parsed amount if valid |
| observed_currency | CODE(3) ? | When available |
| observed_paid_at | TS ? | Trusted field only if verified |
| accepted_fact_version | BIGINT UNSIGNED ? | Present only when fact accepted for matched attempt |
| result_code | CODE(64) N | Applied/stale/mismatch reason |
| evidence | JSON N | Minimal normalized status/verification evidence, schema version |
| observed_at | TS N | Reception/verification time |

IX `(payment_id,observed_at,id)`, `(provider_order_id,observed_at,id)`; UQ `(payment_id,accepted_fact_version)` (null means no accepted version). Never persist raw untrusted webhook as financial truth; invalid signatures rejected before mutation; security logs restricted and redacted. A trusted status lookup can generate a new fact/version even if a stale notification previously observed. Dedupe algorithm is based on verified provider identity and normalized fact, not merely raw HTTP body or arrival time; source-specific observations can be retained when distinct, but accepting identical fact twice must not increment version/deliver duplicate effect. If provider supplies a stable event ID, PRD-05 defines how it participates. Observation + accepted attempt change + case (if necessary) + delivery job in one local transaction. SUCCESS never regresses from stale PENDING. Verified terminal contradiction stored as new observation and audited correction, with delivery to Booking.

### 7.4 `payment_cases`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| booking_id | ID N | FK payment_fences.booking_id, external reference |
| payment_id | ID ? | FK payment_attempts.id |
| observation_id | ID ? | FK provider_observations.id |
| case_key | HASH N | UQ logical incident identity |
| reason | CODE(64) N | PRD-02 reason, e.g. LATE_PAYMENT / POST_CONFIRMATION_ANOMALY |
| status | CODE(24) N | OPEN / NEEDS_REVIEW / RESOLVED (technical investigation, not refund) |
| amount | MONEY ? | Verified amount if known |
| evidence | JSON N | Minimal incident facts/references |
| detected_at | TS N | First detection |
| resolved_at | TS ? | Only audited reconciliation outcome, no implied refund |
| resolution_evidence | JSON ? | Required when RESOLVED |
| created_at, updated_at | TS N | UTC |

IX `(booking_id,detected_at,id)`, `(status,detected_at,id)`, `(payment_id)`, `(observation_id)`. Validate payment and observation belong to the same booking under transaction if present. Admin reads cases only. No admin endpoint marks paid/refunded; controlled internal recovery can resolve a technical incident on verified evidence, otherwise remain open. For unmatched provider order without trustworthy booking reference retain sanitized observation with null payment_id, investigate without fabricating booking/fence. Booking-detected fulfillment exception should create/associate case via authenticated Payment reconciliation path (exact operation contract PRD-05); do not grant Booking SQL access. Case status RESOLVED is not financial settlement.

### 7.5 `recovery_jobs`

Use §10 shared pattern. Payment resource root = payment_fences.booking_id, allowing recovery even before attempt. Job types `CREATE_CHECKOUT`, `RECONCILE_ATTEMPT`, `RECONCILE_CLOSE`, `DELIVER_PAYMENT_FACT`, `INVESTIGATE_CASE`; distinct dedupe identity for each fact version, retry technical send with same event ID. Total 5 tables.

## 8. `ticket_db` — Ticket Service :3006

```mermaid
erDiagram
  ISSUANCE_OPERATIONS ||--|{ TICKETS : produces
  TICKETS ||--o| CHECKINS : used_once
```

Ticket reads confirmed Booking evidence via REST before issue. No SQL FK to Booking or Transport. Ticket Validation does not access DB directly. Issue all items in one transaction and return original evidence on replay.

### 8.1 `issuance_operations`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, stable Booking issue operation ID |
| booking_id | ID N | External, UQ one batch per booking |
| fingerprint | HASH N | Canonical confirmed snapshot and item IDs |
| expected_count | SMALLINT UNSIGNED N | Positive |
| confirmation_evidence | JSON N | Minimal confirmed and finalization facts |
| issued_at | TS N | Original successful commit |
| created_at | TS N | UTC |

UQ `(booking_id)`, `(id,booking_id)`. Store only successful issue receipt; transient failures retry same ID. Caller Booking only; check same operation/fingerprint before replay; different operation for same booking returns conflict or existing evidence after exact identity validation (contract PRD-05). No partial batch. All tickets and receipt commit together; original batch is queried by operation ID on timeout. Count must match verified booking item set. Historical replay returns same tickets (current usage status may be a separate projection).

### 8.2 `tickets`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| issuance_operation_id | ID N | Local composite FK with booking_id |
| booking_id, booking_item_id | ID N | External Booking references; item UQ |
| customer_id, schedule_id, schedule_seat_id | ID N | External references |
| ticket_number | CODE(40) N | UQ, generated opaque or display-safe random number |
| qr_identifier | BINARY(32) N | UQ, cryptographically random 256 bits; API base64url canonical representation |
| passenger_name | TXT(120) N | Immutable snapshot |
| seat_label | CODE(16) N | Snapshot |
| origin_city, destination_city | TXT(100) N | Snapshot |
| boarding_point, dropping_point | TXT(200) N | Snapshot |
| departure_at, arrival_at | TS N | Snapshot |
| status | STATE N | ISSUED / USED |
| issued_at | TS N | Original issue timestamp |
| used_at | TS ? | Non-null iff USED |
| created_at, updated_at | TS N | UTC |

FK `(issuance_operation_id,booking_id)` -> issuance_operations `(id,booking_id)`; UQ `(booking_item_id)`, `(booking_id,schedule_seat_id)`, `(ticket_number)`, `(qr_identifier)`; IX `(customer_id,issued_at,id)`, `(booking_id,id)`, `(schedule_id,status,seat_label)`, `(issued_at,id)`, `(used_at,id)`. CHECK arrival > departure, status/used_at consistency. Optional composite UQ `(id,schedule_id)` used by checkins. QR value stored in Ticket only, not JWT or bearer authorization; no logging, no unauthenticated lookup; exposed only to owner and necessary scanner flow. This simple MVP choice permits re-rendering same QR without storing encryption keys; at-rest encryption/backups and alternative encrypted QR+hash lookup to review PRD-06. If stricter protection chosen, change schema deliberately before migration. Random collision => regenerate within bounded retry, never duplicate ticket. Ticket data not updated when master changes. No automatic expiry status, no reactivation of USED.

### 8.3 `checkins`

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK, stable check-in operation ID |
| ticket_id, schedule_id | ID N | Composite local FK to tickets `(id,schedule_id)` |
| operator_id | ID N | External active assigned operator |
| fingerprint | HASH N | Canonical operation identity, operator/ticket/schedule bound |
| checked_in_at | TS N | Same timestamp as tickets.used_at |
| request_id | CODE(128) N | Correlation ID |
| authorization_evidence | JSON N | Minimal assignment/auth check reference and checked time, no token |
| created_at | TS N | UTC |

UQ `(ticket_id)` enforces max one check-in; IX `(schedule_id,checked_in_at,id)`, `(operator_id,checked_in_at,id)`, `(ticket_id,schedule_id)`. Only successful mutations stored here. Replay same ID/fingerprint by authorized caller yields original evidence, not a new check-in or extension of eligibility; recheck access to historical response. New command against USED rejects, even if QR correct. Atomic update+insert, no success if insert fails. Operator validate read-only; check-in rechecks assignment and time. Ticket status remains ISSUED when unused after departure, eligibility closed computed from time/jadwal. Total 3 tables.

## 9. Cross-service references and snapshot contracts

| Schema | Domain/support tables | Migration metadata | Total |
|---|---:|---:|---:|
| user_db | 3 | 1 | 4 |
| transport_db | 10 | 1 | 11 |
| booking_db | 6 | 1 | 7 |
| payment_db | 5 | 1 | 6 |
| ticket_db | 3 | 1 | 4 |
| **Total** | **27** | **5** | **32** |

Counts include audit and recovery tables, not additional microservices. No database tables for stateless or aggregation services.

| External reference | Writer / authority | Consumer | Validation |
|---|---|---|---|
| customer_id, operator_id, admin_id | User | All relevant persistence services | Internal identity, role/status, ownership; no foreign DB FK |
| schedule_id, schedule_seat_id, reservation_id | Transport (reservation ID allocated by Booking) | Booking; Ticket snapshot | Read authoritative schedule/hold, operation evidence; seat identity scoped by schedule |
| booking_id, booking_item_id | Booking | Transport, Payment, Ticket | Eligibility / confirmed snapshot; stable operation IDs |
| payment_id, provider_order_id | Payment | Booking | Verified facts, exact booking/amount/reservation association |
| payment_case_id | Payment | Booking/Aggregation | Read case reference, no silent financial mutation |
| ticket ID | Ticket | Ticket Validation/Aggregation | Authorized REST projection; no stored ticket copy as authority |

Minimum versioned trip snapshot (`schema_version: 1`) contains `schedule_id`, `route_id`, `fleet_id`, origin/destination and fixed points, departure/arrival UTC, fleet code/name/type, unit_price, currency, reservation_id, held_at, expires_at and ordered seat ID/label set. Booking compares snapshot with requested IDs and persists exact authoritative total; Ticket stores immutable projection of passenger/seat and trip. No PII in Transport hold snapshot. Snapshot is historic; live eligibility read from owner. No raw response blob with headers/secrets. If snapshot changes schema, readers handle version explicitly; do not reinterpret historical data.

Operation fingerprint canonicalization: normalize UUID/case/time, stable sort keys and seat/passenger pairs by seat ID, version + operation + authenticated scope, include all semantic input (including expected fare if used). Hash only non-secret data. Store operation key and result together; same key+different semantic payload => conflict. Use constant-time comparison where appropriate; fingerprint is not authorization. Never derive passwords/QR secrets into publicly exposed fingerprints. Dedupe retention for MVP = keep all operation, inbox, observation, check-in and work evidence; no TTL deletion. Future archival must preserve uniqueness/replay safety for retained resources.

## 10. Durable recovery job schema (Booking and Payment)

Two physically separate tables `booking_db.recovery_jobs`, `payment_db.recovery_jobs` with identical infrastructure columns but owner-specific FK and allowed types. No shared job database or broker. Booking root `resource_id` FK bookings.id; Payment root `resource_id` FK payment_fences.booking_id. `operation_id` is semantic identifier; Booking may link to booking_operations when applicable; Payment may link to provider observation/dispatch/close identity, so no polymorphic FK. Handler verifies relation locally. Jobs are not business state.

| Column | Type | Constraints / meaning |
|---|---|---|
| id | ID N | PK |
| job_type | CODE(32) N | Owner-specific allowlist |
| resource_id | ID N | FK owner root as above |
| operation_id | ID N | Stable semantic command/event identity |
| dedupe_key | HASH N | UQ, type + stable effect identity |
| payload | JSON N | Minimal versioned references, no raw secrets |
| status | STATE N | READY / RUNNING / RETRY / DONE / NEEDS_REVIEW |
| attempt_count | INT UNSIGNED N | Default 0; increment on claim |
| next_run_at | TS N | Earliest eligible scan |
| lease_owner | CODE(128) ? | Unique process/worker identity |
| lease_token | ID ? | Fresh token on each claim |
| lease_until | TS ? | Lease expiry UTC |
| last_error_code | CODE(64) ? | Sanitized classification |
| completion_evidence | JSON ? | Result / investigation evidence |
| completed_at | TS ? | When DONE |
| created_at, updated_at | TS N | UTC |

IX `(status,next_run_at,id)`, `(status,lease_until,id)`, `(resource_id,job_type,status,id)`, `(operation_id)`. CHECK RUNNING iff all lease fields set; clear lease on DONE/RETRY/NEEDS_REVIEW; DONE requires completed_at and completion evidence. Claim due READY/RETRY or expired RUNNING under short transaction. Select one due row or small batch with `FOR UPDATE SKIP LOCKED` only after version test; fallback single worker + locking/conditional update with same semantics. Reclaim increments count and changes token. Use no remote call inside lock. Final commit `WHERE id=? AND status='RUNNING' AND lease_token=? AND lease_until>UTC_TIMESTAMP(6)`; if zero rows, stale worker may not mutate local domain or mark job done. Handler that also changes domain locks root first then job and checks token; all writers follow this order, claim transaction locks job only and releases before root work. Renew lease conditionally within handler budget; external effect can still happen after lease expiration, hence idempotent command/query before retry. Do not hold transaction while waiting for network. Recovery retries technical ambiguity with bounded exponential backoff + jitter; after limit persist NEEDS_REVIEW, no deletion or unsafe release. Audited replay resets technical eligibility without changing operation ID or business state.

Booking job types: `HOLD_SEATS`, `CLOSE_BOOKING`, `FINALIZE_SEATS`, `RELEASE_SEATS`, `ISSUE_TICKETS`, `RECONCILE_BOOKING` (expiry scan transitions booking under lock then creates close job). Payment job types in §7.5. Persist new jobs in the same transaction as corresponding domain mutation or accepted fact. Unique dedupe key prevents duplicate logical effect; if existing job DONE, do not reset on duplicate event. Reconciliation may need repeated polling using same job and RETRY, or distinct fact-version job, not overwriting prior completed evidence. Defaults from PRD-02/03 are proposed, not hardcoded. Transport/Ticket retain durable receipts; no extra queue tables there, orphan scanner reports and coordinates via Booking. Recovery never decides provider safety solely from lease/timeout.

```mermaid
stateDiagram-v2
  [*] --> READY
  READY --> RUNNING: claim
  RETRY --> RUNNING: claim
  RUNNING --> RUNNING: expired lease takeover
  RUNNING --> DONE: verified effect
  RUNNING --> RETRY: technical ambiguity
  RUNNING --> NEEDS_REVIEW: bounded attempts
  NEEDS_REVIEW --> RETRY: audited replay
```

## 11. Transaction specification and lock order

### 11.1 General transaction protocol

Use one `mysql2/promise` connection per local transaction, `beginTransaction`, `commit`/`rollback`, `release` in finally. Proposed READ COMMITTED, explicit locks on stable rows, deterministic ordering. No HTTP call in a transaction. Fetch remote evidence before transaction, recheck local state and freshness under lock. Time guard from DB UTC after locks, not request arrival. Capture a single authoritative time for a transition just before mutation; commit promptly. If strict before-departure guarantee cannot be established for uncertain commit, reconcile conservatively. On deadlock/lock timeout roll back whole transaction, bounded retry same command identity. Unknown commit result: query durable operation/unique key on fresh connection, not speculative second operation. Never retry non-idempotent mutation blindly.

| Owner | Global local lock order | Reason |
|---|---|---|
| User | account/unique normalized email operation, then account operation/audit | Unique constraint settles duplicate register; no network inside |
| Transport | fleet IDs sorted → route IDs sorted → schedule IDs sorted → reservation → schedule_seats sorted by ID → operation/audit | Master/schedule mutations serialize overlap; hold/release/finalize use schedule then reservation then seats, no later fleet/route lock |
| Booking | booking row → operation/inbox/event → job rows sorted | Serialize state and dispatch decisions, dedupe events |
| Payment | fence row → attempt → observation/case → job rows sorted | Serialize close/init/dispatch/provider fact |
| Ticket | issuance unique key or ticket row → check-in receipt | All tickets atomic; check-in locks target ticket only |

Creation of root row may race; use PK/UQ collision handling with rollback/re-read rather than assuming SELECT of absent row locks future insert. All updates verify affected row count or durable prior result. When a unique operation replay is detected, validate fingerprint/caller and return before any mutation. If operation may be raced by commands on different schedules/roots, PK collision rolls back whole transaction, then query existing record and compare identity. Do not use `INSERT IGNORE` to hide unrelated errors or `REPLACE` (deletes/recreates rows).

### 11.2 Schedule creation, publishing and overlap guard

1. Lock fleet row and route row in defined order; verify active, layout count matches capacity. Editing a draft that changes fleet/route locks old and new IDs sorted; re-read schedule under lock, retry if references changed.
2. Query non-CANCELLED schedules for fleet using `departure_at < :new_arrival AND arrival_at > :new_departure` (exclude current ID on update); all scheduling writers lock same fleet before overlap check. Reject overlap; exact adjacent times allowed.
3. Insert/update DRAFT schedule snapshot, create schedule_seats from layout (same transaction). Never rebuild if existing reservation/operation shows actual hold history; draft has no published inventory claim.
4. Publish locks same fleet/route/schedule, rechecks active masters, snapshot/inventory completeness, overlap and cutoff; update state + audit. Critical snapshot remains immutable after publish. Master edit does not rewrite historic snapshot.
5. Cancel locks fleet then schedule; require permitted lifecycle, no HELD/SOLD and no unresolved payment obligations (coordinate evidence outside lock if necessary). Hold cannot race past schedule lock. Do not cancel published schedule with fulfillment liability or uncertain close. Lifecycle clock transitions and new hold guard use current time independently of scanner.

Illustrative parameterized query (not standalone migration):

```sql
SELECT id FROM fleets WHERE id = ? FOR UPDATE;
SELECT id FROM schedules
WHERE fleet_id = ? AND status <> 'CANCELLED'
  AND departure_at < ? AND arrival_at > ?
LIMIT 1;
```

### 11.3 Seat hold — all or nothing

```mermaid
flowchart TD
  A[Booking durable CREATING and HOLD operation] --> B[Transport lock schedule]
  B --> C{Replay operation?}
  C -->|Yes| D[Return original receipt]
  C -->|No| E[Check eligibility and cutoff]
  E --> F[Lock requested seats in ID order]
  F --> G{All available and same schedule?}
  G -->|No| H[Persist definitive rejection without hold]
  G -->|Yes| I[Create reservation and items]
  I --> J[Update all seats HELD with owner]
  J --> K[Store operation receipt and commit]
  K --> L[Booking commits snapshot and PENDING_PAYMENT]
```

Booking first commits bookings + booking_items + HOLD operation + job, then sends stable reservation/operation IDs. Transport locks schedule (checks eligibility), checks operation and existing reservation for booking, locks seats in sorted ID order (small set, use one indexed PK lookup per sorted seat if necessary to guarantee order), verifies all AVAILABLE and same schedule. Calculate hold time using DB UTC, `expires_at = held_at + configured TTL`; reject if deadline exceeds departure or other guard. `held_at` represents authoritative transaction time selected immediately before write and durable only after commit; no deadline extension after commit/retry. Fare from schedule, checked safe integer multiplication, expected price mismatch rejects. Insert reservation and items; conditional update all seats with matching `status='AVAILABLE'`, verify exact N affected rows; receipt + mutation same transaction. All errors roll back, no partial seats. For definitive business rejection, commit rejection receipt without mutation (or rollback to savepoint while preserving root lock). Transient failure no permanent rejection.

```sql
-- Representative guarded update per locked seat; execute for each in one transaction
UPDATE schedule_seats
SET status='HELD', reservation_id=?, booking_id=?, expires_at=?, updated_at=UTC_TIMESTAMP(6)
WHERE id=? AND schedule_id=? AND status='AVAILABLE';
```

Booking records authoritative snapshot/total/deadline and PENDING_PAYMENT atomically after receiving successful hold. If response lost, query same operation receipt; if Booking cannot proceed, transition CLOSING and follow safe compensation, never delete intent. Current availability query counts only AVAILABLE; expired HELD still unavailable.

### 11.4 Finalize and release

Transport receives only Booking-authorized operation. Validate trusted payment or safe close/controlled exception evidence per PRD-02/05 outside DB transaction if needed. Lock schedule → reservation → entire item seat set sorted. Compare booking ID, reservation ID, schedule ID, item count, seat owner and state. Finalize needs valid timely payment and before-departure guard; update all HELD→SOLD, set finalized/sold timestamps, reservation SOLD and durable receipt in one commit. Historical finalize replay returns original committed evidence after departure; no new finalize after departure. Release only if permitted by close/exception guard, all matching HELD, no in-flight finalize uncertainty at Booking; update all HELD→AVAILABLE, clear owner/deadline/sold fields, reservation RELEASED and receipt atomically. SOLD never released. Old release/finalize command that already succeeded returns original receipt without touching new ownership. Rejected stale command cannot mutate seats of another booking. If counts or local state inconsistent, rollback and raise investigation, not repair silently.

### 11.5 Payment init / fence / dispatch

```mermaid
flowchart TD
  A[Payment init: read Booking eligibility] --> B[Lock or create fence by booking ID]
  B --> C{Fence CLOSED?}
  C -->|Yes| D[Reject new checkout]
  C -->|No| E[Persist attempt order ID and work]
  E --> F[Worker locks fence and attempt]
  F --> G{Open and within deadline?}
  G -->|Yes| H[Commit MAY_HAVE_SENT claim]
  H --> I[Provider HTTPS outside transaction]
  G -->|No| J[Do not send; reconcile]
  K[Booking close] --> L[Lock same fence and attempt]
  L --> M[Commit CLOSED fence]
  M --> N{Any payable or uncertain request?}
  N -->|Yes| O[Reconcile provider; keep seats]
  N -->|No, verified safe| P[SAFE_TO_RELEASE]
```

Creation obtains Booking eligibility snapshot (owner, hold, amount, deadline). In local transaction create or lock fence, reject CLOSED, check time and attempt uniqueness, store stable order ID, attempt INITIATING/NOT_DISPATCHED and CREATE_CHECKOUT job. Worker claims job, then locks fence and attempt; check still OPEN and before deadline, persist MAY_HAVE_SENT and dispatch claim before possible network. Close shares lock and installs CLOSED fence even when no attempt exists. If no attempt or NOT_DISPATCHED and no claim can exist under closed fence, record safe outcome (local cancellation evidence where needed). If MAY_HAVE_SENT or payable/ambiguous provider state, record PENDING_RECONCILIATION, create recovery work, keep hold. No fresh create dispatch after fence; already claimed request is treated as potentially sent even if process crashed before sending. Reconcile provider using same order ID and trusted facts; absence of provider order alone is not proof if previously claimed request can still arrive. A resumed worker must not send if fence closed; a previously claimed request possibly in flight must be resolved or conservatively investigated. Lease timeout does not clear ambiguity. Use provider-supported idempotency/lookup only after verifying contract, do not invent guarantees.

Record verified observation, status/amount/order guards, fact version and delivery job atomically. Payment closure SAFE_TO_RELEASE requires proven nonpayable/nonambiguous, not just local EXPIRED. Payment SUCCESS fact remains even if booking cannot be fulfilled. On accepted late success after previous terminal failure, record correction, case and new delivery. Booking receiving result locks booking, dedupes event, validates matching evidence, and schedules appropriate transition/work. It cannot confirm solely from webhook receipt. It records close outcome with operation evidence, then sends safe release or enters CONFIRMING; finalization and issuance evidence required as PRD-02. No distributed transaction.

### 11.6 Ticket issuance / check-in

Issue: read Booking confirmed snapshot and finalization evidence outside SQL transaction. Validate all item IDs and count; begin transaction, insert issuance receipt (unique booking/operation), insert entire ticket set, commit. Collision on unique booking/operation -> rollback, read existing receipt, compare identity; if random ticket/QR collision regenerate boundedly. No duplicate or partial successful batch. Booking marks ISSUED only after entire batch evidence.

Check-in: resolve QR with authenticated operator context; read active identity and assigned schedule via REST, verify request matches ticket. Lock ticket row, check operation replay (historical receipt with authorization), current status, schedule/time and fresh authorization evidence. Use same DB UTC timestamp for update and receipt. Conditional ISSUED→USED and insert checkins in one transaction. If conflicting operation or duplicate ticket use, rollback and read safe outcome. New check-in after cutoff fails; validated read-only request cannot guarantee future eligibility.

```sql
UPDATE tickets SET status='USED', used_at=?, updated_at=?
WHERE id=? AND schedule_id=? AND status='ISSUED';
-- require affectedRows = 1, insert checkins with same timestamp; commit together
```

## 12. Query and index strategy

No reporting joins across schemas. Aggregation calls service-local paginated projections/metrics. Composite indexes above support local filters; verify EXPLAIN on representative dev/test data; do not over-index blindly. Use deterministic keyset pagination `(created_at,id)` or `(departure_at,id)` with opaque validated cursor; offset only if explicitly selected for small admin lists. Cap page size in PRD-05. UTC half-open ranges for metrics, no `DATE(column)` on indexed timestamp unless justified.

| Query | Owner and indexed path |
|---|---|
| Verify login | User: normalized unique email |
| List active operators | User: role,status,created_at,id |
| Search trip | Transport: origin,destination,status,departure_at,id (snapshot; status + cutoff time) |
| Seat map/availability | Transport: schedule_id,status,sort_order or schedule_id,sort_order unique |
| Check fleet overlap | Transport: fleet_id,departure_at,arrival_at,status; fleet lock |
| Active operator assignment | Transport: PK schedule_id,operator_id; revoked_at null |
| Orphan/expired holds | Transport: reservation status,expires_at,id; report, never release autonomously |
| Customer booking history | Booking: customer_id,created_at,id; filter owner before fan-out |
| Booking close/confirm scan | Booking: status,expires_at,id and status,updated_at,id |
| Payment lookup | Payment: booking_id unique, provider+order ID unique |
| Payment pending recovery | Payment: status,updated_at,id; fence status/outcome index |
| Gross verified payment | Payment: status,paid_at,id; sum as decimal/string safely, count unknown paid_at separately |
| Ticket lookup / manifest | Ticket: qr_identifier unique; schedule_id,status,seat_label; omit PII beyond authorized projection |
| Ticket issue/check-in totals | Ticket: issued_at,id and used_at,id |
| Due jobs / expired leases | Owner: status,next_run_at,id or status,lease_until,id |

Metrics definitions remain PRD-02 §12. Do not convert NULL provider timestamp to created_at for gross payment date. Separate current cases from period-created cases. Dashboard counts are independently timed, not global snapshot. If critical source unavailable, error/explicit partial per PRD-05; never treat missing as zero.

## 13. Database security, isolation and operational hygiene

- Runtime account per service, scoped to own schema only; no root, global grants, `FILE`, grant option, DDL, cross-schema access. Use table-specific privileges where practicable: append-only evidence SELECT/INSERT; state tables SELECT/INSERT/UPDATE; DELETE only for permitted master fleet layout replacement or approved migration role, not business history. Recovery needs UPDATE on jobs. No access to user password hashes from Auth SQL.
- Separate migration identity per schema, limited DDL/DML needed by migrations. Administrative provisioning identity creates databases/accounts and grants only after human approval; never expose its credentials to runtime. Test credentials/schema separate. Inspect `SHOW GRANTS` and negative cross-schema query.
- Use `.env.example` placeholders; actual credentials local secret file ignored by Git, never paste into logs. DB network bound to local/private interface, TLS if remote; connection pool limits configurable; session timezone and strict SQL mode validated. No external database access via client frontend.
- Parameterized statements for values, allowlist identifiers/sort fields, no SQL string interpolation of untrusted input. Reject unknown fields, enforce application validation + DB constraints. Error handling hides SQL, password hashes, QR and provider secrets.
- Data minimization: no NIK, KTP, raw cards, provider server key, raw JWT, password plaintext, or full webhook dumps in tables/logs. Account, passenger contact, QR and checkout data are restricted. PII access based on role and ownership; operator projection minimal. Backup access restricted/encrypted; retention/purge requires explicit policy preserving operation evidence.
- Backup each schema with authorized tool; coordinated quiesced backup preferable for demo consistency. Cross-schema restore not globally atomic: after partial restore disable mutating workflows until reconciliation across booking/reservation/payment/ticket evidence completed; never silently reissue or release based on absent data. Test restore only in isolated dev/test schema with approval.

Illustrative grants pattern (not executable as-is; no real credentials):

```sql
-- Provision account separately using approved secret injection; runtime grants by table
GRANT SELECT, INSERT, UPDATE ON booking_db.bookings TO 'booking_runtime'@'localhost';
GRANT SELECT, INSERT ON booking_db.booking_events TO 'booking_runtime'@'localhost';
-- Repeat explicit required table privileges for owner; do not grant on *.*
```

Connection user host pattern must match actual transport (TCP/localhost/container), verify rather than widening to `%` by default. Keep runtime grants in provisioning spec; migration creates schema first; do not auto-run grants from app startup.

## 14. Migration and seed strategy

### 14.1 Migration plan

Per owner path `apps/<service>/migrations/` and `seeds/`; migration IDs ordered and immutable after applied. Add one technical `schema_migrations` table in each of five schemas (`version VARCHAR(64) ascii PK`, `checksum BINARY(32) NOT NULL`, `applied_at DATETIME(6) NOT NULL`). This is metadata, not a business table. No shared migration ledger across domains. Use single migration runner per schema under controlled execution (advisory lock on dedicated connection if chosen and verified); verify checksum drift. MySQL DDL may implicitly commit: do not claim atomic multi-DDL rollback. Use small restartable migrations, inspect actual metadata after failure; record only completed migration; fail closed on partial mismatch. No `CREATE TABLE IF NOT EXISTS` to conceal drift. Phase 01 generates actual DDL and verifies constraints on installed engine/version.

| Owner | Proposed migration sequence |
|---|---|
| User | 001 users; 002 account_operations; 003 audit_events |
| Transport | 001 fleets/fleet_seats/routes; 002 schedules; 003 reservations; 004 schedule_seats; 005 reservation_items/seat_operations; 006 operator_assignments/audit_events |
| Booking | 001 bookings/booking_items; 002 booking_operations/booking_events; 003 payment_inbox; 004 recovery_jobs |
| Payment | 001 payment_fences/payment_attempts; 002 provider_observations/payment_cases; 003 recovery_jobs |
| Ticket | 001 issuance_operations/tickets; 002 checkins |

Execute local FK parents first; no cross-service migration order required by FK. Database creation and grants separate from migration runner. Before migration: `git status`, confirm environment/schema, inspect version, storage engine, SQL mode, timezone, existing tables/grants, compare migration ledger and backup need. On incompatible existing schema or nonempty data, stop and report plan; do not rename/drop tables automatically. Prefer forward-only additive changes and controlled data backfill; destructive rollback requires separate approval and backup. Test empty install and re-run no-op, partial failure handling and schema drift detection. Migration filenames and version pins finalized Phase 00/01; target MySQL 8.x is proposal, verify CHECK enforcement and locking features against actual installed engine (MariaDB is not silently interchangeable).

### 14.2 Seed plan

Seed dev/test only. Use deterministic UUID fixture namespace or fixed UUID v4 literals, stable natural keys, idempotent insert with conflict verification; do not overwrite user data or change existing test state silently. No production credential, no hardcoded reusable password. Initial admin password from local environment or interactive secure provisioning, Argon2id generated locally; seed customer/operator fixture credentials generated for test and never committed. Use APIs/domain logic for cross-service demo transactions to preserve invariants; don't directly insert fake paid/confirmed/sold/ticket rows. DB constraint tests may use isolated fixtures explicitly marked as such.

| Dataset | Sample fixture |
|---|---|
| User | 1 ADMIN, 2 CUSTOMER, 2 OPERATOR (one unassigned), disabled account for auth test |
| Transport fleet | BUS-001 30 seats; TRAVEL-001 8 seats; labels unique, layout count exact |
| Route | Surabaya→Jakarta, Jakarta→Surabaya, Yogyakarta→Bandung, fixed points; simulation only |
| Schedule | Future relative to test clock / seed base date, non-overlapping per fleet; draft/published/sold-out examples via domain API |
| Assignment | One operator assigned to selected schedule, other not assigned |
| Booking/Payment/Ticket | Empty at foundation; happy path and failure cases via API/test doubles or real sandbox in later phases |

Do not bake December 2026 dates into fixtures permanently; use configurable seed base time or frozen integration test clock. Production business guard still uses DB clock; tests may construct dates relative to DB time, not disable guard. Keep seeding independent from migration; no auto-seed on service boot. Document repeatability and explicit cleanup only on isolated test DB after approval.

## 15. Acceptance tests and traceability

| ID | Test / expected result |
|---|---|
| DB-T01 | Verify 5 business schemas and runtime users; stateless/aggregation no DB credentials |
| DB-T02 | Cross-schema SELECT/UPDATE rejected; owner access succeeds; runtime DDL rejected |
| DB-T03 | Empty migration succeeds; second run no-op; checksum mismatch fails clearly |
| DB-T04 | Enforced CHECK/FK/unique constraints on actual version; invalid role/state/negative money rejected |
| DB-T05 | Parallel duplicate normalized emails produce one account; no plaintext credential |
| DB-T06 | Same register operation replays safely, changed payload/password rejected |
| DB-T07 | Duplicate fleet label/order rejected; capacity mismatch rejected in service |
| DB-T08 | Master layout/routing change leaves historic schedule snapshot and seats unchanged |
| DB-T09 | Concurrent overlap schedule creation for same fleet: one accepted, one conflict |
| DB-T10 | Adjacent nonoverlap schedules accepted; different fleets independent |
| DB-T11 | Publish requires complete inventory; failed create rolls back inventory and schedule |
| DB-T12 | Same schedule/seat UQ enforced; same label on different schedules allowed |
| DB-T13 | Two independent connections hold same seat simultaneously: exactly one success |
| DB-T14 | Multi-seat hold with one unavailable rolls back all; rejection receipt safe |
| DB-T15 | Hold replay returns original deadline and snapshot, no TTL renewal |
| DB-T16 | Expired HELD stays unavailable pending safe close; scanner cannot release itself |
| DB-T17 | Release replay after reallocation cannot touch new owner |
| DB-T18 | Finalize vs release race yields one permitted outcome, never SOLD→AVAILABLE |
| DB-T19 | Lost hold/finalize commit response recover via durable receipt, no duplicate |
| DB-T20 | Duplicate customer booking key same payload same booking; changed payload conflict |
| DB-T21 | Booking created before hold; crash between remote commit/local update recovers |
| DB-T22 | Payment init vs close fence race: no new claim after close, ambiguous claim stays unsafe |
| DB-T23 | One payment attempt/provider order per booking; retry reuses durable identity |
| DB-T24 | Invalid notification/mismatch never confirms booking; verified facts deduped |
| DB-T25 | Out-of-order observation never regresses success; verified correction recorded |
| DB-T26 | Payment success after release recorded as exception; no reassignment or issue |
| DB-T27 | Unknown paid_at not fabricated; no confirmation without eligible evidence |
| DB-T28 | Lost event ack replays same inbox identity without duplicated transition or jobs |
| DB-T29 | Claim/reclaim jobs across worker restart; stale lease token cannot commit |
| DB-T30 | Retry limit NEEDS_REVIEW preserves evidence, no blind release |
| DB-T31 | Two-seat ticket issuance commits both or none; duplicate batch returns original |
| DB-T32 | QR identifier unique; no public unauthorized lookup; no sensitive value in logs |
| DB-T33 | Parallel check-in exactly one mutation; identical retry returns original evidence |
| DB-T34 | Invalid schedule/assignment/time rejected; USED remains historical |
| DB-T35 | UTC and IDR precision preserved, safe-integer overflow rejected |
| DB-T36 | Dashboard query ranges match PRD-02, missing source not treated as zero |
| DB-T37 | Seed re-run safe; no destructive changes or fake financial success |
| DB-T38 | Backup/restore rehearsal in isolated environment and cross-service reconciliation plan |

Traceability: BR-USR → user schema; BR-TRN/SRC/SEAT → transport schema, locks and snapshots; BR-BKG/CLS/REC → booking operations, inbox, jobs; BR-PAY/CLS/REC → payment fences, attempts, observations, cases/jobs; BR-TKT/CHK → tickets, issuance/checkins; BR-AGG → owner indexes/projections. PRD-03 ARCH-T cases remain additional acceptance criteria. Automated concurrency tests use distinct connections and controlled barriers (not sequential Postman requests). Assertions inspect owner tables through test harness with scoped credentials, not via production cross-schema SQL. Failure injection around commit/ack, timeout and restart required in later integration phases. No tests executed yet; these are specifications.

## 16. Handoff and open decisions

| Next document / phase | Required input |
|---|---|
| PRD-05 API Contract | Stable IDs, logical operation types, snapshot fields, idempotency, response evidence, pagination, webhook and close outcomes |
| PRD-06 Security | Runtime/migration credentials, JWT/refresh policy, service credentials, QR representation, optional checkout encryption, log/PII controls |
| PRD-07 Process Flow | Local transaction boundaries, lock/ownership flow, fence, durable retry, check-in |
| PRD-08 Roadmap | Migration readiness, test matrix, dependency sequencing |
| Phase 00 | Inspect existing repo/runtime versions, no schema mutation |
| Phase 01 | Verify actual MySQL version/config, generate owner DDL/seed/provision scripts, isolated migration and constraint tests after approval |

Open decisions: exact MySQL version, Node/runtime pin, chosen collation and isolation verification; UUID vs alternate identifier optimization (UUID proposed); account idempotency public scope contract; retention policy; provider order ID size, checkout token requirements and encryption, trusted provider expiry/status/paid_at evidence; QR at-rest handling; precise canonical payload/error contracts. Refresh token persistence is not included; if PRD-06 selects stateful refresh/revocation, add table only in User domain through reviewed schema revision. No new business state invented by technical job, operation, case and reservation records; they are explicit physical support states. No implementation or sandbox integration claims.

## 17. Review gate and AI Agent instructions

- [ ] Preserve 8 microservices, 1 gateway, 5 logical databases and 1 public web service.
- [ ] Review proposed physical types, IDs, indexes, constraints and operational settings.
- [ ] Validate all local FK targets, ordered migrations, nullability and status invariants against actual MySQL version.
- [ ] Do not generate or execute SQL yet solely from this PRD; wait for implementation phase authorization.
- [ ] Preserve original operation IDs and evidence through retries, restart and lost response.
- [ ] No cross-database SQL, no payment bypass, no unconditional expiry release or ticket duplication.
- [ ] Report conflicts with earlier approved rules before changing them; never silently rewrite previous PRDs.
- [ ] On Phase 01, produce actual migration SQL, migration ledger, seed/provision commands, ERD if needed and test evidence; report any untested scenarios accurately.

**Checkpoint:** PRD-04 READY_FOR_REVIEW. Next `05-api-contract.md`. This file is a detailed physical schema specification, not a migration execution report. No existing project files, databases or external provider settings changed.
