# Phase 09 — Integration and Testing

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/09-integration-and-testing.md` |
| Status | READY_FOR_REVIEW — specification only |
| Previous | `08-aggregation-service.md` |
| Next | `10-final-audit.md` (planned) |
| Gate | RD-09 |
| Stack | Node.js, Express.js, MySQL, REST JSON, JWT/JWS, Midtrans Sandbox |
| Scope | Nine processes, 47 public / 33 internal business routes, five owner schemas, all BP-01–20 |

## 1. Objective

Buktikan bahwa seluruh backend pemesanan tiket travel dan bus benar-benar bekerja sebagai satu sistem microservices. Fase ini bukan penambahan fitur. Fokus pada verifikasi kontrak, keamanan, isolasi database, integritas bisnis, recovery, integrasi Midtrans nyata, performa terukur dan demonstrasi melalui Postman. Gunakan kode aktual Phase 00–08, bukan membuat ulang service untuk keperluan test. Semua kesimpulan harus memiliki bukti yang dapat direproduksi.

| Objective | Outcome |
|---|---|
| INTG-O01 | Sembilan proses dapat dijalankan dengan konfigurasi dan database pemilik yang benar |
| INTG-O02 | Seluruh 80 route bisnis diverifikasi dengan kontrak dan otorisasi yang berlaku |
| INTG-O03 | E2E pembayaran Sandbox sampai tiket dan check-in terbukti |
| INTG-O04 | Race, timeout, replay, restart dan closure tidak melanggar invarian |
| INTG-O05 | Security, restore, performance dan akademik memiliki evidence terpisah |
| INTG-O06 | Collection, runbook dan ledger dapat digunakan kembali oleh anggota kelompok |

## 2. Prerequisites and approved decisions

- [ ] Pengguna menginstruksikan eksekusi Phase 09; Phase 00–08 APPROVED dengan evidence aktual. Dokumen tersusun tidak berarti kode telah dibuat.
- [ ] Audit runtime, npm lockfile, MySQL engine/version/grants, ports, schema checksum dan fixture; gunakan environment test terisolasi.
- [ ] Pastikan keputusan RD-D01–13 ditinjau; jangan menutup open decision berdasarkan asumsi. RD-D09 (cancel guard), RD-D10 (metode/expiry/paid_at/webhook), RD-D12 (performance/restore) dan RD-D13 (registry) wajib memiliki evidence atau blocker.
- [ ] Akun Midtrans Sandbox, metode yang disetujui, HTTPS ingress yang dibatasi, key registry dan credential test tersedia. Tidak menggunakan production maupun rekening nyata.
- [ ] Business defaults dan interval recovery hanya digunakan setelah persetujuan; gunakan konfigurasi aktual dalam test oracle.
- [ ] Pastikan waktu perjalanan simulasi memungkinkan checkout dan check-in tanpa memalsukan fakta provider; kontrol clock hanya dalam fixture terisolasi.

| Decision | Baseline / verification |
|---|---|
| INTG-D01 | Backend-only, single operator, delapan microservice + gateway; tidak ada infrastruktur baru |
| INTG-D02 | Test DB terpisah, lima schema owner, 32 tabel termasuk ledger masing-masing |
| INTG-D03 | Real Sandbox untuk happy path dan bukti closure; fault fixture hanya untuk kondisi terkontrol |
| INTG-D04 | Postman untuk demonstrasi, test otomatis untuk assertion, race dan restart |
| INTG-D05 | Target performance NFR-06 masih usulan; gunakan boundary dan target yang disetujui |
| INTG-D06 | Tidak ada perbaikan lintas scope, perubahan API/schema, penghapusan atau deployment tanpa persetujuan |

## 3. Reference documents and traceability

| Reference | Usage |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Agent workflow and actual runbook |
| [README.md](../../README.md) | Agent workflow and actual runbook |
| [00-project-overview.md](../prd/00-project-overview.md) | Source requirement, contract and evidence |
| [01-product-requirements.md](../prd/01-product-requirements.md) | Source requirement, contract and evidence |
| [02-business-rules.md](../prd/02-business-rules.md) | Source requirement, contract and evidence |
| [03-system-architecture.md](../prd/03-system-architecture.md) | Source requirement, contract and evidence |
| [04-database-architecture.md](../prd/04-database-architecture.md) | Source requirement, contract and evidence |
| [05-api-contract.md](../prd/05-api-contract.md) | Source requirement, contract and evidence |
| [06-security-architecture.md](../prd/06-security-architecture.md) | Source requirement, contract and evidence |
| [07-business-process-flow.md](../prd/07-business-process-flow.md) | Source requirement, contract and evidence |
| [08-development-roadmap.md](../prd/08-development-roadmap.md) | Source requirement, contract and evidence |
| [00-project-initialization.md](00-project-initialization.md) | Predecessor phase implementation and regression gate |
| [01-database-foundation.md](01-database-foundation.md) | Predecessor phase implementation and regression gate |
| [02-api-gateway-foundation.md](02-api-gateway-foundation.md) | Predecessor phase implementation and regression gate |
| [03-auth-and-user-service.md](03-auth-and-user-service.md) | Predecessor phase implementation and regression gate |
| [04-transport-service.md](04-transport-service.md) | Predecessor phase implementation and regression gate |
| [05-booking-service.md](05-booking-service.md) | Predecessor phase implementation and regression gate |
| [06-payment-service.md](06-payment-service.md) | Predecessor phase implementation and regression gate |
| [07-ticket-service.md](07-ticket-service.md) | Predecessor phase implementation and regression gate |
| [08-aggregation-service.md](08-aggregation-service.md) | Predecessor phase implementation and regression gate |

Traceability wajib mencakup RD-09, E2E-01–10, BP-01–20, seluruh FR/NFR, ARCH-T01–26, DB-T01–38, API-TEST-01–38, SEC-T01–50 dan test phase sebelumnya. Satu test dapat memenuhi beberapa ID hanya jika assertions benar-benar mencakup masing-masing ID. Jangan menjumlahkan evidence yang digunakan ulang sebagai jumlah test unik. Inventory ID di §11 merupakan daftar kewajiban desain, bukan hasil test.

## 4. Scope and out of scope

| Execute now | Out of scope |
|---|---|
| Audit integrasi aktual, test otomatis dan regresi Phase 00–08 | Fitur baru, UI, marketplace, tracking, promo |
| Contract coverage, E2E, fault injection, security, performance | Perubahan service boundary atau database tanpa approval |
| Real Sandbox checkout/status/webhook/closure | Production payment, refund otomatis, real customer data |
| Backup/restore rehearsal isolated, Postman collection | Restore ke development/production, deploy publik permanen |
| Koreksi defect yang terbatas, disetujui dan dites ulang | Menghapus guard, constraint, test atau data agar PASS |
| Evidence, traceability dan handoff | Mengklaim security certification atau production readiness |

## 5. Pre-implementation audit

1. Baca seluruh referensi, progress, decision log dan git status. Catat commit/ref, perubahan lokal, versi Node/npm/Express/MySQL, platform, RAM/CPU, konfigurasi waktu dan port. Jangan overwrite pekerjaan pengguna.
2. Inventaris script actual dari package.json; gunakan npm ci hanya jika lockfile cocok dan perubahan instalasi diizinkan. Jangan mengklaim script tersedia sebelum diperiksa.
3. Periksa Phase 01 database test dan runtime grants. Ambil fingerprint instance/schema (tanpa password), schema counts, migration checksums, seed IDs dan batas jaringan. Hard guard sebelum operasi reset/restore: target *_test atau schema restore terisolasi yang disetujui, tidak sama dengan dev. Jangan menggunakan root pada service runtime.
4. Periksa health masing-masing process, actual public allowlist, internal caller scopes, configured active routes, upstream origins dan TLS webhook. Gunakan safe startup order dan cleanup child processes yang dimiliki runner; jangan kill port yang dimiliki aplikasi lain.
5. Verifikasi fixture signing key terpisah, user sintetis, metode Sandbox yang terbukti dan batas pengujian. Jangan menampilkan env, token, checkout URL, QR, full PII atau secret di output.
6. Catat baseline kegagalan existing, status gate sebelumnya dan perbedaan dokumen. Jika dependency mandatory belum ada, tandai NOT RUN/BLOCKED, jangan buat fake endpoint atau menurunkan standar.

## 6. Technical specification and owner contracts

### 6.1 Topology and startup

| Process | Port | Owner schema development | Test schema |
|---|---:|---|---|
| Gateway | 3000 | — | — |
| Auth | 3001 | — | — |
| User | 3002 | user_db | user_db_test |
| Transport | 3003 | transport_db | transport_db_test |
| Booking | 3004 | booking_db | booking_db_test |
| Payment | 3005 | payment_db | payment_db_test |
| Ticket | 3006 | ticket_db | ticket_db_test |
| Ticket Validation | 3007 | — | — |
| Aggregation | 3008 | — | — |

Port test dapat berbeda dengan baseline jika konflik; override seluruh upstream registry secara konsisten, catat mapping aktual. Start MySQL, validate schema/migrations/seed, start owner processes, stateless/aggregation dan gateway; dependency cycles ditangani melalui startup terpisah dan bounded readiness polling, bukan circular synchronous startup. Jangan mengubah domain worker behavior demi health check. Liveness 200 tidak membuktikan readiness. Gunakan `/health/live` dan `/health/ready` sesuai kontrak; readiness 503 saat dependency wajib belum siap. Failure test tidak boleh menandai seluruh suite PASS hanya karena gateway hidup.

```mermaid
flowchart TD
    T[Test runner and Postman] --> G[Gateway]
    G --> A[Auth]
    G --> U[User]
    G --> R[Transport]
    G --> B[Booking]
    G --> P[Payment]
    G --> K[Ticket]
    G --> V[Ticket Validation]
    G --> C[Aggregation]
    A --> U
    B --> R
    B <--> P
    B <--> K
    V --> K
    C --> U & R & B & P & K
    P <-->|HTTPS Sandbox| M[Midtrans]
    M -->|Webhook HTTPS| G
    U --> DU[(user_db_test)]
    R --> DR[(transport_db_test)]
    B --> DB[(booking_db_test)]
    P --> DP[(payment_db_test)]
    K --> DK[(ticket_db_test)]
