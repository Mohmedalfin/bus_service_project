# Phase 01 — Database Foundation

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/01-database-foundation.md` |
| Status | READY_FOR_REVIEW — implementation specification, not execution evidence |
| Previous | `00-project-initialization.md` (Phase 00 must be APPROVED) |
| Next | `02-api-gateway-foundation.md` |
| Gate | RD-01 |
| Technology | Express.js, MySQL InnoDB, mysql2/promise, raw parameterized SQL |
| Scope | Five owner databases, 32 tables per environment, grants, migrations, seeds, pool lifecycle and foundation verification |

## 1. Objective

Bangun fondasi database fisik yang dapat dijalankan ulang dengan aman, mengikuti PRD-04 tanpa merancang ulang model bisnis. Fase ini menghasilkan migration SQL, provisioning terkontrol, konfigurasi connection pool, seed sintetis, schema verification dan integration test database. Targetnya bukan sekadar tabel terlihat di phpMyAdmin, tetapi bukti bahwa constraint benar-benar diberlakukan, kredensial terisolasi, nilai uang dan waktu tidak rusak, serta transaksi lokal dapat di-rollback.

Sistem tetap single operator, backend-only, delapan microservices dan satu API Gateway. Lima persistence service memiliki lima database logis pada satu MySQL Server. Database test adalah salinan struktur terisolasi, bukan lima domain tambahan. Auth, Ticket Validation, Aggregation dan Gateway tidak diberi akun database. Komunikasi lintas domain nantinya REST, tidak menggunakan query lintas schema.

Dokumen ini menginstruksikan AI Agent untuk satu fase saja. Menyusun dokumen bukan persetujuan mengeksekusi DDL. Jangan menyatakan database siap sebelum hasil pengujian aktual tersedia.

## 2. Prerequisites and approved decisions

### 2.1 Approval gate sebelum perubahan

- [ ] Pengguna menginstruksikan eksekusi Phase 01 secara eksplisit.
- [ ] Phase 00 berstatus APPROVED dengan hasil audit aktual, runtime/dependency pin, struktur repository dan config contract.
- [ ] PRD-04 dan keputusan fisik yang memengaruhi DDL telah ditinjau/disetujui; konflik dicatat, bukan dipilih diam-diam.
- [ ] Target instance MySQL dev/test teridentifikasi; user berwenang mengelola schema yang dimaksud. Tidak ada target production.
- [ ] Nama schema, host, port, transport, identitas provisioning/migration/runtime, serta lokasi secret diketahui melalui mekanisme aman.
- [ ] Jika schema sudah berisi data, tersedia inventaris, backup yang sesuai dan persetujuan perubahan non-destruktif.
- [ ] Repository bersih atau perubahan pengguna sudah diinventarisasi; jangan reset, stash, overwrite atau commit tanpa izin.

Jika hanya audit yang dapat dilakukan, lanjutkan bagian read-only dan laporkan BLOCKED untuk bagian yang membutuhkan approval. Jangan meminta password melalui chat, menebak password root, mengubah autentikasi MySQL, me-restart server, atau mencoba akun lain tanpa otorisasi. MySQL client tidak wajib jika driver dapat memberikan bukti ekuivalen dengan aman; database server yang dapat diverifikasi tetap wajib untuk RD-01.

### 2.2 Decision register

| ID | Decision / proposed default | Gate |
|---|---|---|
| FDB-D01 | MySQL 8.x dengan InnoDB, CHECK enforced, locking; versi exact berdasarkan audit. MySQL 8.4 LTS adalah kandidat bila belum ada server, bukan instruksi upgrade. | RD-D03 |
| FDB-D02 | UUID v4 `CHAR(36)` ascii/ascii_bin; `DATETIME(6)` UTC; IDR integer safe range. | DB-DEC-02–04 |
| FDB-D03 | READ COMMITTED pada koneksi aplikasi/test, explicit locks; verify aktual. | DB-DEC-10 |
| FDB-D04 | Default utf8mb4; `utf8mb4_0900_ai_ci` jika kompatibel, exact identifiers mengikuti PRD-04. | RD-D03 |
| FDB-D05 | Lima schema dev dengan nama kanonik; test suffix `_test` sebagai usulan, dedicated test credentials. | DB-DEC-01/05 |
| FDB-D06 | Runtime grant table-level, migration account per owner/environment, provisioning terpisah. | SEC-CORE-05 |
| FDB-D07 | Forward-only SQL migration, SHA-256 checksum, dedicated advisory lock per schema jika terverifikasi; tidak ada auto-migrate saat boot. | DB-DEC-09 |
| FDB-D08 | Seed terpisah, synthetic, relative/frozen base time yang stabil per dataset, Argon2id untuk akun. | PRD-04 §14; PRD-06 |
| FDB-D09 | Pool dev default usulan: connectionLimit 5 per owner, bounded queue 20, connect timeout 5000 ms, configurable. | Benchmark lokal |
| FDB-D10 | `dateStrings`, `supportBigNumbers`, `bigNumberStrings`, explicit UTC session; preserve exact serialization. | DB-T35 |
| FDB-D11 | Ticket QR tetap BINARY(32) sesuai PRD-04/06; payment checkout ciphertext sesuai skema yang sudah ditinjau, key belum diaktifkan. | PRD-06 §8–10 |

Keputusan pada tabel adalah baseline atau usulan yang harus diverifikasi; approval fase ini tidak otomatis menyetujui kebijakan refund, waktu expiry provider, recovery interval, maupun seluruh aturan operasional yang belum terkunci. Jika versi MySQL/MariaDB aktual tidak memenuhi kontrak, jangan silently downgrade constraint atau mengganti engine. Catat proposal kompatibilitas dan tunggu persetujuan.

## 3. Reference documents and traceability

| Reference | Use in Phase 01 |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Scope, source of truth, code quality, security, approval protocol |
| [README.md](../../README.md) | Project baseline, local run conventions |
| [PRD-00](../prd/00-project-overview.md) | Single operator and service scope |
| [PRD-01](../prd/01-product-requirements.md) | Requirements and acceptance context |
| [PRD-02](../prd/02-business-rules.md) | Lifecycle and domain invariants |
| [PRD-03](../prd/03-system-architecture.md) | Owner boundaries, REST, recovery ownership |
| [PRD-04](../prd/04-database-architecture.md) | Normative proposed physical schema, all columns and constraints, migration sequence, DB-T01–38 |
| [PRD-05](../prd/05-api-contract.md) | UUID, timestamp, money and operation contract (no endpoint implementation yet) |
| [PRD-06](../prd/06-security-architecture.md) | Database isolation, secret handling, Argon2id, SEC-T31 |
| [PRD-07](../prd/07-business-process-flow.md) | Owner-local transactions and failure evidence |
| [PRD-08](../prd/08-development-roadmap.md) | RD-01, RD-D03, dependency sequencing |
| [Phase 00](00-project-initialization.md) | Existing app structure, configuration loader, tests and readiness |

Mandatory traceability: DB-T01–04, DB-T12 (schema part), DB-T35 (storage and conversion), DB-T37 (foundation seed), ARCH-T02, SEC-T31. DB-T05–34 and DB-T36/38 beyond foundation subset are deferred to owner/integration phases; do not claim full pass from schema probes. Record each test against its original ID and exact scope.

## 4. Scope and out of scope

| In scope | Out of scope |
|---|---|
| Read-only environment/schema/grant audit | Installing/upgrading MySQL without approval |
| Five canonical dev schemas and five isolated test counterparts | Production data or production deployment |
| Owner-local migration, schema ledger and verifier | Cross-schema FK, JOIN, shared database repository |
| Controlled provisioning and least privilege | Root credentials in runtime, universal DB user |
| Pool/configuration lifecycle and DB probe | Business controllers, endpoints, JWT issuance |
| Synthetic seeds and dedicated constraint fixtures | Fabricated paid booking, sold seats or issued tickets in demo data |
| Schema, grants, rollback, precision, concurrency primitive tests | Full booking orchestration, payment, recovery worker, check-in |
| Backup/restore plan and safe rerun | Destructive reset, automatic cleanup of existing schemas |

No Midtrans calls, provider credentials, external payment simulation, gateway routing or new business API. Do not implement domain repositories prematurely. Shared helpers only for infrastructure, not shared table access.

## 5. Pre-implementation audit (read-only first)

### 5.1 Repository and environment

Record repo root, OS/shell, `git status --short`, existing migrations/seeds, package scripts and lockfile; inspect Phase 00 evidence and active decisions. Confirm node/npm versions and MySQL client/server availability. Do not run an installer automatically. Existing code that already satisfies contract is reused; produce create/modify/retain list.

Example commands (adapt to shell; placeholders only):

```bash
node --version
npm --version
git status --short
mysql --version
mysql --login-path=travel_phase01 --protocol=TCP --host=127.0.0.1 --port=3306
```

`travel_phase01` is an illustrative preconfigured login path, not an existing account. If mysql_config_editor is available, user may configure credentials via password prompt; alternatively use existing secure credential source or mysql client `-p` prompt. Do not pass password on command line, print env, or place secrets in scripts. On authentication error report exact sanitized error, stop mutations, allow read-only repo work. Do not assume port 3306 points to intended instance (Laragon/XAMPP/native MySQL may coexist).

### 5.2 Server and session probes

Run only against approved target, using read-only queries initially. Adapt variable availability to actual server without masking failures.

```sql
SELECT VERSION() AS version, @@version_comment AS distribution;
SELECT CURRENT_USER() AS authenticated_account, USER() AS connection_identity,
       DATABASE() AS current_schema, @@hostname AS server_host, @@port AS server_port;
