# Phase 07 — Ticket Service & Ticket Validation Service

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/07-ticket-service.md` |
| Status | READY_FOR_REVIEW — specification only |
| Previous | `06-payment-service.md` |
| Next | `08-aggregation-service.md` (planned) |
| Gate | RD-07 |
| Technology | Node.js, Express.js, MySQL InnoDB, mysql2/promise, raw SQL, REST, JWT/JWS, Node crypto |
| Scope | Ticket :3006 (Persistence), Ticket Validation :3007 (Stateless), Booking issuance integration; PUB-39–42, INT-26–32 |

## 1. Objective

Implementasikan penerbitan e-ticket berdasarkan booking yang sah terkonfirmasi, bukan berdasarkan callback pelanggan atau keberhasilan payment secara terpisah. Satu booking item menghasilkan tepat satu tiket, seluruh batch diterbitkan atomik, dan setiap tiket memiliki QR identifier acak yang unik. Ticket Service menjadi satu-satunya pemilik tiket dan bukti check-in. Ticket Validation Service adalah facade stateless untuk pemeriksaan dan delegasi check-in petugas; tidak memiliki database, ledger atau kewenangan mutasi sendiri.

Target end-to-end: pelanggan memesan dua kursi, membayar melalui Midtrans Sandbox, Booking memperoleh fakta pembayaran dan bukti finalisasi SOLD, Ticket menerbitkan dua tiket, pelanggan mengambil QR miliknya, operator aktif yang ditugaskan melakukan validasi lalu check-in tepat sekali. Uji juga timeout, retry, concurrent check-in, hak akses, pemulihan setelah restart, dan histori. Dokumen ini bukan perintah untuk menjalankan implementasi sekarang.

## 2. Prerequisites and approved decisions

- [ ] Pengguna menginstruksikan eksekusi Phase 07 secara eksplisit; Phase 00–06 APPROVED berdasarkan bukti aktual, bukan sekadar dokumen tersusun.
- [ ] Gateway, Auth, User, Transport, Booking, Payment tersedia; transaksi Sandbox Phase 06 telah dibuktikan, termasuk booking CONFIRMED dengan finalisasi kursi sah. Jika akses Sandbox belum tersedia, gate E2E nyata BLOCKED; pengujian terisolasi tidak menggantikannya.
- [ ] `ticket_db` dan `ticket_db_test` memiliki skema PRD-04 §8, empat tabel termasuk migration metadata, grants terisolasi dan constraint aktif.
- [ ] Verifikasi INT-03, INT-12/13, INT-17/18 dan kontrak durable `ISSUE_TICKETS` dari fase sebelumnya; pastikan tidak ada pemalsuan data pembayaran untuk mencapai happy path runtime.
- [ ] Konfirmasi jendela check-in, batas freshness bukti penugasan, key provisioning, timeout, recovery, kebijakan QR raw BINARY(32) dan retention sebelum aktivasi.
- [ ] Semua data pengujian sintetis, credentials test terpisah, jam server sinkron, tanpa data pelanggan nyata.

| ID | Baseline / decision | Source |
|---|---|---|
| TKT-D01 | Satu tiket per booking item; satu batch per booking | BR-TKT, PRD-04 |
| TKT-D02 | Ticket hanya menerima perintah issue dari Booking dan membaca committed eligibility | INT-17/26 |
| TKT-D03 | QR 32 random bytes, canonical base64url 43 karakter, BINARY(32) | SEC-D09 |
| TKT-D04 | JSON + QR identifier; PDF, email, WhatsApp tidak wajib | PRD-02/05 |
| TKT-D05 | Tiket hanya ISSUED atau USED; tanpa reactivation | BR-TKT |
| TKT-D06 | OPERATOR aktif dan assigned; ADMIN tidak mendapat hak scan implisit | BR-CHK, PRD-06 |
| TKT-D07 | Check-in H-60 menit sampai sebelum departure; usulan configurable | BR-CHK-03 |
| TKT-D08 | Replay UUID sama mengembalikan receipt asli setelah reauthorization | PRD-05 |
| TKT-D09 | Booking tetap CONFIRMED jika issuance gagal; durable recovery | BR-TKT-05 |
| TKT-D10 | Freshness evidence maksimum 5 detik sebagai usulan jika belum ditetapkan; uji budget sebelum approval | PRD-06, open decision |
| TKT-D11 | Tidak ada DB baru, broker, public issuance atau force check-in | PRD-03/08 |

Nilai usulan memerlukan persetujuan; jika keputusan terdahulu menetapkan nilai berbeda, laporkan konflik dan gunakan keputusan yang disetujui. Jangan ubah schema atau security policy sendiri.

## 3. Reference documents and traceability

| Reference | Usage |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Scope, workflow dan code quality |
| [README.md](../../README.md) | Topologi dan operasi lokal |
| [PRD-00](../prd/00-project-overview.md) | Scope produk |
| [PRD-01](../prd/01-product-requirements.md) | FR-TKT-01–05, FR-CHK-01–06 |
| [PRD-02](../prd/02-business-rules.md) | BR-TKT, BR-CHK, recovery |
| [PRD-03](../prd/03-system-architecture.md) | Stateless/persistence, owner boundary |
| [PRD-04](../prd/04-database-architecture.md) | §8, §10, §11.6; DB-T31–34 |
| [PRD-05](../prd/05-api-contract.md) | §3/4/9/12.5/13.4; PUB-39–42, INT-26–32 |
| [PRD-06](../prd/06-security-architecture.md) | JWT, service/actor JWS, QR, authorization |
| [PRD-07](../prd/07-business-process-flow.md) | BP-12/16/17/19 |
| [PRD-08](../prd/08-development-roadmap.md) | RD-07, gates |
| [Phase 00](00-project-initialization.md) | Runtime/common utilities |
| [Phase 01](01-database-foundation.md) | Schema, pool, migration, test DB |
| [Phase 02](02-api-gateway-foundation.md) | Gateway registry, JWT/JWS helpers |
| [Phase 03](03-auth-and-user-service.md) | Current identity |
| [Phase 04](04-transport-service.md) | Assignment, check-in context, sold evidence |
| [Phase 05](05-booking-service.md) | Issuance eligibility and durable jobs |
| [Phase 06](06-payment-service.md) | Verified payment, confirmed booking, integration |

Traceability: RD-07; BP-12/16 and BP-17 owner subset; FR-TKT/FR-CHK; DB-T31–34; ARCH-T18–20/24; API-TEST-27–30; SEC-T17/42–44. Phase 08 owns public manifest composition. Catat source ID pada test evidence, tidak menghitung ulang test yang sama sebagai hasil independen.

## 4. Scope and out of scope

| Implement now | Defer/prohibit |
|---|---|
| Ticket issuance and receipt lookup | Public issue/reissue endpoint |
| Owner ticket list and detail JSON | PDF, email, push notification, UI scanner |
| QR generation, secure storage and validation | QR as bearer authentication, offline scan |
| Read-only validation and atomic check-in | Force check-in, reset USED, manual overrides |
| Activate actual Booking issuance dispatch/recovery | Direct Payment dependency in Ticket |
| Ticket owner projections, manifest rows, metrics | Public Aggregation composition until Phase 08 |
| Gateway activation PUB-39–42 | Extra route, database, worker ledger in Validation |
| Actual integration and concurrency tests | Production transactions, fabricated provider success |

## 5. Pre-implementation audit

Baca semua referensi, git status, branch, package lock, runtime, previous gate evidence, route registry, service key registry dan config. Jalankan baseline lint/test dan health check; laporkan hasil aktual. Audit migration checksum, SHOW CREATE TABLE, grants, unique index, FK lokal dan consistency CHECK pada ticket_db/test. Pastikan Booking memiliki INT-17/18, receipt validation dan `ISSUE_TICKETS` job yang durably committed bersama CONFIRMED; Payment/Transport tetap menjadi sumber fakta pembayaran/finalisasi. Periksa User INT-03, Transport INT-12/13 dan actor assertion. Jangan mengubah database sebelum mengetahui instance/lingkungan; jangan reset data atau membuat tiket manual di development untuk menutupi integrasi gagal. Bila kontrak berbeda, catat perbedaan dan block bagian terkait; jangan membuat endpoint baru diam-diam.

## 6. Technical specification and owner contracts

### 6.1 Topology

```mermaid
flowchart LR
    C[Customer] --> G[API Gateway :3000]
    O[Operator] --> G
    G --> T[Ticket Service :3006]
    G --> V[Ticket Validation :3007]
    V --> U[User Service :3002]
    V --> R[Transport Service :3003]
    V --> T
    T --> U
    T --> R
    T --> D[(ticket_db)]
    B[Booking Service :3004] -->|Issue or receipt| T
    T -->|Eligibility or owner projection| B
    P[Payment Service :3005] -->|Verified fact| B
    B -->|Finalize seats| R
    A[Aggregation :3008 - Phase 08] -.->|Read projections| T