```

### 6.2 Testing layers and runner contract

| Layer | Mechanism | Mandatory evidence |
|---|---|---|
| Unit | Existing Node test runner, pure validators/state/mappers | Command, assertion output, duration |
| DB integration | Actual MySQL test, separate owner connections | Constraint/lock/rollback and grants |
| HTTP contract | Actual independent processes, signed test clients | Method/path, expected and actual status/DTO, denied state |
| E2E | Public gateway + real owners | Correlation IDs, receipts, owner state |
| Fault | Isolated deterministic boundary faults | Fault position, before/after rows, recovered operation IDs |
| Provider | Approved actual Sandbox checkout/status/notification | Sanitized provider references, verified timestamps, closure proof |
| Security | Negative tests in authorized local/test scope | Denials, no data disclosure or mutations |
| Performance | Reproducible bounded Node HTTP runner | Config, raw timing summary, p50/p95/p99, error rate |
| Manual | Postman with synthetic users | Collection/environment template, instructions, evidence |

Use existing test tooling first. A proposed root command layout: `npm test`, `npm run test:contract`, `npm run test:e2e`, `npm run test:security`, `npm run test:recovery`, `npm run test:perf`, `npm run test:sandbox`. Implement missing scripts only after checking existing names. Keep real Sandbox opt-in, separate from default offline suite. Use explicit test mode and guard on database/endpoint origins; never accept production provider URL. Set finite per-test and suite timeouts; capture teardown failure. A timeout is not evidence of rollback. Use isolated fixture namespaces, no uncontrolled sleeps for state changes; bounded condition polling and explicit expected eventual state. No raw private keys in fixture files committed to Git; generate ephemeral test keys.

### 6.3 Route coverage contract

Source is PRD-05 including INT-33 §14.4. Extract actual registry and compare canonical IDs, method, path, owner port and caller/role; normalize parameter names only for duplicate detection, preserve published parameter names. Public calls via `/api/v1` at Gateway; internal calls via `/internal/v1` at owner using real signed identities. Do not expose internal routes through Gateway. Health checks counted separately. Each route requires contract assertion for success (or specified valid empty/accepted result), malformed input where relevant, access denial, and state effects for mutation. Test route collisions (`GET /bookings`, `POST /bookings`, detail/status/payment/tickets), unknown methods/path and encoded paths. For provider webhook use signature fixture negative tests and independent real notification evidence. Coverage cannot be inferred from file counts or 404 responses alone.

| Owner | Port | PUB IDs | INT IDs | Public count | Internal count |
|---|---:|---|---|---:|---:|
| Auth | 3001 | 01–02 | — | 2 | 0 |
| User | 3002 | 03–07 | 01–03 | 5 | 3 |
| Transport | 3003 | 08–25 | 04–14 | 18 | 11 |
| Booking | 3004 | 29–31 | 15–20 | 3 | 6 |
| Payment | 3005 | 32–38 | 21–25, 33 | 7 | 6 |
| Ticket | 3006 | 39–40 | 26–32 | 2 | 7 |
| Validation | 3007 | 41–42 | — | 2 | 0 |
| Aggregation | 3008 | 26–28, 43–47 | — | 8 | 0 |
| Total | — | PUB-01–47 | INT-01–33 | 47 | 33 |

### 6.4 Mandatory end-to-end gates (RD-09)

| ID | Execution | Assertions and proof |
|---|---|---|
| E2E-01 | Admin setup → guest search → customer booking → real Sandbox → ticket → operator check-in → dashboard | Exact seat owner SOLD, verified payment amount/order/time, booking CONFIRMED, exact N issued, one USED, correct detail/manifest/metrics |
| E2E-02 | Two independent customers concurrently hold same seat; overlap multi-seat requests | One winner, all-or-nothing, no orphan hold, no duplicate seat ownership |
| E2E-03 | Replay booking, checkout, issue and check-in with same IDs; changed payload | Stable receipt/ID, one effect; conflict for incompatible request |
| E2E-04 | Expiry vs checkout init and late/unknown payment | CLOSED fence, no new checkout, release only with durable safe evidence; exception visible, no theft |
| E2E-05 | Forged, duplicate, out-of-order webhook | No false success; durable dedupe, verified facts monotonic, no double ticket |
| E2E-06 | Lost response after commit; worker/process restart | Same operation/event ID, durable job and receipt, recovery without duplicated effect |
| E2E-07 | Invalid JWT, role/ownership/assignment, internal scope, DB grants | Denied and no unauthorized state or leakage |
| E2E-08 | Upstream failure on detail/search/dashboard/manifest | Critical errors, partial optional data, null not zero; no unauthorized fan-out |
| E2E-09 | Migration replay, seed and backup/restore rehearsal | Checksums, schema counts, grants, cross-owner integrity and recovery plan |
| E2E-10 | UTC/WIB and IDR exactness | Half-open range, deadline boundaries, accurate unit × quantity and provider amount |

### 6.5 E2E-01 execution walkthrough

Use one approved method and actual merchant Sandbox. Reserve a future trip whose approved check-in window is reached naturally during the test (or separate real paid fixture with actual eligible departure). Do not change the departure of a published sold trip, bypass time guards, or substitute fake provider timestamps. Record a synthetic run_id and correlation IDs for each hop; store mapping to booking/payment/ticket IDs in restricted test evidence.

```mermaid
sequenceDiagram
    actor A as Admin
    actor C as Customer
    actor O as Operator
    participant G as Gateway
    participant R as Transport
    participant B as Booking
    participant P as Payment
    participant M as Midtrans Sandbox
    participant T as Ticket
    participant V as Validation
    participant X as Aggregation
    A->>G: Create and publish trip; assign operator
    G->>R: Admin routes
    C->>G: Search and seat map
    G->>X: Search
    X->>R: Read projection
    C->>G: Create booking
    G->>B: POST booking
    B->>R: Hold seats
    C->>G: Initialize payment
    G->>P: Checkout
    P->>B: Verify eligibility
    P->>M: Create Snap order
    M-->>C: Hosted payment simulation
    M->>G: Real notification
    G->>P: Verify notification
    P->>M: Authoritative status
    P->>B: Verified fact
    B->>R: Finalize seats
    B->>T: Issue exact ticket batch
    T->>B: Verify eligibility
    O->>G: Validate and check-in
    G->>V: Assigned operator action
    V->>T: Atomic check-in
    A->>G: Dashboard
    G->>X: Compose metrics