SELECT @@session.sql_mode, @@session.time_zone, @@global.time_zone,
       @@session.transaction_isolation, @@session.autocommit;
SELECT @@character_set_server, @@collation_server, UTC_TIMESTAMP(6), NOW(6);
SHOW ENGINES;
SHOW GRANTS FOR CURRENT_USER();
SELECT SCHEMA_NAME, DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME
FROM information_schema.SCHEMATA
WHERE SCHEMA_NAME IN ('user_db','transport_db','booking_db','payment_db','ticket_db');
SELECT TABLE_SCHEMA, TABLE_NAME, ENGINE, TABLE_COLLATION
FROM information_schema.TABLES
WHERE TABLE_SCHEMA IN ('user_db','transport_db','booking_db','payment_db','ticket_db')
ORDER BY TABLE_SCHEMA,TABLE_NAME;
```

Do not publish unredacted host/account details if unnecessary. `information_schema.TABLES.TABLE_ROWS` may be an estimate; count actual rows only on authorized schema as needed. For existing objects inspect `SHOW CREATE TABLE`, column metadata, FK, unique/check constraints, indexes, migration ledger and grants; compare with PRD-04 before writes. Visibility depends on grants; absence from information_schema is not proof of absence without appropriate admin visibility. Capture exact versions and evidence for SQL mode, CHECK enforcement, FK, collation, InnoDB, supported isolation, UTC/microseconds, advisory lock and SKIP LOCKED if selected. Actual behavior probes need approved isolated test schema and occur only after §5.3.

### 5.3 Classify target and plan changes

| Finding | Required action |
|---|---|
| All intended schemas absent | Plan approved provisioning + empty install |
| Exact schema and valid ledger already present | Verify, no-op migration; retain objects |
| Empty precreated schema without ledger | Inspect; bootstrap ledger only if genuinely empty, approved |
| Existing tables without ledger | BLOCKED for baseline/import approval; never mark migration applied on name match |
| Ledger checksum mismatch, missing table/index/constraint, foreign object | BLOCKED drift; produce diff and reviewed repair plan |
| Nonempty data or ambiguous owner | Inventory, backup and approved migration/backfill plan before mutation |
| Wrong database, unsupported version, missing grant or auth failure | Stop changes; report evidence and safe remediation |

Write preflight report: environment, owner identity mapping, compatibility, target list, existing counts, intended SQL, backup requirement and risks. Do not run `DROP DATABASE`, `TRUNCATE`, `SET FOREIGN_KEY_CHECKS=0`, broad GRANT or global SQL configuration changes as shortcuts.

## 6. Technical specification and owner contracts

### 6.1 Database ownership and exact inventory

| Owner / port | Database | Domain/support tables | Total incl. ledger |
|---|---|---|---:|
| User / 3002 | `user_db` | users, account_operations, audit_events | 4 |
| Transport / 3003 | `transport_db` | fleets, fleet_seats, routes, schedules, reservations, schedule_seats, reservation_items, seat_operations, operator_assignments, audit_events | 11 |
| Booking / 3004 | `booking_db` | bookings, booking_items, booking_operations, booking_events, payment_inbox, recovery_jobs | 7 |
| Payment / 3005 | `payment_db` | payment_fences, payment_attempts, provider_observations, payment_cases, recovery_jobs | 6 |
| Ticket / 3006 | `ticket_db` | issuance_operations, tickets, checkins | 4 |
| Total | 5 | 27 domain/support + 5 `schema_migrations` | 32 |

Each test counterpart has the same 32-table aggregate inventory, so if all dev and test schemas coexist there are 64 project tables across ten schemas (excluding MySQL system schemas). Never count both environments as extra architecture services. Other four apps have zero business DB access.

```mermaid
flowchart LR
 U[User :3002] --> UD[(user_db)]
 R[Transport :3003] --> RD[(transport_db)]
 B[Booking :3004] --> BD[(booking_db)]
 P[Payment :3005] --> PD[(payment_db)]
 T[Ticket :3006] --> TD[(ticket_db)]
 subgraph S[One MySQL instance — logical isolation]
 UD
 RD
 BD
 PD
 TD
 end
 A[Auth / Gateway / Validation / Aggregation] -. No SQL access .-> X[REST only]
