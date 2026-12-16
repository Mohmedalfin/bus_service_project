# Phase 05 — Booking Service

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/05-booking-service.md` |
| Status | READY_FOR_REVIEW — specification only |
| Previous | `04-transport-service.md` |
| Next | `06-payment-service.md` |
| Gate | RD-05 |
| Technology | Node.js, Express.js, MySQL InnoDB, mysql2/promise, raw SQL, REST, JWT/JWS |
| Scope | Booking Service :3004; PUB-29–31, INT-15–20; durable orchestration and recovery |

## 1. Objective

Implementasikan Booking Service sebagai persistence microservice dan orchestrator pemesanan perjalanan terjadwal milik single operator. Pelanggan memilih jadwal dan kursi yang tersedia, memberikan identitas penumpang dan kontak, kemudian memperoleh booking dengan status PENDING_PAYMENT setelah Transport membuktikan hold yang lengkap. Harga, deadline dan inventaris berasal dari Transport; Booking memiliki lifecycle pemesanan, snapshot, item penumpang, bukti operasi serta koordinasi recovery. Booking tidak mengakses database service lain dan tidak berkomunikasi langsung dengan Midtrans.

Target nyata fase ini adalah authenticated customer → Gateway → Booking → User dan Transport → hold atomik → booking PENDING_PAYMENT, termasuk konflik kursi, idempotency, timeout, restart, ownership, expiry dan close yang fail closed. Kontrak untuk Payment, Ticket dan Aggregation disiapkan, tetapi fulfillment nyata baru diaktifkan pada fase pemiliknya. Dokumen ini bukan instruksi untuk langsung mengeksekusi kode sekarang.

## 2. Prerequisites and approved decisions

- [ ] Eksekusi Phase 05 diperintahkan pengguna; Phase 00–04 APPROVED dengan bukti, bukan sekadar dokumen tersusun.
- [ ] Audit AGENTS, decision log, progress, git status, struktur dan kode yang ada. Pertahankan komponen yang sesuai; jangan reset, commit, push atau mengubah skema tanpa izin.
- [ ] MySQL development/test terisolasi, `booking_db`/`booking_db_test` berisi tujuh tabel sesuai PRD-04, checksum migration valid; akun runtime hanya memiliki hak yang dibutuhkan.
- [ ] Gateway PUB-29–31 telah tercatat, Auth/User nyata (INT-03), Transport nyata (INT-07–11), verifier access/service/actor JWT, timeout, error mapping dan correlation ID tersedia.
- [ ] Validasi keluaran Transport: receipt replay, snapshot exact seat set, deadline UTC, harga IDR, operation lookup, finalize/release guard. Bila kontrak berbeda, BLOCKED; jangan membuat endpoint pengganti.
- [ ] Persetujuan RD-D04 (business defaults), RD-D05 (recovery scheduling), serta kebijakan close/exception yang relevan dicatat. Jangan aktifkan fitur yang membutuhkan keputusan belum disetujui.
- [ ] Payment, Ticket dan Aggregation belum berfungsi nyata. Signed test fixtures terisolasi hanya untuk contract tests; tidak boleh menjadi dependency fallback runtime.

| ID | Decision / proposed baseline | Source |
|---|---|---|
| BK-D01 | 1 booking = 1 schedule, 1–4 unique seats, 1 passenger per seat | PRD-02 BR-BKG; batas 4 usulan RD-D04 |
| BK-D02 | TTL hold 900s dan cutoff 900s, authoritative Transport; Booking tidak menghitung ulang deadline | PRD-02/04; usulan yang perlu persetujuan |
| BK-D03 | UUID v4, integer IDR, UTC DATETIME(6), WIB display | PRD-04/05 |
| BK-D04 | Stable client idempotency key scoped customer; operation ID terpisah per effect | PRD-02/04/05 |
| BK-D05 | Durable intent sebelum HTTP, local transaction saja, no distributed SQL transaction | PRD-03/04 |
| BK-D06 | Expiry/cancel wajib payment fence dan safe release evidence, bahkan belum ada attempt | BR-CLS-01–05 |
| BK-D07 | Payment dan Ticket belum aktif: close dapat tertunda, tidak boleh fake success/release/issue | RD-05 |
| BK-D08 | Worker scan 30s, poll 2s, batch 10, lease 60s, attempts 8, backoff 1–60s | RD-D05; usulan configurable |
| BK-D09 | Internal timeout 3000ms; no blind mutation retry; query durable evidence | PRD-03/08; usulan |
| BK-D10 | No refund, reschedule, transfer, manual mark paid atau delete booking | PRD-02 |

Default yang masih usulan harus dikonfirmasi sebelum digunakan. Apabila terdapat perbedaan PRD, buat decision request dan hentikan bagian yang terdampak; jangan menyelesaikan konflik dengan asumsi tersembunyi.

## 3. Reference documents and traceability

| Reference | Usage |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Workflow, scope, quality, approval |
| [README.md](../../README.md) | Service registry dan operasi lokal |
| [PRD-00](../prd/00-project-overview.md) | Project scope, single operator |
| [PRD-01](../prd/01-product-requirements.md) | FR-BKG-01–10; dependency FR-PAY/FR-TKT/FR-AGG |
| [PRD-02](../prd/02-business-rules.md) | BR-BKG, BR-SEAT, BR-CLS, BR-REC, BR-TKT |
| [PRD-03](../prd/03-system-architecture.md) | Orchestrator, dependency map, durable recovery |
| [PRD-04](../prd/04-database-architecture.md) | booking_db §6, jobs §10, transactions §11 |
| [PRD-05](../prd/05-api-contract.md) | PUB-29–31, INT-03/07–11/15–23/26–27/33 |
| [PRD-06](../prd/06-security-architecture.md) | Access, actor/service assertions, ownership, PII |
| [PRD-07](../prd/07-business-process-flow.md) | BP-08–15, BP-19 |
| [PRD-08](../prd/08-development-roadmap.md) | RD-05; RD-06/07 handoff |
| [Phase 00](00-project-initialization.md) | Monorepo, common utilities |
| [Phase 01](01-database-foundation.md) | Schema, pool, transaction helper |
| [Phase 02](02-api-gateway-foundation.md) | Gateway route activation, JWT/JWS |
| [Phase 03](03-auth-and-user-service.md) | Identity, account status |
| [Phase 04](04-transport-service.md) | Hold/finalize/release receipts and seat projections |

Traceability RD-05: FR-BKG-01–10 (full fulfillment deferred as specified), DB-T20/21/29/30, ARCH-T07–10/23/26, API-TEST-11–15, SEC-T14/15/26, BP-08/19 subset. IDs refer to the original matrices, not new test counts; maintain evidence mapping per scenario.

## 4. Scope and out of scope

| Implement now | Defer or prohibit |
|---|---|
| Booking routes, validation, ownership, price/snapshot mapping | Search UI / Aggregation routes Phase 08 |
| Persist intent, hold, receipt recovery and status | Midtrans Snap, webhook, provider status and payment fence owner Phase 06 |
| Close initiation, deadline scanner, payment and ticket contract handlers | Real confirmed payment, finalize and safe release integration Phase 06 |
| State machine guards, inbox deduplication and durable work boundaries | Real ticket issuance and check-in Phase 07 |
| Authorized projections and metrics contracts | Dashboard composition Phase 08 |
| Local SQL, concurrency tests and live User/Transport integration | Redis, RabbitMQ, shared database, new microservice, frontend |

Build lifecycle coordination and verify future branches in isolated fixtures. No runtime payment-success simulation or public admin mutation to finish a booking. If Payment is absent, closure remains CLOSING with durable pending work; never infer SAFE_TO_RELEASE from missing service. If Ticket absent, no actual ticket or QR. Tests must differentiate implemented code paths, test-only contract coverage and deferred real integration.

## 5. Pre-implementation audit

Record actual branch, working tree, service health (live/ready), npm lockfile, Node/MySQL versions, database name and permissions (redacted), applied migrations, active routes, UTC settings, approved defaults, existing helpers, previous acceptance evidence. Inspect existing booking code before creating files. Compare table definitions with PRD-04 and HTTP methods/paths with PRD-05. Inspect Transport actual receipt and error cases using its tests, not production mutations. Run baseline lint/tests; record pre-existing failures separately. Check that a test namespace cannot access development database and fixture signing keys are never trusted by runtime. No destructive changes to existing booking data. If necessary dependency or migration missing, report BLOCKED with corrective prerequisite; no silent schema rewrite.

## 6. Technical specification and owner contracts

### 6.1 Topology

```mermaid
flowchart LR
    C[Customer or Admin] --> G[API Gateway :3000]
    G --> B[Booking Service :3004]
    B --> U[User Service :3002]
    B --> R[Transport Service :3003]
    B --> D[(booking_db)]
    R --> RD[(transport_db)]
    P[Payment :3005 - Phase 06] -. verified facts .-> B
    B -. close and reconcile .-> P
    B -. issue .-> T[Ticket :3006 - Phase 07]
    T -. eligibility .-> B
    A[Aggregation :3008 - Phase 08] -. authorized reads .-> B