```

1. Login seeded admin; create/update permitted master fixtures, set layout, create draft and publish; verify seat inventory and operator assignment. Register unique customer and login via actual Auth/User. Guest search verifies published trip only; choose two AVAILABLE seats, enter two synthetic passengers.
2. POST booking with fresh idempotency key; assert status and immutable price snapshot from Transport; read HELD owners and receipt through test owner evidence. Repeat with same key; same booking. Do not send client-controlled price as authority.
3. POST payment; use actual hosted checkout privately; provider order/amount/deadline bound to booking. Complete payment with official Sandbox instructions. Browser success or redirect is not payment proof. Use approved callback ingress and verify signature plus provider status; if delayed, approved status query path may recover fact but does not replace independent authentic webhook verification.
4. Wait for durable payment delivery, exact SOLD receipt, booking CONFIRMED, and issuance ISSUED. Assert one payment attempt, one ticket per item; QR unique and owner-only. No ticket created for pending or exception booking.
5. Read history/detail as customer; unauthorized second customer denied; validate QR with assigned operator without mutation, then check-in before departure. Repeat same operation key returns receipt; another key cannot consume twice. Manifest includes issued/used records only. Admin dashboard metrics match owner cohorts, not arbitrary net revenue.
6. Capture sanitized evidence of each stage and actual source data. If live check-in timing/provider capabilities cannot be satisfied, mark that portion NOT RUN and RD-09 BLOCKED; do not manufacture PASS. E2E using controlled fixture remains separately labeled.

### 6.6 Concurrency and fault injection protocol

Use independent HTTP requests and independent DB connections, synchronized start barrier; verify overlap with timing/lock evidence. Proposed baseline 10 repetitions per critical race in isolated fixtures; confirm before running. At least two concurrent contenders; reset only run-owned test fixtures after evidence is captured. Race winners are nondeterministic, invariant is deterministic. Avoid deadlocks by existing canonical lock order; bounded retry only where idempotent. No network calls within local SQL transactions. For crash tests terminate only the runner-owned test process after observed commit or controlled hook; start with same persistent test DB; check stale lease and worker fencing. Test hooks must be impossible to activate in non-test runtime, not publicly routed; use injected HTTP clients/fault proxy test-only if needed, no added business service.

| Fault point | Expected durable result |
|---|---|
| Hold commit before HTTP response | Same operation ID returns receipt; no new hold/deadline |
| Booking CREATING persisted then crash | Resume same reservation request or definitive rejection |
| Checkout dispatch before response loss | UNKNOWN; same provider order; no new attempt |
| Fence close vs in-flight checkout | Closure blocks new dispatch; unresolved stays HELD |
| Provider verified fact commit before delivery | Job reclaims delivery; one inbox effect |
| Inbox commit then ACK loss | Same event ID returns durable ACK, no second finalization |
| Finalize commit then timeout | Query same receipt; CONFIRMED only with exact SOLD proof |
| Issue batch commit then response loss | Same operation ID returns exact batch |
| Check-in commit then response loss | Same key replays receipt; other key conflicts |
| Worker lease expires while old worker returns | Stale lease cannot overwrite new state |
| Owner unavailable during aggregation | Explicit errors or permitted partial metadata |
| DB unavailable/restart | No false success, bounded recovery, no lost committed work |

### 6.7 Midtrans sandbox verification and closure evidence

Follow PRD-05 §14, PRD-06 security and Phase 06 approved merchant configuration. Verify allowed method, exact order ID, amount/currency, provider status, trusted paid_at, notification signature configuration and authoritative status. Preserve Server Key and Signature Secret Key separation per existing design; verify merchant configuration at execution rather than relying on guessed fallback. Restrict ingress to Gateway webhook path and approved HTTPS endpoint, no exposure of internal ports. No arbitrary external tunnel or deployment without explicit approval. Webhook body/headers validated according to actual contract; repeated/older observation cannot regress success. Provider `404` or checkout page expiry alone is not safe release proof. Test actual nonpayable closure of supported method, not only mock. Keep HELD when unresolved; paid exception recorded by owner, no refund or manual settlement. Never put credentials in Postman export, shell arguments, URLs/logs or report. Record provider environment, method, sanitized order reference, observations and timestamps, webhook delivery/ACK and closure evidence. Distinguish `REAL_SANDBOX`, `LOCAL_INTEGRATION`, `FAULT_FIXTURE` and `MANUAL_DEMO` in ledger.

### 6.8 Database audit, backup and isolated restore

Verify 5 owner schemas and 32 expected tables (4/11/7/6/4) per environment including migration ledgers, indexes, constraints, grants, engine and schema checksums. Runtime identities must fail cross-owner access and DDL; test accounts must not access development. Audit no SQL client/DB credentials for Auth, Validation, Aggregation and Gateway. Use approved per-owner read-only audit identities for assertions; avoid introducing a runtime cross-schema service. Verify all-or-nothing, exact amounts, state transitions, operation receipts and orphan counts. Never print credential values or raw QR.

Restore rehearsal: establish approved isolated target names with explicit allowlist, distinct grants and instance check; take a quiesced synthetic test backup with workers paused and no pending real payment activity, record manifest/checksums/versions/time. If using independent backups while transactions active, label non-atomic cross-service snapshot and do not claim consistent recovery. Use supported MySQL tooling and secure credential mechanism; encrypt/restrict backup, exclude secrets from evidence. Restore only to empty dedicated restore schemas; never overwrite dev/test originals. Compare schema, row counts, fixture IDs, receipts, owner references, constraints, verified amounts and key availability for encrypted checkout. Use isolated test service config with provider dispatch disabled; no replay external payment from restored jobs. Validate restore integrity and describe reconciliation before resuming workers. Cleanup only named run-owned restore schemas after explicit authorization; document retention/deletion policy and rollback. If restore cannot be safely rehearsed, gate remains blocked.

### 6.9 Performance measurement

NFR-06 proposal: p95 ≤ 1 s for search/detail internal, 20 concurrent requests, 100 seeded schedules, excluding Midtrans latency. Confirm exact boundary (owner internal search/detail and gateway read separately) and target before claiming pass. Proposed test protocol: seed deterministic 100 published/draft schedules with representative routes, seat counts and bookings; warm up 30 s, measure at least 60 s and 200 completed samples per endpoint, 20 concurrent clients, 3 runs, finite timeout and no external provider load. These numbers are proposals, adjust only with approval and record actual configuration. Keep authorization and real DB enabled, use read-only load, isolate background activity or report it. Report p50/p95/p99 (nearest-rank or declared method), throughput, total attempts, successful requests, expected/actual error categories, timeouts, CPU/RAM if measurable, query plans and version/config. Do not omit failed requests from error denominator; label latency distribution successful-only if used, report timeout counts separately. Do not infer production SLA. Investigate query index/fan-out; no weakening guards or silently changing sample size. Record reproducible script, fixture seed, machine and test boundary. No load test on Midtrans or external systems.

### 6.10 Postman Collection and demo environment

Create Collection v2.1 compatible with installed Postman and environment template (verify actual export format). Use `base_url` default `http://127.0.0.1:3000/api/v1`, `admin_access_token`, `customer_access_token`, `operator_access_token`, `other_customer_access_token`, `schedule_id`, `booking_id`, `seat_ids`, `payment_id`, `ticket_id`, `operation_id` and `idempotency_key` as runtime placeholders; credential/token/QR/checkout values blank in exports. Use locally entered passwords and runtime variables; avoid logging or persisting actual tokens in shared files. Use unique IDs for new intent, stable keys for replay. Clear sensitive variables after demo; inspect export JSON before saving. Tests assert status, response envelope, key fields and invariants; no automatic public internal auth override. Provider payment step manual and explicit; no fake webhook in normal collection. Separate local negative scenarios and internal signed test runner from publicly shareable collection. Use documented route parameters and no fabricated endpoint.