```

### 6.2 Physical schema translation checklist

Translate each PRD-04 table dictionary, including nullability, defaults, timestamp precision, PK, UQ, FK, indexes and named CHECK. Do not infer an omitted constraint from ERD cardinality alone. Produce a schema manifest derived from reviewed PRD-04 (not from introspecting whatever DDL happened to create). Compare manifest vs actual metadata. Include checks with explicit names and semantics; count alone insufficient. Local composite FK targets must have explicit suitable unique key, matching types/collation and ordered columns. For example `tickets(id,schedule_id)` unique target for `checkins(ticket_id,schedule_id)` and `issuance_operations(id,booking_id)` for tickets. Resolve other optional parent composite keys needed by the chosen FK before DDL. No cross-domain FK. Use RESTRICT actions unless an approved exception exists.

| Type / rule | Implementation expectation |
|---|---|
| ID | `CHAR(36) CHARACTER SET ascii COLLATE ascii_bin`, canonical lowercase UUID v4 at app boundary |
| TS | `DATETIME(6)`, UTC, explicit `UTC_TIMESTAMP(6)` for DB time guards; no local timezone reinterpretation |
| MONEY | `BIGINT UNSIGNED`, check upper safe JS bound 9007199254740991 and domain positivity where required |
| HASH | `BINARY(32)` canonical non-secret fingerprint; not a password hash |
| CODE(n) | ASCII binary comparison; normalize per domain |
| TXT(n) | utf8mb4; nonblank validation where required |
| STATE | VARCHAR with explicit named allowed-set CHECK; no automatic enum expansion |
| JSON | Bounded versioned snapshot/evidence, no secrets, no unconstrained raw webhook |

CHECK expressions must handle NULL explicitly where required: SQL UNKNOWN may pass a CHECK, so `NOT NULL` and explicit `IS NULL`/`IS NOT NULL` predicates are needed for state/time/lease invariants. Reject invalid states and unsafe amounts through actual negative tests. SQL mode strict; do not rely on driver default truncation. Use `dateStrings` or equivalent exact conversion; avoid JS Date round-trip for microsecond-sensitive guards. BIGINT strings parsed using exact integer validation and range checks before Number conversion; never float-round. Test BINARY(32) length at application boundary later because fixed-width SQL types may pad input. JSON schema version validation is application responsibility unless the approved DDL explicitly enforces it.

Critical owner-specific verification:

| Owner | Required schema safeguards (non-exhaustive; PRD-04 authoritative) |
|---|---|
| User | Unique normalized email; role/status/disabled_at CHECK; account operation dedupe; password_hash never plaintext |
| Transport | Fleet/seat label and order uniqueness; schedule interval/time/money CHECK; schedule seat uniqueness; reservation booking uniqueness; composite ownership links and operation receipts |
| Booking | Customer idempotency identity; unique booking item seat, snapshot fields; operation/inbox dedupe, versioned facts, recovery lease shape |
| Payment | Booking-root fence, one attempt per booking, unique provider order/transaction and dispatch identity, observation and case dedupe; encrypted checkout fields per reviewed schema |
| Ticket | Unique issue batch per booking; unique booking_item, seat, ticket_number and QR; checkin unique ticket; local composite FK; used_at consistency |

Overlap schedules, state transition authorization, payment proof, expiry safe-release, snapshot consistency and atomic check-in cannot all be guaranteed by DDL alone; owner service tests later. Do not claim full business correctness from CHECK/UQ.

### 6.3 Provisioning and permissions

Use one authorized provisioning identity only for schema/account creation and grants. Runtime and migration identities separate per owner and environment (20 scoped identities if all dev/test runtime/migration accounts created, excluding provisioning identity). Example naming `user_app`, `user_migrator`, `user_test_app`, `user_test_migrator`; repeat for transport, booking, payment, ticket. Host matching must be verified with `CURRENT_USER()`; do not default to `%`. Provisioning should use approved secret input mechanism, not SQL file containing real passwords. Do not expose grants or authentication material via logs. Actual account names and host patterns recorded sanitized.

| Account | Allowed | Denied |
|---|---|---|
| Provisioner | Explicit approved schema/account/grant operations | Routine app execution |
| Owner migrator | Required own-schema DDL, ledger DML, narrowly scoped seed/migration work if approved | Other schemas, global privileges, GRANT OPTION |
| Owner runtime | Own business table SELECT/INSERT/UPDATE as needed; metadata SELECT if needed for readiness | DDL, other schema, ledger mutation, global grants, FILE, privilege escalation |
| Test counterpart | Same owner boundaries in `_test` only | Development schemas and other test domains |

Grant SELECT/INSERT for append-only tables (audit, successful receipts and accepted events where PRD-04 declares immutable); grant UPDATE only to mutable state tables/jobs/cases; DELETE only `fleet_seats` for approved layout replacement, unless PRD explicitly allows another maintenance operation. Table-level grants derived from each table's owner mutation contract, not a blanket identical CRUD grant. Verify actual ledger and table grants after migration, including absence of inherited/global roles granting wider access. For schema metadata use least privilege; do not give runtime ALTER merely to verify schema.

Provisioning sequence: confirm target → approve plan → create schema/account if absent → grant migrator scope → run migrations → grant runtime table privileges → verify positive and negative probes. On rerun, inspect existing accounts/grants; never silently reset credentials/revoke unrelated permissions or claim success because an account already exists. If existing account is shared or overprivileged, stop for reviewed remediation.

### 6.4 Migration layout and dependency order

Use actual names compatible with Phase 00 workspace; below is proposed grouping aligned with PRD-04 §14.1. Individual statements may be split into smaller versioned files if needed for recoverability; preserve logical ordering and record mapping.

| Owner | Ordered migration groups |
|---|---|
| user | 001 users; 002 account_operations; 003 audit_events |
| transport | 001 fleets, fleet_seats, routes; 002 schedules; 003 reservations; 004 schedule_seats; 005 reservation_items, seat_operations; 006 operator_assignments, audit_events |
| booking | 001 bookings, booking_items; 002 booking_operations, booking_events; 003 payment_inbox; 004 recovery_jobs |
| payment | 001 payment_fences, payment_attempts; 002 provider_observations, payment_cases; 003 recovery_jobs |
| ticket | 001 issuance_operations, tickets; 002 checkins |

Within each schema bootstrap `schema_migrations(version VARCHAR(64) ascii PK, checksum BINARY(32) NOT NULL, applied_at DATETIME(6) NOT NULL)` according to PRD-04; validate exact definition if already present. Apply ledger entry only after DDL succeeds and expected postconditions verified. No cross-schema FK dictates owner ordering; recommended deterministic order user → transport → booking → payment → ticket for logs. Seeds have separate logical ordering (User before operator assignments). Use LF and defined byte encoding, checksum exact bytes (no hidden normalization); document Git line-ending policy for migration SQL and use consistent checkout on Windows/Linux. Version immutable after apply. Prefer one DDL operation per file or explicit statement execution with clear pre/postconditions; do not implement naive split on semicolon if SQL grammar can contain quoted semicolons/comments. Driver multipleStatements disabled for runtime. Migration execution can use reviewed individual statements or controlled parser; never accept arbitrary user SQL input.

Migration runner algorithm:

```mermaid
flowchart TD
 A[Validate owner, environment and target] --> B[Acquire schema migration lock]
 B --> C[Read ledger and actual metadata]
 C --> D{Drift or incomplete previous DDL?}
 D -->|Yes| E[Stop with repair evidence]
 D -->|No| F[Check ordered file checksums]
 F --> G{Unapplied migration?}
 G -->|No| H[Verify entire manifest and report no-op]
 G -->|Yes| I[Apply reviewed SQL step]
 I --> J{Postconditions proven?}
 J -->|No| E
 J -->|Yes| K[Record version and checksum]
 K --> G
 H --> L[Release lock and connection]
 E --> L