```

Ticket owns issuance_operations, tickets, checkins. Booking owns orchestration and issuance_status. Transport owns inventory, schedule and operator assignment. User owns current account and role. Validation has no database credentials, sessions, persistent QR cache or jobs; uses signed REST clients. Payment must not issue directly. Aggregation only consumes minimized reads.

### 6.2 Database contract (no new tables)

| Table | Required implementation |
|---|---|
| `issuance_operations` | PK `id` stable issue operation; UQ booking_id; fingerprint, expected_count, confirmation_evidence, issued_at, created_at; UQ(id,booking_id) |
| `tickets` | UUID PK, composite issuance FK; unique booking_item_id, (booking_id,schedule_seat_id), ticket_number, qr_identifier; immutable passenger and trip snapshot; ISSUED/USED, issued_at, used_at, timestamps |
| `checkins` | PK id stable check-in operation; UQ ticket_id; composite FK(ticket_id,schedule_id); operator_id, fingerprint, checked_in_at, request_id, authorization_evidence, created_at |
| `schema_migrations` | Phase 01 metadata only |

Canonical column types, nullability, indices and FK are PRD-04 §8. Ensure UQ(id,schedule_id) in tickets for composite checkins FK. No cross-database FK or SQL. BINARY(32) use Buffer parameter, no string collation. Datetime UTC microsecond precision. One timestamp for used_at and checked_in_at. Index read paths: booking_id/id, customer_id/issued_at/id, schedule_id/status/seat_label, issued_at/id, used_at/id, checkins schedule/operator indexes as designed. No DDL in runtime, no SELECT * to DTO.

```mermaid
erDiagram
    ISSUANCE_OPERATIONS ||--|{ TICKETS : produces
    TICKETS ||--o| CHECKINS : consumed_once
```

### 6.3 Public API (through Gateway :3000)

All paths relative to `/api/v1`. Use PRD-05 shared data/error/meta envelope, request/correlation ID, appropriate status code and `Cache-Control: no-store`.

| ID | Method + path | Owner / authorization | Success |
|---|---|---|---|
| PUB-39 | GET `/bookings/:booking_id/tickets` | Ticket, CUSTOMER owner | 200 `{issuance_status,tickets:TicketSummary[]}` |
| PUB-40 | GET `/tickets/:ticket_id` | Ticket, CUSTOMER owner | 200 TicketOwner |
| PUB-41 | POST `/operator/tickets/validate` | Validation, active OPERATOR assigned | 200 ValidationResult |
| PUB-42 | POST `/operator/tickets/check-in` | Validation, active OPERATOR assigned | 200 CheckinReceipt |

PUB-41/42 body ScanInput only. PUB-42 requires `Idempotency-Key` UUID v4. Strictly reject extra state, operator_id, price, used_at or customer fields. Validate body and headers before owner work. No guest scan, ADMIN override, QR in URL, public POST issue or direct gateway mapping of internal path. UUID path parsing strict. Missing/invalid token 401; wrong role or unassigned 403; missing or foreign owner resource 404; invalid body per PRD-05; duplicate operation mismatch 409; upstream unavailable 503/504, malformed upstream 502. Do not collapse upstream error into empty list, invalid QR or successful receipt.

### 6.4 Internal API (direct :3006)

All paths relative to `/internal/v1`; allowlisted caller plus route-bound signed service assertion; actor assertion + original JWT for actor-scoped routes.

| ID | Method + path | Caller | Input / success |
|---|---|---|---|
| INT-26 | POST `/issuances` | Booking | IssueCommand / 201 or 200 IssueReceipt |
| INT-27 | GET `/issuances/:operation_id` | Booking | query booking_id / 200 IssueReceipt |
| INT-28 | POST `/tickets/resolve` | Validation | ScanInput + actor / ValidationProjection |
| INT-29 | POST `/tickets/check-in` | Validation | CheckinCommand + actor / CheckinReceipt |
| INT-30 | GET `/bookings/:booking_id/projection` | Aggregation | actor scope / `{tickets:TicketSummary[]}` |
| INT-31 | GET `/schedules/:schedule_id/manifest` | Aggregation | actor scope,page,limit / ManifestItem[] and pagination |
| INT-32 | GET `/metrics` | Aggregation | ADMIN scope,start_utc,end_utc / ticket counts |

Dependencies: INT-03 User current identity; INT-12/13 Transport assignment/context according to actual route ID in PRD-05; INT-17 Booking issuance eligibility; INT-18 Booking owner or admin projection (minimal fields). Validate response schema, identity and correlation. INT-26/27 are service-only (no fake customer JWT). INT-28/29 strictly Validation caller and OPERATOR actor. INT-30 customer owner/admin; INT-31 assigned operator; INT-32 admin. No broad internal read or SQL bridge. Preserve exact approved scope; if route registry differs, resolve before activation.

### 6.5 DTO and contract examples

Use canonical PRD-05 field names; examples are synthetic; generated identifiers are not real tickets.

```json
{
  "schema_version": 1,
  "operation_id": "a0000000-0000-4000-8000-000000000001",
  "booking_id": "a0000000-0000-4000-8000-000000000002"
}
```

IssueReceipt: `schema_version,operation_id,booking_id,outcome:"ISSUED",issued_at,tickets:[{id,booking_item_id,ticket_number}]`. Sort ticket receipt deterministically by booking_item_id; no QR or passenger data. Same receipt must retain timestamp and IDs across replay even after ticket USED. Receipt lookup validates matching booking_id; no empty success when not found.

IssuanceEvidence from Booking: `schema_version,booking_id,customer_id,schedule_id,reservation_id,status,issuance_status,confirmed_at,finalized_at,payment_id,verified_paid_at,trip_snapshot,items,finalize_operation_id`. Item = `id,schedule_seat_id,seat_label,passenger_name`. Ticket validates complete schema, matching booking, CONFIRMED, immutable trip, exact distinct items, finalized_at strictly before departure and committed finalization/paid evidence according to PRD-02. Do not add a direct Payment call or depend on current schedule availability for historical issuance. Booking must have validated exact SOLD ownership before exposing eligibility. If evidence contract lacks required facts, stop and reconcile, do not infer them.

TicketSummary: `id,ticket_number,booking_id,booking_item_id,schedule_id,seat_label,passenger_name,status,issued_at,used_at`. TicketOwner adds `trip_snapshot` (origin_city,destination_city,boarding_point,dropping_point,departure_at,arrival_at) and `qr_code`. ManifestItem: `ticket_number,passenger_name,seat_label,status,checked_in_at`. No QR in TicketSummary/Manifest/receipt.

ScanInput: `{schedule_id:UUID,qr_code:string}`. CheckinCommand: `{schema_version:1,operation_id:UUID,schedule_id:UUID,qr_code:string}`. Derive operator identity exclusively from verified actor. ValidationResult/Projection: `{valid:boolean,reason_code:string|null,ticket:ManifestItem|null,checked_at:Ts}`; invalid case ticket null. CheckinReceipt: `{operation_id,ticket_id,schedule_id,ticket_number,status:"USED",checked_in_at}`. Error codes use PRD-05 (including TICKET_ALREADY_USED, CHECKIN_CLOSED, INVALID_STATE, IDEMPOTENCY_CONFLICT where defined); confirm exact registry rather than inventing codes.

### 6.6 Issuance algorithm and Booking integration

1. Verify Booking service scope, command schema and stable UUIDs. Lookup existing committed receipt by operation/booking. Exact authorized replay may return persisted immutable receipt without reissuing or depending on a new eligibility read; different booking/operation conflict must not mutate. Compare stored identity and fingerprint of immutable evidence when available. No new op for same booking.
2. For new issue, read INT-17 outside transaction. Confirm committed CONFIRMED, complete matching item set, reservation/finalization evidence and historical timing. Current departure already passed is allowed for historical recovery if prior finalization was valid; it does not reopen check-in. Reject nonconfirmed 409 INVALID_STATE. Unknown/malformed evidence fails closed.
3. Canonical fingerprint (SHA-256 using approved serialization) binds booking identity, immutable confirmation/finalization and passenger/trip snapshot/item set in stable order. Exclude mutable issuance status or current time. Persist only minimized confirmation evidence; never credentials or checkout data. Use schema_version contract.
4. Generate UUID per ticket, unique display-safe random ticket_number within CODE(40), independent `crypto.randomBytes(32)` QR per ticket. Use DB unique constraints, no sequential secret or hash of passenger ID. Bound collision retries (proposed max 3 full batch attempts); classify duplicate key before retry; booking/item collision is not random collision.
5. Begin local transaction; insert issuance_operations with expected_count and same issue timestamp; insert all ticket rows; verify exact count and set, status ISSUED, used_at NULL. Commit all-or-nothing. On duplicate operation/booking rollback and fetch existing receipt on fresh connection, compare identity. On random collision rollback entire batch, regenerate within approved bound. On unknown commit query receipt first; do not blindly create new op. No HTTP calls in transaction.
6. Return receipt only after proven commit; 201 new, 200 replay. INT-27 returns same durable evidence. No partial batch success. If inconsistency in persisted batch, safe error and investigation, no silent repair.
7. Booking activates existing `ISSUE_TICKETS` job. Use stable booking_operations ID and same command; call INT-26, on unknown outcome query INT-27 with booking_id, retry same identity with fresh service assertion. Validate exact receipt set (one distinct ticket per expected item), count, booking_id, operation_id and timestamp before committing issuance_status ISSUED + operation/event/job under current lease. Do not trust HTTP 200 alone.
8. Technical failure preserves CONFIRMED and PENDING; after bounded recovery/definitive inconsistency use RETRY_REQUIRED and NEEDS_REVIEW per PRD-02/08. No payment reversal, seat release, deletion or new operation ID. Enable previously deferred jobs through approved recovery procedure, not resetting DONE or extending deadline. No new recovery table in Ticket.

```mermaid
sequenceDiagram
    participant B as Booking Worker
    participant BD as booking_db
    participant T as Ticket
    participant TD as ticket_db
    B->>BD: Claim stable ISSUE_TICKETS job
    B->>T: INT-26 IssueCommand
    T->>B: INT-17 committed evidence
    B-->>T: CONFIRMED and exact finalized items
    T->>TD: TX receipt and all tickets
    TD-->>T: Commit
    alt Response received
        T-->>B: IssueReceipt
    else Response lost or timeout
        B->>T: INT-27 same operation ID and booking_id
        T-->>B: Stored receipt or retryable uncertainty
    end
    B->>BD: Validate exact receipt and lease; mark ISSUED
```

### 6.7 Customer ticket access

PUB-39: authenticate CUSTOMER, verify current active identity with User, call INT-18 minimal owner projection even if no ticket exists. Return explicit issuance_status from Booking and authoritative TicketSummary list sorted deterministically. A pending issuance with empty list is valid; committed tickets may already exist while Booking receipt status still PENDING due to asynchronous delivery. Do not forge ISSUED or hide actual owner tickets; if Booking claims ISSUED but batch is missing/incomplete, report inconsistency/error, never fabricate records. Dependency failure is not empty response.

PUB-40: authenticate active CUSTOMER, query scoped ticket_id and customer_id; foreign/nonexistent same 404. Owner-only trip snapshot and canonical QR. Ticket's immutable customer_id is ownership fact; when required by approved projection policy, verify Booking owner via INT-18. Do not expose contact, internal evidence, fingerprints or authorization metadata. Admin can read summaries through Phase 08 only, not owner QR. A used ticket remains visible to its owner, does not become valid again.

### 6.8 QR generation and validation

Use `node:crypto` randomBytes(32); encode `buffer.toString('base64url')`. Validate exact regex `[A-Za-z0-9_-]{43}`, decode 32 bytes, re-encode and require exact match (Node decoder can accept noncanonical input). Case-sensitive; no trimming or fallback to ticket_number. Store Buffer in `qr_identifier BINARY(32)`. Return QR only on PUB-40; never in logs, traces, headers, URLs, receipts, metrics, manifest or test reports. QR is an opaque locator, not authentication or signed JWT. Rendering QR image is a later client concern; use JSON value in Postman without exporting it. Raw QR at rest is a documented MVP residual risk; restrict grants/backups and never introduce column encryption/hash migration without approval.

### 6.9 Validation Service (stateless)

Verify access JWT RS256, OPERATOR role, active identity INT-03 and assigned schedule context INT-13 (or approved INT-12 for assignment). Deny before QR lookup if not authorized. For new scan, call INT-28 with signed service and actor assertions binding method/path/body and original access JWT. Ticket independently repeats identity and schedule authorization. Read ticket by binary identifier and compare requested schedule, status, current schedule and time. Compute valid only when ISSUED, PUBLISHED, within window and authorized. Return minimal ManifestItem on success; invalid QR/wrong schedule/used/closed returns valid false with safe reason and null ticket; no passenger leak. Validation read-only: no INSERT, UPDATE or check-in job. No caching assignment or QR across requests. Dependency failure 503/504; never valid false to conceal infrastructure failure.

### 6.10 Atomic check-in, replay and concurrency

PUB-42 validates UUID v4 Idempotency-Key and same ScanInput; delegates INT-29 with operation_id equal to key. Both Validation and Ticket verify active OPERATOR and current assignment; Ticket is authoritative. For historical replay, do not reject solely on departure/status/window at facade before checking receipt; current identity and assignment still mandatory. No new check-in permitted outside valid window. A prior validate success grants no later permission.

Ticket retrieves fresh authorization and schedule evidence outside SQL transaction; verify matching schedule/operator, source timestamps, PUBLISHED for new mutation, approved time window. Use freshness budget from decision log; check expiry again after lock acquisition. If stale, rollback and refresh outside transaction or fail closed; do not hold lock while calling remote services. Revocation cross-database cannot be atomic with local commit; audit bounded evidence and reject new requests after revocation observed. Historical receipt replay requires current assignment, active identity and matching operation/operator/schedule/QR identity, even if time window closed. No PII on mismatch.

Transaction pseudocode (adapt exact repository conventions):

```text
verify signed caller and actor; validate operation ID and ScanInput
fetch current authorization context; reject unauthorized
begin local transaction
  lock matching ticket row by QR and schedule (no remote calls)
  read operation receipt by operation_id
  if existing: verify fingerprint and authorized historical access
               return immutable receipt after transaction
  verify fresh context and actual DB UTC now
  verify ticket ISSUED, schedule PUBLISHED, within window
  conditional UPDATE ticket ISSUED -> USED
  require affectedRows = 1
  INSERT checkins with same timestamp and minimal authorization evidence
commit
return receipt only after committed outcome
```

Fingerprint binds stable operation identity, authenticated operator ID, ticket ID and schedule ID; QR match via binary lookup, no raw QR persisted in evidence. Same key with different payload/actor returns conflict (or authorization denial first); never leaks existing receipt. Independent key on USED returns 409 TICKET_ALREADY_USED; same key exact replay 200 original receipt. Operation ID uniqueness also covers concurrent use of same key on different tickets; duplicate insert triggers rollback of entire transaction, then resolve stored receipt under authorization. Unknown commit => read receipt using same key and compare identity; if still uncertain return safe retryable error, not a new ID.

```sql
UPDATE tickets
SET status = 'USED', used_at = ?, updated_at = ?
WHERE id = ? AND schedule_id = ? AND status = 'ISSUED';
-- Require affectedRows = 1. INSERT checkins with identical used timestamp
-- in the same local transaction. Rollback both if either fails.
```

Use local locks and unique(ticket_id), PK(checkins.id). Deadlock/lock timeout rollback and bounded same-key retry after refreshing evidence. Capture UTC_TIMESTAMP(6) after lock before update; avoid application clock or client time as authority. No reactivation, force check-in or status auto-expiry. Check-in evidence contains actor/assignment reference and checked_at only; no tokens, QR or raw upstream body. Do not treat scanner's own clock as proof.

```mermaid
sequenceDiagram
    actor O as Operator
    participant G as Gateway
    participant V as Validation
    participant U as User
    participant R as Transport
    participant T as Ticket
    participant D as ticket_db
    O->>G: PUB-42 ScanInput + UUID key + JWT
    G->>V: Validated route
    V->>U: Current identity
    V->>R: Assignment context
    V->>T: INT-29 signed command and actor
    T->>U: Recheck identity
    T->>R: Recheck assignment and schedule
    T->>D: TX lock ticket and inspect receipt
    alt Exact authorized replay
        D-->>T: Original receipt
    else New eligible ticket
        T->>D: Atomic USED and checkins insert
        D-->>T: Commit
    else Used or ineligible
        D-->>T: No mutation; conflict
    end
    T-->>V: Receipt or safe error
    V-->>G: Response
    G-->>O: Response
```

### 6.11 Read projections for Phase 08

INT-30: customer owner or admin scoped via Booking INT-18; verify current identity, ownership before listing. Return TicketSummary only, authoritative empty result if no issued tickets. INT-31: active assigned operator, fresh assignment per PRD-06, bounded pagination per PRD-05, sort seat_label ASC,id ASC, minimum ManifestItem only; include issued and used, no raw QR/contact/payment; coverage ISSUED_TICKETS communicated by Aggregation in Phase 08. INT-32: active ADMIN actor; validate bounded half-open UTC range `[start_utc,end_utc)`. Count actual tickets by issued_at and check-ins by used_at, not booking count or gross payment. Return approved metric keys `tickets_issued`, `checkins`; zero only on authoritative successful query. Avoid SQL cross schema and per-row network calls. No public manifest/dashboard activation in Phase 07.

### 6.12 Configuration, errors, health and operations

Reuse existing config and common helpers; exact names follow Phase 00–06 env contract. Example (proposed additions only, no secrets):

```env
# Ticket Service
PORT=3006
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=ticket_db
DB_USER=ticket_app
DB_PASSWORD=
INTERNAL_HTTP_TIMEOUT_MS=3000
CHECKIN_WINDOW_MINUTES=60
# Proposed freshness budget, confirm decision before using
CHECKIN_AUTH_EVIDENCE_MAX_AGE_MS=5000
# Ticket Validation Service (separate .env, no DB_ variables)
# PORT=3007
```

User/Booking/Transport/Ticket fixed internal base URLs, service public/private key file paths and access public key config per Phase 02/03. Never use shared all-powerful private key. Health live=process available, ready=local config/key/DB prerequisites and phase activation as appropriate; avoid cyclic downstream health calls. Gateway activates PUB-39–42 only after actual service tests; Aggregation routes remain unavailable. Timeouts bounded, no automatic unbounded retry, no retry 401/403. Log operation ID and sanitized status, no QR or passenger name. Track issuance latency, pending/retry_required age, check-in conflicts, dependency errors; avoid sensitive/high-cardinality metric labels. Graceful shutdown closes DB pool and lets Booking jobs recover by lease; stateless service has no durable recovery worker.

## 7. Directory and file structure

Target, adapt to existing approved repository; do not create duplicate abstractions.

```text
apps/
├── ticket-service/
│   ├── package.json
│   ├── .env.example
│   ├── migrations/                  # existing Phase 01
│   ├── seeds/                       # no fabricated successful tickets
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── validators/
│   │   ├── middlewares/
│   │   ├── services/
│   │   │   ├── issuance.service.js
│   │   │   ├── ticket.service.js
│   │   │   ├── validation.service.js
│   │   │   ├── checkin.service.js
│   │   │   └── projection.service.js
│   │   ├── repositories/
│   │   ├── clients/                # booking, user, transport
│   │   └── security/               # QR helper if needed
│   └── tests/
├── ticket-validation-service/
│   ├── package.json
│   ├── .env.example
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── validators/
│   │   ├── middlewares/
│   │   ├── services/               # stateless scan coordination
│   │   └── clients/                # ticket, user, transport
│   └── tests/
├── booking-service/               # activate existing issuance handler/client
└── api-gateway/                   # activate existing route registry
```

Controller parses validated HTTP, service owns domain decisions, repository parameterized SQL with transaction connection, clients own transport/security, DTO builders allowlist fields. Reuse common error, correlation, JWS and pool utilities; never move domain logic to shared package. Validation must have no DB driver/pool imports, migration, repository, check-in ledger or persisted state.

## 8. Ordered implementation tasks

| ID | Action | Evidence / stop condition |
|---|---|---|
| TKT-01 | Audit prior gate, schema, runtime and security contracts | Baseline tests, schema/grants and discrepancy log |
| TKT-02 | Configure both services, fixed clients and validators; reuse common helpers | Invalid config fails safely; no DB in Validation |
| TKT-03 | Implement ticket repositories, QR codec and DTO builders | Parameterized SQL, no raw QR in projections |
| TKT-04 | Implement atomic issuance and receipt lookup INT-26/27 | Two-item batch, rollback, replay and collision tests |
| TKT-05 | Enable Booking durable issue handler with exact receipt matching | Same op after restart, no status regression |
| TKT-06 | Implement customer reads PUB-39/40 | Owner authorization and pending issuance behavior |
| TKT-07 | Implement read-only INT-28 and PUB-41 with active assigned operator | No data mutation, correct reason/result |
| TKT-08 | Implement atomic INT-29 and PUB-42 | Concurrency, exact replay, unknown commit recovery |
| TKT-09 | Implement INT-30–32 owner projections | Scope, pagination, timestamp metrics and no QR |
| TKT-10 | Activate four gateway routes; run actual payment-to-ticket chain | Real Sandbox evidence and two tickets; Phase 08 still disabled |
| TKT-11 | Audit security, clean code, failure recovery, docs and test report | Acceptance gate; stop at READY_FOR_REVIEW |

## 9. Business rules and transaction boundaries

| Operation | Local atomic boundary | Invariant |
|---|---|---|
| Issue | issuance_operations + all tickets | All or none, exact item count, one batch |
| Booking receipt | booking root + operation evidence + event + job under lease | ISSUED only after full matching receipt |
| Validate | Read-only | Never consumes ticket |
| Check-in | Lock ticket, conditional USED + checkins | At most one successful mutation, timestamp match |
| Replay | Existing immutable receipt, authorized access | Never extends window or issues new ticket |
| Projections | Owner-local reads | No mutation; zero distinct from missing source |

```mermaid
stateDiagram-v2
    [*] --> ISSUED: Confirmed booking batch committed
    ISSUED --> USED: Atomic eligible check-in
```

Booking issuance lifecycle NOT_REQUESTED → PENDING → ISSUED or RETRY_REQUIRED; recovery may restore pending work following approved policy and same identity. Ticket remains ISSUED after departure if unused; eligibility is computed. Never mark USED on validate or automatically on departure. Booking CONFIRMED remains unchanged on issuance technical failure. No distributed transaction, remote call under SQL lock or write to another owner's DB. Do not assume DB time proves external authorization remained unchanged after read; bounded freshness and audit mitigate, not eliminate race.

## 10. Security requirements

- Access JWT RS256, approved 15 min TTL; verify issuer/audience/type/expiry/role and original token at each actor hop. Signed service/actor assertions per PRD-06 (max 60s, bound method/target/body/actor, narrow allowlist). New signature per retry, stable business operation ID. Service-only issue scope no fabricated actor. Deny by default.
- Verify current identity and assignment before any QR/passenger disclosure, including replay; role claim alone insufficient. Owner checks at Ticket, not only Gateway. Protect admin metrics and manifest from customer and unrelated operator.
- Enforce request size, rate limits from Phase 02/03 (scan/check-in proposed 60/min/operator), strict input and parameterized query. Never trust client-supplied operator, status, price, check-in timestamp or evidence. QR canonical decoding required. No raw QR in log/error/URL/receipt/projection/export. Cache-Control no-store.
- Private internal ports, TLS for non-loopback, fixed origins, no redirects or arbitrary host, safe error mapping, least privilege DB grants; isolate test keys and schema. Do not log JWT/JWS or password/secret. Raw QR storage is residual risk, restrict DB backups and access; do not claim at-rest column encryption.
- Check-in receipt authorization evidence minimized, traceable, no raw token/QR. No unaudited repair, force use, delete or reissue. Check dependencies fail closed and preserve durable evidence. Tests do not weaken runtime flags.

## 11. Testing scenarios and evidence expectations

Use unit tests for codec, DTO, state guards and fingerprint; HTTP integration with real services and isolated MySQL test schemas; concurrent operations on independent connections with barriers; fault injection for transport/commit loss and worker crash only in isolated test. Actual Sandbox chain required for RD-07. Use synthetic schedules inside/outside window (create schedule with valid timestamps, controlled clock only in test); never change production/server clock or bypass guard for demo. Capture redacted request IDs, operation IDs, counts, timestamp evidence, exit codes and test logs. QR tokens and credentials never exported. PASS/FAIL/BLOCKED/SKIPPED must reflect actual execution, not planned outcomes.

| ID | Scenario | Expected result |
|---|---|---|
| TK-T01 | Issue confirmed one item | One receipt and one ticket |
| TK-T02 | Issue confirmed two items | Exact two tickets, one batch |
| TK-T03 | PENDING_PAYMENT eligibility | Reject; zero tickets |
| TK-T04 | CONFIRMING eligibility | Reject; zero tickets |
| TK-T05 | PAYMENT_EXCEPTION eligibility | Reject; zero tickets |
| TK-T06 | Payment success without finalized evidence | Reject; no issue |
| TK-T07 | Mismatched booking ID or missing snapshot | Fail closed |
| TK-T08 | Duplicate booking item or seat ID | Reject entire batch |
| TK-T09 | Finalized after departure | Reject |
| TK-T10 | Valid prior finalization, recovered after departure | Historical issuance; no check-in entitlement |
| TK-T11 | Error inserting second ticket | Full rollback including receipt |
| TK-T12 | Replay same issue operation | Same ticket IDs and issued_at |
| TK-T13 | Concurrent same issue operation | Single batch, same receipt |
| TK-T14 | Different operation for existing booking | Conflict, no second batch |
| TK-T15 | Existing operation with different booking | Conflict, no disclosure |
| TK-T16 | Random QR/ticket number collision | Bounded regeneration or safe failure; no partial batch |
| TK-T17 | Issue commit then response lost | INT-27 recovers exact receipt |
| TK-T18 | Receipt lookup wrong booking | No receipt disclosure |
| TK-T19 | Booking receives partial/wrong receipt | Does not mark ISSUED |
| TK-T20 | Booking worker restart after Ticket commit | Same op, durable receipt reused |
| TK-T21 | Ticket unavailable | CONFIRMED unchanged, issuance pending/retry required |
| TK-T22 | Stale worker lease after remote issue | Cannot mark local job done |
| TK-T23 | QR codec canonical 32-byte roundtrip | 43 chars, exact roundtrip |
| TK-T24 | QR padded/noncanonical/invalid length | Rejected |
| TK-T25 | Case-changed QR | Not resolved as same identifier |
| TK-T26 | Owner ticket list before issuance | Empty plus actual issuance status |
| TK-T27 | Owner detail | Exact snapshot and QR only on detail |
| TK-T28 | Foreign ticket/booking ID | Uniform 404 |
| TK-T29 | Admin requests owner QR | Denied |
| TK-T30 | Valid active assigned operator scan | Valid true, no mutation |
| TK-T31 | Unknown QR | Invalid, ticket null |
| TK-T32 | Wrong schedule | Invalid, ticket null |
| TK-T33 | Unassigned operator | 403 before QR disclosure |
| TK-T34 | Inactive operator or wrong role | Denied |
| TK-T35 | Scan before start window | Invalid, no mutation |
| TK-T36 | Scan at start boundary | Valid if other guards hold |
| TK-T37 | Scan at exact departure or later | Invalid |
| TK-T38 | Cancelled/departed schedule | No new check-in |
| TK-T39 | Dependency unavailable during scan | 503/504 not invalid QR |
| TK-T40 | Valid check-in | USED and single checkins row |
| TK-T41 | Check-in without prior validate | Allowed if all guards pass |
| TK-T42 | Validate then revoke assignment | Check-in denied |
| TK-T43 | Two concurrent different keys, same ticket | One mutation; other 409 |
| TK-T44 | Concurrent same key and payload | One mutation, same receipt |
| TK-T45 | Same key changed schedule/QR/operator | Conflict or prior auth denial |
| TK-T46 | New key against USED | 409 TICKET_ALREADY_USED |
| TK-T47 | Exact replay after departure, still assigned | Original receipt, no mutation |
| TK-T48 | Replay after operator disabled/unassigned | Denied |
| TK-T49 | Check-in insert fails after UPDATE | Entire TX rolled back |
| TK-T50 | Check-in committed but response lost | Same key recovers original receipt |
| TK-T51 | Context stale while waiting on lock | Refresh outside TX or fail closed |
| TK-T52 | Internal caller or actor assertion forged | 401/403; no mutation |
| TK-T53 | Internal routes through Gateway | Blocked |
| TK-T54 | SQL injection and malformed payload | Safe rejection, no unintended reads |
| TK-T55 | Manifest assigned operator and paging | Only issued/used minimum fields |
| TK-T56 | Manifest wrong operator | Denied |
| TK-T57 | Ticket metrics half-open range | Exact issued/check-in counts, zero on real empty range |
| TK-T58 | Projection dependency unavailable | Explicit failure, not fabricated empty |
| TK-T59 | Logs, receipts, manifest, list audit | No QR, token, contact or secrets |
| TK-T60 | Validation database dependency audit | No DB access or stored check-in state |
| TK-T61 | Real Sandbox two-seat payment to tickets | CONFIRMED, exact SOLD items, two tickets and ISSUED |
| TK-T62 | Full Gateway check-in after issuance | Operator validates and uses once; second key denied |

For collision and uncertain commit tests, inject controlled failure in test only; production RNG and SQL cannot be replaced by deterministic fixtures. Assert row counts and exact IDs/timestamps using test-only DB audit; do not expose QR. Restore fixtures and stop spawned processes. Separate test totals by unit/integration/concurrency/Sandbox; do not claim full Phase 09 suite has run.

## 12. Acceptance criteria

| ID | Required result |
|---|---|
| TKT-AC01 | Both services start independently on 3006/3007, correct health, only four approved public routes activated; seven internal contracts verified |
| TKT-AC02 | Actual paid two-item confirmed booking issues exactly two unique tickets atomically; nonconfirmed rejected |
| TKT-AC03 | Receipt replay, lost response, restart and Booking lease recovery preserve IDs and correct issuance_status |
| TKT-AC04 | Owner list/detail correct, pending state explicit, QR only owner detail; no unauthorized disclosure |
| TKT-AC05 | Stateless validate read-only; active assigned operator and window enforced, upstream failures fail closed |
| TKT-AC06 | Atomic check-in proven with independent concurrent connections; same-key replay returns original, different key cannot consume twice |
| TKT-AC07 | Internal projections authorized/minimal, metric boundaries and manifest scope correct |
| TKT-AC08 | Security, schema isolation, redaction, lint and tests verified; no new infrastructure or duplicate domain code |
| TKT-AC09 | RD-07 evidence report, docs/progress/decision updates and no unresolved mandatory gate; stop for approval |

## 13. Definition of Done and rollback

Code only within approved scope: Ticket, Validation, necessary Booking issuance handler/Gateway activation and reused common security fixes justified by audit. All tests mandatory for this phase pass or report BLOCKED with evidence; do not label phase complete if required Sandbox chain unavailable. No unapproved schema/API changes. Review git diff for duplicated business rules, dead code, unnecessary abstractions, secrets and unsafe fixtures. Document actual npm commands, service startup, Postman steps, config keys (not values), schema verification, test outcomes and known limitations. Record changed files and approval state.

Rollback: disable new gateway routes and issuance dispatch safely without deleting committed tickets/checkins, changing CONFIRMED or reopening SOLD seats; keep stable pending operation IDs and recover later. Do not rollback by resetting DB or marking USED back to ISSUED. If code/schema compatibility issue, stop mutations, preserve evidence and request reviewed remediation. Test rollback in isolated environment. Do not undo unrelated user changes.

## 14. Approval checkpoint and handoff

Submit summary with actual PASS/FAIL/BLOCKED/SKIPPED, commands and redacted evidence, changed files, route coverage, actual Sandbox proof, concurrency result, schema/grants, remaining risk and proposed decisions. Update `docs/progress/development-progress.md` and `docs/progress/decision-log.md` during actual implementation (create only if approved workflow requires). Keep specification READY_FOR_REVIEW separate from implementation status; approval not inferred from request for next PRD.

Handoff Phase 08: publish exact INT-30/31/32 DTOs, pagination and metrics, Booking issuance status semantics, authorization and failure mapping. Aggregation consumes read-only projections, never raw QR or database access. Open decisions: check-in freshness budget and timing defaults; raw QR storage residual risk; bounded collision retries; recovery after departure; confirm actual Sandbox gate and runtime environment. If evidence cannot be established, document blocker and do not proceed to Phase 08 implementation. Next specification: `08-aggregation-service.md`.