| Folder | Demo content |
|---|---|
| 00 Health | Liveness/readiness and version/setup notes |
| 01 Account | Customer register/login, admin/operator login, profile |
| 02 Admin Transport | Fleet/layout, route, schedule publish, operator assignment |
| 03 Search | Guest search, trip detail, seat map |
| 04 Booking | Create, status, replay, controlled conflict/cancel |
| 05 Payment | Init, status, manual Sandbox payment, admin read cases |
| 06 Ticket | Owner list/detail; operator validate/check-in |
| 07 Aggregation | History/detail, admin bookings/dashboard, manifest |
| 08 Negative | Missing JWT, wrong role/owner, unknown route; safe test fixture only |

Collection covers 47 public routes as applicable through safe setup/negative fixtures, webhook request is documented for local authorized fixture separately (never imitate real provider success). Internal API tests automated with scoped test identities. Include manual demo guide and explicit prerequisites, expected states and cleanup. No production endpoint or live credential. Postman alone cannot prove race, row locks or restart safety.

### 6.11 Traceability and evidence format

Maintain a machine-readable ledger (JSON or CSV) plus human-readable summary. One record per source ID and test case mapping; store `source_ids`, `test_id`, `layer`, `mode`, `command`, `expected`, `actual`, `status`, `evidence_path`, `run_id`, `started_at`, `duration_ms`, `commit_ref`, `blocker`, `decision_ref`. For each source ID report coverage by executed assertions and status; if test supports multiple IDs list all with explicit assertion mapping. Status PASS/FAIL/NOT RUN only for test evidence; BLOCKED for phase, not substitute for FAIL. An assertion failure is FAIL, a skipped test NOT RUN with reason. Rerun keeps previous failed run evidence; current status based on latest comparable run, no hiding history. No counting generated routes or fixtures as test results. Report mode, actual runtime, provider availability, coverage numerator/denominator, critical failures and accepted noncritical deviations separately. Store sanitized summaries only in repository; raw local evidence protected and excluded via gitignore.

