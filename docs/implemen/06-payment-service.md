# Phase 06 — Payment Service

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/06-payment-service.md` |
| Status | READY_FOR_REVIEW — specification only |
| Previous | `05-booking-service.md` |
| Next | `07-ticket-service.md` (planned) |
| Gate | RD-06 |
| Technology | Node.js, Express.js, MySQL InnoDB, mysql2/promise, raw SQL, REST, JWT/JWS, Midtrans Snap Sandbox |
| Scope | Payment Service :3005; PUB-32–38; INT-21–25 and INT-33; actual payment-to-booking confirmation |

## 1. Objective

Implementasikan Payment Service sebagai persistence microservice yang menjadi satu-satunya pemilik transaksi pembayaran, checkout, fakta provider terverifikasi, payment fence dan kasus rekonsiliasi. Integrasikan classic Midtrans Snap hosted checkout dalam environment Sandbox, bukan BI-SNAP atau production. Payment membaca eligibility, nominal dan deadline dari Booking; tidak menerima keputusan pembayaran dari client. Booking tetap orchestrator, Transport tetap pemilik inventaris kursi. Payment tidak mengakses database mereka dan tidak menerbitkan tiket.

Target nyata: Customer → Gateway → Payment → Booking eligibility → Midtrans Snap → pembayaran sandbox → verifikasi status server-to-server → fakta durable → Booking → Transport finalize → kursi SOLD → booking CONFIRMED. Ticket issuance masih PENDING sampai Phase 07. Selain happy path, buktikan keamanan penutupan transaksi, replay, timeout, late payment, mismatch, restart dan recovery. Dokumen ini tidak mengotorisasi eksekusi sekarang.

## 2. Prerequisites and approved decisions

- [ ] Pengguna menginstruksikan Phase 06; Phase 00–05 APPROVED dengan bukti pengujian nyata. Audit repository dan gunakan kembali komponen yang sesuai.
- [ ] Lima database development/test telah terisolasi; `payment_db` dan `payment_db_test` sesuai PRD-04 (6 tabel termasuk metadata migration). Runtime user tidak memiliki DDL atau akses schema lain.
- [ ] Gateway, Auth, User, Transport, Booking berjalan dengan kontrak aktual. Verifikasi INT-03, INT-08/09/10/11, INT-15/16 dan receipt sebelum aktivasi.
- [ ] Merchant Sandbox, API Server Key, Signature Secret Key dan konfigurasi checkout tersedia secara aman; jangan meminta nilai secret dalam chat atau menulisnya ke dokumen.
- [ ] User menyetujui metode pembayaran yang telah terbukti kompatibel, ingress HTTPS webhook, kebijakan expiry, penutupan, penanganan payment exception, dan recovery. Bila tidak tersedia, bagian integrasi nyata BLOCKED; jangan membuat dummy runtime success.
- [ ] Validasi ulang dokumentasi Midtrans terkini pada saat implementasi dan uji kemampuan merchant/method yang sebenarnya; verifikasi API host, status, fraud, paid time, signature, expiry, cancel dan retry.
- [ ] Ticket dan Aggregation belum aktif; gunakan signed fixtures pada test saja. Jangan gunakan fixture key dalam runtime.

| ID | Decision / proposed baseline | Source |
|---|---|---|
| PAY-D01 | Classic Snap hosted redirect Sandbox only; one provider attempt per booking | PRD-02/05, RD-06 |
| PAY-D02 | Harga IDR integer, deadline authoritative Booking/Transport, 900s hold usulan | PRD-02/04, RD-D04 |
| PAY-D03 | Stable order ID `BKG-` + UUID booking, no duplicate create on uncertainty | PRD-05 §14 |
| PAY-D04 | CLOSED fence irreversible, close proof mandatory before release | BR-CLS-01–05 |
| PAY-D05 | Server Key and Signature Secret Key separate; verified status query | PRD-05/06 |
| PAY-D06 | Checkout ciphertext AES-256-GCM envelope per PRD-06 §8.1 | PRD-06 |
| PAY-D07 | Worker scan 30s, poll 2s, batch 10, lease 60s, max auto attempts 8 | RD-D05/06, proposed |
| PAY-D08 | Internal timeout 3s; provider timeout 10s; bounded backoff, no blind mutation retry | PRD-08, proposed |
| PAY-D09 | No auto refund, manual mark paid, reschedule, production, new DB/broker | PRD-02/03 |
| PAY-D10 | Checkout only after positive method capability verification; allowlist empty by default until approved | RD-06 |

Semua nilai usulan tunduk pada decision log. Jika syarat provider tidak cocok dengan aturan bisnis, ajukan perubahan untuk review; jangan memperpanjang hold atau mengendurkan guard sendiri. Request menyusun PRD berikutnya bukan bukti approval fase implementasi sebelumnya.

## 3. Reference documents and traceability

| Reference | Usage |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Scope, coding, review gate |
| [README.md](../../README.md) | Service registry, local operations |
| [PRD-00](../prd/00-project-overview.md) | Product scope |
| [PRD-01](../prd/01-product-requirements.md) | FR-PAY-01–10, FR-BKG, FR-TKT dependencies |
| [PRD-02](../prd/02-business-rules.md) | BR-PAY, BR-CLS, BR-REC, BR-TKT |
| [PRD-03](../prd/03-system-architecture.md) | Payment boundary, orchestration, recovery |
| [PRD-04](../prd/04-database-architecture.md) | §7 payment schema, §10 jobs, §11 locks |
| [PRD-05](../prd/05-api-contract.md) | §8, §12.3–12.4, §13, §14; INT-33 |
| [PRD-06](../prd/06-security-architecture.md) | JWT/JWS, AES-GCM, provider security |
| [PRD-07](../prd/07-business-process-flow.md) | BP-09–11, BP-13/14/19/20 |
| [PRD-08](../prd/08-development-roadmap.md) | RD-06, decision register |
| [Phase 00](00-project-initialization.md) | Runtime/common |
| [Phase 01](01-database-foundation.md) | Pool/migrations/test DB |
| [Phase 02](02-api-gateway-foundation.md) | Gateway routing/security |
| [Phase 03](03-auth-and-user-service.md) | Current identity |
| [Phase 04](04-transport-service.md) | Exact finalize/release receipt |
| [Phase 05](05-booking-service.md) | Booking inbox, closure, fulfillment and recovery |

Traceability RD-06: FR-PAY/FR-BKG, BP-09–11/13/14/20, DB-T22–30, ARCH-T11–17/24–26 (ticket portion deferred), API-TEST-16–26/35, SEC-T35–41/48. Map actual tests to source IDs; do not count overlapping requirements as independent passing tests.

## 4. Scope and out of scope

| Implement now | Defer/prohibit |
|---|---|
| Seven public and six internal Payment routes | New routes or services without approval |
| Snap adapter, checkout initiation and protected read | Production, direct card data, custom frontend |
| Signature, authoritative query, normalized facts and delivery | Client callback as payment proof |
| Payment fence, safe closure, case tracking, recovery | Automatic refund, admin mark paid, force release |
| Booking integration: actual inbox, closure, finalization, issuance job | Actual Ticket dispatch/QR/check-in until Phase 07 |
| Read projections for later Aggregation, admin cases/read metrics | Aggregation composition until Phase 08 |
| Real sandbox verification, isolated fault injection | Real funds, testing production credentials or other users' data |

## 5. Pre-implementation audit

Record actual git status, runtime, lockfile, npm workspaces, prior gate evidence, MySQL grants/DDL/checksum, key provisioning, ports and health. Read all referenced files; inspect existing Payment/Booking code, common HTTP/error/JWS, worker lease helpers and test fixtures before creating files. Check gateway route registry PUB-32–38 and exact owner contract INT-21–25/33. Baseline lint/tests with results. Verify sandbox dashboard mode, credential permissions, notification URL, enabled methods and access only to synthetic test orders. Do not expose internal port or secrets in tunnel, console, command arguments, logs or screenshots. No destructive reset or unapproved migration. If database or service contract differs, identify actual discrepancy and stop affected implementation.

## 6. Technical specification and owner contracts

### 6.1 Topology and responsibility

```mermaid
flowchart LR
    C[Customer or Admin] --> G[API Gateway :3000]
    G --> P[Payment Service :3005]
    P --> D[(payment_db)]
    P --> U[User Service :3002]
    P <-->|Eligibility, fact, close| B[Booking Service :3004]
    P <-->|HTTPS classic Snap| M[Midtrans Sandbox]
    M -->|HTTPS webhook| G
    B -->|Finalize or release| R[Transport Service :3003]
    B -.->|Issuance pending Phase 07| T[Ticket Service :3006]
    A[Aggregation Phase 08] -.->|Read projection| P