```

Dashed edges are planned integrations. Each solid service owns its own data. No cross-schema query or circular synchronous callback; specifically Payment inbox ACK cannot wait for Transport/Ticket. Shared code may contain technical primitives, not business state transitions or repositories.

### 6.2 Database ownership and mapping

Use existing migration from Phase 01, not new physical schema. Repository mappers must explicitly select columns and validate JSON schema_version; do not expose raw row. Check actual lengths/nullability/types before implementation.

| Table | Responsibility and invariants |
|---|---|
| bookings | Root, owner, schedule, reservation ID, idempotency key/fingerprint, lifecycle, seat_count, contact, trusted price/total/snapshot/deadline, payment and closure references, state_version |
| booking_items | Stable item ID; one passenger/seat mapping; unique (booking_id,schedule_seat_id) and (booking_id,seat_label); no global uniqueness of external seat ID |
| booking_operations | Unique (booking_id,operation_type); immutable command, status, definitive or latest evidence; HOLD/PAYMENT_CLOSE/FINALIZE/RELEASE/ISSUE_TICKETS |
| booking_events | Append-only audit for state/issuance and operation, state_version, actor and request references; no secrets |
| payment_inbox | Unique event_id, canonical fingerprint, claimed booking and matched nullable booking_id, verified fact, outcome; replay same receipt |
| recovery_jobs | Durable jobs, dedupe key, root FK, operation reference, lease/token, next_run_at, attempts, evidence |
| schema_migrations | Migration ledger; runtime no DDL |

Root UUID, reservation UUID, item UUIDs and HOLD operation UUID generated once for new intent. Use local DB UTC time for comparisons, checked safe integer money operations (mysql2 BIGINT decode without lossy Number coercion), canonical DTO timestamps per PRD-05. Price pair null before trusted hold; PENDING_PAYMENT/CONFIRMING/CONFIRMED require snapshot, deadline and amount. CONFIRMED also requires trusted timely paid_at, matching SOLD receipt finalized before departure, confirmed_at and payment ID. Keep initial close history when later verified fact creates exception. State_version increments on domain mutation, not pure read or replay. Booking does not own seat status, provider status or ticket usage.

```mermaid
erDiagram
    BOOKINGS ||--|{ BOOKING_ITEMS : contains
    BOOKINGS ||--o{ BOOKING_OPERATIONS : coordinates
    BOOKINGS ||--o{ BOOKING_EVENTS : records
    BOOKINGS o|--o{ PAYMENT_INBOX : matches
    BOOKINGS ||--o{ RECOVERY_JOBS : recovers
    BOOKING_OPERATIONS o|--o{ BOOKING_EVENTS : references
```

References to User, Transport, Payment and Ticket are external UUIDs, not cross-database foreign keys. Retain evidence and historical data; no auto-delete on expiry.

### 6.3 Public API registry

Base `http://127.0.0.1:3000/api/v1`, owner Booking :3004. All access authenticated; verify role and fresh active identity according to PRD-06, and ownership at Booking independently of Gateway. Routes not listed here remain owned by their respective service.

| ID | Method/path | Role | Success / pending | Notes |
|---|---|---|---|---|
| PUB-29 | POST `/bookings` | CUSTOMER | 201 BookingStatus; 202 durable CREATING; 200 replay latest | Required Idempotency-Key; 409 conflict or 422 validation on definitive reject |
| PUB-30 | GET `/bookings/:booking_id/status` | CUSTOMER owner / ADMIN read | 200 BookingStatus | Local read independent of Aggregation; nonowner 404 |
| PUB-31 | POST `/bookings/:booking_id/cancel` | CUSTOMER owner | 202 CLOSING or 200 authorized terminal replay/cancel | Body `{}`; confirmed/success ineligible 409 |

Public `GET /bookings`, `GET /bookings/:booking_id`, `GET /admin/bookings` belong to Aggregation. Payment and tickets remain other owners. No create from admin/operator, no PATCH booking items, DELETE, manual confirm, mark paid, force release or public recovery endpoint.

Example create (IDs synthetic):

```http
POST /api/v1/bookings HTTP/1.1
Authorization: Bearer <customer-access-token>
Idempotency-Key: demo-booking-001
Content-Type: application/json
```

```json
{
  "schedule_id": "a0000000-0000-4000-8000-000000000010",
  "expected_unit_price": 350000,
  "items": [
    {"schedule_seat_id":"a0000000-0000-4000-8000-000000000011","seat_label":"1A","passenger_name":"Penumpang A"},
    {"schedule_seat_id":"a0000000-0000-4000-8000-000000000012","seat_label":"1B","passenger_name":"Penumpang B"}
  ],
  "contact": {"name":"Pelanggan Demo","email":"demo@example.test","phone":"+6281234567890"}
}
```

Validate strict object fields, UUID syntax, bounded trimmed names/contact, normalized seat label, unique seat IDs and labels, max items, phone/email per PRD-05. Reject customer_id, total_amount, status, role, expires_at and unknown fields. Optional expected_unit_price is optimistic quote only, never authoritative. No NIK or KTP. Preserve passenger pairing in canonical fingerprint; normalize/order by seat ID for order-independent equivalent request, not by passenger name. Contact is booking snapshot, not profile update. Fingerprint includes schedule, expected-price presence/value, normalized contact and full seat/passenger pairs. Use shared canonical hash helper with version discipline; no contact or idempotency key in logs. Same owner/key with changed semantic payload → 409 IDEMPOTENCY_CONFLICT. Distinct owners may reuse key but cannot access each other's records. Compare fingerprint inside transaction including duplicate insert race; never dispatch new hold for replay. Definitive failed replay returns matching original error/resource reference, not new hold.

Example BookingStatus after valid hold (illustrative):

```json
{
  "data": {
    "id":"a0000000-0000-4000-8000-000000000020",
    "status":"PENDING_PAYMENT",
    "issuance_status":"NOT_REQUESTED",
    "schedule_id":"a0000000-0000-4000-8000-000000000010",
    "seat_count":2,
    "unit_price":350000,
    "total_amount":700000,
    "currency":"IDR",
    "held_at":"2026-12-20T01:00:00.000Z",
    "expires_at":"2026-12-20T01:15:00.000Z",
    "confirmed_at":null,
    "close_reason":null,
    "exception_reason":null,
    "created_at":"2026-12-20T00:59:59.000Z",
    "updated_at":"2026-12-20T01:00:00.100Z"
  },
  "meta":{"request_id":"req-demo-01","correlation_id":"corr-demo-01","as_of":"2026-12-20T01:00:00.100Z"}
}
```

Location `/api/v1/bookings/:id/status` on new accepted resource. CREATING may have null price/time. Use exact PRD-05 envelope and pagination. Never return internal operation payloads, payment inbox, lease state, credentials, raw error or unrelated passenger data in status. 202 indicates durable pending, not success. If commit itself is uncertain, verify on new connection by idempotency key/operation before claiming durability; otherwise return retryable error with same-key instructions.

### 6.4 Internal API owned by Booking

Base `http://127.0.0.1:3004/internal/v1`. Enforce issuer, audience, signature, max age, method/path/body binding per PRD-06, caller allowlist and actor scope where required. No routing through public Gateway.

| ID | Method/path | Caller | Contract |
|---|---|---|---|
| INT-15 | GET `/bookings/:booking_id/payment-eligibility` | Payment + CUSTOMER owner | EligibilityEvidence |
| INT-16 | POST `/payment-events` | Payment service | PaymentDelivery → InboxReceipt |
| INT-17 | GET `/bookings/:booking_id/issuance-eligibility` | Ticket | IssuanceEvidence |
| INT-18 | GET `/bookings/:booking_id/projection` | Aggregation / Ticket | BookingDetailBase or minimal ticket ownership/issuance projection |
| INT-19 | GET `/bookings` | Aggregation | Actor-scoped paginated BookingHistoryItem[] |
| INT-20 | GET `/metrics` | Aggregation + ADMIN | Booking metrics for UTC half-open range |

EligibilityEvidence fields: schema_version, booking_id, customer_id, status, reservation_id, schedule_id, unit_price, total_amount, currency, expires_at, departure_at, seat_count, hold_operation_id, state_version, eligible, checked_at; ineligible reason per contract. Evaluate committed state only. Eligible requires PENDING_PAYMENT, complete authoritative hold and exact snapshot, current time strictly before expiry, active customer, no close. Use fresh Transport evidence where required (outside SQL transaction), then recheck local state/version; Payment independently checks deadline and durable fence. Not a lock or checkout authorization forever. Unknown dependency fails closed, no payment initialization by Booking. In Phase 05 use signed contract fixture to test eligibility; Payment must still refuse real checkout until Phase 06 approved.

IssuanceEvidence fields per PRD-05 §12.3: schema_version, booking_id, customer_id, schedule_id, reservation_id, status, issuance_status, confirmed_at, finalized_at, payment_id, verified_paid_at, trip_snapshot, items, finalize_operation_id. Non-CONFIRMED → 409 INVALID_STATE. Only committed complete evidence; no recursive issuance or provider callback. Ticket independently validates item set. Runtime returns no invented eligibility.

INT-18: allowlisted projection for CUSTOMER owner or ADMIN; Ticket obtains only needed ownership and issuance status for ticket reads, no contact unless explicitly authorized contract. INT-19: customer ID always from signed actor; admin schedule filter allowed; no arbitrary operator history; deterministic order and bounded page/limit per PRD-05. INT-20: enforce ADMIN context, range validation and PRD-05/07 metric definitions; count actual booking states, not payment revenue or tickets sold. Use half-open UTC intervals with approved metric timestamp basis. Query indexes per PRD-04; no DB cross join. Keep snapshot history even when Transport master changes. Downstream unavailability cannot fabricate empty results. Actual composition deferred Phase 08.

### 6.5 Outbound clients and evidence validation

| Owner | Contract | Purpose / phase |
|---|---|---|
| User | INT-03 GET `/identities/:user_id` | Fresh active account/role evidence, actual Phase 05 |
| Transport | INT-07 POST `/reservations/hold` | Actual hold |
| Transport | INT-08 GET `/seat-operations/:operation_id?booking_id=...` | Receipt lookup on lost response |
| Transport | INT-09 GET `/reservations/:reservation_id?booking_id=...` | Current reservation evidence |
| Transport | INT-10 POST `/reservations/:reservation_id/finalize` | Contract test now, actual Phase 06 |
| Transport | INT-11 POST `/reservations/:reservation_id/release` | Contract test now, actual safe close integration Phase 06 |
| Payment | INT-21 POST `/bookings/:booking_id/close`; INT-22 GET same path with operation_id; INT-23 GET `/bookings/:booking_id/fact` | Fence/verified facts, Phase 06 |
| Payment | INT-33 POST `/bookings/:booking_id/reconciliation-cases` | Verified fulfillment exception, Phase 06 |
| Ticket | INT-26 POST `/issuances`; INT-27 GET `/issuances/:operation_id?booking_id=...` | Idempotent ticket batch, Phase 07 |

Use fixed upstream origins, reusable signed REST client, explicit timeout, validated response schema. For mutation send stable semantic operation ID; new short-lived service JWT for each HTTP attempt, unchanged command identity. Distinguish definitive business receipt from timeout, malformed response, 5xx or missing operation lookup. A 404 lookup is not definitive failure: retry same command if still eligible/allowed by state and owner contract; never generate a replacement operation ID. For mismatched/malformed evidence classify uncertain or review, not authoritative. No HTTP under MySQL lock. Transport receipt historical replay differs from current reservation status. Match schema_version, booking/reservation/schedule/operation ID/type, seat set and labels, count, price, currency, timestamps; reject unknown or inconsistent evidence before local state transition.

### 6.6 Create booking and durable hold

1. Verify access JWT, active CUSTOMER and request validation. Check known idempotency key with owner. New request must satisfy configured seat count and strict fields.
2. In one local transaction insert root CREATING, item rows, HOLD operation PLANNED, CREATED event and HOLD_SEATS job. Unique customer/key ensures one intent; on duplicate race read committed original with fingerprint comparison. Commit before external HTTP.
3. Execute hold through the same lease/operation handler used by recovery, with short request-path budget. Mark DISPATCHED (may-have-sent) before external call. If worker already owns job, return 202 rather than racing; check booking state under lock before dispatch. Build immutable HoldCommand `{schema_version:1,operation_id,booking_id,reservation_id,schedule_id,items:[{schedule_seat_id,seat_label}],expected_unit_price?}`. No contact/penumpang to Transport.
4. Transport enforces schedule, expected price, all-or-nothing lock and returns durable SeatOperationReceipt. Validate exact item/label set in `trip_snapshot.seats` and IDs, money, dates, status HELD. Unit price × N must equal authoritative total. Do not overwrite user intent with mismatched receipt.
5. Short local transaction root → operation/job lock; verify lease and current state/version, persist evidence, immutable snapshot, amounts, held_at/expires_at/departure_at and transition to PENDING_PAYMENT (only when still eligible; if deadline already elapsed, safely record evidence and proceed through allowed close sequence, never expose payable state). Record event and complete hold job. Return 201 when committed, not earlier.
6. Definitive REJECTED with proof no hold → FAILED, persist original error; map SEAT_UNAVAILABLE/PRICE_CHANGED to 409, domain validation per PRD-05. Timeout/unknown → keep CREATING, durable retry and return 202 only if intent durable. Incompatible APPLIED receipt may indicate existing hold; store investigation, use CREATING→CLOSING and safe compensation where appropriate; do not mark FAILED without proof. If stale lease or unexpected root state, re-read/reconcile using same operation and never overwrite later state.

```mermaid
sequenceDiagram
    actor C as Customer
    participant G as Gateway
    participant B as Booking
    participant U as User
    participant D as Booking DB
    participant R as Transport
    participant S as Transport DB
    C->>G: POST /bookings + key + JWT
    G->>B: Forward validated request
    B->>U: INT-03 identity
    U-->>B: ACTIVE CUSTOMER
    B->>D: Commit CREATING + items + op + job
    B->>R: INT-07 same HOLD operation
    R->>S: Atomic lock and receipt commit
    alt APPLIED valid
        R-->>B: HELD + snapshot
        B->>D: Commit PENDING_PAYMENT + evidence
        B-->>G: 201 BookingStatus
    else Definitive rejection
        R-->>B: REJECTED receipt
        B->>D: FAILED + evidence
        B-->>G: 409 or 422
    else Ambiguous response
        B->>D: Preserve intent and retry work
        B-->>G: 202 CREATING
        B->>R: INT-08 lookup / same INT-07
    end
    G-->>C: Result
```

### 6.7 Booking state machine

| From | To | Mandatory guard |
|---|---|---|
| CREATING | PENDING_PAYMENT | All holds APPLIED, exact snapshot stored |
| CREATING | FAILED | Definitive no-hold failure |
| CREATING | CLOSING | Potential/actual hold requires compensation |
| PENDING_PAYMENT | CONFIRMING | Verified matched SUCCESS, timely proof, eligible fulfillment |
| PENDING_PAYMENT | CLOSING | Deadline, customer cancel, definitive payment failure |
| CLOSING | CONFIRMING | Verified SUCCESS, still fulfillable; resolve release uncertainty |
| CLOSING | EXPIRED | EXPIRY, safe payment close, exact release proof |
| CLOSING | CANCELLED | CUSTOMER_CANCEL/PAYMENT_FAILED, safe close and release |
| CLOSING | FAILED | CREATE_FAILURE, safe compensation complete |
| CONFIRMING | CONFIRMED | Timely verified payment plus exact SOLD proof before departure |
| CONFIRMING / CLOSING | PAYMENT_EXCEPTION | Verified success but definitive inability to fulfill |
| EXPIRED / CANCELLED / FAILED | PAYMENT_EXCEPTION | New trusted success fact; never re-acquire seat |

Unverified paid_at or ambiguous finalize needs reconciliation, not invented definitive outcome. Use PRD-02 full state table as canonical; where guard ordering for late success requires CLOSING or CONFIRMING intermediate state, do not add direct transitions. No CONFIRMED regression; anomaly after confirmation creates case without auto-cancelling tickets. No auto-transition from PAYMENT_EXCEPTION to CONFIRMED/REFUNDED. All transitions through one domain function, invoked under local transaction; verify expected current state/version; update with conditional WHERE and exact affected rows. Event and required work commit with mutation. Issuance status independent: NOT_REQUESTED before confirmed; PENDING when confirmed+issue job committed; ISSUED only exact receipt; RETRY_REQUIRED on exhausted/needs-review issuance. No fake success on fixture in runtime.

```mermaid
stateDiagram-v2
    [*] --> CREATING
    CREATING --> PENDING_PAYMENT
    CREATING --> FAILED
    CREATING --> CLOSING
    PENDING_PAYMENT --> CONFIRMING
    PENDING_PAYMENT --> CLOSING
    CLOSING --> CONFIRMING
    CLOSING --> EXPIRED
    CLOSING --> CANCELLED
    CLOSING --> FAILED
    CONFIRMING --> CONFIRMED
    CONFIRMING --> PAYMENT_EXCEPTION
    CLOSING --> PAYMENT_EXCEPTION
    EXPIRED --> PAYMENT_EXCEPTION
    CANCELLED --> PAYMENT_EXCEPTION
    FAILED --> PAYMENT_EXCEPTION
```

### 6.8 Cancel, expiry and payment fence

Customer cancel only owner before successful payment. Lock root; repeated terminal EXPIRED/CANCELLED returns existing resource; CONFIRMED or known SUCCESS rejects cancellation; CLOSING returns 202 existing operation. CREATING unknown hold cannot be discarded; resolve HOLD operation and use CREATE_FAILURE compensation guard when applicable, not unapproved state transition. Preserve original close reason on replay. Deadline scanner selects due PENDING_PAYMENT using index, rechecks under root lock with UTC clock and transitions CLOSING + PAYMENT_CLOSE operation + CLOSE_BOOKING job in same transaction. Handle close racing with payment by latest trusted facts and guarded transitions. Payment eligibility false immediately at deadline even if scanner has not run.

Closure workflow (Phase 06 actual): Booking commits CLOSING first, sends stable CloseCommand to Payment; Payment serializes initialization and fence. Only `SAFE_TO_RELEASE` with committed CLOSED fence and no payable/in-flight/ambiguous dispatch allows ordinary release. `PENDING_RECONCILIATION`, timeout, missing payment record, 404 fact, or no Payment Service do not authorize release. `PAYMENT_SUCCESS` routes to confirmation/exception policy, not cancel. Store close evidence; before RELEASE dispatch recheck root and latest facts, no unresolved finalize; never issue conflicting release/finalize blindly. ReleaseCommand uses exact owner and close proof. Only Transport APPLIED RELEASED receipt exact set allows terminal state. No release of SOLD, no re-acquisition after release. A late success arriving during/after release triggers exception if fulfillment definitively impossible; an in-flight release must be resolved before scheduling competing operation.

Phase 05: close and expiry create durable pending work, fail closed when Payment not active; report 202 CLOSING on accepted cancel. Do not use a mock close receipt in development runtime or skip fence because payments are not implemented. This may leave seats HELD during Phase 05; use isolated test schedules/DB and report limitation. Do not manually clear them. Validate future close branches with signed fixture in test only.

```mermaid
flowchart TD
    A[Cancel or expiry] --> B[Commit CLOSING + close job]
    B --> C{Payment fence evidence}
    C -->|Missing or pending| D[Keep HELD and recover]
    C -->|SAFE_TO_RELEASE| E[Transport release with matching proof]
    E --> F{Exact receipt?}
    F -->|Yes| G[Terminal close]
    F -->|Unknown| D
    C -->|Verified SUCCESS| H[Confirm or investigate exception]
```

### 6.9 Verified payment inbox and fulfillment boundaries

Phase 05 prepares authenticated INT-16 contract and domain guards; runtime Payment integration stays disabled until Phase 06. Test fixture can exercise branches with isolated keys, test database and no production provider calls. PaymentDelivery `{schema_version:1,event_id,fact:PaymentFact,payment_case_id:Id|null,reason_code:string|null}`. PaymentFact includes payment_id, booking_id, reservation_id, provider_order_id, amount, currency, status, fact_version, observation_id, verified_at, paid_at and provider_status as PRD-05. The stable event identity is the provider observation ID; raw provider payload is never accepted as a Booking fact.

Processing protocol:

1. Authenticate Payment caller and scope, validate exact schema/version, canonical fingerprint, identifiers, integer amount, currency and timestamps. Distinguish malformed payload (reject) from authenticated but unmatched business fact (durable NEEDS_REVIEW).
2. In one local transaction lock matching booking (if present), check event_id uniqueness and fingerprint. Same event returns original InboxReceipt; changed fingerprint is 409 without mutation. Unknown booking can use nullable local FK with claimed booking ID, record NEEDS_REVIEW. Do not create a booking from event.
3. Check reservation_id, total, currency, existing payment_id and trusted evidence. Persist inbox with minimal facts; derive newest accepted fact version from existing inbox evidence, indexed by booking/payment. Mismatched fact never updates lifecycle; preserve evidence for investigation. Older facts never regress state. Same version with contradictory evidence is review, not last-write-wins. A newer verified correction to a terminal non-success may require exception. Bind payment_id only to matching verified event; enforce UQ across bookings.
4. Valid nonterminal status does not imply payment success. Definitive non-success may begin close, but does not authorize release without fence. Valid SUCCESS requires reliable paid_at <= expiry and ability to fulfill; missing time enters reconciliation until resolved. Use canonical transitions and schedule work under root lock. Store state, inbox, event and new job atomically. Return 200 durable InboxReceipt `{event_id,booking_id,outcome,result_code,received_at}`; ACK is not fulfillment. No synchronous callbacks to Payment/Transport/Ticket in handler.
5. Phase 06 worker resolves FINALIZE_SEATS using stable command `{schema_version:1,operation_id,booking_id,schedule_id,payment_fact}` to INT-10, only if payment valid and before departure. On response lost query INT-08; exact SOLD evidence before departure permits historical completion even after restart/after departure. No new finalization after departure. Commit CONFIRMED, finalized_at, confirmed_at, issuance_status PENDING, event and ISSUE_TICKETS job atomically. Do not make ticket availability a condition for confirmation.
6. If verified paid but fulfillment definitively impossible, persist exception_reason and reconciliation work using INT-33. Reasons per PRD-02 (e.g. LATE_PAYMENT, definitively unresolved PAYMENT_TIME_UNVERIFIED, TRIP_DEPARTED, SEAT_OWNERSHIP_LOST). Never silently refund or reclaim another customer's seat. Controlled exception release only when approved BR-CLS-05 guard holds: no unresolved finalize/issue, matching HELD, verified evidence and durable case coordination. Uncertainty alone cannot trigger release. Do not add unsupported reason/status to DB/API enums.
7. Phase 07 sends stable IssueCommand using INT-26, Ticket calls INT-17 for committed eligibility, exact batch receipt validated via INT-27 on uncertainty. Only exact set of one ticket per booking_item permits ISSUED. Failure leaves booking CONFIRMED, issuance PENDING/RETRY_REQUIRED. No re-issue using new identity. No runtime QR generation in Booking.

```mermaid
sequenceDiagram
    participant P as Payment - Phase 06
    participant B as Booking
    participant D as Booking DB
    participant R as Transport
    participant T as Ticket - Phase 07
    P->>B: INT-16 verified delivery
    B->>D: Inbox + guarded state + work commit
    B-->>P: Durable ACK only
    B->>R: INT-10 stable finalize
    R-->>B: Exact SOLD receipt
    B->>D: CONFIRMED + issuance work
    B->>T: INT-26 stable issue
    T->>B: INT-17 committed eligibility
    T-->>B: Exact issue receipt
    B->>D: ISSUED
```

Phase 05 must not mark real bookings CONFIRMED or issue fake tickets. Future Payment/Ticket integration explicitly revisits Booking in Phase 06/07; signed fixture coverage is not a substitute for sandbox or Ticket integration evidence.

### 6.10 Durable recovery implementation

Use `booking_db.recovery_jobs` and existing helpers; no additional broker/service. Owner-specific job types are exactly `HOLD_SEATS`, `CLOSE_BOOKING`, `FINALIZE_SEATS`, `RELEASE_SEATS`, `ISSUE_TICKETS`, `RECONCILE_BOOKING`. Each job carries minimal IDs/schema version, stable operation identity, unique dedupe key and next_run_at. Domain facts in root/operation/inbox, not jobs. Re-enqueue cannot reset DONE evidence; repeated fact-version reconciliation may use distinct semantic dedupe identity. Job claim and processing do not bypass lifecycle guards.

| Job | Work | Phase 05 runtime |
|---|---|---|
| HOLD_SEATS | Lookup or dispatch same hold, validate receipt, commit snapshot | Active, real Transport |
| CLOSE_BOOKING | Install Payment fence / poll same close operation | Durable pending until Payment active |
| FINALIZE_SEATS | Exact trusted payment, query/execute same finalize | Fixture only; actual Phase 06 |
| RELEASE_SEATS | Safe close/exception evidence, same release | Fixture only; actual Phase 06 |
| ISSUE_TICKETS | Committed confirmed eligibility, same issue operation | Fixture only; actual Phase 07 |
| RECONCILE_BOOKING | Inspect evidence and coordinate owner-specific recovery | Hold recovery active; provider cases deferred |

Job state READY → RUNNING → DONE/RETRY/NEEDS_REVIEW; expired RUNNING reclaim obtains a new lease token. Use transaction to claim due row with `FOR UPDATE SKIP LOCKED` after compatibility test, or approved single-worker conditional locking fallback. Claim increments attempt count, assigns unique worker identity, token and lease_until. Commit before HTTP. Domain processing locks root first then job; check RUNNING, matching lease token and unexpired lease before any local mutation, renew conditionally within bounded handler budget. A stale worker may not write domain or job result; transaction rollback on failed fence. Remote effect can still occur after expiry; therefore retry with same ID and evidence lookup. No duplicate runner between HTTP path and worker. Conditional completion with token and UTC clock; clear lease when not RUNNING. No long-held database lock while polling or sleeping.

Proposed config from RD-D05 (approval required):

```env
RECOVERY_DEADLINE_SCAN_MS=30000
RECOVERY_POLL_MS=2000
RECOVERY_BATCH_SIZE=10
RECOVERY_LEASE_SECONDS=60
RECOVERY_MAX_AUTO_ATTEMPTS=8
RECOVERY_BACKOFF_BASE_MS=1000
RECOVERY_BACKOFF_MAX_MS=60000
INTERNAL_HTTP_TIMEOUT_MS=3000
```

Deadline scan discovers overdue PENDING_PAYMENT and unresolved intents, deduplicates work and checks state at mutation time. Poller claims due durable jobs; does not call provider itself. Bounded exponential backoff with jitter; after technical attempts exhausted preserve NEEDS_REVIEW, owner and evidence. For known disabled later-phase dependency, keep work durably deferred without burning tight-loop attempts or claiming it completed; activation/replay must be approved, audited and use same IDs. Distinguish actual failure vs not-yet-implemented dependency in report. Do not reset deadline, release seats or declare success because attempts/lease elapsed. No public replay endpoint; only documented audited operational procedure in approved environment, with root state and evidence checks. On restart discover durable work, including expired leases, and recover; do not depend on in-memory timer surviving. Graceful shutdown stops claiming work, waits within deadline, releases resources; unfinished work recovered by lease. Monitor counts/age of CREATING, CLOSING, CONFIRMING, pending issuance, expired RUNNING, NEEDS_REVIEW; avoid passenger data and IDs in high-cardinality metrics labels.

```mermaid
stateDiagram-v2
    [*] --> READY
    READY --> RUNNING: claim
    RETRY --> RUNNING: due claim
    RUNNING --> RUNNING: expired lease takeover
    RUNNING --> DONE: durable evidence
    RUNNING --> RETRY: ambiguous or transient
    RUNNING --> NEEDS_REVIEW: attempts exhausted
    NEEDS_REVIEW --> RETRY: approved audited replay
```

### 6.11 Configuration, health and errors

Reuse Phase 00–04 configuration, pool, errors, logging, validation, JWT/JWS and REST helpers. Service name `booking-service`, PORT 3004, DB_NAME booking_db, User/Transport fixed origins. Payment/Ticket origins are registry entries but not proof readiness; no test keys or fallback facts in development. No new config names for previously agreed keys; map to existing naming. Validate startup settings (positive integer TTL/worker caps, finite timeout, owner db, fixed URLs), no secrets in examples. Use read-only connection readiness check and actual required dependencies per enabled capability; distinguish liveness and readiness, expose minimal health details. Phase 05 booking creation can be ready while later capabilities are explicitly deferred; don't advertise full fulfillment readiness. Gateway activates only PUB-29–31 when approved with actual readiness/route evidence; other owners remain inactive.

| Condition | Result |
|---|---|
| Invalid access / role | 401 / 403 |
| Owner mismatch | 404 without existence leak |
| Malformed input / semantic validation | 400 / 422 per PRD-05 |
| Key conflict / price changed / seat unavailable / invalid state | 409 stable error code |
| Durable intent awaiting evidence | 202 with status resource |
| Dependency unavailable before durable acceptance | 503, no invented state |
| Upstream timeout/malformed response | 504/502 or 202 if intent durable and recoverable |
| Uncertain local commit | Recover by same key; no unproved 201/202 |

Use shared envelope; safe error messages, retryability derived from evidence, no stack, SQL, signed assertion, passenger/contact, checkout link or raw payment event in logs. Capture request_id/correlation_id, route ID, service, result, latency and safe evidence IDs in restricted operational logs.

## 7. Directory and file structure

```text
apps/booking-service/
├── package.json
├── .env.example
├── migrations/                  # existing Phase 01, preserve
├── seeds/
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/                  # env, db, upstreams
│   ├── routes/                  # health, public, internal
│   ├── controllers/
│   ├── validators/
│   ├── middlewares/
│   ├── services/
│   │   ├── booking.service.js
│   │   ├── booking-state.service.js
│   │   ├── hold.service.js
│   │   ├── closure.service.js
│   │   ├── payment-inbox.service.js
│   │   ├── fulfillment.service.js
│   │   └── projection.service.js
│   ├── repositories/            # root, items, operations, events, inbox, jobs
│   ├── clients/                 # user, transport, payment, ticket
│   └── workers/                 # deadline scanner, recovery runner
└── tests/                       # integration, concurrency, recovery, contract, security
```

Structure is target, not mandatory file count. Inspect existing components and reuse; split only when responsibilities justify it. Controller handles HTTP, service owns domain policy, repository handles parameterized SQL, client handles validated REST, worker schedules same domain handlers. No copied auth, SQL connection, money, hashing, logging or job primitives. No generic mega-service or speculative empty files.

## 8. Ordered implementation tasks

| ID | Task | Deliverable / stop condition |
|---|---|---|
| BK-I01 | Audit prerequisites and reconcile decisions | Audit report; blocked dependencies explicitly listed |
| BK-I02 | Configure Booking, repository and DTO mapping | Existing 7 tables verified; no schema drift |
| BK-I03 | Implement security, validators, canonical fingerprint and transition guards | Reuse approved JWT/JWS and identity client; unit tests |
| BK-I04 | Implement durable create intent and idempotency | Atomic root/items/operation/event/job commit; duplicate race test |
| BK-I05 | Implement Transport hold and evidence recovery | Actual INT-07/08/09; PENDING_PAYMENT only on exact receipt |
| BK-I06 | Implement status, cancel and deadline/close coordination | PUB-29–31; CLOSING safe with missing Payment |
| BK-I07 | Implement internal eligibility/inbox and future fulfillment boundaries | INT-15–17; authenticated fixtures only for payment/ticket outcomes |
| BK-I08 | Implement projection/list/metrics | INT-18–20; scoped reads and deterministic pagination |
| BK-I09 | Implement durable workers and lease fencing | Retry/restart/dedupe/NEEDS_REVIEW; no fake provider calls |
| BK-I10 | Run actual integration, security, concurrency and fault tests | Real isolated User/Transport/Booking/Gateway and MySQL evidence |
| BK-I11 | Activate approved routes, update docs/Postman/progress and review | RD-05 report, stop before Phase 06 |

Perform tasks in dependency order; worker claim primitive needed before real hold dispatch. Unit tests during implementation, not only at end. If a requirement contradicts approved prior contract, stop affected task rather than expanding scope.

## 9. Business rules and transaction boundaries

| Local transaction | Atomic writes / guard |
|---|---|
| Create | Root + items + HOLD op + CREATED event + job; customer/key unique |
| Claim | Job lease token, attempt, lease_until; release before HTTP |
| Dispatch intent | Root/operation/job guards; DISPATCHED before HTTP |
| Hold result | Root + evidence + snapshot + event + job completion, exact lease |
| Close initiate | Root conditional CLOSING + close reason/op + event + job |
| Payment inbox | Root (if matched) + inbox + allowed transition + work/event |
| Finalize result | Root + exact SOLD evidence + CONFIRMED + issuance work/event |
| Release result | Root + exact release receipt + terminal state/event |
| Issue result | Exact issue receipt + issuance status + event |

For domain writes use lock order root → related operation/inbox → job as applicable, consistent ordering for child rows; align with PRD-04 actual implementation. Claim locks job only and commits; never acquire root while holding claim lock. Recheck state_version, affected row count, lease token and authoritative timestamps. Use explicit transactions with rollback and pool release in finally; deadlock retry only known rolled-back transaction with bounded attempts, never re-run remote side effect with new ID. Commit ambiguity requires evidence lookup. No distributed transaction across service databases. Preserve historical snapshot, no passenger edits after hold. Never derive payment state from client or issue status from UI; no hidden manual admin bypass.

## 10. Security requirements

- Public route owner checks independent of Gateway; verify RS256 access JWT and fresh active role per PRD-06, no customer_id/role from body. ADMIN read only on status; CUSTOMER owner only create/cancel. Reject operator access.
- Internal routes use exact caller allowlist in §6.4, signed service assertion and required actor assertion. Verify audience, expiry, signature, request binding and scope using existing helpers; no trust of unsigned forwarded identity. Runtime never loads fixture keys.
- All SQL parameterized; dynamic sort/filter uses fixed allowlist; no cross-db grants or DDL. UUID, enum, date, pagination, integer amount and JSON schema validation. Limit body sizes and concurrent operations using approved gateway/service caps; rate limiting cannot replace idempotency.
- Contact/penumpang are PII; no raw payload logging, no PII in downstream hold, jobs, audit details or error messages. Projection minimum per caller. No NIK, card data, provider credentials or QR in Booking. Restrict environment files and key access, redact test outputs, synthetic fixtures only.
- Authenticated event is not automatically valid business evidence: match IDs, amount, version, ownership and timing. No public payment-events, force-confirm, release or admin write to lifecycle. No direct Midtrans call or Server Key in Booking.
- Fail closed on inactive identity, unknown state, ambiguous receipt, unverified payment time, missing required dependency, invalid assertion or unsupported feature flag. Don't leak resource existence to nonowner.

## 11. Testing scenarios and evidence expectations

Use real MySQL test schema, actual User/Transport/Booking HTTP and Gateway for core gate; independent connections for concurrency. Use synthetic fixture accounts/schedules and unique IDs. Isolate fault injection and future Payment/Ticket signed fixtures, not runtime. Freeze/inject clock only in controlled tests or use DB-relative fixtures; no sleeps of 15 minutes required. Capture sanitized requests/responses, SQL before/after projections, operation receipts, job/lease evidence, test runner exit status and restart logs. PASS only on executed assertions; distinguish FAIL, BLOCKED, DEFERRED and NOT_RUN.

| ID | Scenario | Expected |
|---|---|---|
| BK-T01 | Customer creates one seat | 201, exact HELD receipt, PENDING_PAYMENT |
| BK-T02 | Four seats and passengers | Exact count and total; all held |
| BK-T03 | Empty or over-limit items | Reject, no intent/hold |
| BK-T04 | Duplicate seat ID or label | Reject |
| BK-T05 | Seat belongs to different schedule | Definitive reject, no partial hold |
| BK-T06 | Unexpected price mismatch | 409 PRICE_CHANGED, no hold |
| BK-T07 | Client sends total/status/expiry | Reject strict payload |
| BK-T08 | Invalid contact or name | Reject without PII leak |
| BK-T09 | Equivalent reordered pairs same key | Same booking, same deadline |
| BK-T10 | Changed passenger/seat pairing same key | 409 idempotency conflict |
| BK-T11 | Same key from different customers | Scoped independently |
| BK-T12 | Concurrent same key same payload | One intent, one semantic hold |
| BK-T13 | Concurrent different customers same seat | Only one success |
| BK-T14 | Multi-seat one unavailable | None of requested seats held by rejected booking |
| BK-T15 | Master data changes after hold | Historical snapshot unchanged |
| BK-T16 | Crash after intent commit before dispatch | Recover same HOLD operation |
| BK-T17 | Transport commits, response lost | 202 then lookup, no duplicate/TTL extension |
| BK-T18 | Transport unavailable before result | Durable CREATING or safe error according to acceptance |
| BK-T19 | Local commit response lost | Same key resolves outcome, no extra booking |
| BK-T20 | Receipt ID/price/seat mismatch | No PENDING_PAYMENT; durable review/recovery |
| BK-T21 | Definitive hold rejection replay | Same error/resource, no new hold |
| BK-T22 | Other customer reads status | 404 |
| BK-T23 | Other customer cancels | 404, unchanged |
| BK-T24 | Admin reads status | Allowed, minimal projection |
| BK-T25 | Admin/operator creates or cancels | 403 |
| BK-T26 | Disabled customer / expired JWT | Denied |
| BK-T27 | Wrong service caller or actor scope | Denied internal request |
| BK-T28 | Internal route through Gateway | Denied |
| BK-T29 | Deadline elapsed before scanner | Eligibility false immediately |
| BK-T30 | Expiry scan repeated | One close operation, HELD preserved |
| BK-T31 | Cancel without Payment implemented | 202 CLOSING, no release |
| BK-T32 | Duplicate cancel | Existing reason/op, no mutation twice |
| BK-T33 | Payment close UNKNOWN fixture | Hold stays HELD |
| BK-T34 | Payment fact 404 fixture | Not safe-release proof |
| BK-T35 | Safe close and exact release fixture | Terminal only after receipt |
| BK-T36 | Lost release response fixture | Query same op; no blind finalize/release |
| BK-T37 | Valid payment event fixture | Durable inbox ACK, no synchronous fulfillment |
| BK-T38 | Same event replay fixture | Same receipt, no duplicate transition/job |
| BK-T39 | Changed event fingerprint fixture | 409, original evidence preserved |
| BK-T40 | Wrong amount/ref fixture | NEEDS_REVIEW, no wrong booking mutation |
| BK-T41 | Unknown booking event fixture | Durable unmatched evidence, no fake booking |
| BK-T42 | Stale fact fixture | No regression |
| BK-T43 | Unverified paid_at fixture | Reconcile, no confirm/issue |
| BK-T44 | Timely success + exact SOLD fixture | Confirmation guard passes; test only |
| BK-T45 | Late success after release fixture | Exception, no reacquire |
| BK-T46 | Finalize response lost fixture | Same op lookup before release |
| BK-T47 | Historical timely finalize fixture | Recovery allowed, no new finalize after departure |
| BK-T48 | Nonconfirmed issuance eligibility | 409 |
| BK-T49 | Ticket unavailable fixture | No fabricated ISSUED; confirmed state preserved in fixture |
| BK-T50 | Wrong owner projection | No PII or resource leak |
| BK-T51 | History scope and pagination | Correct owner, deterministic pages |
| BK-T52 | Metrics range/role | Half-open approved basis; nonadmin denied |
| BK-T53 | Two workers claim same job | One valid lease, deduped effect |
| BK-T54 | Expired lease takeover | New token; stale writer cannot mutate |
| BK-T55 | Bounded retry exhausted | NEEDS_REVIEW, no unsafe release |
| BK-T56 | Restart with CREATING/job pending | Resume same operation |
| BK-T57 | Duplicate event with DONE job | No reset/reissue |
| BK-T58 | SQL injection/filter manipulation | Parameterized input, no unauthorized SQL |
| BK-T59 | Cross-db query as booking_app | Denied by MySQL |
| BK-T60 | Inspect logs/response | No contact/password/token/payment secret/raw event |
| BK-T61 | Graceful shutdown during job | No lost work, lease recovery |
| BK-T62 | Runtime fixture credential or forced success attempt | Denied; no payment/ticket success |

BK-T33–47 and BK-T49 include future-integration contract fixture coverage only; Phase 06/07 must rerun relevant cases against actual owners. In Phase 05, prove BK-T01–32, BK-T48, BK-T50–62 with actual dependencies where applicable; for intentionally disabled service behavior prove fail-closed separately. No payment sandbox PASS claim in this phase. Add tests if code path uncovered; no deletion of failing tests to achieve green.

## 12. Acceptance criteria

| ID | Criterion | Evidence |
|---|---|---|
| BK-AC01 | Approved preflight, no schema/contract drift, isolated booking DB | Audit, migration/grant verification |
| BK-AC02 | Three public and six internal routes with proper role/ownership/caller guards | Route registry diff, HTTP tests |
| BK-AC03 | Real create and exact hold produces PENDING_PAYMENT only after durable receipt | Gateway/User/Transport integration, SQL evidence |
| BK-AC04 | Idempotency, immutable snapshot, safe price and concurrent seat allocation correct | Concurrency and replay tests |
| BK-AC05 | Recovery handles timeout, restart, stale lease and bounded retries without duplicate effects | Fault traces and job rows |
| BK-AC06 | Expiry/cancel fail closed; future payment/ticket guards tested with isolated fixtures, no fake runtime fulfillment | Negative tests, fixture vs runtime report |
| BK-AC07 | Internal eligibility, inbox, scoped projection/metrics conform to contract | DTO and auth contract tests |
| BK-AC08 | Security and clean code checks pass, no leaked PII/credentials or cross-db access | Security tests, lint, code review |
| BK-AC09 | Documented actual results, approved route activation, handoff and unresolved limitations | Progress/decision log and review report |

Gate RD-05 is successful actual booking creation and durable hold, not payment confirmation. Missing mandatory evidence means BLOCKED/PARTIAL. Only user-approved narrowed scope may defer a requirement; never silently mark it passed.

## 13. Definition of Done and rollback

- All mandatory acceptance criteria supported by reproducible evidence; code lint/tests executed with commands, versions and exit status. Include fixture-only and deferred integration results separately.
- Review maintainability, transaction scope, query indexes, idempotency, lease fencing, errors, logging and security. No copied business logic or unused files; existing user work retained.
- Update README only with verified commands/capabilities, Postman with owned routes and synthetic examples, development-progress.md with status/changed paths/tests/blockers and decision-log.md with approved decisions. No secrets or customer data in evidence.
- Rollback code changes only with user approval and safe diff. Disable affected Gateway capability/worker if required; preserve durable booking/operation/job/inbox evidence. Never drop database, delete booking, reset migration or force release to rollback. Coordinate ambiguous active holds and payment with owner services and approved recovery. Report unresolved reservations explicitly. No provider/financial action from this phase.

## 14. Approval checkpoint and handoff

Report phase, scope, actual audit, approved defaults, modified files, endpoint coverage, real tests vs fixture vs deferred, acceptance matrix, database/HTTP evidence and unresolved issues. Show a reproducible customer booking demo (login, select seeded schedule/seat IDs via test setup or approved data, POST booking, status, replay, second conflicting attempt). Search UI/API composition belongs Phase 08; do not create substitute public routes. Stop at READY_FOR_REVIEW only when criteria satisfied; user approval required to execute Phase 06.

Handoff Phase 06: publish verified BookingStatus, EligibilityEvidence, PaymentDelivery/InboxReceipt, close operation contract and state/recovery guards. Payment implements actual fence, provider facts, INT-21–25/33 and webhook; completes real inbox, confirmation, finalization/release and reconciliation integration in Booking. Verify current provider behavior and allowed methods at that phase, not assume expiry safety. Handoff Phase 07: exact IssuanceEvidence and ISSUE_TICKETS stable operation identity; complete real issuance and receipt recovery. Handoff Phase 08: actor-scoped projections and metric definitions. If actual contract needs change, obtain approval and update PRD-02/04/05/06/07/08 and affected implementation docs; no undocumented endpoint/schema extension.

Open decisions: worker config RD-D05, operational handling of pending jobs until Payment enabled, exact approval of controlled exception release, provider expiry/closure and payment-time verification, and any schema mapping discovered at audit. These do not authorize unsafe behavior. This document is specification only; no code, database, provider call, test or approval has been executed by drafting it.