## 7. Directory and file structure

Adapt to actual project layout; reuse existing runner, test helpers, fixtures and owner test files. Proposed additions:

```text
travel-booking-microservices/
├── tests/
│   ├── helpers/             # process lifecycle, fixture namespace, signed client
│   ├── contract/            # canonical route coverage and response assertions
│   ├── e2e/                 # E2E-01–10, actual owner services
│   ├── concurrency/         # parallel seat/checkout/check-in races
│   ├── recovery/            # fault and restart scenarios
│   ├── security/            # boundary and isolation tests
│   ├── performance/         # reproducible bounded read-only load
│   └── sandbox/             # explicitly opt-in real provider tests
├── scripts/
│   └── testing/             # preflight, runner and evidence sanitization
├── postman/
│   ├── travel-booking.postman_collection.json
│   ├── local.postman_environment.example.json
│   └── README.md
└── docs/
    ├── progress/            # actual evidence and decisions
    └── testing/             # proposed sanitized traceability summary / ledger
```

Keep generated raw artifacts in ignored local directory such as `artifacts/test-runs/<run_id>/`. Confirm artifact naming before adding files; do not create empty abstractions, duplicate phase tests or expand the original 24 PRD file count by treating test outputs as PRDs.

## 8. Ordered implementation tasks

| ID | Task | Completion evidence |
|---|---|---|
| INTG-01 | Audit Phase 00–08 and approved decisions | Actual baseline and blockers |
| INTG-02 | Validate test isolation, start nine processes, health | Process/port/schema inventory |
| INTG-03 | Build/reuse test harness and traceability ledger | Reproducible commands, fixture guard |
| INTG-04 | Execute all public/internal contracts | 47+33 registry and HTTP assertion coverage |
| INTG-05 | Run business E2E and real Sandbox flow | E2E-01 and provider evidence |
| INTG-06 | Execute race, idempotency and failure/recovery suites | E2E-02–06, receipts and owner state |
| INTG-07 | Execute security, privacy, aggregation failure | E2E-07/08, denials and logs |
| INTG-08 | Migration/seed/backup/restore and time-money tests | E2E-09/10, isolated proof |
| INTG-09 | Measure performance, investigate approved defects | Actual metrics and config |
| INTG-10 | Prepare Postman and academic demo | Sanitized exports and demo walkthrough |
| INTG-11 | Regression, evidence audit and checkpoint | Ledger, report, decision/progress updates |

## 9. Business rules and transaction boundaries

- Never treat `payment SUCCESS` as `booking CONFIRMED` without matching SOLD receipt; ticket issuance requires confirmed evidence; exact one ticket per item. Only owner service writes its own DB.
- Time expiry alone does not release seats. Payment fence and definitive nonpayable evidence or approved controlled exception are required. UNKNOWN remains held; do not change records via SQL to force release.
- Multi-seat hold is atomic. Duplicate idempotency key with incompatible semantic payload is conflict, not new intent. No new operation ID on timeout.
- Validate is read-only; check-in uses atomic owner transaction. Reject unassigned/disabled operator and outside window; exact same operation replays stable receipt; different operation cannot consume twice.
- Schedule cancellation fail closed if unresolved payment/booking obligations; test approved guard, record open design if cannot prove. No direct manual success, automatic refund or new route request by customer.
- Aggregation history snapshot preserved; payment/ticket critical in detail, live trip optional; dashboard missing metrics null, not zero. No cross-db SQL, no read-side mutation.
- Local transaction boundaries remain in owner. Test inspection is not authorization to mutate domain state; use dedicated synthetic fixture preparation only for tests whose mode is identified.