```

All public requests enter Gateway. Payment public handler verifies original access JWT and current role/identity (INT-03), except provider webhook. Internal routes verify signed service JWT, scope and actor assertion when required by PRD-06. No recursive Payment call from Booking eligibility or inbox handler. Payment never calls Transport/Ticket directly. No shared repositories across service owners.

### 6.2 Database mapping (no new tables)

| Table | Owner responsibility / invariants |
|---|---|
| payment_fences | Root keyed by booking_id; OPEN/CLOSED, stable close operation/fingerprint/reason/outcome/evidence; CLOSED never reopens |
| payment_attempts | Unique booking, provider order, transaction ID when present, dispatch operation; amount/IDR/deadline immutable; status/fact version/dispatch evidence; encrypted checkout |
| provider_observations | Append-only normalized evidence; unique observation_key and accepted version per payment; nullable payment_id for unmatched orders |
| payment_cases | Case key, reason, evidence, OPEN/NEEDS_REVIEW/RESOLVED; not refund status |
| recovery_jobs | Root FK fence booking_id; stable dedupe key, lease, retries, durable result |
| schema_migrations | Phase 01 metadata, no business mutation |

Use PRD-04 exact columns, indexes, CHECK, FK, UUID mapping and constraints. Money BIGINT UNSIGNED restricted to safe positive integer, driver conversion verified before arithmetic. All timestamps UTC DATETIME(6); use explicit timezone parsing, DB clock for deadline guards. Keep provider status distinct from internal status. Never use float for money; parse decimal string only if exact integer IDR (e.g. `700000.00`); nonzero fractional part is mismatch. Validate provider transaction ID uniqueness under constraint and match immutable identifiers before binding. No direct query to booking_db/transport_db. No raw webhook or financial instrument secrets in tables.

### 6.3 Public API registry

Prefix `/api/v1` at Gateway :3000. Request/response envelopes per PRD-05; webhook ACK exception. Exact route IDs:

| ID | Method/path | Actor | Result |
|---|---|---|---|
| PUB-32 | POST `/bookings/:booking_id/payment` | CUSTOMER owner | Body `{}`; 201 durable checkout, 202 INITIATING/UNKNOWN, 200 eligible replay |
| PUB-33 | GET `/bookings/:booking_id/payment` | CUSTOMER owner | 200 PaymentCustomer, 404 absent/hidden |
| PUB-34 | GET `/admin/payments` | ADMIN | 200 paginated PaymentAdmin[] |
| PUB-35 | GET `/admin/payments/:payment_id` | ADMIN | 200 PaymentAdmin |
| PUB-36 | GET `/admin/payment-cases` | ADMIN | 200 paginated PaymentCase[] |
| PUB-37 | GET `/admin/payment-cases/:case_id` | ADMIN | 200 PaymentCase |
| PUB-38 | POST `/webhooks/midtrans` | Provider | 200 `{ "received": true }` only after durable acceptance |

No client payment amount, order ID, currency, status, method override or checkout URL input; strict body. No new public Idempotency-Key contract for PUB-32: idempotency based on unique booking ID plus stable provider identity. No manual status mutation. Admin list filters `page,limit,status?,booking_id?,from?,to?`, validate per PRD-05; half-open UTC date interval, created_at DESC,id DESC; cases detected_at DESC,id DESC. Use parameterized values and static sort allowlist.

PaymentSummary `{id,booking_id,status,amount,currency,paid_at,verified_at,updated_at}`. PaymentCustomer adds `checkout:{redirect_url,expires_at}|null` and `booking_status` (null if unavailable; explicit source metadata). PaymentAdmin adds provider_order_id, provider_transaction_id, provider_status, booking_expires_at, fact_version; no checkout. PaymentCase `{id,booking_id,payment_id,reason,status,amount,detected_at,updated_at}` with nullable fields per contract. Do not return raw rows, fence internals, encrypted blobs, token, signature, case evidence or provider response. `Cache-Control: no-store`. Use Location for accepted/created result per shared contract.

GET payment is a local verified projection, not provider status call per poll. Check current identity/owner; when attempt absent consult Booking to distinguish authorized absence internally, return 404 to client either way for other owner. If existing attempt ownership proven but Booking unavailable, show local fact only, set `booking_status:null`, explicit source unavailable, checkout null. Before any checkout disclosure require fresh eligibility, current time before deadline, OPEN fence, trustworthy provider expiry/status and valid decrypted allowlisted URL. Do not represent INITIATING/UNKNOWN as payable. POST and GET cannot reopen fence. A known completed payment may be shown on replay but no checkout or new order.

### 6.4 Internal API owned by Payment

Prefix `/internal/v1` at :3005; not routed by Gateway.

| ID | Caller | Method/path | Contract |
|---|---|---|---|
| INT-21 | Booking | POST `/bookings/:booking_id/close` | CloseCommand → CloseEvidence (200 terminal/202 pending) |
| INT-22 | Booking | GET `/bookings/:booking_id/close` | operation_id → latest matching CloseEvidence |
| INT-23 | Booking | GET `/bookings/:booking_id/fact` | committed PaymentFact or 404; absence not safe-release proof |
| INT-24 | Aggregation | GET `/bookings/:booking_id/projection` | scoped actor → `{payment:PaymentSummary|null}` |
| INT-25 | Aggregation | GET `/metrics` | admin actor, start_utc/end_utc → owner metrics/case counts |
| INT-33 | Booking | POST `/bookings/:booking_id/reconciliation-cases` | idempotent verified exception → 201/200 case |

CloseCommand `{schema_version:1,operation_id,reason}`; enum EXPIRY/CUSTOMER_CANCEL/PAYMENT_FAILED/CREATE_FAILURE. Path booking_id authoritative. CloseEvidence `{schema_version:1,operation_id,booking_id,fence_status:"CLOSED",reason,outcome,closed_at,outcome_at,payment_fact,evidence_ref}` with nullability per PRD-05; outcomes PENDING_RECONCILIATION/SAFE_TO_RELEASE/PAYMENT_SUCCESS. Return latest corrected facts for same operation, not obsolete cached safe result. Different payload same operation → 409; different operation cannot reopen or replace first closure identity; report conflict/authoritative original per contract. GET fact reads accepted observation with fact version; when no verified fact, follow PRD-05 UNKNOWN/404 semantics without inventing observation.

INT-33 body `{schema_version:1,operation_id,payment_id,observation_id,reason,finalize_operation_id?,evidence_ref?}`. Match booking/payment/observation and verified financial fact; validate reason allowlist PRD-02; derive stable case key and canonical fingerprint from semantic incident, store in existing evidence JSON. Return `{case_id,booking_id,payment_id,reason,status,detected_at}`. Same key with changed evidence conflict; no refund or seat mutation. Admin case resolution not exposed. Controlled technical recovery may resolve only with audited evidence and no implied repayment.

### 6.5 Outbound owner clients

| Target | Contract | Rule |
|---|---|---|
| User INT-03 | GET identity | Current status and role; no password hash |
| Booking INT-15 | GET payment-eligibility | CUSTOMER actor scoped owner; check exact IDs, status, reservation, amount, currency, deadline, state_version and checked_at |
| Booking INT-16 | POST payment-events | Stable verified PaymentDelivery; no raw payload or synchronous reverse call |
| Midtrans | create/query/close | Fixed sandbox HTTPS origins; API credential only in Payment |

EligibilityEvidence includes schema_version, booking_id, customer_id, status, reservation_id, schedule_id, unit_price, total_amount, currency, expires_at, departure_at, seat_count, hold_operation_id, state_version, eligible, checked_at. Require eligible true, status PENDING_PAYMENT, matching actor and booking, positive exact amount and IDR, before expiry/departure; deny if source unavailable. Recheck deadline under local fence lock before claiming dispatch. Booking eligibility alone is not a lock; close handshake is mandatory. Internal signed calls reuse shared verifier/client helpers. No forwarding client-supplied actor header as authority.

### 6.6 Provider adapter and method capability gate

Verify official sources at implementation (links checked during specification drafting, 16 Dec 2026):

- [Access Keys](https://docs.midtrans.com/docs/access-keys)
- [Snap integration](https://docs.midtrans.com/docs/snap-snap-integration-guide)
- [Request body](https://docs.midtrans.com/reference/request-body-json-parameter)
- [HTTP(S) notifications](https://docs.midtrans.com/docs/https-notification-webhooks)
- [Get Transaction Status](https://docs.midtrans.com/reference/get-transaction-status)
- [Expire a Snap Session](https://docs.midtrans.com/reference/expire-a-snap-session)
- [Cancel a Snap Session](https://docs.midtrans.com/reference/cancel-a-snap-session)
- [Cancel Transaction](https://docs.midtrans.com/reference/cancel-transaction)
- [Status cycle](https://docs.midtrans.com/docs/transaction-status-cycle)
- [Snap advanced features](https://docs.midtrans.com/docs/snap-advanced-feature)

Separate adapter methods `createCheckout(intent)`, `queryStatus(reference)`, `closeCheckout(attempt)`, `verifyNotification(payload)`; normalize results and distinguish definite rejection from ambiguous. Classic Snap creation POST `https://app.sandbox.midtrans.com/snap/v1/transactions`, status GET `https://api.sandbox.midtrans.com/v2/{order_id}/status` (verify method-specific use of transaction_id). Use HTTPS Basic auth with Server Key, verified TLS, no redirect following for credentialed requests, bounded response bytes/deadline, static host and path construction. For session cancel use supported Snap token path only on confirmed sandbox host; for payable transaction use documented method-specific cancel/expire if supported. Query authoritative status after close; do not use command success alone. Never auto-cancel a confirmed capture/success or trigger refund. Do not assume Snap idempotency for repeated POST.

