# Phase 04 — Transport Service

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/04-transport-service.md` |
| Status | READY_FOR_REVIEW — specification only, not implementation evidence |
| Previous | `03-auth-and-user-service.md` |
| Next | `05-booking-service.md` |
| Gate | RD-04 |
| Technology | Node.js, Express.js, MySQL InnoDB, mysql2/promise, raw SQL, REST, JWT/JWS |
| Scope | Transport Service :3003, 18 public routes, 11 internal routes |

## 1. Objective

Implementasikan Transport Service sebagai pemilik tunggal master armada, layout kursi, rute berarah, jadwal, harga, inventaris kursi, reservasi, dan penugasan operator. Sistem single operator: admin menentukan perjalanan; customer hanya memilih perjalanan yang telah tersedia. Service ini menjadi sumber kebenaran ketersediaan dan tarif yang digunakan Booking pada Phase 05, serta penyedia projection bagi Aggregation pada Phase 08.

Deliverable fase ini meliputi REST API administrasi yang terhubung ke Gateway dan User nyata, transaksi SQL lokal yang menghindari overlap armada serta double booking, bukti operasi kursi yang durable dan idempotent, lifecycle jadwal, projection pencarian/assignment/metrics, serta pengujian concurrency menggunakan koneksi MySQL independen. Jangan menghasilkan booking, payment atau tiket palsu untuk menyatakan integrasi selesai. Dokumen ini bukan perintah eksekusi kode sekarang.

## 2. Prerequisites and approved decisions

- [ ] Pengguna memerintahkan eksekusi Phase 04; Phase 00–03 telah APPROVED berdasarkan bukti aktual, bukan status dokumen.
- [ ] Baca AGENTS, decision log, progress, seluruh referensi yang relevan, audit branch/status serta perubahan pengguna. Tidak melakukan reset, commit, push, atau destructive migration tanpa izin.
- [ ] `transport_db` dan `transport_db_test` mempunyai 11 tabel sesuai PRD-04, migration checksum benar, constraint/index efektif, seed yang aman dan akun runtime terisolasi.
- [ ] Auth, User dan Gateway telah berfungsi nyata: JWT verifier, INT-03 identity, service/actor JWS, route allowlist, error envelope, request tracing, dan status aktivasi route.
- [ ] Verifikasi versi MySQL, isolation level, UTC, format UUID/MONEY/TS, collation, port dan timeout aktual; pertahankan keputusan yang sudah disetujui.
- [ ] Kunci service runtime dan fixture dipisah; caller keys bagi Booking, Aggregation, Validation dan Ticket yang belum aktif hanya tersedia dalam test harness, bukan runtime mock.
- [ ] RD-D04 (business defaults) ditinjau sebelum implementasi; RD-D09 (cancellation guard) harus diselesaikan sebelum mengaktifkan published cancellation yang ambigu. Jika belum disetujui, gunakan deny-by-default dan catat blocker untuk bagian tersebut.

| ID | Decision / proposed default | Source |
|---|---|---|
| TR-D01 | Single operator, route directed, one fleet/route per schedule, fixed IDR fare | PRD-00/02 |
| TR-D02 | 1–4 seats per booking; hold TTL 900s; cutoff 900s; check-in window 3600s | RD-D04, proposal |
| TR-D03 | Fleet capacity operational cap 100 seats; no new schema constraint without approval | PRD-05, proposal |
| TR-D04 | Schedule overlap interval [departure, arrival); all writers lock fleet | PRD-02/04 |
| TR-D05 | Schedule snapshots immutable after publish; master change never rewrites history | PRD-02/04 |
| TR-D06 | Seat ownership only via Booking INT-07–11; immutable operation receipt | PRD-04/05 |
| TR-D07 | Expired HELD remains unavailable; never release on time alone | BR-SEAT-04/BR-CLS-05 |
| TR-D08 | Lifecycle scanner bounded; proposed 30s interval and batch 100, configurable and measured | PRD-02/08; proposal specific to Transport |
| TR-D09 | Cancellation with uncertain cross-domain evidence fails closed; conservative draft-only cancel until published guard approved | RD-D09; proposal, feature gate |
| TR-D10 | Retry only known rolled-back deadlock/lock wait, proposed max 2 retries with jitter; uncertain commit requires receipt recovery | PRD-04; proposal |
| TR-D11 | Public search data via Aggregation; Transport owner projections tested internally in this phase | PRD-05/08 |

Proposals require user approval and test evidence. If canonical docs conflict, report BLOCKED or request a narrowly scoped decision; do not silently modify schema, contract, lifecycle or authorization.

## 3. Reference documents and traceability

| Reference | Usage |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Agent workflow, code standards, approval |
| [README.md](../../README.md) | Architecture and local operations |
| [PRD-00](../prd/00-project-overview.md) | Single operator, actors, scope |
| [PRD-01](../prd/01-product-requirements.md) | FR-TRN-01–11, FR-SRC owner projection subset |
| [PRD-02](../prd/02-business-rules.md) | BR-TRN-01–14, BR-SRC-01–05, BR-SEAT-01–07, BR-CLS-05 |
| [PRD-03](../prd/03-system-architecture.md) | Transport owner, REST communication, ARCH-T07–09 |
| [PRD-04](../prd/04-database-architecture.md) | transport_db §5, lock order §11, DB-T07–19 |
| [PRD-05](../prd/05-api-contract.md) | PUB-08–25, INT-04–14, schemas and error contract |
| [PRD-06](../prd/06-security-architecture.md) | Actor identity, service assertion, allowlist, SEC-T28/29 |
| [PRD-07](../prd/07-business-process-flow.md) | BP-03–06, BP-07/08 owner subset, BP-11/13/16 owner contracts |
| [PRD-08](../prd/08-development-roadmap.md) | RD-04, RD-D04, RD-D09 and phase gate |
| [Phase 00](00-project-initialization.md) | Monorepo, configuration and common HTTP helpers |
| [Phase 01](01-database-foundation.md) | Schema, seed, pool, transaction helper |
| [Phase 02](02-api-gateway-foundation.md) | Gateway registry, security helpers, activation |
| [Phase 03](03-auth-and-user-service.md) | Active identity, INT-03, real Auth/User integration |

Preserve baseline of 8 microservices + Gateway, 5 logical databases and 80 business endpoints (47 public/33 internal). No new transport endpoint or table without approved contract change.

## 4. Scope and out of scope

| In scope | Out of scope |
|---|---|
| Admin create/read/update/deactivate fleet and route; layout replacement | Physical delete of referenced master, free-form customer routes, segment fares |
| Draft schedule, snapshot, inventory, publish, guarded cancel, clock transitions | Reschedule after publication, refund, trip replacement automation |
| Active operator assignment/revocation | Ticket scan/check-in persistence, operator accounts provisioning |
| Internal trip/seat projection, assignment context, metrics | Public search composition, customer history/dashboard implementation |
| Hold, evidence lookup, finalize and release owner APIs | Booking orchestration, payment initiation, provider webhook or ticket issuance |
| MySQL local transactions and immutable receipts | Cross-schema SQL, distributed SQL transaction, Redis, message broker |
| Real Gateway/User integration; signed future-caller fixtures | Fake production caller, frontend, GPS, dynamic pricing, promo |

## 5. Pre-implementation audit

| Audit | Required evidence |
|---|---|
| Repository | Current branch/status, workspace and existing Transport files; identify reusable helpers |
| Previous phase | Approval/evidence, real login for admin/operator, active identity lookup |
| Database | Schema manifest, 11 tables, FK/UQ/CHECK/index inspection, migration ledger, test credentials |
| Runtime | Node/npm/MySQL versions, UTC session, SQL mode, connection pool, readiness and port 3003 |
| Security | Access JWT verifier, service/actor signing helpers, key registry and per-route scopes |
| Seed | Synthetic bus/travel layout, routes, future draft/published fixtures, active/disabled operators |
| Contract | Registry matches 18 PUB and 11 INT routes, no wildcard public forwarding |
| Business decisions | Max seats, TTL, cutoff, scanner, published cancellation, normalized city policy |

Audit read-only first. Verify current DB names, users and host; all destructive test setup must use dedicated test credentials and explicit `_test` schemas. Do not reinitialize or overwrite development data to fix tests. Capture sanitized commands/output; do not log passwords, PEM or service assertions.

## 6. Technical specification and owner contracts

### 6.1 Topology and authority

```mermaid
flowchart LR
    C[Admin client / Postman] -->|PUB-08–25| G[Gateway :3000]
    G -->|Bearer JWT| R[Transport :3003]
    R -->|INT-03 signed identity| U[User :3002]
    R -->|Own connection pool| D[(transport_db)]
    B[Booking :3004 future] -.->|INT-07–11| R
    A[Aggregation :3008 future] -.->|INT-04–06,12,14| R
    T[Ticket / Validation future] -.->|INT-12–13| R
    W[Local lifecycle scanner] --> R