## 10. Security requirements

Use PRD-06 and previous phase security suites. Verify RS256 algorithm/issuer/audience/expiry and role claims, current account status, resource ownership, caller identity/audience/scope, actor binding, replay semantics, assignment and key ACL. Test spoofed headers, route bypass/encoded paths, malformed JSON, body limits, rate limits, SSRF fixed origins, upstream timeout, SQL parameterization and database grants using authorized test systems only. No production security scanning or credential guessing. Audit logs/export/Git diff and tracked files for tokens, passwords/hash, provider keys, checkout URL, QR and PII; redact without destroying required evidence. If secret discovered, stop dissemination, report location without value and request approved remediation/rotation. Check dependency audit with actual lockfile/tooling; report unavailable audit as NOT RUN, do not update dependencies automatically or claim zero vulnerabilities. Confirm test-only hooks, keys and mock endpoints cannot start in development/production. TLS for public webhook, sandbox only. Restore artifacts are sensitive, protect with restricted permissions and retention policy. Critical security failure blocks gate even if happy path succeeds.

## 11. Testing scenarios and evidence expectations

The following cross-service integration scenarios supplement the canonical source tests. They are specifications only. All expected results reference approved contracts; verify exact HTTP code against PRD-05. Use real owner integration except explicitly marked fixture or provider scenarios.

| Test ID | Scenario | Expected result / mode |
|---|---|---|
| INTG-T01 | Startup all services | Nine independent processes, ready with real dependencies |
| INTG-T02 | Health with DB unavailable | Liveness distinct from readiness; 503 readiness |
| INTG-T03 | Wrong test schema or production origin | Harness refuses before writes |
| INTG-T04 | Migration repeat and seed replay | No duplicate rows; stable checksums |
| INTG-T05 | Owner grants negative | No cross-schema or runtime DDL |
| INTG-T06 | Public registry full | 47 exact method/path/owner matches |
| INTG-T07 | Internal registry full | 33 exact owner paths including INT-33 |
| INTG-T08 | Internal route through Gateway | Denied, no upstream mutation |
| INTG-T09 | Public prefix collisions | Correct owner for booking/detail/payment/ticket |
| INTG-T10 | Unknown method and malformed input | Contract 400/404/405/413/415/422 as applicable |
| INTG-T11 | Register/login active synthetic user | Actual User persistence and Auth token |
| INTG-T12 | Duplicate registration | Single account; replay/conflict per contract |
| INTG-T13 | Operator provisioning/disable | Only admin; disabled account rejected |
| INTG-T14 | Fleet and seat layout | Capacity matches labels, no duplicate |
| INTG-T15 | Route and schedule admin | Published snapshot complete, no user route requests |
| INTG-T16 | Overlapping fleet schedules | At most one overlapping publication |
| INTG-T17 | Cancellation ambiguous obligation | Fail closed, no unsafe mutation |
| INTG-T18 | Guest trip search and detail | Only eligible published trips, correct date |
| INTG-T19 | Seat projection | HELD/SOLD both UNAVAILABLE, no owner leakage |
| INTG-T20 | Create multi-seat booking | One trip, exact passengers and amount |
| INTG-T21 | Client price manipulation | Owner price authoritative |
| INTG-T22 | Concurrent same seat | One winner, no duplicate ownership |
| INTG-T23 | Concurrent overlapping multi-seat hold | All-or-nothing; no partial hold |
| INTG-T24 | Booking replay with same key | Stable booking ID and hold deadline |
| INTG-T25 | Booking replay changed body | 409, no mutation |
| INTG-T26 | Lost hold receipt | Recover same operation, no second hold |
| INTG-T27 | Restart after CREATING | Resume durable work |
| INTG-T28 | Actual sandbox checkout | One real provider order, correct amount, encrypted checkout |
| INTG-T29 | Concurrent checkout | One attempt/order, stable result |
| INTG-T30 | Checkout timeout after dispatch | UNKNOWN, no unsafe retry/new order |
| INTG-T31 | Forged webhook | 401 or contract denial, no payment mutation |
| INTG-T32 | Real authenticated webhook | Verified signature, status query and durable ACK |
| INTG-T33 | Duplicate webhook | One event effect, no double booking confirmation |
| INTG-T34 | Out-of-order provider fact | No regression of verified success |
| INTG-T35 | Mismatched order or amount | No confirmation; case/evidence per contract |
| INTG-T36 | Actual successful Sandbox payment | Trusted fact, exact amount and paid_at |
| INTG-T37 | Payment delivery timeout after commit | Same event retried, durable inbox dedupe |
| INTG-T38 | Finalize receipt lost | Same operation replay, exact SOLD proof |
| INTG-T39 | Expiry before checkout | Fence CLOSED, safe release only with proof |
| INTG-T40 | Expiry vs in-flight checkout | No new dispatch; ambiguity remains HELD |
| INTG-T41 | Provider status 404 with possible active Snap | No safe release inferred |
| INTG-T42 | Actual method closure | Definitive nonpayable provider evidence before release |
| INTG-T43 | Late verified payment | Correct exception or fulfillment per approved guard, no theft |
| INTG-T44 | Ticket issuance for pending booking | Denied, no ticket |
| INTG-T45 | Ticket batch after confirmed booking | Exactly one ticket per item |
| INTG-T46 | Issue batch rollback on one failure | No partial ticket batch |
| INTG-T47 | Issue commit then timeout/restart | Stable receipt and ticket IDs |
| INTG-T48 | Owner vs foreign customer ticket | Owner allowed; foreign 404 |
| INTG-T49 | Operator validate | Assigned, read-only, no USED mutation |
| INTG-T50 | Wrong operator/disabled/outside window | Denied, no check-in |
| INTG-T51 | Parallel check-in same ticket | One consumption; other key conflict |
| INTG-T52 | Check-in receipt replay | Same operation returns prior receipt |
| INTG-T53 | Manifest scope | Assigned trip issued/used tickets only |
| INTG-T54 | Customer booking history/detail | Authorized snapshot and matching owner data |
| INTG-T55 | Critical payment/ticket detail outage | Explicit 503/504, no false empty |
| INTG-T56 | Optional live trip outage | Partial detail and source metadata |
| INTG-T57 | Dashboard valid zero vs unavailable | Zero only from valid owner; missing null |
| INTG-T58 | All dashboard sources unavailable | Explicit error, not all-null success |
| INTG-T59 | Worker stale lease recovery | No stale commit, same durable operation |
| INTG-T60 | Service restart with pending jobs | Reclaims work, no lost durable events |
| INTG-T61 | JWT invalid/expired/wrong audience | 401, no protected data |
| INTG-T62 | Wrong role/ownership/assignment | 403/404 per contract, no data leak |
| INTG-T63 | Forged service JWT/actor scope | Denied, no mutation |
| INTG-T64 | SQL injection/header spoof/SSRF attempt | Safe denial, fixed origin and unchanged state |
| INTG-T65 | Rate limit and log redaction | 429 as configured; no secret leakage |
| INTG-T66 | UTC/WIB boundary and IDR total | Correct half-open ranges, integer exactness |
| INTG-T67 | Backup/restore isolated rehearsal | Schema/receipt integrity, no provider dispatch |
| INTG-T68 | Performance approved baseline | Actual p50/p95/p99, throughput, errors/config |
| INTG-T69 | Postman export and runbook | No secrets; reproducible demo steps |
| INTG-T70 | Regression and source traceability | All required IDs mapped to actual evidence or explicit NOT RUN |