Require one or more explicitly approved methods. Produce a capability record per candidate: merchant enabled; page expiry and payment-method expiry; minimum duration/rounding/timezone; method-selection race; order lookup before/after selection; authoritative paid timestamp and fraud evidence; cancellation before/after selection; status 404; terminal/nonpayable proof; actual webhook and retry behavior; redacted test order evidence. Reject unsupported/inconclusive methods. No assumption that GoPay/QRIS/VA/card meets all guards. The provider's documented minimum custom expiry is referenced in PRD-05; reverify with current method. Snap page expiry alone is insufficient, and status 404 may occur despite active session. If no method passes, RD-06 real sandbox BLOCKED. Do not replace integration with a fake provider and claim completion.

Example request (illustrative only; use current authoritative hold timing, not literal dates):

```json
{
  "transaction_details": {
    "order_id": "BKG-a0000000-0000-4000-8000-000000000001",
    "gross_amount": 700000
  },
  "expiry": {
    "start_time": "2026-12-20 08:00:00 +0700",
    "unit": "minutes",
    "duration": 15
  }
}
```

Actual request must also include approved `enabled_payments`, required page expiry settings, and only necessary synthetic customer fields. Derive absolute expiry from Booking; never start a fresh 15-minute window after retry. If remaining time, minimum duration or rounding cannot meet deadline, reject before dispatch. Validate returned token/URL length, HTTPS host and expiry capability; no arbitrary redirect or external host from client. Encrypt token if needed for close, and URL for resume; if token is required for closure it must not be discarded. Adapter response success is checkout evidence, not paid fact.