```

Solid links are real integrations in Phase 04. Dashed callers are owner contracts exercised with isolated signed test fixtures until their own implementation phases. Transport does not read user_db, booking_db, payment_db or ticket_db directly. No Payment→Transport route. No callback to Booking/Payment while a SQL lock is held. Gateway does not route `/internal/v1`.

### 6.2 Public route inventory (prefix `/api/v1`)

All routes require active ADMIN; destination validates access JWT and current identity using INT-03, not only Gateway role. Use exact contract names; no generic admin CRUD catch-all.

| ID | Method | Path | Input | Success |
|---|---|---|---|---|
| PUB-08 | POST | `/admin/fleets` | FleetCreate | 201 Fleet |
| PUB-09 | GET | `/admin/fleets` | page,limit,status?,vehicle_type? | 200 Fleet[] |
| PUB-10 | GET | `/admin/fleets/:id` | UUID | 200 Fleet |
| PUB-11 | PATCH | `/admin/fleets/:id` | name?,status? | 200 Fleet |
| PUB-12 | PUT | `/admin/fleets/:id/layout` | Layout | 200 Fleet |
| PUB-13 | POST | `/admin/routes` | RouteCreate | 201 Route |
| PUB-14 | GET | `/admin/routes` | page,limit,status?,origin_city?,destination_city? | 200 Route[] |
| PUB-15 | GET | `/admin/routes/:id` | UUID | 200 Route |
| PUB-16 | PATCH | `/admin/routes/:id` | origin_city?,destination_city?,boarding_point?,dropping_point?,status? | 200 Route |
| PUB-17 | POST | `/admin/schedules` | ScheduleCreate | 201 AdminSchedule DRAFT |
| PUB-18 | GET | `/admin/schedules` | page,limit,status?,route_id?,fleet_id?,from?,to? | 200 AdminSchedule[] |
| PUB-19 | GET | `/admin/schedules/:id` | UUID | 200 AdminSchedule |
| PUB-20 | PATCH | `/admin/schedules/:id` | SchedulePatch | 200 AdminSchedule |
| PUB-21 | POST | `/admin/schedules/:id/publish` | {} | 200 AdminSchedule |
| PUB-22 | POST | `/admin/schedules/:id/cancel` | {} | 200 AdminSchedule if permitted |
| PUB-23 | GET | `/admin/schedules/:id/operators` | page,limit | 200 active assignment list |
| PUB-24 | PUT | `/admin/schedules/:id/operators/:operator_id` | {} | 200 assigned=true |
| PUB-25 | DELETE | `/admin/schedules/:id/operators/:operator_id` | — | 200 assigned=false |

Use PRD-05 pagination defaults/max, response envelope and validation; stable order fleet_code/id, route_code/id, departure_at/id, operator_id respectively. Apply filters before pagination. For fleet list with seats, paginate parent IDs then fetch bounded layout rows, not join-pagination over seat rows. Validate enum and date inputs; parameterize values and allowlist dynamic SQL identifiers. Mutations return DTO, never raw row. No universal idempotency ledger for admin CRUD; code unique constraints and state guards apply. If create response is lost, query existing code or authorized list before any retry; do not automatically send another POST.

### 6.3 Internal route inventory (prefix `/internal/v1`)

| ID | Caller | Method | Path | Input / result |
|---|---|---|---|---|
| INT-04 | Aggregation | GET | `/trips` | PUB-26 filters → Trip[] + pagination |
| INT-05 | Aggregation | GET | `/trips/:schedule_id` | Trip |
| INT-06 | Aggregation | GET | `/trips/:schedule_id/seats` | Public seat projection |
| INT-07 | Booking | POST | `/reservations/hold` | HoldCommand → SeatOperationReceipt |
| INT-08 | Booking | GET | `/seat-operations/:operation_id` | booking_id → receipt |
| INT-09 | Booking | GET | `/reservations/:reservation_id` | booking_id → ReservationEvidence |
| INT-10 | Booking | POST | `/reservations/:reservation_id/finalize` | FinalizeCommand → receipt |
| INT-11 | Booking | POST | `/reservations/:reservation_id/release` | ReleaseCommand → receipt |
| INT-12 | Validation, Ticket, Aggregation | GET | `/schedules/:schedule_id/assignments/:operator_id` | Operator actor → AssignmentEvidence |
| INT-13 | Validation, Ticket | GET | `/schedules/:schedule_id/checkin-context` | operator_id + actor → assignment/current trip context |
| INT-14 | Aggregation | GET | `/metrics` | start_utc,end_utc + ADMIN actor → counts and seats_sold |

Use exact caller allowlist per row and exact route scope, verify request method/target/body/actor binding. INT-04–06 service-only public reads; INT-07–11 service-only workflow authority; INT-12/13 require delegated OPERATOR actor matching ID and current active status, INT-14 delegated active ADMIN. Transport may call User INT-03 for actor or narrowly permitted assignment target. No public operation lookup. Missing/mismatched booking reference returns 404 without other ownership data. Unknown operation lookup is NOT proof of non-execution.

### 6.4 Database ownership and implementation map

| Table | Responsibility |
|---|---|
| fleets | Unique fleet code, name, BUS/TRAVEL, capacity, master status |
| fleet_seats | Master layout, label and order unique per fleet |
| routes | Directed city pair, fixed boarding/dropping points, status |
| schedules | Snapshot, future departure/arrival, fixed fare and lifecycle |
| reservations | Stable booking-bound hold, deadline, amount, trip snapshot, state |
| schedule_seats | Schedule-specific inventory, exact owner, HELD/SOLD timestamps |
| reservation_items | Immutable historical seat set, local composite FK |
| seat_operations | Immutable APPLIED/REJECTED receipt and fingerprint |
| operator_assignments | Active/revoked per schedule/operator |
| audit_events | Sanitized master/lifecycle/assignment and investigation evidence |
| schema_migrations | Migration ledger; not mutable by runtime |

Use existing Phase 01 pool and local transaction helper. Implement SQL repositories per coherent aggregate (fleet, route, schedule, reservation, seat operation, assignment, audit); avoid a repository per table if it fragments transaction boundary. Pass same connection to every repository participating in transaction, never use pool.query inside active transaction. No schema drift; inspect missing constraints and report correction proposal. Do not introduce a transport recovery_jobs table: lifecycle scan derives from schedule state and deadlines, Booking owns hold recovery.

```mermaid
erDiagram
    FLEETS ||--o{ FLEET_SEATS : layout
    FLEETS ||--o{ SCHEDULES : assigned
    ROUTES ||--o{ SCHEDULES : serves
    SCHEDULES ||--o{ SCHEDULE_SEATS : inventory
    SCHEDULES ||--o{ RESERVATIONS : holds
    RESERVATIONS ||--|{ RESERVATION_ITEMS : owns_history
    SCHEDULE_SEATS ||--o{ RESERVATION_ITEMS : history
    RESERVATIONS o|--o{ SCHEDULE_SEATS : current_owner
    RESERVATIONS o|--o{ SEAT_OPERATIONS : evidence
    SCHEDULES ||--o{ OPERATOR_ASSIGNMENTS : assignment
```

### 6.5 Fleet and route master implementation

FleetCreate = `{fleet_code,name,vehicle_type,capacity,seats:[{seat_label,sort_order}]}`; Layout = `{capacity,seats:[{seat_label,sort_order}]}`. Validate positive integer capacity/order, normalized unique label/order and exact seat count before transaction; code/label length per PRD-04. Reject unknown fields, nonfinite values, duplicate normalized labels and unsafe size. Vehicle type BUS/TRAVEL only; code immutable, ACTIVE initial. Fleet patch allows only name/status. Create master + layout + audit atomically. Layout replacement locks fleet and validates all input; old schedule seats contain copies and must not be changed. No direct capacity patch without layout. Historical fleet code remains available in snapshot.

RouteCreate = `{route_code,origin_city,destination_city,boarding_point,dropping_point}`. Normalize trim/city matching consistently with search and DB collation; city max 100, point max 200; no same normalized origin/destination. Multiple point pairs in same directed city pair permitted, unique route code. Route PATCH allowed fields only; status ACTIVE/INACTIVE. Admin sets points, never customer address. Reverse route is separate master. No physical deletion endpoints. Audit business mutations in same transaction; no duplicate audit on no-op repeat where contract promises no mutation. Master deactivation blocks new draft/publish, does not automatically cancel a previously published trip.

### 6.6 Schedule lifecycle and inventory

ScheduleCreate = `{route_id,fleet_id,departure_at,arrival_at,unit_price}`; SchedulePatch optional same fields, at least one. Accept canonical timestamps according to PRD-05 (explicit offset then normalize UTC); compare authoritative DB UTC. Fare positive safe integer IDR, no floating point or client-derived price. All schedules created DRAFT; no client-controlled state. Validate active master, arrival > departure, departure in future, exact capacity/layout and non-overlapping schedule.

Lock protocol PRD-04: fleet IDs sorted → route IDs sorted → schedule IDs sorted → reservation → schedule_seats sorted → operation/audit. Master edits use relevant master lock; schedule edits involving old/new fleet/route acquire both sorted, then re-read references under schedule lock; restart transaction if references changed. Every writer that can affect overlap uses fleet lock, including publish and cancel. Check overlap using indexed query under fleet lock; interval adjacency allowed, cancelled excluded, draft included.

```sql
-- Representative SQL only; reuse existing schema and transaction helper.
SELECT id FROM fleets WHERE id = ? FOR UPDATE;
SELECT id FROM routes WHERE id = ? FOR UPDATE;
SELECT id FROM schedules
WHERE fleet_id = ? AND status <> 'CANCELLED'
  AND departure_at < ? AND arrival_at > ?
LIMIT 1;
-- On edit exclude own schedule ID with parameterized predicate.
```

Create schedule snapshot of origin/destination/points/fleet name/code/type/capacity and fare; insert schedule seats from layout in same transaction with unique labels/order, status AVAILABLE, no owner. Verify exact number inserted. Failure rolls back both schedule and inventory. Draft critical changes only with no reservation/hold history; rebuild only when needed, atomically, with new coherent snapshot. Do not remove inventory referenced by historical operations/items. Publish verifies master active, no overlap, stored snapshot and inventory complete, cutoff not reached. PUBLISHED replay returns existing DTO (no duplicate mutation) even if cutoff later passes; new publish requires current eligibility. Critical fields immutable after publish; use dedicated transition commands. Preserve historical snapshots when masters change; if draft/master disagreement requires refresh, explicit draft edit/approval, not silent publish rewrite.

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PUBLISHED: valid active masters and complete inventory
    DRAFT --> CANCELLED: safe cancellation
    PUBLISHED --> CANCELLED: approved safe guard only
    PUBLISHED --> DEPARTED: departure time reached
    DEPARTED --> COMPLETED: arrival time reached
```

Cancel DRAFT only after checking state and absence of ownership/transaction history requiring resolution; repeat CANCELLED returns current record. For PUBLISHED, require before departure, no HELD/SOLD, no unresolved booking intent/payment obligations and coordinated proof preventing new holds. RD-D09 is an unresolved contract gate: existing routes do not supply complete cross-domain cancellation proof. Conservative MVP proposal: deny new PUBLISHED cancellation until an approved design provides proof and serializes intent/hold race; never assume absence of HELD means safe. Do not add endpoint, cross-schema query or mock payment proof. Record affected test BLOCKED/DEFERRED; RD-04 cannot claim full published cancellation PASS. Hold and cancellation serialize on schedule lock. No force release or refund. If user approves a narrowed MVP, record decision and keep guard explicit.

### 6.7 Lifecycle scanner and time semantics

Implement bounded local scanner for PUBLISHED→DEPARTED when `now >= departure_at`, DEPARTED→COMPLETED when `now >= arrival_at`. Use indexed state/time range, sorted batch, short transaction/conditional update with exact state and DB clock; multiple instances can safely observe candidates, only one changes state/audit. For schedule already past arrival, apply both allowed transitions deterministically (can use separate bounded iterations). Do not auto-publish or cancel drafts. Do not create extra job table or process. Run nonoverlapping timer in service, stop and drain on shutdown, bounded catch-up after restart, sanitized metrics on failures. If scan is unavailable, hold/search/check-in context independently check actual time. Scanner never releases reservations, changes booking/payment, or marks tickets used. Proposed `TRANSPORT_LIFECYCLE_SCAN_MS=30000`, `TRANSPORT_LIFECYCLE_BATCH_SIZE=100` subject to validation; separate from Booking/Payment recovery config.

### 6.8 Operator assignments

PUT validates UUID, verifies current active ADMIN and target active OPERATOR via User INT-03 using delegated admin scope. HTTP outside transaction. Then lock schedule and validate current permissible schedule status/time per business rules; if guard unspecified for late assignment, propose restrict assignment to DRAFT/PUBLISHED before departure, require approval rather than inventing historical operational behavior. Store/upsert current pair with assigned_by/assigned_at, revoked_at null; repeated already active PUT returns same state; reassign revoked pair updates current row and audit. DELETE revokes rather than deletes; repeated removal returns assigned=false, retain historical evidence. Do not let admin acquire implicit operator rights. List active assignments ordered by operator_id. Read INT-12/13 verifies actor equals requested operator, active role, current assignment and schedule context; return minimal AssignmentEvidence. Receiver Ticket will enforce action window and check assignment again immediately before check-in; no claim of global atomic revocation across services. Fail closed if User unavailable. No passenger data/QR in Transport.

### 6.9 Trip projections and metrics

Search inputs origin_city,destination_city,date,page,limit,vehicle_type? from PUB-26. Date is WIB calendar day; convert local midnight and next midnight to UTC half-open interval using consistent helper (no `DATE(departure_at)` on indexed column). Use normalized exact city pair, PUBLISHED, `now < departure_at - cutoff`, optional vehicle type. Sold-out may appear bookable=false. Master inactive after publish does not remove existing trip automatically. Query snapshot fields and AVAILABLE count, never count expired HELD as free. Stable sort departure_at ASC,id ASC. Use consistent committed read for response, derive `bookable` from eligibility and available count; not a reservation guarantee. Avoid N+1 by bounded schedule list + grouped counts or efficient indexed query; if separate statements require consistent snapshot, use appropriate read transaction without locking writes. No misleading total from join duplication. Trip detail/seat map never reveal DRAFT; previously published but closed trip may return 409 SCHEDULE_NOT_BOOKABLE as contract allows. Response `no-store` proposal for availability. SeatPublic allowlist: schedule_seat_id, seat_label, sort_order, availability AVAILABLE/UNAVAILABLE; HELD and SOLD both UNAVAILABLE; no booking_id/reservation_id/deadline/PII. INT-14 uses UTC half-open range, schedule departure cohort and documented schedule counts/seats_sold; not revenue. If canonical metric field definitions ambiguous, clarify with PRD-05/Booking/Aggregation before changing DTO. No public search route activated until Phase 08.

### 6.10 Hold operation contract and transaction algorithm

HoldCommand = `{schema_version:1,operation_id,booking_id,reservation_id,schedule_id,items:[{schedule_seat_id,seat_label}],expected_unit_price?}`. Only authenticated Booking service, no actor session needed. Validate IDs, version, unique normalized seat IDs/labels, 1–4 items (approved config), expected price safe integer. No customer/PII or explicit expiry. Compute canonical fingerprint using shared helper per PRD-04/05 (caller, operation, path/IDs, schema version, all semantic fields, sorted seat pairs). Reordered equivalent items replay same receipt. Never use request body hash alone as semantic fingerprint; signed raw-body hash separate.

1. Check existing operation by ID and compare full binding/fingerprint. Replay matching original immutable receipt, even if state later changes; mismatch 409 IDEMPOTENCY_CONFLICT. Do not bypass auth before lookup.
2. Begin local transaction, lock schedule; recheck receipt and reservation for booking. For nonexistent schedule, durable rejection can be recorded because seat_operations has no schedule FK; handle unique collision and missing root safely. Never assume lock on absent row guarantees future uniqueness.
3. Check PUBLISHED, DB clock before cutoff, valid schedule and inventory. Existing reservation with distinct hold operation cannot create another hold; reject conflict, do not extend deadline.
4. Lock requested seats in ascending stable ID order (individual indexed PK lookup acceptable for small batch); verify exact schedule, label and AVAILABLE; validate all before mutation. Mismatched expected_unit_price returns PRICE_CHANGED. Compute checked `unit_price * count` as integer using safe conversion for mysql2 BIGINT.
5. Read DB UTC immediately before mutation; compute expires_at = held_at + approved TTL, validate <= departure and current cutoff. Store reservation with original authoritative snapshot, items, amount, currency, time. No HTTP while locks held.
6. Conditional update each seat; verify affectedRows = 1 per seat, N total. Store APPLIED immutable receipt and commit together with reservation and all seats.
7. Definitive business rejection: persist REJECTED receipt without any partial mutation, within transaction or savepoint with lock retained; return 200 receipt as contract. Transient failures roll back without fabricated rejection. On unexpected affectedRows/integrity violation, rollback and investigate. SQL duplicate operation ID across schedules: rollback entire candidate transaction, read original receipt, compare binding; never return success for changed payload.
8. If commit outcome uncertain, report OPERATION_OUTCOME_UNKNOWN; lookup/retry same operation ID with same payload only. No new ID or release based on timeout. Known rolled-back deadlocks may retry boundedly with same ID and fresh transaction; no unbounded retries.

```sql
UPDATE schedule_seats
SET status='HELD', reservation_id=?, booking_id=?, expires_at=?, updated_at=UTC_TIMESTAMP(6)
WHERE id=? AND schedule_id=? AND status='AVAILABLE';
```

```mermaid
sequenceDiagram
    participant B as Booking caller (fixture in Phase 04)
    participant R as Transport
    participant D as MySQL transport_db
    B->>R: INT-07 signed HoldCommand
    R->>R: Authenticate scope, validate and fingerprint
    R->>D: BEGIN + lock schedule + check operation
    alt matching historical operation
        D-->>R: Original immutable receipt
    else new operation
        R->>D: Lock seats in sorted ID order
        alt all available and eligible
            R->>D: Insert reservation/items, update HELD, insert APPLIED receipt
            R->>D: COMMIT
        else definitive conflict
            R->>D: Store REJECTED receipt without seat mutation; COMMIT
        end
    end
    R-->>B: Original or new committed receipt
```

Receipt schema per PRD-05: `{schema_version,operation_id,operation_type,booking_id,schedule_id,reservation_id,outcome,result_code,committed_at,evidence}`. HOLD APPLIED evidence includes status HELD, seat_count, unit_price, total_amount, currency, held_at, expires_at, trip_snapshot; REJECTED evidence reason_code only. Historical receipt is evidence of past operation, not current availability. INT-09 returns current ReservationEvidence separately. Maintain immutable `TripSnapshotV1` with exactly the fields defined in PRD-05 §4; include sorted seat pairs, route/fleet/time, price and reservation deadline; no contact info. `held_at` selected from DB UTC before write, only authoritative after commit (PRD-04 clarification of BR-SEAT-04). Do not extend TTL after commit. Use canonical wire timestamp format from PRD-05 and preserve precision needed for local comparison.

### 6.11 Finalize and release operations

Both commands only from signed Booking scope. FinalizeCommand `{schema_version:1,operation_id,booking_id,schedule_id,payment_fact:PaymentFact}`; reservation_id in path. Validate fact fields and binding to local reservation/booking, verified SUCCESS, exact IDR amount, trustworthy paid_at <= expires_at, current time before departure, no cancelled/departed/completed schedule, all HELD exact ownership. Trust Booking's verified fact under service-auth boundary per PRD-05; do not query provider or accept public payment fields. A paid-at value equal to deadline is allowed per contract; late notification may still finalize before departure if all guards satisfied. UNKNOWN/missing time, mismatched amount/currency or ownership, late payment or departed trip cannot finalize. No seat reacquisition.

ReleaseCommand `{schema_version:1,operation_id,booking_id,schedule_id,close_evidence:CloseEvidence,exception_reason?}`. Require CLOSED fence and SAFE_TO_RELEASE with valid evidence, or explicit controlled paid-exception path BR-CLS-05: verified SUCCESS fact + approved stable reason, Booking guarantees finalize uncertainty resolved/no fulfillment, reservation still HELD. Unknown or pending reconciliation cannot release. Transport does not infer safe release merely from absent payment record, clock or failed HTTP. If PRD-05 evidence cannot express required guarantee (particularly controlled paid exception), block that path pending approved clarification; do not synthesize evidence or weaken guard. No automatic release on expiry. SOLD never released.

Transaction: verify caller and typed input, fingerprint and matching historical receipt first; lock schedule → reservation → exact reservation_items seat set sorted. Check all seats match booking/reservation/schedule/status/count and local deadline. Re-evaluate time after locks for new finalize. Finalize updates HELD→SOLD and reservation SOLD with timestamps, retaining ownership. Release updates HELD→AVAILABLE clearing reservation_id, booking_id, expires_at, sold_at, then reservation RELEASED with released_at. Exact affected rows required; write immutable receipt in same commit. Rejected stale operation never changes new owner's state. New finalize vs new release serialized by same locks, at most one allowed terminal outcome; replay previous APPLIED returns original evidence only. SQL error rollback, not partial mutation. Receipt APPLIED evidence status SOLD/RELEASED, timestamp and exact seat pairs. No cross-service call inside transaction; Booking owns orchestration, reconciliation and ticket issuance in later phases.

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE
    AVAILABLE --> HELD: committed hold
    HELD --> SOLD: valid timely payment and ownership
    HELD --> AVAILABLE: safe release or controlled exception
    note right of HELD
      Expiry alone does not release
    end note
```

### 6.12 Configuration, readiness and error contract

Reuse Phase 00–03 env and shared helpers, no duplicate config reader. Proposed additional knobs below must map to approved decision values (names canonicalized in decision log, never competing aliases).

```env
# Transport only; database values reuse Phase 01 approved env.
PORT=3003
DB_NAME=transport_db
BOOKING_MAX_SEATS=4
HOLD_TTL_SECONDS=900
BOOKING_CUTOFF_SECONDS=900
CHECKIN_WINDOW_SECONDS=3600
TRANSPORT_LIFECYCLE_SCAN_MS=30000
TRANSPORT_LIFECYCLE_BATCH_SIZE=100
```

Internal User origin fixed configuration; key paths/registries from Phase 02/03; no private key contents in repo. Fail startup on invalid bounds or TTL/cutoff compatibility; enforce explicit deadline <= departure even if config changes. Check-in window shared with Ticket/Validation, not a new check-in owner. Readiness checks local DB and configuration/schema readiness, no cascading synchronous health fanout. Report User failure on protected operations. Liveness process only. Gateway activates PUB-08–25 only after real tests and review; if published cancellation feature restricted, route returns explicit documented conflict/unavailable behavior, not success. Future service routes remain inactive.

Use standardized envelope/error mapping PRD-05: 400 invalid request/ID, 401 invalid credentials, 403 role/caller/assignment, 404 missing/hidden resource, 409 CODE_CONFLICT/FLEET_SCHEDULE_OVERLAP/INVALID_STATE/SCHEDULE_IMMUTABLE/IDEMPOTENCY_CONFLICT, 422 invalid layout/selection/date, 503/504 dependency/unknown outcome, 500 INTEGRITY_VIOLATION. For authenticated well-formed internal mutation with definitive domain rejection, return 200 REJECTED receipt, not public conflict response; malformed/auth failures remain HTTP errors. Never include owner, SQL or stack in error. Request/correlation IDs propagated; bounded logs with operation ID/outcome but no raw credentials or private payloads.

## 7. Directory and file structure

Target, not mandatory duplicate folders. Reuse existing files/helpers and naming conventions; create only useful components.

```text
apps/transport-service/
├── package.json
├── .env.example
├── migrations/              # existing Phase 01, do not rewrite applied SQL
├── seeds/                   # existing, no fake payments
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/{env,db}.js
│   ├── routes/{health,admin,internal}.routes.js
│   ├── controllers/{fleet,route,schedule,assignment,reservation,projection}.controller.js
│   ├── services/{fleet,route,schedule,assignment,reservation,projection}.service.js
│   ├── repositories/{fleet,route,schedule,reservation,seat-operation,assignment,audit}.repository.js
│   ├── validators/{fleet,route,schedule,assignment,reservation,projection}.validator.js
│   ├── middlewares/transport-auth.js
│   ├── clients/user.client.js
│   └── workers/schedule-lifecycle.worker.js
└── tests/
    ├── admin.integration.test.js
    ├── schedule-concurrency.test.js
    ├── reservation.integration.test.js
    ├── reservation-concurrency.test.js
    ├── projection.test.js
    └── security.test.js
```

Controllers map validated HTTP DTO only; services own use-case invariants and transactions; repositories SQL and mapping only. Shared package only generic contracts, time/number conversion, auth/logging/HTTP utilities; no transport domain repository in common. Use dependency injection for clock/test harness at clear boundaries, actual DB time for concurrency tests. Do not add generic base repository, unused abstraction or mock routes to runtime.

## 8. Ordered implementation tasks

| Task | Execution | Evidence / exit condition |
|---|---|---|
| TR-I01 | Audit prerequisites, decisions, DB, source and route registry | Approved baseline; blockers recorded |
| TR-I02 | Wire configuration, pool, owner auth, User identity client, validators and DTO mappers | Reused common helpers; real admin identity and internal allowlists |
| TR-I03 | Implement fleet/layout aggregate and admin endpoints PUB-08–12 | Atomic layout + audit; code/capacity rules |
| TR-I04 | Implement route master PUB-13–16 | Direction, normalization, non-destructive updates |
| TR-I05 | Implement schedules, inventory, publish/cancel guards PUB-17–22 | Deterministic locks, overlap tests, snapshot integrity |
| TR-I06 | Implement lifecycle scanner and assignment PUB-23–25, INT-12/13 | Clock guards, active assignment, no automatic hold release |
| TR-I07 | Implement projections INT-04–06/14 | Indexed search, pagination, no owner leak |
| TR-I08 | Implement hold/receipt/read INT-07–09 | Exact ownership, all-or-nothing, immutable receipts |
| TR-I09 | Implement finalize/release INT-10/11 | Guarded facts, stale owner protection, no SOLD release |
| TR-I10 | Run real DB/HTTP, race, restart and security tests; audit code and query plans | Actual evidence, no fabricated success |
| TR-I11 | Activate allowed Gateway routes, update Postman/docs/progress/decisions and report review | RD-04 checkpoint; stop before Phase 05 |

Do not start next task if unsafe prerequisite is missing. Independent tasks may proceed within phase if blocker is isolated and documented. No implementation of next service merely to make a test pass; use signed fixtures only in test environment.

## 9. Business rules and transaction boundaries

| Operation | Lock / atomic boundary | Must not happen |
|---|---|---|
| Fleet/layout create or replace | fleet → layout → audit | capacity mismatch, partial layout, rewrite old schedules |
| Route update | route → audit | free-form customer route, physical delete |
| Schedule create/edit/publish | sorted fleet/route → schedule → seats → audit | overlap, incomplete inventory, mutable published snapshot |
| Schedule cancellation | fleet → schedule, approved evidence outside transaction | cancelling unresolved obligations, force releasing seats |
| Lifecycle | schedule conditional state transition + audit | eligibility dependent on scanner only |
| Assignment | User lookup outside transaction; schedule → assignment → audit | inactive operator, historical delete |
| Hold | schedule → reservation → sorted seats → receipt | partial hold, duplicate owner, client price |
| Finalize/release | schedule → reservation → sorted seats → receipt | SOLD→AVAILABLE, stale owner mutation |
| Replay | authenticate then immutable receipt binding | deadline extension or new effects |

No network in local SQL transaction. No distributed transaction or cross-schema join. Business truth from owner only. If lock order cannot be respected after discovering changed references, rollback and restart instead of taking earlier lock late. Use parameterized indexed reads and conditional writes; deadlocks bounded; uncertain commit never guessed. State history retained; no manual DB cleanup to pass tests. Audit changes without raw token/PII. For failure after committed hold, Booking recovery later uses same operation ID; Transport has no independent release worker. Payment proof and reservation receipt do not establish actual end-to-end payment until Phase 06.

## 10. Security requirements

- Gateway public allowlist + owner JWT re-verification + User INT-03 active role checks on all protected public routes. Customer/operator cannot mutate admin data.
- Internal service JWS RS256 and actor assertion per PRD-06; exact audience, caller, kid, scope, raw target/body and actor binding, freshness and allowed algorithm. Guest search projections service-only; operator/admin metrics enforce delegated actor scopes. No wildcard or shared private keys.
- Reject duplicate/ambiguous headers, forged role/actor, path traversal, unexpected fields and oversized payload. Use fixed origins, no redirects, bounded timeout and response validation. Use common helpers; no custom crypto.
- Current operator assignment checked from owner; revoke observed by subsequent calls; active identity must be checked again at Ticket action later. Do not claim globally atomic cross-service revocation.
- MySQL credentials least privilege, no DDL or other schemas. All values bound; dynamic sort/filter identifiers allowlisted. No raw SELECT * DTO. Validate integer range/UTC timestamps; no SQL injection or arbitrary state patch.
- Safe projections: no reservation owner, deadline, payment info, PII or credentials in search/seat map; metrics admin only; no private payload in logs, errors or audit. Rate limiting follows existing Gateway and owner policy.
- Fixture signer, mock future caller and test DB must be unavailable in runtime. No simulated payment success endpoint; no seed SOLD for development demo. Tests use isolated fixtures and clean up their own rows.

## 11. Testing scenarios and evidence expectations

Use actual MySQL test schemas, real User/Auth/Gateway for public API, and actual signed HTTP requests to Transport for future callers via test-only fixtures. Test race with independent DB connections/HTTP requests, barrier synchronization rather than sleeps; assert committed rows from separate connection. Freeze/control test clock only where supported without replacing actual DB locking; create relative timestamps and use bounded polling for lifecycle tests. Never alter system clock or development data. Unit tests alone cannot establish RD-04. Capture commands, response status/body sanitized, row counts, state, receipts, constraint/lock evidence and test runner output. Mark NOT_RUN/BLOCKED separately from PASS.

| ID | Scenario | Expected result / trace |
|---|---|---|
| TR-T01 | Valid bus create with 30 unique seats | 201, one fleet + 30 seats + audit; FR-TRN-01/02 |
| TR-T02 | Duplicate fleet code | 409, no duplicate master |
| TR-T03 | Duplicate normalized label/order or capacity mismatch | 422, no mutation; DB-T07/API-TEST-05 |
| TR-T04 | Layout write fails midway | Whole transaction rolls back |
| TR-T05 | Layout update after schedule creation | Old schedule snapshot/seats unchanged; DB-T08 |
| TR-T06 | Deactivate fleet | New schedule/publish blocked; prior published unchanged |
| TR-T07 | Valid directed route and reverse direction | Distinct route IDs, fixed points |
| TR-T08 | Same normalized origin/destination or invalid point | Validation error, no row |
| TR-T09 | Route update/deactivate with historical schedule | Snapshot unchanged, new use blocked |
| TR-T10 | Customer/operator/disabled admin call admin mutation | Denied, no data change |
| TR-T11 | Create valid draft | Inventory count and snapshot exactly match layout |
| TR-T12 | Arrival <= departure, past departure, invalid fare | Rejected before publication |
| TR-T13 | Create with inactive/nonexistent master | Rejected, no orphan inventory |
| TR-T14 | Two overlapping schedules same fleet concurrently | Exactly one accepted; DB-T09/API-TEST-06 |
| TR-T15 | Adjacent intervals or independent fleets | Accepted; DB-T10 |
| TR-T16 | Draft edit old/new fleet concurrent with create | No overlap, sorted lock order |
| TR-T17 | Forced inventory insert failure | No partial draft/inventory; DB-T11 |
| TR-T18 | Publish complete eligible draft; replay | Published once, no duplicate effect |
| TR-T19 | Publish incomplete inventory, inactive master, or cutoff | Denied; DB-T11/API-TEST-07 |
| TR-T20 | Patch critical fields after publication | 409, unchanged snapshot |
| TR-T21 | Safe draft cancellation + replay | CANCELLED once; no new hold |
| TR-T22 | Published cancel with HELD/SOLD/unresolved evidence | Denied, ownership unchanged; RD-D09 |
| TR-T23 | Published cancel vs concurrent hold | No hold accepted on cancelled schedule; if safe path not approved, mark full race deferred, verify deny guard |
| TR-T24 | Lifecycle scan reaches departure/arrival, restart | Monotonic states, no duplicate audit |
| TR-T25 | Scanner lag at cutoff/departure | Search/hold guard still enforced |
| TR-T26 | Assign active operator, repeat and revoke | One pair, current state, audit only changes |
| TR-T27 | Assign inactive/non-operator or User unavailable | Rejected/fail closed |
| TR-T28 | Assignment actor mismatch/revoked | No privileged context, current assignment false/denied |
| TR-T29 | Search WIB day across UTC boundary | Correct eligible departure cohort, stable pagination |
| TR-T30 | Draft/cancelled/cutoff/sold-out projection | No private draft; sold-out not bookable |
| TR-T31 | Seat map HELD/SOLD, including expired hold | UNAVAILABLE without owner/deadline; API-TEST-10 |
| TR-T32 | Admin metrics UTC half-open range | Correct schedule/seat counts; no revenue/PII |
| TR-T33 | Hold one or four available seats | APPLIED, exact N HELD, authoritative fare/time |
| TR-T34 | Duplicate seat IDs/labels, too many seats | Rejected, no partial change |
| TR-T35 | Wrong seat schedule or label | Definitive rejection, no ownership leak |
| TR-T36 | Expected unit price differs | PRICE_CHANGED receipt, no hold |
| TR-T37 | Two simultaneous holds same seat | Exactly one APPLIED, one rejected; DB-T13/ARCH-T07 |
| TR-T38 | Multi-seat request with one conflict | No partial hold; DB-T14/ARCH-T08 |
| TR-T39 | Same label across two schedules | Both independently holdable; DB-T12 |
| TR-T40 | Same operation ID and equivalent reordered items | Original receipt/deadline; DB-T15/SEC-T28 |
| TR-T41 | Same operation ID different payload across schedules | 409; no second mutation; SEC-T29 |
| TR-T42 | Different hold ID for same booking | No second reservation or TTL extension |
| TR-T43 | Hold response lost after commit | Lookup/retry same receipt; DB-T19/ARCH-T09 |
| TR-T44 | Read receipt/reservation with mismatched booking ID | 404, no other owner data |
| TR-T45 | Expired HELD with scanner running | Still HELD and unavailable; DB-T16 |
| TR-T46 | Finalize valid signed timely fact | Exact N SOLD, matching reservation + receipt |
| TR-T47 | Finalize with amount/currency/binding mismatch | Rejected, unchanged ownership |
| TR-T48 | Late/unverified paid_at or departure passed | Reject new finalize; no reacquisition |
| TR-T49 | Timely payment notification after expiry before departure | Finalize allowed if all exact ownership guards satisfied |
| TR-T50 | Safe close evidence release | Exact N AVAILABLE, clear owner, history retained |
| TR-T51 | Release pending/unknown/invalid close evidence | Denied, seats remain HELD |
| TR-T52 | Controlled paid-exception release | Only approved complete evidence allowed; otherwise blocked |
| TR-T53 | Old release replay after reallocation | Returns original receipt, new owner intact; DB-T17 |
| TR-T54 | Parallel finalize vs release same reservation | One valid terminal effect; never SOLD→AVAILABLE; DB-T18 |
| TR-T55 | Finalize commit response lost | Replay original SOLD evidence, no duplicate; DB-T19 |
| TR-T56 | Inject transient deadlock / integrity failure | Bounded retry if rolled back; no false receipt or partial rows |
| TR-T57 | Invalid service JWT/scope/actor/tampered request | 401/403; no SQL mutation |
| TR-T58 | Payment or Aggregation attempts hold; internal via Gateway | Denied; exact caller allowlist |
| TR-T59 | SQL injection/unknown field/oversized payload | No unauthorized data or mutation |
| TR-T60 | DB unavailable / User timeout / malformed upstream | Safe error, no false success or leaked secret |
| TR-T61 | Transport restart with held reservation | Durable receipt/current owner preserved, scanner does not release |
| TR-T62 | Runtime DB accesses other schema or DDL | MySQL denies; no secret in logs |

For concurrency assertions include distinct operation/booking/reservation UUIDs and separate pool connections; verify no invariant violation after completion. Test duplicate operation across different schedules to exercise PK collision rollback. For receipt replay verify semantic equality incl. original timestamp (response meta may differ). Test cancelled guard and paid-exception separately; if open decisions remain, do not label full feature PASS. For metrics, verify exact field names against PRD-05. Full real Booking–Payment–Ticket integration, provider proof, customer-facing Aggregation and check-in remain future phase tests.

## 12. Acceptance criteria

| ID | Criterion | Required evidence |
|---|---|---|
| TR-AC01 | Transport :3003 uses only transport_db; no schema drift; real Gateway/User integration | Schema verification, grants, HTTP/identity tests |
| TR-AC02 | All 18 public route contracts registered; admin fleet/layout/routing correctly implemented | Route matrix, actual authenticated responses, DB rows |
| TR-AC03 | Schedule creation/edit/publish and inventory atomic; overlap prevention and snapshot immutability | DB-T07–12, concurrent and rollback evidence |
| TR-AC04 | Lifecycle and operator assignment enforce actual time/current active identity | TR-T24–28 and restart/clock tests |
| TR-AC05 | All 11 internal contracts enforce caller/actor scopes, projections and privacy | Signed HTTP tests, DTO allowlist, search/metrics evidence |
| TR-AC06 | Hold all-or-nothing, exact owner, idempotency and no deadline extension | DB-T13–16, ARCH-T07–09, SEC-T28/29 |
| TR-AC07 | Finalize/release exact guards and immutable receipt; stale commands cannot change new ownership | DB-T17–19, TR-T46–56; signed test facts only |
| TR-AC08 | Published cancellation and paid-exception limitations explicitly approved or remain blocking for affected requirement | Decision log RD-D09, tests and no false PASS |
| TR-AC09 | Code quality, lint/test, sanitized docs, progress, and handoff completed; no next-phase feature | Test logs, diff, acceptance matrix and review report |

If mandatory criterion fails or decision unresolved, report BLOCKED/PARTIAL rather than READY_FOR_REVIEW as a completed phase. An approved narrowed scope may mark deferred coverage explicitly, not claim original requirement passed. Phase 05 may not begin without explicit user approval and resolution/accepted disposition of dependencies.

## 13. Definition of Done and rollback

- All in-scope code implements approved canonical contracts with reusable components, no unauthorized dependencies, no duplicated business logic, no TODO success stub.
- Database constraints, transaction lock order, affected row checks, immutable evidence and replay behavior demonstrated against MySQL test instance. Test fixtures isolated from dev/runtime. Real API Gateway and User integration verified.
- Public and internal route inventory, status mapping, negative auth/security cases and query plans reviewed. No access to other databases. No secret, token, owner data or PII leakage.
- All mandatory test results recorded PASS/FAIL/BLOCKED/NOT_RUN with evidence and traceability, no skipped case hidden. Real future caller/payment coverage explicitly deferred. Document actual version, config and decisions without secret values.
- Update README only for actual runnable behavior; update `docs/progress/development-progress.md` and `decision-log.md` per AGENTS. Include list of files changed, commands, test evidence, unresolved limitations and approval request. No automatic commit/push.

Rollback strategy: stop Transport scanner/server gracefully, disable affected owner routes through existing Gateway activation mechanism, preserve durable records and migration ledger. Rollback code with user-approved change procedure, never destructive schema reset or force release seats. If already committed reservation/receipt, preserve evidence for Booking recovery; do not delete it to make environment appear clean. Test data cleanup only on verified test schemas and owned fixture IDs; database rollback cannot span services. If contract/schema correction required, propose versioned migration and backup plan before applying. Re-run smoke/security checks after rollback and report actual state.

## 14. Approval checkpoint and handoff

Execution report must show: Phase 04 status, prerequisites, 18 PUB/11 INT route coverage (including gated behavior), DB schema/permissions, actual tests and row evidence for overlap/hold/replay/finalize/release, security findings, configuration approved values, RD-D09 disposition, future-phase test exclusions, changed files and remaining risks. Do not report live customer search, actual Booking orchestration, Midtrans settlement or Ticket check-in as implemented.

Handoff Phase 05 must include stable HoldCommand, SeatOperationReceipt, ReservationEvidence, FinalizeCommand, ReleaseCommand, TripSnapshotV1, canonical operation fingerprint helper, caller scope mapping, price/time semantics, errors and evidence lookup on timeout. Booking persists CREATING intent and operation IDs before calling Transport. It owns expiry/close/finalization recovery; no independent Transport expiry release. Future Aggregation consumes INT-04–06/14, Ticket/Validation consumes INT-12/13. Any contract change must update PRD-02/04/05/06/07 and decision log as relevant after approval.

Stop after reporting READY_FOR_REVIEW only if mandatory gate criteria met; otherwise report BLOCKED/PARTIAL and specific remediation. Await explicit approval before executing `05-booking-service.md`. Writing this document alone does not authorize running any code or modifying MySQL.