### 11.1 Canonical source inventory

Derived from actual preceding PRD tables; ranges are obligations, not executed results. Create exact ID rows in ledger at execution. Count distinct IDs per source family, not duplicated coverage. Include INT-33 separately because it is defined in PRD-05 §14.4 outside the primary internal tables.

| Source | Unique IDs | Exact identifiers |
|---|---:|---|
| 01-product-requirements.md | 64 | FR-AUTH-01, FR-AUTH-02, FR-AUTH-03, FR-AUTH-04, FR-AUTH-05, FR-AUTH-06, FR-AUTH-07, FR-TRN-01, FR-TRN-02, FR-TRN-03, FR-TRN-04, FR-TRN-05, FR-TRN-06, FR-TRN-07, FR-TRN-08, FR-TRN-09, FR-TRN-10, FR-TRN-11, FR-SRC-01, FR-SRC-02, FR-SRC-03, FR-SRC-04, FR-BKG-01, FR-BKG-02, FR-BKG-03, FR-BKG-04, FR-BKG-05, FR-BKG-06, FR-BKG-07, FR-BKG-08, FR-BKG-09, FR-BKG-10, FR-PAY-01, FR-PAY-02, FR-PAY-03, FR-PAY-04, FR-PAY-05, FR-PAY-06, FR-PAY-07, FR-PAY-08, FR-PAY-09, FR-PAY-10, FR-TKT-01, FR-TKT-02, FR-TKT-03, FR-TKT-04, FR-TKT-05, FR-CHK-01, FR-CHK-02, FR-CHK-03, FR-CHK-04, FR-CHK-05, FR-CHK-06, FR-AGG-01, FR-AGG-02, FR-AGG-03, FR-AGG-04, FR-AGG-05, FR-INF-01, FR-INF-02, FR-INF-03, FR-INF-04, FR-INF-05, FR-INF-06 |
| 01-product-requirements.md | 12 | NFR-01, NFR-02, NFR-03, NFR-04, NFR-05, NFR-06, NFR-07, NFR-08, NFR-09, NFR-10, NFR-11, NFR-12 |
| 03-system-architecture.md | 26 | ARCH-T01, ARCH-T02, ARCH-T03, ARCH-T04, ARCH-T05, ARCH-T06, ARCH-T07, ARCH-T08, ARCH-T09, ARCH-T10, ARCH-T11, ARCH-T12, ARCH-T13, ARCH-T14, ARCH-T15, ARCH-T16, ARCH-T17, ARCH-T18, ARCH-T19, ARCH-T20, ARCH-T21, ARCH-T22, ARCH-T23, ARCH-T24, ARCH-T25, ARCH-T26 |
| 04-database-architecture.md | 38 | DB-T01, DB-T02, DB-T03, DB-T04, DB-T05, DB-T06, DB-T07, DB-T08, DB-T09, DB-T10, DB-T11, DB-T12, DB-T13, DB-T14, DB-T15, DB-T16, DB-T17, DB-T18, DB-T19, DB-T20, DB-T21, DB-T22, DB-T23, DB-T24, DB-T25, DB-T26, DB-T27, DB-T28, DB-T29, DB-T30, DB-T31, DB-T32, DB-T33, DB-T34, DB-T35, DB-T36, DB-T37, DB-T38 |
| 05-api-contract.md | 38 | API-TEST-01, API-TEST-02, API-TEST-03, API-TEST-04, API-TEST-05, API-TEST-06, API-TEST-07, API-TEST-08, API-TEST-09, API-TEST-10, API-TEST-11, API-TEST-12, API-TEST-13, API-TEST-14, API-TEST-15, API-TEST-16, API-TEST-17, API-TEST-18, API-TEST-19, API-TEST-20, API-TEST-21, API-TEST-22, API-TEST-23, API-TEST-24, API-TEST-25, API-TEST-26, API-TEST-27, API-TEST-28, API-TEST-29, API-TEST-30, API-TEST-31, API-TEST-32, API-TEST-33, API-TEST-34, API-TEST-35, API-TEST-36, API-TEST-37, API-TEST-38 |
| 06-security-architecture.md | 50 | SEC-T01, SEC-T02, SEC-T03, SEC-T04, SEC-T05, SEC-T06, SEC-T07, SEC-T08, SEC-T09, SEC-T10, SEC-T11, SEC-T12, SEC-T13, SEC-T14, SEC-T15, SEC-T16, SEC-T17, SEC-T18, SEC-T19, SEC-T20, SEC-T21, SEC-T22, SEC-T23, SEC-T24, SEC-T25, SEC-T26, SEC-T27, SEC-T28, SEC-T29, SEC-T30, SEC-T31, SEC-T32, SEC-T33, SEC-T34, SEC-T35, SEC-T36, SEC-T37, SEC-T38, SEC-T39, SEC-T40, SEC-T41, SEC-T42, SEC-T43, SEC-T44, SEC-T45, SEC-T46, SEC-T47, SEC-T48, SEC-T49, SEC-T50 |
| 07-business-process-flow.md | 20 | BP-01, BP-02, BP-03, BP-04, BP-05, BP-06, BP-07, BP-08, BP-09, BP-10, BP-11, BP-12, BP-13, BP-14, BP-15, BP-16, BP-17, BP-18, BP-19, BP-20 |
| 05-api-contract.md (route registry) | 80 | PUB-01–47; INT-01–33 |
| 08-development-roadmap.md | 10 | E2E-01–10 |