### 6.7 Initiation protocol and durable dispatch

1. Validate actor/current identity and Booking eligibility outside DB transaction. Reject terminal/expired/changed amount; use immutable booking amount and reservation ID. Generate stable payment ID, dispatch operation ID and provider order `BKG-` + booking UUID only for first attempt. Do not create a fresh order on retry.
2. In short local transaction establish root fence via unique booking_id, lock it `FOR UPDATE`, check OPEN and DB time; lock/read attempt. Existing attempt returns same identity; mismatch is conflict/review. Insert INITIATING, NOT_DISPATCHED and CREATE_CHECKOUT job in same transaction if absent. On commit uncertainty read by booking_id before doing anything else.
3. Dispatcher claims job under lease; in separate local tx root→attempt→job, recheck OPEN, deadline, approved method, lease token. Transition NOT_DISPATCHED→MAY_HAVE_SENT with dispatch_claimed_at before possible HTTP. Commit. If CLOSED/deadline prevents claim, never send; closure can use durable proof of NOT_DISPATCHED. Recheck live eligibility outside lock before claim when needed. No network inside SQL transaction.
4. Send one bounded create request only for worker that won durable first dispatch claim. Once MAY_HAVE_SENT, another worker or restarted process may query/reconcile but cannot blindly issue create again. If close commits after claim, treat the claimed call as potentially in flight even if worker hasn't sent it yet. No SAFE_TO_RELEASE until that ambiguity is resolved. Worker should avoid sending if it observes fence already closed, but lack of send must itself be proven before safe release.
5. Persist verified response evidence, encrypted checkout, provider identity/status as justified and recovery jobs under root/attempt/job guards. Never infer SUCCESS. If response arrives after close, persist/reconcile securely, do not return checkout. If stale lease or local commit uncertain, do not overwrite newer state; retain MAY_HAVE_SENT ambiguity and recover with provider queries/evidence. If token lost and lookup 404, remain UNKNOWN/NEEDS_REVIEW, not safe close.
6. Definite no-dispatch or provider rejection may allow terminal mapping only with verified no-payable evidence. Timeout/5xx/connection reset/malformed response/duplicate order/uncertain result → UNKNOWN and RECONCILE_ATTEMPT. No new provider order or automatic resubmission without proven safe, approved semantics.
7. Return 201 when durable eligible checkout available, 202 with status reference when durable intent in progress, 200 for idempotent eligible replay per PUB-32. Before disclosure verify current eligibility and fence; a concurrent close can invalidate a previously disclosed URL, hence closure must control actual provider payability. No 201/202 if local intent not proven durable.

```mermaid
sequenceDiagram
    actor C as Customer
    participant G as Gateway
    participant P as Payment
    participant B as Booking
    participant D as Payment DB
    participant M as Midtrans
    C->>G: POST payment + JWT
    G->>P: PUB-32
    P->>B: INT-15 eligibility
    B-->>P: Authoritative price and deadline
    P->>D: OPEN fence + intent + job commit
    P->>D: Claim MAY_HAVE_SENT commit
    P->>M: Create Snap using stable order
    alt Durable valid checkout
        M-->>P: Token and redirect
        P->>D: Encrypt and persist evidence
        P-->>G: 201 or replay 200
    else Ambiguous
        P->>D: UNKNOWN + recovery
        P-->>G: 202
    end
    G-->>C: Status or eligible checkout
```

### 6.8 Notification, authoritative facts and status mapping

Accept exact webhook route without access JWT; validate bounded JSON (64 KiB proposed), reject duplicate critical keys, ambiguous types, malformed syntax. Gateway must preserve original value strings and avoid injecting actor identity. Required exact string fields order_id, status_code, gross_amount, signature_key. Compute SHA-512 UTF-8 over concatenation `order_id + status_code + gross_amount + Signature Secret Key`; require 128 hex chars and compare 64-byte buffers via timingSafeEqual. Preserve decimal string before signature. No fallback to Server Key. Invalid signature 401, malformed 400; no provider query or financial mutation. Rotation may temporarily accept approved old/new signature secret keys only, bounded by documented transition; never log key or signatures.

Query authoritative status via configured sandbox HTTPS API; verify order ID, transaction ID, amount, currency when available, method and fraud status. Match known attempt and approved method. No trust in browser redirect, webhook status alone, local timestamp or client callback. `transaction_time` is not automatically paid time; only provider field proven to represent successful payment normalized to UTC may set paid_at. Missing/ambiguous paid time remains null with investigation; no automatic fulfillment. A fact can be SUCCESS without paid_at, which is financial evidence but not fulfillment eligibility.

| Observation | Internal interpretation |
|---|---|
| Valid create checkout (not paid) | INITIATING/PENDING as supported by accepted provider evidence; keep dispatch ambiguity distinct |
| Verified pending | PENDING if not stale and no terminal regression |
| Verified settlement | SUCCESS only matching acceptable evidence |
| Capture | SUCCESS only supported approved method and acceptable fraud evidence |
| Deny/failure | FAILED only definitive terminal nonpayable proof |
| Expire/cancel | EXPIRED/CANCELLED only trusted terminal state; safe release additionally requires no payable session/in-flight ambiguity |
| Authorize/challenge, mismatch, unknown, timeout | UNKNOWN/review, never fulfillment |
| Refund/chargeback after success | Preserve financial SUCCESS history; POST_CONFIRMATION_ANOMALY case, no automatic refund/release |

Normalize observation and dedupe key by versioned canonical fact fields, not arrival time/raw HTTP body. Serialize acceptance by fence/attempt lock, UQ observation key and version. New accepted fact increments fact_version; identical accepted fact no new version/delivery. Stale pending/non-success cannot regress SUCCESS; terminal non-success correction requires verified newer reliable fact, append evidence and notify Booking. Conflicting facts without reliable ordering remain investigation, not last-write-wins. Reconciliation queries initiated by different workers may return out of order; compare trusted evidence and allowed transition under lock.