```

Dedicated migration connection holds verified `GET_LOCK` or approved equivalent for entire run; lock name scoped to actual schema, within server-supported length. Check return value exactly 1, bounded wait; release in finally on same connection, connection loss aborts. All migrators use same lock convention. MySQL DDL may implicitly commit, including before execution; rollback is not a guarantee. If DDL applied but ledger insert failed, next run sees actual metadata mismatch and stops; approved repair can register only verified exact migration result with evidence. Never hide partial failure using IF NOT EXISTS, delete ledger, or edit old migration. Explicitly distinguish clean unapplied, applied verified, partial, and unexpected schema. Migration repair is manual-reviewed, not automatically destructive.

### 6.5 Connection configuration and pool lifecycle

Install `mysql2` only in owning workspaces/shared DB infrastructure if genuinely reused. Keep lockfile and pin compatible version using Phase 00 conventions. Use ESM/JavaScript per approved baseline. No ORM. If shared helper is used, accept explicit owner-specific config; it must not have a registry of all DB passwords or expose cross-owner pool switching.

| Variable | Example / default proposal | Validation |
|---|---|---|
| DB_HOST | 127.0.0.1 | Approved local/private target; remote requires review/TLS |
| DB_PORT | 3306 | Integer 1–65535 |
| DB_NAME | transport_db | Exact owner + environment mapping |
| DB_USER | transport_app | Non-root, expected identity; verify server authenticated account |
| DB_PASSWORD | empty placeholder | Nonempty for activated DB, never printed |
| DB_CONNECTION_LIMIT | 5 | Bounded positive integer |
| DB_QUEUE_LIMIT | 20 | Bounded positive integer, no unbounded queue |
| DB_CONNECT_TIMEOUT_MS | 5000 | Positive bounded integer |

Migration/test credentials supplied separately to CLI or environment chosen for that task; do not load migrator secrets from app runtime `.env`. Test harness must reject dev target, use independent explicit environment and test-only credentials; no fallback to `.env` dev. Existing Phase 00 loader resolves per-app file and process env override, reused rather than rewritten. For remote approved DB configure TLS certificate validation (no rejectUnauthorized=false); local loopback is development boundary only.

On every acquired connection used for work, ensure UTC session `SET time_zone = '+00:00'`, approved strict SQL mode, READ COMMITTED if approved; use constant allowlisted settings, not user input. Apply initialization reliably before first query (avoid asynchronous pool event handler races). Verify per-connection settings across multiple connections and after reconnect; do not change server globals. Set driver options to retain large integers and timestamp strings, multipleStatements false, configured connection and queue limits. Pool acquisition/query timeout or transport failure is not proof rollback; release/destroy according to error and driver state. Keep pool creation and close explicit, one pool per process, do not open pool per request; startup fail closed for activated DB if config invalid. Phase 00 scaffold mode can stay inactive, but no hidden bypass or fake readiness. On shutdown stop accepting work, drain within budget, close pool, report timeout sanitized.

Illustrative helper contract (names adapt to repo): `createOwnerPool(config)`, `withConnection(work)`, `withTransaction(work)`, `probeDatabase()`, `closeDatabase()`. `withTransaction` holds one connection, begins/commits, rolls back on errors while preserving primary error, always releases unless connection unusable. If commit outcome uncertain return explicit ambiguity, not blind retry; later owner phase queries durable receipt. Do not call network inside SQL transaction. Bind all values with `execute(sql, params)` or validated equivalent. Identifiers/order allowlisted; placeholders cannot parameterize identifier names. No logging SQL parameters, raw SQL exceptions, DSN or PII.

### 6.6 Health and readiness

Maintain Phase 00 HTTP contract. Foundation test may prove `SELECT 1`, expected DB identity, schema migration version and grants through scoped connection. `/health/live` remains liveness only. `/health/ready` remains 503 for unfinished business services even if DB probe succeeds; DB healthy ≠ owner business capability ready. No new public route or diagnostic response exposing version, users, grants, credentials, SQL or stack trace. DB readiness integration must reuse internal readiness mechanism and only become full ready in owner phase after essential features/dependencies verified. Stateless and Gateway apps unchanged except approved shared infrastructure fixes.

### 6.7 Seed plan and test fixtures

Seed command explicit, never app boot or migration side effect. Use deterministic UUID v4 fixtures (fixed literals or reviewed stable mapping; do not mislabel UUID v5 as v4), stable natural keys, and verify existing values before reusing. No unconditional upsert that resets user passwords, schedule seats or transaction status. Use one stable `SEED_BASE_AT` per dataset and record it without secrets; when seed rerun at later time, do not regenerate timestamps on same IDs. For future demo journeys after expiry, use separately approved fixture generation with new identity. Production business guards still use DB clock. Prefer initial dev seeds of master data and DRAFT schedule with consistent inventory; published or sold-out scenarios only through domain API later as PRD-04 requires. For isolated SQL test fixtures, use valid snapshots/status/time values and explicitly distinguish from business/demo facts.

| Dataset | Foundation target |
|---|---|
| User | 1 ADMIN, 2 CUSTOMER, 2 OPERATOR (one unassigned), plus disabled fixture according to reviewed seed plan; all synthetic |
| Transport fleet | BUS-001 (30 seats), TRAVEL-001 (8 seats), labels and sort_order unique; capacity matches layout |
| Route | Surabaya→Jakarta, reverse direction, Yogyakarta→Bandung; sample terminal points and prices, not real schedules |
| Schedule | Non-overlap, future relative to chosen stable base, complete matching snapshot/inventory; DRAFT for foundation |
| Assignment | One operator assigned to selected schedule; verify user identity via deterministic fixture mapping, not cross-schema SQL |
| Booking/Payment/Ticket | Empty demo business tables; temporary SQL fixtures only in isolated test schema |

Initial account passwords from secure local environment/prompt or generated test-only random values. Use approved Argon2id parameters (m=19456 KiB, t=2, p=1); hash locally, never commit reusable password or print generated hash. Do not reset credentials during idempotent rerun; if existing fixture differs, report conflict. For partial seed after crash, re-evaluate each owner independently; transaction per local group; no distributed rollback or direct cross-schema join. Use test harness owner-by-owner, explicit immutable fixture references. Verify no real PII, paid transactions or actual provider calls.

## 7. Directory and file structure

```text
travel-booking-microservices/
├── apps/
│   ├── user-service/
│   │   ├── .env.example
│   │   ├── src/config/db.js
│   │   ├── migrations/
│   │   ├── seeds/
│   │   └── tests/
│   ├── transport-service/          # same DB-owner layout
│   ├── booking-service/
│   ├── payment-service/
│   ├── ticket-service/
│   ├── auth-service/               # no DB artifacts
│   ├── ticket-validation-service/  # no DB artifacts
│   ├── aggregation-service/        # no DB artifacts
│   └── api-gateway/                # no DB artifacts
├── packages/common/                # optional reusable DB infra only
├── scripts/db/
│   ├── preflight.js
│   ├── provision.js                # reviewed plan / explicit apply, no embedded secrets
│   ├── migrate.js
│   ├── seed.js
│   └── verify.js
├── tests/database/
│   ├── fixtures/
│   ├── schema.test.js
│   ├── isolation.test.js
│   ├── migration.test.js
│   └── transaction.test.js
└── docs/progress/
    ├── development-progress.md
    └── decision-log.md