Prior phase regression inventory (exact identifiers remain in each phase source; preserve gaps if any):

| Phase file | Test IDs found | First | Last |
|---|---:|---|---|
| 00-project-initialization.md | 23 | INIT-T01 | INIT-T23 |
| 01-database-foundation.md | 35 | FDB-T01 | FDB-T35 |
| 02-api-gateway-foundation.md | 42 | GW-T01 | GW-T42 |
| 03-auth-and-user-service.md | 49 | AU-T01 | AU-T49 |
| 04-transport-service.md | 62 | TR-T01 | TR-T62 |
| 05-booking-service.md | 62 | BK-T01 | BK-T62 |
| 06-payment-service.md | 68 | P06-T01 | P06-T68 |
| 07-ticket-service.md | 62 | TK-T01 | TK-T62 |
| 08-aggregation-service.md | 58 | AGG-T01 | AGG-T58 |

### 11.2 Evidence and academic mapping

| Assignment | Evidence required |
|---|---|
| System plan | PRD-00/01 and working admin/customer flow |
| Stateless + security | Auth and Validation without DB; token/check-in authorization tests |
| Persistence + security | Five owner databases and isolation/atomic transaction evidence |
| Aggregation + security | Multi-source detail/dashboard, scoped access and partial response |
| All process diagrams | BP-01–20 linked to actual trace and test IDs; Phase 10 renders/reconciles diagrams |
| Public web service | Actual Midtrans Sandbox payment and authentic notification, verified status |

## 12. Acceptance criteria

| ID | Criterion | Evidence |
|---|---|---|
| INTG-AC01 | Nine processes, five schemas and test isolation verified | Health/registry/grants/schema evidence |
| INTG-AC02 | 47 public and 33 internal routes contract-tested; no unauthorized route | Route ledger, positive/negative assertions |
| INTG-AC03 | Real Sandbox E2E and independent authentic webhook/closure proven | E2E-01/04/05, provider evidence |
| INTG-AC04 | Race, replay and recovery invariants pass | E2E-02/03/06, owner receipts and state |
| INTG-AC05 | Security and partial response behavior pass | E2E-07/08, no unauthorized state/leak |
| INTG-AC06 | Migration, seed, isolated restore and time/money verified | E2E-09/10, restore manifest |
| INTG-AC07 | Reproducible performance measured; approved target assessed | NFR-06 test report, p50/p95/p99/errors |
| INTG-AC08 | Postman collection and demo guide usable, no secrets | Sanitized export and actual smoke evidence |
| INTG-AC09 | All required source IDs traced, regressions and blockers reported | Ledger, commands, results, decision/progress log |
| INTG-AC10 | No critical defect, unapproved change or fabricated result | Diff/audit, approved noncritical deviations only |

## 13. Definition of Done and rollback

RD-09 requires all mandatory E2E gates, security/recovery tests and actual Sandbox proof. If any mandatory evidence missing, mark BLOCKED/IN_PROGRESS and report; no waiver of critical invarian. Noncritical deviations require explicit user approval with retest plan. Record actual tests PASS/FAIL/NOT RUN and reasons, version/config and evidence locations. Run relevant regression after each approved defect fix; avoid unrelated refactor. Verify README commands, Postman and ledger consistent with actual code. Stop only runner-owned processes; clean up only run-owned fixtures according to approved retention; do not delete real provider evidence or reset development. Revert only authorized phase changes, preserve previous work and diagnostic history. No commit/push/deploy without permission. Documentation changes cannot substitute for actual validation.

## 14. Approval checkpoint and handoff

Deliver report per AGENTS §11: scope, files changed/reused, environment and actual port/schema counts, route coverage, test execution summary by mode, E2E gate evidence, security findings, concurrency/recovery evidence, provider proof, performance results, restore rehearsal, Postman paths, outstanding decisions and blockers. Update `docs/progress/development-progress.md` and `decision-log.md` with actual status; if absent create only according to roadmap and do not infer prior approvals. Stop and request explicit review; never mark APPROVED yourself or execute Phase 10 automatically.

Phase 10 consumes actual integrated code, evidence ledger and sanitized collection, audits clean code, architecture, security, dependencies, documentation and Mermaid rendering for academic handoff. Open decisions: RD-D09 cancellation proof, RD-D10 merchant method/expiry and ingress, RD-D12 performance target and backup retention, RD-D13 runtime registry; confirm any remaining proposals from prior phases. No new service/database is required. **This file is a specification only; no code, HTTP calls, database migration, restore, sandbox transaction, load test or Mermaid rendering has been executed during authoring.**