In one transaction persist sanitized observation, accepted attempt state/fact_version, associated case if needed and DELIVER_PAYMENT_FACT job. Mismatched/unmatched valid notifications may be acknowledged only after durable review evidence; unmatched order with no reliable booking reference uses nullable payment_id observation, no fabricated root or case FK. Operational scan/manual investigation of unmatched observations must be scoped/audited; do not enqueue invalid root job. Transient lookup/storage failures → 503 with no unproved ACK. Valid duplicate → 200 after durable acceptance. ACK JSON `{ "received": true }` independent of Booking fulfillment. Never synchronously call Booking within webhook transaction.

```mermaid
flowchart TD
    W[Midtrans webhook] --> G[Gateway exact route]
    G --> V{Shape and signature valid?}
    V -->|No| X[400 or 401]
    V -->|Yes| Q[Authoritative status query]
    Q -->|Transient| E[503 and reconcile]
    Q --> O[Normalize and verify facts]
    O --> D[Commit observation and accepted fact or review]
    D --> A[200 durable ACK]
    D --> J[Durable delivery job if fact accepted]
    J --> B[Booking inbox]
```

### 6.9 Payment fence, cancellation and reconciliation

INT-21 must create root even when no attempt exists. Lock root then attempt; install CLOSED, close_operation_id/fingerprint/reason, closed_at, initial PENDING_RECONCILIATION, and required work atomically. Same operation replay returns latest evidence; different fingerprint conflict. CLOSED is irreversible and blocks any future dispatch claim. Closure outcome is independent of payment status; do not use expired local timer or missing attempt read before fencing as evidence.

| Evidence under CLOSED fence | Outcome |
|---|---|
| No attempt after root lock, or NOT_DISPATCHED with no possible sender | SAFE_TO_RELEASE with durable local proof; local CANCELLED if attempt exists |
| MAY_HAVE_SENT, missing checkout token, pending, 404, network error, cancel in progress or uncertain method | PENDING_RECONCILIATION; keep seats HELD |
| Verified terminal non-success plus session/method definitively nonpayable and no unresolved dispatch | SAFE_TO_RELEASE with persisted provider proof |
| Verified SUCCESS | PAYMENT_SUCCESS; Booking decides timely fulfillment vs exception |

For active session use approved adapter close protocol outside transaction; reconcile both Snap session and selected method, never treat cancel endpoint 2xx/404 by itself as proof. Confirm no outstanding create can later become payable. A lost create response without retrievable token or authoritative closure proof may remain blocked for manual investigation; no timeout-based override. Before applying results, re-lock root/attempt, check lease and latest fact. Persist close evidence and fact/case/job as applicable. On later contradictory verified success update outcome PAYMENT_SUCCESS, preserve original Booking receipt and deliver correction. GET close with original operation id returns latest evidence, not immutable stale safe flag. Booking rechecks before RELEASE; Transport enforces exact reservation ownership. If release already occurred, no reclaim of another customer's seat.

```mermaid
stateDiagram-v2
    [*] --> OPEN
    OPEN --> CLOSED: durable close command
    state CLOSED {
        [*] --> PENDING_RECONCILIATION
        PENDING_RECONCILIATION --> SAFE_TO_RELEASE: proven nonpayable
        PENDING_RECONCILIATION --> PAYMENT_SUCCESS: verified paid
        SAFE_TO_RELEASE --> PAYMENT_SUCCESS: verified correction
    }
```

### 6.10 Booking integration and payment-to-seat fulfillment

PaymentDelivery `{schema_version:1,event_id,fact:PaymentFact,payment_case_id,reason_code}`. `event_id` = committed observation ID; PaymentFact includes schema_version, payment_id, booking_id, reservation_id, provider_order_id, amount, currency, status, fact_version, observation_id, verified_at, paid_at, provider_status. Build immutable delivery from accepted observation evidence for that version, never rebuild old event using newest attempt state. Use exact same event ID/fingerprint on retry. INT-16 InboxReceipt `{event_id,booking_id,outcome,result_code,received_at}` with APPLIED/IGNORED_STALE/NEEDS_REVIEW; verify IDs and durable ACK. 200 proves inbox receipt only, not booking CONFIRMED. Changed fingerprint conflict → investigate; transient retry same event; NEEDS_REVIEW preserve case/work where necessary.

Activate Phase 05 Booking handlers and recovery for real Payment. Booking independently validates accepted fact references, amount, currency, version, paid time and owner. Under local lock commit inbox/state/work; no HTTP in SQL transaction. For timely verified SUCCESS and still fulfillable booking, transition CONFIRMING and issue stable INT-10 finalize command to Transport. On timeout query INT-08 operation receipt, never issue new operation ID or infer SOLD. Confirm only exact seat set and ownership from durable SOLD receipt before departure. Historical completion after restart is allowed from proven predeparture finalize, not new finalize after departure. Commit CONFIRMED, finalized_at/confirmed_at and issuance PENDING with ISSUE_TICKETS durable job. Keep dispatch to Ticket disabled/deferred until Phase 07; no fake QR or completion.

Closure: Booking persists CLOSING then calls INT-21/22 using stable command. SAFE_TO_RELEASE with exact current proof and no unresolved finalize enables INT-11 release. Only exact release receipt allows terminal booking status. PENDING_RECONCILIATION, 404 fact, service outage or unknown leaves CLOSING/HELD. PAYMENT_SUCCESS directs to fulfillment or exception. For late paid_at, missing trusted time unresolved, trip departed or ownership lost, follow PRD-02 and Phase 05 exception guards; INT-33 creates idempotent case. No automatic refund; controlled release of still-HELD seats after paid exception only if explicitly approved BR-CLS-05, no fulfillment/finalize/issue ambiguity, durable case and matching owner. A financial SUCCESS can coexist with PAYMENT_EXCEPTION booking.

```mermaid
sequenceDiagram
    participant P as Payment
    participant PD as Payment DB
    participant B as Booking
    participant BD as Booking DB
    participant R as Transport
    P->>PD: Commit verified fact + job
    P->>B: INT-16 same event ID
    B->>BD: Inbox + state + work commit
    B-->>P: Durable receipt
    B->>R: INT-10 exact finalize
    R-->>B: SOLD receipt
    B->>BD: CONFIRMED + issuance PENDING
    Note over B,BD: Ticket actual issuance deferred to Phase 07
```

### 6.11 Recovery, projection and operational configuration