```

Illustrative filenames, not mandatory duplicates. Adapt existing workspace scripts. Suggested CLI `npm run db:preflight`, `db:provision`, `db:migrate`, `db:seed`, `db:verify`, `test:db`, with explicit `--owner` and `--env` validated against allowlist. Provision defaults to plan/read-only; mutation requires explicit apply plus authorization. Scripts select one owner at a time; optional approved all-owner wrapper loops without global runtime account. No generic `db:reset` script. Test runner refuses wrong environment before first write. Do not commit backups, `.env`, keys or raw logs. Document actual commands in README after executing successfully; do not claim proposed scripts exist until verified.

## 8. Ordered implementation tasks

| Task | Action | Evidence |
|---|---|---|
| FDB-01 | Verify Phase 00 approval, read references, inspect repo | Context/approval record, diff plan |
| FDB-02 | Audit target MySQL and existing schemas | Sanitized probes, version and compatibility report |
| FDB-03 | Resolve physical design decisions and backup/target plan | RD-D03 decision and reviewed manifest |
| FDB-04 | Add migration/provision tooling, safe target guards and checksum verification | Reviewed scripts, no real secrets |
| FDB-05 | Generate owner SQL per PRD-04, local FK order, explicit indexes/checks | 32-table manifest, DDL review |
| FDB-06 | Provision approved dev/test schemas and migration identities | Scoped target and account evidence |
| FDB-07 | Execute owner migrations, verify ledger/schema, apply runtime grants | Actual per-owner counts, checksum rerun, grant results |
| FDB-08 | Implement owner pool/config and lifecycle probes | Config tests, session settings, lifecycle proof |
| FDB-09 | Implement and run synthetic seed commands, verify idempotency | Sanitized fixture counts, no reset/no financial facts |
| FDB-10 | Execute mandatory database tests and lint | Exit codes, test IDs, expected/actual, negative tests |
| FDB-11 | Audit drift, secrets, scope, README/progress; stop for approval | RD-01 evidence and handoff |

If failure occurs, stop dependent mutations; independent safe work may proceed only within Phase 01. Provisioning and migrations are not a single atomic multi-schema action. Report exact completed/failed owner and actual partial state; do not pretend global rollback. If Phase 00 issues require changes outside scope, report and obtain approval before editing unrelated app foundations.

## 9. Business rules and transaction boundaries

The schema must support all prior invariants without implementing orchestration now. Transaction helper is owner-local; DDL is not business transaction. Preserve PRD-04 lock order (User account/operation; Transport fleet→route→schedule→reservation→sorted seats→receipt; Booking root→operation/inbox/event→job; Payment fence→attempt→observation/case→job; Ticket issuance/ticket→checkin). Later domain code uses authoritative DB UTC after locks, local conditional update and durable operation receipts. Never add remote REST calls inside SQL transaction or implement cross-schema transaction. No fake success on unknown commit.

Foundation concurrency probe uses two distinct acquired connections in isolated test DB with deterministic barrier, bounded wait and cleanup. Hold a row lock with connection A, demonstrate B cannot obtain incompatible lock until A commits/rolls back (or expected NOWAIT/timeout per approved test). Verify same schedule/seat unique constraint and rollback across multiple writes. This proves primitive behavior, not full double booking prevention; DB-T13–19 require Transport/Booking owner implementations later. Verify SKIP LOCKED only if selected for worker claim; if unavailable report approved single-worker fallback requirement per PRD-04, do not silently skip. No actual recovery worker, expiry scanner, payment fence logic or ticket issuance in Phase 01.

## 10. Security requirements

| Risk | Mandatory control |
|---|---|
| Wrong instance/schema | Explicit allowlist target + environment + authenticated user; test/dev separation |
| Overprivileged app | Separate least-privilege grants; no root/global/DDL/FILE/GRANT OPTION |
| Cross-domain reads/writes | Negative tests with actual runtime credentials; no cross-schema SQL except intentional denied test |
| Secret disclosure | Git ignore, placeholders, secure input, sanitized stdout/errors, no raw DSN or env dump |
| SQL injection | Parameterize values, allowlist identifiers; test hostile string stored/read as data |
| Migration drift | Immutable checksum, exact manifest, lock, fail closed on partial DDL |
| Credential leak in seed | Synthetic users, Argon2id PHC, no plaintext/hash logging |
| Data loss | Backup/approved repair, no automatic destructive rollback |
| PII and QR exposure | Test-only synthetic data, restrict owner access; never print QR, checkout payload or password hash |

Isolation testing: on each of five runtime identities prove permitted own-schema read and appropriate DML using test fixtures; prove denied cross-owner SELECT/UPDATE across all ordered owner pairs (20 pairs per environment if run in both, report actual coverage), denied DDL, denied ledger mutation, denied append-only UPDATE/DELETE and denied dev access from test credentials. For negative probes use existing test objects and safe no-op predicates where possible; ensure failure is permission denial, not missing table or invalid SQL. For DDL privilege probe use dedicated isolated sacrificial object/unused name; if unexpectedly permitted, mark FAIL, stop and authorized cleanup only. Never run potentially destructive DDL against real business table. `SHOW GRANTS` and current role/effective grant inspection complement actual probes. For dev negative DML use zero-row predicate on authorized known existing schema and no-op expression, review before executing; do not mutate demo data. Report unexpected success as critical, no RD-01 pass.

Backup plan: before modifying existing data, authorized owner-specific consistent logical backup with restricted storage and verified exit status; consider quiescing writers for coordinated cross-domain consistency. Do not store backup in repository. Document restoration target, exact schema inventory, recovery limitations. Cross-schema restore is not globally atomic. Restore rehearsal only in isolated approved environment; comprehensive DB-T38 evidence Phase 09. Never restore over dev without separate approval. If an empty instance is provisioned, record no prior data and backup policy rather than inventing backup file.

## 11. Testing scenarios and evidence expectations

Use actual MySQL for integration tests, not SQLite/mock substitutes. Unit tests may validate config, checksum and serialization; mark distinct. Tests use unique fixture IDs and cleanup only test-owned rows/schema when authorized. Prefer transactions rolled back for constraints; committed concurrency/migration tests use dedicated test schemas. Do not assume test teardown succeeded. For test database migration rerun, check ledger versions/checksums and metadata plus no row mutation. For checksum negative test change a temporary copy of migration file, not committed original or ledger. For failure simulation inject controlled test-only invalid DDL in isolated scratch target approved separately; demonstrate partial state detection, no false applied version. Do not count scratch schema as production architecture or leave unreported residue.

| ID | Scenario | Expected result / reference |
|---|---|---|
| FDB-T01 | Audit actual server version, engine, collation | Supported target identified; RD-D03 |
| FDB-T02 | Confirm wrong env/schema config | Rejected before write; DB-T01 |
| FDB-T03 | Validate all five dev and test schema inventories | 32 exact tables per environment; DB-T01 |
| FDB-T04 | Compare columns, defaults, types, PK/UQ/FK/CHECK/index manifest | No unexplained drift; DB-T04 |
| FDB-T05 | Empty install via migrator | All migrations recorded; DB-T03 |
| FDB-T06 | Second migration execution | No-op, checksum and ledger unchanged; DB-T03 |
| FDB-T07 | Alter temporary migration checksum | Fail closed before applying; DB-T03 |
| FDB-T08 | Concurrent migration runner | Exclusive lock / bounded refusal; DB-T03 |
| FDB-T09 | Simulated partial DDL/ledger mismatch | Detect and stop; no false ledger success; DB-T03 |
| FDB-T10 | Runtime own-schema permitted reads/writes | Scope as designed; DB-T02 |
| FDB-T11 | All ordered cross-owner permission probes | SELECT/UPDATE denied; DB-T02, ARCH-T02, SEC-T31 |
| FDB-T12 | Runtime DDL / ledger mutation | Denied; DB-T02, SEC-T31 |
| FDB-T13 | Append-only modification and forbidden DELETE | Denied; PRD-06 §8 |
| FDB-T14 | Test user attempts dev access | Denied; DB-T02 |
| FDB-T15 | Four non-owner apps | No DB config, pool, migration or SQL access; DB-T01 |
| FDB-T16 | Duplicate normalized user email | Unique constraint rejects normalized duplicate; DB-T04 (schema only) |
| FDB-T17 | Invalid user role/status/timestamp shape | CHECK/NOT NULL rejects; DB-T04 |
| FDB-T18 | Orphan local FK and mismatched composite FK | Rejected; DB-T04 |
| FDB-T19 | Same schedule and seat label repeated | Rejected; same label on another schedule accepted; DB-T12 |
| FDB-T20 | Negative/zero fare and unsafe upper bound | Invalid values rejected as specified; DB-T04/35 |
| FDB-T21 | Invalid recovery lease/checkin status shape | Named CHECK enforced; DB-T04 |
| FDB-T22 | Duplicate payment booking/order and ticket/checkin unique keys | Rejected by UQ; DB-T04 (schema only) |
| FDB-T23 | UTC microsecond timestamp round-trip | Exact expected string, session UTC; DB-T35 |
| FDB-T24 | IDR BIGINT safe conversion | Exact values, overflow rejected; DB-T35 |
| FDB-T25 | Multi-statement local transaction rollback | No partial fixture state committed |
| FDB-T26 | Two-connection row lock barrier | Verified mutual exclusion primitive, bounded timeout |
| FDB-T27 | SKIP LOCKED if selected | Verified on installed version; otherwise documented fallback review |
| FDB-T28 | Parameterized hostile string | Treated as value, no SQL effect |
| FDB-T29 | Seed repeat with stable base | Same IDs/counts, no overwritten values; DB-T37 |
| FDB-T30 | Seed conflicting existing fixture | Fail safely, no silent overwrite; DB-T37 |
| FDB-T31 | Verify seed credentials and empty transaction data | Argon2id verified without disclosure; no fabricated payment/ticket; DB-T37 |
| FDB-T32 | Pool config, per-connection session and shutdown | Correct identity/settings, connection cleanup, bounded queue |
| FDB-T33 | DB unavailable or invalid credential | Sanitized failure, no fake readiness |
| FDB-T34 | Liveness/readiness regression | Scaffold live 200, unimplemented business ready 503 |
| FDB-T35 | Secret scan, lint, existing tests | No tracked secret; prior Phase 00 behavior preserved |

Each test output includes command, target environment alias, expected, actual, exit code, evidence path and status PASS/FAIL/BLOCKED/NOT_RUN. Optional SKIP LOCKED may be N/A only if approved fallback recorded. Record partial coverage explicitly. DB-T35 full API serialization, DB-T13 concurrent booking, DB-T22 fence race, DB-T29 job recovery, DB-T33 checkin and DB-T38 final restore are not passed by foundation tests. Phase 09 aggregates original requirement traceability without double-counting.

## 12. Acceptance criteria

| ID | Criterion |
|---|---|
| FDB-AC01 | Actual MySQL version/config supported and RD-D03 decision reviewed; correct target and authorization proven. |
| FDB-AC02 | Five owner schemas with all 32 expected tables including ledgers; separate test counterparts; reviewed manifest matches actual metadata and enforced constraints. |
| FDB-AC03 | Versioned migrations repeatable, checksums immutable, rerun no-op, lock/partial-failure guard verified; no destructive or unexplained changes. |
| FDB-AC04 | Owner-scoped runtime and migration credentials; positive/negative permission tests pass; no non-owner DB access. |
| FDB-AC05 | Pool/session/transaction foundation verified, UTC and IDR exact, no unbounded connection use or secret logging. |
| FDB-AC06 | Synthetic seeds idempotent and complete, no fake successful transactions, no unapproved overwrites. |
| FDB-AC07 | Mandatory tests pass with evidence, previous tests/lint pass or unresolved blocker recorded; no scope creep. |
| FDB-AC08 | Documentation updated with actual scripts, schema counts, grant/backup plan, risks and deferred domain tests; stop before Phase 02. |

If actual DB is inaccessible, grant evidence incomplete, schema mismatch exists, or mandatory test cannot run, RD-01 remains BLOCKED/IN_PROGRESS as appropriate, not READY_FOR_REVIEW. Do not treat generated SQL as proof tables exist.

## 13. Definition of Done and rollback

- [ ] FDB-AC01–08 proven with actual execution evidence.
- [ ] All approved owner schemas and counterpart tests present; counts and manifest verified independently.
- [ ] Runtime role, schema and environment isolation proven; migrations and seeds safe to repeat.
- [ ] No untracked partial migration, unsupported CHECK, unapproved schema change or secret exposure.
- [ ] Owner pool config and DB test harness reusable, no cross-domain repositories, no new business endpoints.
- [ ] Previous phase regression checks completed and results recorded.
- [ ] README and progress/decision log updated using actual results, not speculative PASS.
- [ ] Handoff delivered, next phase not started.

### 13.1 Failure handling and safe rollback

Code rollback means review own diff and revert only approved agent changes; never reset user work. For schema changes prefer forward repair. If migration failure, record exact SQL step (without secrets), schema metadata and ledger state; stop owner migration, keep other completed owner records, request review of corrective plan. Do not drop tables to retry. Existing backups remain protected; restore only approved isolated target first. Newly created empty test objects may be cleaned only within explicit test scope with exact target guard. If permissions were too broad, block app startup, report remediation; do not revoke unrelated user grants or delete accounts blindly. If a secret is exposed, report incident and request rotation via authorized process, not merely delete log and mark pass.

### 13.2 Progress and handoff to Phase 02

Update `docs/progress/development-progress.md` and `decision-log.md` if available; create minimal approved records if missing according to Phase 00/roadmap, not duplicate alternate logs. Capture RD-01 status and decisions, actual MySQL distribution/version, five owner schemas and test names, sanitized identity mapping, actual migration versions/counts, seed dataset base and fixture counts, pool config, test summary and deferred domain work. Preserve previous docs unchanged unless separately approved. Gateway phase must not import database pool or credentials; its dependency on Phase 01 is approved foundation, not direct database access. Service readiness remains feature-dependent. Pass unresolved signing/route decisions to Phase 02, owner business rules to phases 03–08, real provider integration to 06, backup/restore rehearsal to 09.

## 14. Approval checkpoint

AI Agent execution report template:

```markdown
# Phase 01 — Database Foundation
Status: BLOCKED / IN_PROGRESS / READY_FOR_REVIEW

## Environment and approved target
- Repo, runtime, MySQL distribution/version (sanitized):
- Phase 00 approval / RD-D03 decision:
- Target environments and backup plan:

## Implementation results
- Files created / modified / retained:
- Owner schema inventory: expected vs actual tables, migration versions:
- Test counterpart inventory:
- Runtime/migration isolation and session settings:
- Seed fixture counts and repeatability:

## Verification
| Test ID | Command / evidence | Expected | Actual | Status |
|---|---|---|---|---|

## Risks, failures and deferred tests
- Schema drift or partial state:
- Unresolved decision / remediation:
- Deferred domain/integration testing:

## Approval
- RD-01 criteria satisfied? yes/no (with evidence)
- Awaiting explicit user approval; Phase 02 not executed.
```

Only mark READY_FOR_REVIEW if all mandatory criteria proven. Only explicit user acceptance changes status to APPROVED; separate instruction starts Phase 02. If any prerequisite is missing, report BLOCKED with safe next action. No DB creation, dependency installation, migration, seed, or test execution has been performed by authoring this document.