Reuse Phase 05 generic lease helper where domain-neutral; Payment owns its job repository. Job types CREATE_CHECKOUT, RECONCILE_ATTEMPT, RECONCILE_CLOSE, DELIVER_PAYMENT_FACT, INVESTIGATE_CASE. Use stable operation/event identity, distinct dedupe key per logical effect/fact version. Domain change and new job same transaction. Claim READY/RETRY or expired RUNNING using short transaction; fresh lease token, attempts increment. Lock order root→attempt→job (claim locks job alone, commits before domain). Guard writes on live matching lease token; stale worker cannot mutate domain or mark done. No remote I/O inside SQL transaction. Lease renew only by current token. External effects may outlive lease, so reconcile using stable IDs; never assume timeout means rollback. Retry with bounded exponential backoff/jitter and provider rate limits. Exhausted → NEEDS_REVIEW; do not delete jobs, clear fences or free seats. Audited retry retains semantic identity; no public replay endpoint. Periodic scan discovers expired deadlines, unresolved attempts, closed fences and durable delivery/case work; separate from due-job poll. Unmatched observations without root use restricted observation scan, not fake booking. Preserve append-only evidence.

Metrics use PRD-05 owner contract: verified financial SUCCESS totals/count by trusted paid_at in half-open UTC window; missing paid_at excluded from timed cohort and explicitly surfaced according to contract, no invented time or zero for missing data. Case counts with documented detected_at cohort. Revenue metric not proof of net revenue after refunds or confirmed travel. Aggregation read-only scoped owner/admin; verify current identity and actor, no checkout or raw facts. No N+1 or provider lookup from list/metrics.

| Config | Proposed baseline / requirement |
|---|---|
| PORT / DB_NAME | 3005 / payment_db (test payment_db_test) |
| MIDTRANS_ENV | sandbox only; fail startup if production selected |
| MIDTRANS_SERVER_KEY | secret, API Basic auth |
| MIDTRANS_SIGNATURE_SECRET_KEY | separate secret, webhook hash |
| MIDTRANS_MERCHANT_ID / MIDTRANS_CLIENT_KEY | as required; hosted redirect does not automatically require Client Key |
| CHECKOUT_ENCRYPTION_KEYS_FILE / CHECKOUT_ACTIVE_KEY_ID | secure external key ring per PRD-06 |
| Allowed payment methods | explicit validated config; proposed new name `MIDTRANS_ENABLED_PAYMENTS` only if existing convention absent and approved |
| INTERNAL_HTTP_TIMEOUT_MS / PROVIDER_HTTP_TIMEOUT_MS | 3000 / 10000 proposed |
| RECOVERY_DEADLINE_SCAN_MS / RECOVERY_POLL_MS | 30000 / 2000 proposed |
| RECOVERY_BATCH_SIZE / RECOVERY_LEASE_SECONDS / RECOVERY_MAX_AUTO_ATTEMPTS | 10 / 60 / 8 proposed |

No secrets in example; reuse existing names, do not duplicate scanner. Health live means process only; readiness checks own DB, configured keys/method capability and required owner dependencies for enabled operations; no real transaction creation by health. Provider outage reported degraded/unavailable without falsely claiming verified capability. Gateway activate PUB-32–38 only after prerequisites and real evidence; webhook ingress must be independently tested. Config validation prohibits prod host, unapproved method, invalid keys/timeout/allowlist. Use explicit fixed upstreams, private binding, approved HTTPS public gateway tunnel only, no expose internal ports.

Errors follow PRD-05 envelope: 400 malformed, 401 auth/signature, 403 role/caller, 404 hidden ownership/absence, 409 state/conflict, 422 semantic validation, 429 limits, 502 invalid upstream, 503 unavailable, 504 timeout when no durable accepted operation; 202 only proven durable pending. Stable codes from PRD-05 (e.g. PAYMENT_NOT_FOUND, PAYMENT_METHOD_UNSUPPORTED, INVALID_STATE). Do not add new error enums without mapping approval. Sensitive response no-store; sanitize logs, use correlation IDs.

## 7. Directory and file structure

```text
apps/payment-service/
├── package.json
├── .env.example
├── migrations/                 # reuse Phase 01
├── seeds/
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   ├── routes/
│   ├── controllers/
│   ├── validators/
│   ├── middlewares/
│   ├── services/
│   │   ├── checkout.service.js
│   │   ├── payment-state.service.js
│   │   ├── notification.service.js
│   │   ├── closure.service.js
│   │   ├── reconciliation.service.js
│   │   ├── delivery.service.js
│   │   └── projection.service.js
│   ├── repositories/
│   ├── clients/
│   │   ├── user.client.js
│   │   ├── booking.client.js
│   │   └── midtrans.client.js
│   ├── security/checkout-crypto.js
│   └── workers/
└── tests/
    ├── checkout.integration.test.js
    ├── notification.test.js
    ├── fence-concurrency.test.js
    ├── recovery.test.js
    ├── projection.test.js
    └── security.test.js
```

Also modify existing Booking service inbox/closure/fulfillment/worker and Gateway activation within explicit Phase 06 scope; no unrelated refactor. Use actual repository naming, consolidate functions where appropriate, no empty folders or duplicated common JWT/SQL/logger. Test-only adapter in tests, never import from runtime. Postman request templates without credentials. Use node:test and actual MySQL/HTTP harness from earlier phases.

## 8. Ordered implementation tasks

| ID | Task | Deliverable / verification |
|---|---|---|
| P06-01 | Audit and provider capability | Prior approvals, sandbox evidence plan, method matrix, blocker record |
| P06-02 | Persistence mapping | Repositories, root locking, immutable fields, existing DDL/grants verification |
| P06-03 | Security and configuration | Reused JWT/JWS, secret validation, checkout crypto, strict webhook parser |
| P06-04 | Provider adapter | Fixed sandbox create/query/close, normalized evidence and time/money mapping |
| P06-05 | Checkout initiation | Stable intent, dispatch claim, replay, owner-scoped read |
| P06-06 | Notification and facts | Signature, status query, dedupe, monotonic acceptance, durable ACK |
| P06-07 | Fence and closure | INT-21/22/23, race protection and close evidence |
| P06-08 | Durable recovery and cases | Five job handlers, lease, delivery, INT-33, cases/admin reads |
| P06-09 | Booking integration | Real INT-15/16, close/finalize/release, issuance pending |
| P06-10 | Routing and projections | PUB-32–38, INT-24/25, scope/metrics, health/activation |
| P06-11 | Tests, audit and review | Real sandbox + negative/fault tests, redacted evidence, progress and handoff |

Complete sequentially where dependent. Provider capability tests may require an isolated minimal adapter harness before feature activation; use approved synthetic Sandbox only. Do not mark P06-01 complete solely from reading docs. Any blocker stops affected capability; continue only independent tasks with user scope and report status accurately.

## 9. Business rules and transaction boundaries

- One attempt per booking; stable IDs, no order replacement. Price/deadline from owner, no client authority.
- OPEN fence + DB clock + immutable intent check before dispatch claim. Close root even no attempt. No new claim after CLOSED.
- Never hold SQL lock during HTTP; use durable evidence, local transactions and guarded recovery. If commit uncertain, query stable identity, not repeat arbitrary mutation.
- Verified financial fact separate from fulfillment, paid_at separate from received_at; no invented paid time.
- ACK only durable persisted observation/result; delivery separately retried. Booking confirms only after exact SOLD proof; Ticket phase deferred.
- Release only valid close evidence (or approved controlled exception) and exact ownership, never from Payment directly.
- No cross-service SQL, no admin mark paid, no refund automation, no fake checkout or fixture keys in runtime.

## 10. Security requirements

Use JWT RS256/role/ownership/current User identity per Phase 03, signed service and actor assertions per PRD-06; caller allowlist for each internal route. Webhook external signature separate from service JWS; strict JSON parser with duplicate key protection. Limit body and rate before expensive provider query; no arbitrary proxy target. Use least-privilege payment_app; parameterized SQL; no secrets in SQL logs, tests, screenshots or exported Postman environment. Configure HTTPS ingress for exact webhook route and private service network. Use fixed upstream URL, disable insecure TLS and credential forwarding on redirects. Protect checkout URLs with no-store and owner eligibility.

Checkout encryption per PRD-06 §8.1: AES-256-GCM, 32-byte key, fresh random 12-byte nonce, 16-byte tag, envelope version byte 1 + key-id length byte + ASCII key-id (1–64) + nonce + tag + ciphertext; AAD UTF-8 JSON array `["payment-checkout-v1",payment_id,booking_id,provider_order_id,field_name,key_id]`. Validate lengths/version/kid and column capacity before store; authenticate before use. No fallback plaintext or truncation. Key rotation approved old/new key ring, fresh nonce for re-encrypt, backup restoration test; failure means unavailable/reconcile, not new order. Server Key and Signature Secret Key distinct roles; explicit old signature key rotation window if approved, never automatic fallback. Redact raw request/response, signature, ciphertext, keys, checkout token/url, PII, authorization and provider headers. Preserve minimal safe evidence IDs and codes in restricted logs. No card data collected.

## 11. Testing scenarios and evidence expectations

Use unit tests for pure mapping, actual MySQL test schemas for locks/constraints, HTTP integration across Gateway/User/Booking/Transport/Payment, isolated provider doubles for deterministically injected faults, and actual Midtrans Sandbox for provider capability/happy path/webhook. Do not trigger production or real charges. For destructive fault tests use isolated fixture schemas and scoped synthetic orders; distinguish provider sandbox from stub results. Record test ID, command, UTC time, runtime/version, expected/actual, redacted evidence, status PASS/FAIL/BLOCKED/NOT_RUN. No test declared PASS on design inspection alone.

| ID | Scenario | Expected evidence |
|---|---|---|
| P06-T01 | Baseline prerequisites and schema | Six tables, valid grants/checksums; previous gate evidence |
| P06-T02 | Runtime production mode/host | Refuses startup/activation |
| P06-T03 | Missing secret or empty approved method set | Payment unavailable, no request sent |
| P06-T04 | Guest initiate | 401 |
| P06-T05 | Admin or operator initiate | 403 |
| P06-T06 | Other customer's booking | 404, no checkout leak |
| P06-T07 | Disabled customer valid JWT | Denied by current identity |
| P06-T08 | Ineligible/expired booking | No attempt dispatch |
| P06-T09 | Client-supplied amount/status | Strict validation rejects; trusted amount unchanged |
| P06-T10 | Eligibility timeout | Fail closed, no new provider order |
| P06-T11 | Successful sandbox checkout | Actual order matches amount/deadline, durable ciphertext |
| P06-T12 | Concurrent init same booking | One attempt/order and one dispatch claim |
| P06-T13 | Repeat init eligible | Same ID/checkout, no duplicate order |
| P06-T14 | Init after close | Refused, fence remains CLOSED |
| P06-T15 | Crash before dispatch claim | Recover same NOT_DISPATCHED intent |
| P06-T16 | Crash after claim before response | MAY_HAVE_SENT remains ambiguous; query/reconcile |
| P06-T17 | Create response lost after provider accept | No blind create retry; same order query |
| P06-T18 | Duplicate provider order response | Reconcile, no replacement order |
| P06-T19 | Status 404 with active Snap session | Not safe-to-release |
| P06-T20 | Deadline remaining below supported minimum | No send; no extended hold |
| P06-T21 | Unsupported expiry/method | Disabled; report capability blocker |
| P06-T22 | Checkout URL malicious host/oversize | Rejected and reconciled, no unsafe disclosure |
| P06-T23 | Ciphertext tamper/wrong AAD or key | Decrypt fails closed; no second checkout |
| P06-T24 | Missing/malformed notification fields | 400, no financial mutation |
| P06-T25 | Duplicate signature-critical JSON key | 400 before signature/query |
| P06-T26 | Invalid signature | 401, no provider query or fact |
| P06-T27 | Signature decimal precision | Correct exact string verified; normalized mismatch rejected |
| P06-T28 | Signature only valid with Server Key | Reject if not configured signature secret |
| P06-T29 | Authentic webhook ingress | Actual provider callback and durable ACK evidence |
| P06-T30 | Valid signature but amount/order mismatch | Durable review, no confirmation |
| P06-T31 | Unknown provider order | Sanitized observation, no fake booking/fence |
| P06-T32 | Fraud challenge/unknown status | No SUCCESS/fulfillment |
| P06-T33 | Status query failure | 503, recover; no unproved ACK |
| P06-T34 | DB commit failure during webhook | No unproved 200; replay safe |
| P06-T35 | Duplicate verified observation concurrent | One accepted fact/version/effect |
| P06-T36 | Pending notification after SUCCESS | No regression |
| P06-T37 | Terminal non-success corrected by verified SUCCESS | Append correction, deliver; no blind overwrite |
| P06-T38 | Paid timestamp missing or untrusted | Null + review; no auto-confirm |
| P06-T39 | Actual sandbox successful payment | Verified provider order/status/time, correct amount |
| P06-T40 | Actual payment-to-seat chain | Exact SOLD receipt, CONFIRMED, issuance PENDING |
| P06-T41 | Booking unavailable after webhook | 200 durable acceptance, delivery pending/retry |
| P06-T42 | Inbox ACK lost | Same event identity, no duplicate fulfillment |
| P06-T43 | Older delivery after new fact | No regression; durable stale receipt |
| P06-T44 | Close before attempt | CLOSED persisted; SAFE_TO_RELEASE evidence |
| P06-T45 | Close while NOT_DISPATCHED | No send; proof local nonpayable |
| P06-T46 | Init-close concurrent | Closed blocks new claim; in-flight ambiguity held |
| P06-T47 | Provider cancel in progress or timeout | PENDING_RECONCILIATION, HELD |
| P06-T48 | Actual approved method/session close | Verified terminal/nonpayable proof; release permitted |
| P06-T49 | Close replay same operation | Latest evidence returned, no reopen |
| P06-T50 | Close operation payload conflict | Conflict, original identity preserved |
| P06-T51 | Late SUCCESS after safe receipt/release | Correction + exception; no seat theft |
| P06-T52 | SUCCESS with departure elapsed | No new finalize; durable exception |
| P06-T53 | Lost finalize response | Recover INT-08 exact SOLD receipt |
| P06-T54 | Release after safe closure | Exact owner release before booking terminal |
| P06-T55 | INT-33 repeat / changed evidence | Single case / conflict |
| P06-T56 | Unauthorized internal caller/scope | 401/403; no mutation |
| P06-T57 | Worker lease takeover | Stale worker cannot commit local changes |
| P06-T58 | Recovery attempts exhausted | NEEDS_REVIEW; no unsafe release |
| P06-T59 | Restart with pending delivery/close | Jobs recovered, same IDs |
| P06-T60 | Admin list/detail/case projections | Scope, filters, no secrets/raw evidence |
| P06-T61 | Customer GET when Booking unavailable | Local owner fact + explicit unavailable; no checkout |
| P06-T62 | Metrics UTC range and unknown paid_at | Correct cohorts; no invented values |
| P06-T63 | Checkout key rotation/restore | Authenticated decrypt, no leakage |
| P06-T64 | SQL injection and cross-schema access | Parameterized, MySQL denies other owners |
| P06-T65 | Log and Postman secret scan | No keys, token, URL, raw signature/PII |
| P06-T66 | Post-success refund/chargeback observation | Anomaly case; no refund/release automation |
| P06-T67 | Ticket unavailable at confirmation | No fake ticket, durable issuance pending |
| P06-T68 | Gateway route allowlist/health | Seven public routes; internal denied; readiness truthful |

For actual provider tests use official simulator/payment instructions from merchant Sandbox. Capture sanitized provider reference, method, timestamps, verified facts, webhook receipt, SQL rows and correlation ID. Do not share checkout URL/token. Run actual provider tests only with approved account/ingress; document any unsupported method or inability to prove close. Test doubles can verify races/late responses but cannot pass real sandbox acceptance. No general claim all Midtrans methods support this lifecycle.

## 12. Acceptance criteria

| ID | Gate |
|---|---|
| AC-P06-01 | Existing architecture preserved; six payment tables, isolation, seven public/six internal routes, no cross-schema SQL |
| AC-P06-02 | Approved compatible sandbox method and real checkout proven; stable order, immutable amount/deadline, encrypted owner-only disclosure |
| AC-P06-03 | Authentic webhook ingress + authoritative query demonstrated; invalid/duplicate/mismatch/no-time cases cannot falsely confirm |
| AC-P06-04 | Durable facts, immutable delivery identity, inbox ACK and restart recovery validated |
| AC-P06-05 | Actual verified sandbox payment → exact SOLD → CONFIRMED, issuance pending only |
| AC-P06-06 | Fence race, nonpayable proof, pending ambiguity, expiry/cancel and late success demonstrated; no unsafe release |
| AC-P06-07 | Cases, admin read projections, metrics and internal authorization correct; no manual mark paid or auto refund |
| AC-P06-08 | Secret isolation, encryption/key handling, SQL/JWT/JWS, negative tests and redacted logs verified |
| AC-P06-09 | Required tests and regression evidence recorded; documentation/decision log updated; user approval checkpoint preserved |

RD-06 blocked when no compatible method, no real sandbox access, no authentic webhook verification, missing closure evidence, or any failed critical invariant. Separate provider test paths: real happy path cannot be replaced by signed local fixture; approved real status verification alternative does not remove independent webhook ingress requirement. Do not label phase complete based on route availability alone.

## 13. Definition of Done and rollback

- Scope complete, no duplicate logic or unrelated changes; lint and required unit/HTTP/MySQL tests with recorded results, actual Sandbox proof and redaction audit.
- Update `docs/progress/development-progress.md`, `decision-log.md`, README actual operation instructions and Postman templates when authorized; record actual versions, route counts, provider method capability and open issues. No real keys in files.
- Rollback application changes by approved version-control procedure; do not reset user edits. Disable checkout initiation if necessary while preserving authenticated status, webhook, reconciliation and recovery for unresolved attempts. Do not simply stop Payment if outstanding payable/ambiguous transactions exist; coordinate safe operator procedure. No DROP/TRUNCATE, deletion of fences/evidence or manual SOLD/paid state. Migration changes require separate approval and verified backup/restore. Never create live payment to validate rollback.
- On failure report BLOCKED with affected capabilities and evidence; keep existing data/ownership safe, no false completion.

## 14. Approval checkpoint and handoff

At end provide actual summary: files changed/reused, decisions approved/unresolved, service/database health, 13 route contracts, test results and IDs, real provider verification evidence, known limitations, security review, remaining recovery/cases, rollback status. Mark READY_FOR_REVIEW only if all critical gates pass; otherwise BLOCKED or IN_PROGRESS with explicit evidence. User approval required before APPROVED; stop, do not execute Phase 07 automatically.

Handoff Phase 07: Booking CONFIRMED with exact SOLD receipt, stable issuance operation/job and INT-17 eligibility available. Ticket service must independently verify eligibility and issue exact one ticket per item; activate issuance dispatch/recovery only in Phase 07. Do not generate tickets or QR now. Aggregation projections remain owner read contracts until Phase 08. Open decisions include merchant method capability, paid-time semantics, safe cancellation proof, ingress, key rotation and recovery settings; record actual results at implementation.
