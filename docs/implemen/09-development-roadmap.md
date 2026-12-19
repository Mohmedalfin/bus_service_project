# PRD-08 — Development Roadmap

**Project:** Travel & Bus Booking Microservices  
**Version:** 1.0 (proposed)  
**Status:** READY_FOR_REVIEW — design only  
**Target:** AI Agent and development team (3–4 members)  
**Scope:** Backend-only, Express.js, MySQL, REST API, Midtrans Sandbox  
**Prerequisites:** [AGENTS.md](../../AGENTS.md), [README.md](../../README.md), PRD-00–07.

## 1. Objective and delivery principles

Dokumen ini menentukan urutan kerja dari repository kosong atau existing sampai backend dapat didemonstrasikan. Roadmap mengikat deliverable, dependency, acceptance criteria, pengujian, serta approval gate untuk setiap fase. Dokumen ini bukan izin menjalankan kode, mengubah database, membuat akun provider, atau memulai fase berikutnya secara otomatis.

Target akhir: pelanggan mencari perjalanan terjadwal, memilih kursi, melakukan pemesanan dan pembayaran sandbox, mendapatkan e-ticket, dan melakukan check-in melalui operator yang ditugaskan. Admin mengelola armada/rute/jadwal dan memonitor transaksi. Sistem memperlihatkan Stateless, Persistence dan Aggregation Service beserta keamanan dan komunikasi tiap proses sesuai tugas akademik.

- Pertahankan single operator; rute, jadwal dan tarif dikelola admin, bukan permintaan perjalanan pelanggan.
- Gunakan satu monorepo, sembilan proses Express (8 microservices + gateway), lima database logis pada MySQL, satu public web service Midtrans Sandbox.
- Gunakan `mysql2/promise`, raw SQL berparameter, REST/JSON, JWT/RBAC, Argon2id; tidak menambahkan ORM, Redis, broker, Kubernetes atau frontend tanpa persetujuan.
- Rancang berdasarkan business invariant, bukan berdasarkan jumlah tabel/endpoint. Jangan membuat microservice tambahan untuk setiap fitur.
- Implementasi bertahap; pekerjaan yang sudah tersedia dan memenuhi kontrak dipertahankan. Jangan membuat ulang fondasi yang lulus audit.
- Prioritaskan correctness, keamanan dan keterlacakan dibanding jumlah fitur. Tidak ada klaim production-ready atau SLA produksi.

### 1.1 Source of truth

| Dokumen | Tanggung jawab |
|---|---|
| AGENTS.md | Aturan eksekusi, prioritas sumber, coding standards dan review |
| PRD-00 / 01 | Tujuan, scope, FR/NFR dan acceptance criteria |
| PRD-02 | Aturan bisnis, status, invariants dan keputusan operasional |
| PRD-03 | Topologi, dependency, orchestration dan recovery |
| PRD-04 | Skema 32 tabel, ownership, constraint, migration, lock order |
| PRD-05 | Kontrak 47 public dan 33 internal endpoint, error, payload, status |
| PRD-06 | Threat model, JWT, signed service assertion, authorization dan secrets |
| PRD-07 | BP-01–20, sequence diagram, failure paths dan demo |
| PRD-08 | Urutan delivery, evidence, approval gate; tidak mengubah domain contract |

Keputusan pengguna terbaru yang telah disetujui mengungguli usulan. Ketidaksesuaian antardokumen dicatat dalam decision log; jangan diam-diam memilih, menambah endpoint, tabel, state, atau mengubah aturan. Nomor PUB/INT/BP/FR/DB/ARCH/SEC dalam dokumen ini adalah referensi, bukan definisi ulang.

## 2. Baseline delivery and dependency map

| Process | Port | Owner DB | Delivery phase |
|---|---:|---|---|
| API Gateway | 3000 | — | 02 (routing dilengkapi bertahap) |
| Auth Service | 3001 | — | 03 |
| User Service | 3002 | user_db | 03 |
| Transport Service | 3003 | transport_db | 04 |
| Booking Service | 3004 | booking_db | 05, integrasi 06–07 |
| Payment Service | 3005 | payment_db | 06 |
| Ticket Service | 3006 | ticket_db | 07 |
| Ticket Validation Service | 3007 | — | 07 |
| Aggregation Service | 3008 | — | 08 |
| Midtrans | HTTPS external | — | 06 |

MySQL development pada port 3306 sebagai default, verifikasi konfigurasi aktual. Lima schema bisnis hanya diakses oleh service pemilik; database test dipisahkan. Scaffold dapat disiapkan lebih awal, tetapi tidak boleh ditampilkan sebagai business service selesai.

```mermaid
flowchart TD
    D[PRD-00–08 review and approved decisions] --> P00[00 Initialization]
    P00 --> P01[01 Database foundation]
    P01 --> P02[02 Gateway foundation]
    P02 --> P03[03 Auth and User]
    P03 --> P04[04 Transport]
    P04 --> P05[05 Booking]
    P05 --> P06[06 Payment and Booking confirmation]
    P06 --> P07[07 Ticket and Validation]
    P07 --> P08[08 Aggregation]
    P08 --> P09[09 Integration and testing]
    P09 --> P10[10 Final audit and demo]
```

Semua panah berarti fase sebelumnya APPROVED dan dependensi tersedia. Persiapan desain/testing provider read-only dapat diusulkan lebih awal untuk mengidentifikasi blocker, tetapi pengubahan service di luar fase memerlukan approval. Khusus integrasi dua arah Booking/Payment/Ticket, fase 05 hanya membuktikan booking/hold dan kontrak yang menjadi miliknya; fase 06 melengkapi close/finalize, fase 07 melengkapi issuance. Tidak ada stub public yang mengaku pembayaran/tiket berhasil. Gunakan test doubles hanya di harness test terisolasi, tidak pada runtime default.

## 3. Phase registry

Semua fase implementasi di bawah berstatus `NOT_STARTED` dalam roadmap. Status repository aktual hanya ditentukan melalui audit. Pembuatan file instruksi implementasi adalah aktivitas desain tersendiri; file roadmap tidak menggantikannya.

| Phase | Required implementation document (`docs/implementation/`) | Main deliverable | Dependency |
|---:|---|---|---|
| 00 | 00-project-initialization.md | Repo, runtime, conventions, config, tooling | Design approval |
| 01 | 01-database-foundation.md | MySQL schemas, migration, seeds, grants | 00 |
| 02 | 02-api-gateway-foundation.md | Gateway, routing allowlist, common HTTP/auth foundation | 01 |
| 03 | 03-auth-and-user-service.md | Accounts, JWT, identities, RBAC | 02 |
| 04 | 04-transport-service.md | Master data, schedules, assignment, seat operations | 03 |
| 05 | 05-booking-service.md | Booking creation, hold, status, durable coordination | 04 |
| 06 | 06-payment-service.md | Snap, webhook, fence, reconciliation, confirmation | 05 + sandbox prerequisites |
| 07 | 07-ticket-service.md | Issuance, QR, validation, atomic check-in | 06 |
| 08 | 08-aggregation-service.md | Trips, history, details, manifest, dashboard | 07 |
| 09 | 09-integration-and-testing.md | Full E2E, concurrency, failures, security, performance | 08 |
| 10 | 10-final-audit.md | Audit, documentation, demo and final evidence | 09 |

## 4. Phase specifications

### Phase 00 — Project initialization

**Objective:** establish reproducible development baseline without altering business data.

**Tasks and deliverables:**
- Read AGENTS and all PRDs; audit `git status`, root directory, existing packages, lockfile, runtime, OS, ports, MySQL client availability. Do not assume tools installed. Record existing useful code and deviations.
- Select supported Node LTS, Express, package manager/workspace, module system and dependency versions based on compatibility actually checked; pin versions and commit-ready lockfile without committing/pushing automatically.
- Prepare `apps/` for nine processes, `packages/` for only approved generic utilities, `tests/`, `postman/`, `docs/`; use actual repo conventions if equivalent.
- Define env validation, `.env.example`, ignore patterns, commands for lint/test/start, basic test runner, safe structured logging and shared error conventions; never add real secrets.
- Prepare progress/decision templates if approved in phase scope. Validate configuration examples; identify key provisioning, DB credentials and sandbox prerequisites without asking user to send secrets.

**Gate RD-00:** repeatable install, syntax/lint/smoke checks on actual files, no tracked secret, documented versions and paths; port conflict or unsupported runtime resolved or explicitly BLOCKED. No schema mutation, business endpoints or external payment. NFR-08/09/12, FR-INF-05. Evidence: commands, exit codes, version output, tree diff, secret-scan result.

### Phase 01 — Database foundation

**Objective:** implement physical schema from PRD-04 for five database owners, not invent new business models.

- Inspect MySQL version, server/session timezone, collation, InnoDB, transaction isolation, CHECK/FK enforcement and lock features using read-only probes first. Confirm target is dev/test; plan backups for existing data.
- Provision five schemas plus isolated test counterparts, per-owner runtime/migration accounts, least privilege grants; no DB credentials for stateless/gateway/aggregation. Keep secret values outside source control.
- Implement versioned SQL migrations and `schema_migrations` ledger, checksum checks, per-owner seed scripts and parameterized pool configuration. Follow 32-table design; reconcile existing tables via approved non-destructive change plan. Account for implicit MySQL DDL commits; do not promise atomic DDL rollback.
- Seed only synthetic demo users/armada/rute/jadwal and minimal fixtures; no fake successful financial transactions. Relative dates or controlled test clock. Hash seed credentials safely.
- Test unique/FK/CHECK constraints, rollback, UTC and IDR precision, grants, migration replay and seed idempotency; check concurrent lock behavior and `SKIP LOCKED` support if selected. Separate schema-only checks from domain-level tests deferred to owner phases.

**Gate RD-01:** 5 owner schemas with all 32 expected tables (including ledgers), verified isolated permissions and migration replay; wrong-schema access denied, constraints enforced. DB-T01–04, DB-T12 (schema part), DB-T35/37; ARCH-T02; SEC-T31. Evidence: sanitized schema inventory, grant tests, migrations and fixture output. No destructive migration without explicit approval. Backup/restore rehearsal initial plan here, final evidence Phase 09.

### Phase 02 — API Gateway foundation

**Objective:** enforce a single public ingress while preserving service boundaries.

- Implement explicit route allowlist based on PUB contract, deny `/internal/v1` and encoded/path traversal variants, strip spoofed actor/service headers. Do not expose unavailable business routes as successful; return explicit safe unavailable response.
- Implement correlation/request IDs, JSON error envelope, body/content-type limits, safe proxy behavior, CORS and rate limiting; bounded timeout and cancellation. Avoid arbitrary upstream hosts and redirects.
- Build reusable access JWT verification and service JWT helpers per PRD-06 with test keys; Auth signing private key must not be available to Gateway. Enforce route-specific role rules and downstream owner authorization as those services are implemented.
- Add liveness/readiness contracts per process, environment registry and proxy harness; verify readiness failure separate from liveness. Gateway does not execute business logic or access MySQL.

**Gate RD-02:** Gateway :3000 works with approved test upstreams, public route matching is deterministic, internal access/spoof rejected, valid/invalid JWT test fixtures behave as expected, errors sanitized. FR-INF-01–04, API-TEST-01/36/38, ARCH-T03/04, SEC-T18/32–34. Evidence: gateway automated tests and request trace. Actual integration with Auth is required in Phase 03; unavailable future owners remain unavailable.

### Phase 03 — Auth and User Service

**Objective:** provide secure accounts and identity for remaining domains.

- Implement Auth :3001 (PUB-01–02) as stateless facade; User :3002 (PUB-03–07, INT-01–03) owns normalized email, credentials, profiles, role/status and account operation evidence.
- Implement Argon2id, approved access JWT signing/verification, issuer/audience/type/kid/expiry checks and scoped signed internal assertion. No refresh token persistence in proposed MVP. Configure per-service keys and verify user authority where required; no trust of client role/status.
- Register only CUSTOMER; admin provisions operators; first admin uses approved controlled seed/provisioning rather than public registration. Verify current status for protected actions and fail closed when identity unavailable.
- Implement account idempotency, audit, generic login failures and rate/concurrency limits. Do not transmit password/hash unnecessarily or log sensitive bodies.

**Gate RD-03:** registration/login/profile/operator administration via Gateway; one account per normalized email; revoked/disabled/wrong role rejected; access token survives Auth restart within policy; no plaintext/hash disclosure. BP-01–03 (assignment part Phase 04), FR-AUTH, DB-T05/06, ARCH-T05/06, API-TEST-02–04, SEC-T01–13, SEC-T19–25 (relevant assertions). Evidence: real test DB, JWT negative cases, identity and audit proof.

### Phase 04 — Transport Service

**Objective:** authoritative transport catalog, schedule inventory and reservation operations.

- Implement :3003, PUB-08–25 and owner internal INT-04–14 according to PRD-05; admin fleet/layout/routes/schedules, assignment and lifecycle guards. Validate capacity, time overlap and published snapshots; create schedule and inventory atomically.
- Implement schedule-scoped seats, exact reservation ownership, operation receipts, deterministic lock order, all-or-nothing hold, finalize/release conditional guards and idempotent replay. Only authorized Booking identity can mutate seat ownership. No automatic release merely due to expiry.
- Implement read projections, search query filters and metrics for future Aggregation. Verify operator assignment with User and active status. Do not expose hold owner or PII to public projections.
- Resolve schedule cancellation safety before enabling cancellation on published schedules with potentially unresolved cross-domain obligations; default to fail closed for ambiguous cases. Any additional contract requires approval, not an invented shortcut.

**Gate RD-04:** admin CRUD, publish, overlap and assignments; two parallel hold commands cannot own same seat; conflict rolls back entire hold; replay stable deadline; exact finalize/release and stale owner protection. BP-03–06, BP-07/08 owner components; FR-TRN; DB-T07–19, ARCH-T07–09 (owner test), API-TEST-05–07/10, SEC-T28/29. Evidence: independent MySQL connections, before/after rows, operation receipts. Public search via Aggregation and complete payment-based finalize flow still pending.

### Phase 05 — Booking Service

**Objective:** orchestrate customer booking and durable seat hold; establish lifecycle and internal contracts for later fulfillment.

- Implement :3004, PUB-29–31 and INT-15–20. Customer identity, ownership, exact items and price snapshots, stable idempotency key, CREATING before hold, PENDING_PAYMENT only after durable APPLIED receipt. Reject invalid seat counts and mismatched fare; no partial hold.
- Implement booking operations/events, payment inbox schema handling, recovery jobs, lease fencing and bounded retries. Preserve operation IDs on timeouts; use Transport evidence and never hold SQL transaction open during HTTP.
- Build close/confirmation/issuance coordination boundaries and test them using isolated signed contract fixtures. Runtime until Payment is integrated must fail closed: no fake payment facts, no unsafe close or confirmation; no issued tickets. Ineligible cancellation should remain pending/blocked rather than bypass fence.
- Implement status endpoint and ownership-scoped projections; make cross-service contract tests for future Payment/Ticket. Ensure later-phase integration changes to Booking are explicitly included in Phase 06/07 scope, not a silent expansion.

**Gate RD-05:** authenticated booking → committed HELD → PENDING_PAYMENT; concurrency, idempotency, lost response, restart and recovery verified; no customer can mark paid or finalize seat. BP-08/19 subset, FR-BKG, DB-T20/21/29/30, ARCH-T07–10/23/26 (booking scope), API-TEST-11–15, SEC-T14/15/26. Evidence: actual User/Transport/Booking integration, SQL receipts and restart traces; full close/paid/ticket outcomes deferred.

### Phase 06 — Payment Service and booking confirmation

**Objective:** integrate actual Midtrans Sandbox and complete payment/seat settlement without unsafe release.

**Prerequisites:** approved merchant sandbox configuration, distinct API and notification signature credentials as specified in PRD-05/06, allowed payment methods, verified webhook HTTPS reachability or approved sandbox mechanism; no production credentials. Verify current official provider docs and actual behavior in this phase: expiry precision/minimum, definitive cancellation/closure, trusted `paid_at`, status/fraud mapping, idempotent provider order and rate limits. A valid integration must not extend booking deadline silently. If a method cannot be closed/verified safely, disable it. If no compatible method remains, phase is BLOCKED for real sandbox demo.

- Implement :3005, PUB-32–38, INT-21–25 and INT-33 (reconciliation case). Use Snap hosted checkout, one attempt per booking, durable dispatch intent, fence row, encryption of checkout data and owner-scoped access; protect secrets and logs.
- Verify webhook signature, independently query provider status, validate order/nominal/currency/status and trustworthy time, persist verified fact with durable delivery. ACK only after durable acceptance; never treat redirect/client callback as proof.
- Implement close/fence and reconciliation, payment cases, timeout and late success behavior; avoid duplicate provider orders. Maintain HELD when payable/in-flight/unknown; release only with approved safe evidence or explicitly allowed controlled exception from PRD-02.
- Complete Booking inbox processing, `CLOSING`/`CONFIRMING`/`CONFIRMED`/`PAYMENT_EXCEPTION` transitions, exact SOLD receipt, finalize recovery, and issuance job creation. Booking confirmed without Ticket service may have issuance pending; no fake QR or ticket success.

**Gate RD-06:** actual sandbox checkout with verified provider fact → exact seats SOLD → booking CONFIRMED; invalid signature/mismatch, duplicated and reordered notifications, timeout/init-close race, unsafe expiry and late payment covered. BP-09–11/13/14/20, FR-PAY/FR-BKG, DB-T22–30, ARCH-T11–17/24–26 (ticket portion deferred), API-TEST-16–26/35, SEC-T35–41/48. Evidence: redacted provider order/status, webhook delivery or approved real verification path (webhook test separately required), database facts and case evidence. Test doubles can supplement failure injection but not replace real sandbox happy path. No refund automation or manual mark-paid.

### Phase 07 — Ticket and Ticket Validation Service

**Objective:** issue and consume e-tickets only after proven fulfillment.

- Implement Ticket :3006 (PUB-39–40, INT-26–32 and remaining owner contracts), Validation :3007 (PUB-41–42). Use PRD-05 route registry for exact paths and caller permissions; verify confirmed Booking evidence and exact sold ownership before issuance.
- Complete Booking issuance dispatch/recovery from Phase 06, one ticket per booking item, atomic batch, unique QR identifiers, stable receipt. Do not make PDF mandatory; JSON + QR per MVP.
- Implement validation as read-only, check-in as atomic mutation in Ticket owner; verify operator current identity/assignment, schedule and window at execution and replay. Protect QR and manifest data; no QR as customer authentication token.
- Handle issuance/check-in timeouts using same operation ID and stored evidence. Add safe ticket projections for Aggregation.

**Gate RD-07:** paid confirmed two-seat booking issues exactly two tickets; retry returns same ticket IDs; unconfirmed issue rejected; valid operator checks in once, parallel repeat fails or exact replay returns original receipt. BP-12/16, BP-17 owner subset; FR-TKT/FR-CHK; DB-T31–34; ARCH-T18–20/24; API-TEST-27–30; SEC-T17/42–44. Evidence: full payment-to-ticket chain and atomic check-in rows. No database direct access from Validation.

### Phase 08 — Aggregation Service

**Objective:** provide composed read models without taking ownership of business data.

- Implement :3008, PUB-26–28 and PUB-43–47; consume approved owner read projections in PRD-05; do not create a sixth DB or perform mutations. Guest search by origin/destination/date/vehicle type, trip and seat map; owner-scoped booking history/detail; admin lists/dashboard; assigned operator manifest.
- Apply authentication/role/ownership before sensitive fan-out, deterministic pagination, minimal fields, bounded deadlines and partial response policy. Distinguish no results, missing optional source and failed critical source; unknown numbers remain null/unavailable, not zero.
- Verify timezone and half-open date ranges, metric cohort semantics, timestamps and reconciliation limitations; avoid N+1 fan-out where existing projections can batch safely, no new endpoints without approval.

**Gate RD-08:** all public search and read-model flows accessible via Gateway, correct source data, safe partial/failure responses, no unauthorized exposure and no cross-schema query. BP-07/15/17/18, FR-SRC/FR-AGG and FR-CHK-06, DB-T36, ARCH-T21/22, API-TEST-08/09/31–33/37, SEC-T27/45/46. Evidence: response contract tests, fixed fixture comparisons and upstream failure tests.

### Phase 09 — Integration and testing

**Objective:** verify the actual integrated system, not only individual route success.

- Start nine processes and five isolated schemas; run migrations, seed synthetic data, validate readiness, route coverage, health, port configuration and direct-service protection.
- Build Postman collection/environment templates (no real secrets), automate unit/integration/contract/E2E tests and traceability ledger. Exercise all BP-01–20 and PRD-01 FR/NFR, including real sandbox happy path and independently tested webhook ingress.
- Execute concurrency, race, failure injection and restart matrix; test database permissions, backup/restore rehearsal in isolated environment, stable operation receipts and no unauthorized state mutation. Verify actual HTTP contracts and 80 business route entries, rather than inferring coverage from file counts.
- Measure local performance with reproducible seed and concurrency, record p95, error rate, machine/runtime config; validate proposed target only if approved. Run security negative tests and redaction audit.
- Record every planned test ID and status, remediate within approved scope, rerun regressions. A failed critical invariant blocks readiness; no masking by retry or skipping.

**Gate RD-09:** mandatory end-to-end tests, security and recovery tests pass with evidence; real sandbox proof, no unexplained critical failure; any noncritical accepted deviation documented with user approval. ARCH-T01–26, DB-T01–38, API-TEST-01–38, SEC-T01–50 and all BP/FR/NFR traceability (some overlap, reuse evidence). No live production calls.

### Phase 10 — Final audit and academic handoff

**Objective:** deliver reproducible and explainable backend, aligned with assignment.

- Audit architecture boundaries, routes, SQL, transaction ordering, recovery, duplicate logic, error paths, secrets, dependency risks and unused files. Verify no service shares business database or exposes forbidden routes. Compare implementation to all approved decisions.
- Reconcile README runbook with actual commands, versions, ports, seed and migrations; prepare Postman demo and architecture diagrams from actual behavior. Render Mermaid in selected viewer and fix syntax or report unresolved rendering. Do not silently rewrite business rules to match flawed code.
- Demonstrate each required type (Stateless, Persistence, Aggregation) with function, security and diagram; demonstrate each primary process including public web service. Include limitation list (sandbox, no frontend, no automatic refund, single operator, approved residual risks).
- Record final tests, actual state and artifacts; confirm no secret in repository or exported collection. No commit/push/deployment without user authorization.

**Gate RD-10:** final report with source paths, test ledger, demo instructions, reviewed diagrams and remaining limitations; no critical blocker. User approves final phase separately. This is academic MVP completion, not security certification or production authorization.

## 5. Cross-phase integration and handoff contracts

| Boundary | Provider ready | Consumer integrated | Mandatory evidence |
|---|---|---|---|
| Gateway → public owners | 02 foundation | 03–08 incrementally | Exact allowlist, auth and error forwarding |
| Auth → User | 03 | 03 | Registration/credential verification with signed caller |
| User identity → domain | 03 | 04–08 | Current role/status, failure closed |
| Booking → Transport | 04 | 05 | Hold receipt, operation replay, no partial seats |
| Booking ↔ Payment | 05/06 | 06 | Eligibility, fence/close, fact/inbox, finalize and recovery |
| Booking ↔ Ticket | 05/07 | 07 | Issuance evidence and retry without duplicates |
| Validation → Ticket/Transport | 04/07 | 07 | Assignment and atomic check-in |
| Aggregation → read owners | 03–07 | 08 | Owner projection, auth, partial status |
| Payment ↔ Midtrans | 06 | 06/09 | Actual sandbox status, signed webhook, verified closure |

An owner can expose an internal contract before the consumer is ready; use signed contract-test harness, not insecure public test endpoint. Keep final route activation scoped to owner readiness and authorized phase. For multi-phase integration, mark only the phase-specific subset READY_FOR_REVIEW; do not imply deferred end-to-end coverage passed. If an actual blocker makes a downstream phase impossible, request explicit replan rather than skip gate.

## 6. Decision register and open verification gates

| ID | Decision / proposed action | Required before | Status |
|---|---|---|---|
| RD-D01 | Confirm design PRD-00–08, business defaults and service boundaries | 00 implementation | PROPOSED / user review |
| RD-D02 | Verify actual Node LTS, Express, package manager/module system and versions; pin lockfile | 00 | OPEN |
| RD-D03 | Verify MySQL version/collation/isolation/constraints, UUID representation, lock and DDL behavior | 01 | OPEN |
| RD-D04 | Confirm max 4 seats, 900s hold/cutoff, 3600s check-in, fixed IDR fare, one payment attempt, UTC/WIB | 01/04/05 | PROPOSED from PRD-02 |
| RD-D05 | Separate 30s deadline discovery from 2s due-job poll (see §6.1), config only | 05/06 | PROPOSED reconciliation |
| RD-D06 | Validate queue lease, retry, HTTP timeout, aggregation budget, dedupe retention | 05/06/08 | PROPOSED / measured validation |
| RD-D07 | Approve RS256 keys, 15m access JWT, no refresh MVP, signed service assertion, Argon2 tuning, rate limits | 02/03 | PROPOSED from PRD-06 |
| RD-D08 | Confirm TLS/network boundary, key ACL, logging, strict parser and credential provisioning | 02/03; external before 06 | OPEN |
| RD-D09 | Resolve cancellation guard when payment/booking intent is unresolved; deny ambiguous cancellation until design approved | 04 | BLOCKING for affected feature |
| RD-D10 | Verify allowed sandbox methods, expiry, trusted paid_at, cancel/status evidence, signature config and callback reachability | 06 | BLOCKING for actual payment |
| RD-D11 | Confirm QR representation, at-rest protection decision and check-in evidence retention | 07 | PROPOSED / review |
| RD-D12 | Confirm performance target and test environment; verify backup restore and retention | 09 | PROPOSED / open |
| RD-D13 | Verify runtime route/test registry against all 80 documented entries (including INT-33 in §14.4); no silent extra endpoint | 02 and each owner phase | OPEN |

### 6.1 Recovery scheduling reconciliation

PRD-02 BR-DEC-17 proposes 30 seconds for local recovery polling; PRD-03 §10 proposes `RECOVERY_POLL_MS=2000` for worker polling. PRD-07 identifies the discrepancy. Proposed resolution: two separate responsibilities within Booking and Payment processes, not two additional microservices:

| Configuration | Proposed default | Purpose |
|---|---:|---|
| `RECOVERY_DEADLINE_SCAN_MS` | 30000 | Discover overdue domain records / enqueue deduplicated due work |
| `RECOVERY_POLL_MS` | 2000 | Claim already-due durable work, not unconditional provider calls |
| `RECOVERY_BATCH_SIZE` | 10 | Bound claim/fan-out |
| `RECOVERY_LEASE_SECONDS` | 60 | Lease fence; verify/renew within handler budget |
| `RECOVERY_MAX_AUTO_ATTEMPTS` | 8 | NEEDS_REVIEW, preserve unresolved ownership/evidence |
| `RECOVERY_BACKOFF_BASE_MS` / `RECOVERY_BACKOFF_MAX_MS` | 1000 / 60000 | Bounded exponential backoff + jitter |
| `INTERNAL_HTTP_TIMEOUT_MS` | 3000 | Per-call deadline |
| `PROVIDER_HTTP_TIMEOUT_MS` | 10000 | Provider request timeout, not terminal failure |
| `AGGREGATION_BUDGET_MS` | 5000 | Bounded read fan-out |

Retire or explicitly alias old `RECOVERY_POLL_INTERVAL_SECONDS` only after approval; do not run duplicate scanners. Request-path guards use authoritative deadline regardless of scan interval; no automatic seat release by time/lease/retry limit. Provider polling respects method constraints and rate limits. Persist immediate jobs when domain event requires them. Validate restart, dedupe, stale lease, backoff and no tight loops. These settings are proposals, not performance guarantees. Upon approval record RD-D05 and update relevant specifications before implementing.

### 6.2 Registry reconciliation

PRD-05 summary claims 47 public and 33 internal routes. Treat the actual route tables as the contract, checking each identifier and method/path once per owning service before generating router code. Any missing/duplicated ID or mismatch must be resolved in PRD-05 through approved change; never add filler endpoint to achieve a target count. Health endpoints are separate. Audit of PRD-05 in this drafting session found 47 unique PUB identifiers in the route tables, 32 unique INT identifiers in the route tables, and INT-33 defined separately in §14.4 (Booking → Payment reconciliation cases). Thus the stated 80 business entries reconcile when INT-33 is included; no extra route is needed. Phase 06 must explicitly cover INT-33. This is a document-level count, not a runtime route audit.

## 7. Testing and traceability strategy

| Test layer | When | Evidence |
|---|---|---|
| Unit | Every phase with logic | Validator, guard, money/time, mapping and error tests |
| DB integration | 01, 03–07, 09 | Isolated real MySQL, constraints, locks, rollbacks, grants |
| HTTP contract | 02–08, 09 | Actual method/path/payload/status/auth, signed test clients |
| Security | Every exposed boundary | Negative cases plus proof state/data not leaked |
| Fault injection | 04–09 | Lost response after commit, restart, stale lease, dependency failure |
| Provider sandbox | 06 and 09 | Actual checkout and authoritative status, verified notification; separate deterministic doubles |
| End-to-end | 03–08 subset; full 09 | Gateway to owner state, all service interactions |
| Performance | 08/09 | Reproducible local measurements, p95/errors/config |
| Manual demo | 09/10 | Postman collection, diagrams, synthetic fixtures |

### 7.1 Non-negotiable final gates

| Gate | Test scenario | Proof required |
|---|---|---|
| E2E-01 | Admin setup → guest search → booking → real sandbox payment → SOLD → CONFIRMED → ticket → check-in → dashboard | Correlated responses, owner DB records, redacted provider evidence |
| E2E-02 | Concurrent buyers, all-or-nothing hold | Two independent requests/connections, one owner, no partial booking |
| E2E-03 | Duplicate booking/payment/issuance/check-in operations | Stable identifiers and exact single effects |
| E2E-04 | Expiry vs init race, unknown/late success | Fence and safe close evidence, no ownership theft, exception visible |
| E2E-05 | Forged, duplicate, out-of-order webhook | No false success or regression, durable dedupe |
| E2E-06 | Commit then timeout/restart at each owner boundary | Operation receipts, work reclaims, stable IDs |
| E2E-07 | JWT/RBAC/ownership/assignment/service assertion/DB isolation | Denial and unchanged state, no cross-owner data |
| E2E-08 | Upstream failure / aggregation partial | Correct error or unavailable metadata, no fabricated zero |
| E2E-09 | Migration re-run, seed and isolated backup/restore | Ledger, schema counts, safe recovery and reconciliation plan |
| E2E-10 | UTC/WIB boundaries, IDR exactness | Controlled dates, exact totals and range query results |

Use approved test fixtures only. Run concurrency with actual parallel operations (not sequential Postman clicks). Deterministic test doubles for timeout/race/fault are acceptable only when clearly identified; never count them as real provider success. A test that does not execute is NOT RUN (record blocker). A failed assertion is FAIL; do not replace failures with NOT RUN. A test case may support multiple source IDs if assertions cover them. Keep a ledger keyed by exact IDs from PRD-01–07 and phase gate; avoid inventing counts of tests passed.

### 7.2 Performance baseline

PRD-01 NFR-06 proposes p95 ≤ 1 second for search/detail internal, 20 concurrent requests, 100 seeded schedules, excluding Midtrans latency. Before testing specify target endpoint boundary, dataset distribution, warm-up, sample size, machine/runtime/MySQL version, concurrency, test duration and error rate. Proposed target is not a production SLA. Record p50/p95/p99, throughput, errors and configuration; diagnose query indexes/fan-out if target missed. Do not weaken authorization, transaction guards or reduce dataset silently for speed. Approval required for any revised target.

## 8. AI Agent execution protocol

For each user-authorized phase:

1. **Discover context:** read AGENTS, relevant PRD sections, approved decision log, phase instructions and code. Inspect existing files and `git status`. Do not assume missing file or existing implementation from design.
2. **Pre-audit:** verify predecessor APPROVED, actual toolchain/config, required dependencies, isolated DB and tests. List risks/blockers and actual existing functionality. Never inspect or print unrelated secrets.
3. **Plan:** map scope to requirement/API/BP and exact affected files; specify tests and rollback approach; request approval for unresolved business/security/schema decisions or destructive operations.
4. **Implement:** minimal cohesive changes within phase; preserve other user modifications. Use controllers/services/repositories/clients/workers as appropriate, avoid unnecessary abstraction. No cross-schema business queries or network within SQL transactions.
5. **Verify:** run relevant actual commands, record exit codes, safe before/after evidence, negative paths and regressions. If blocked, report partial progress and unexecuted tests.
6. **Review:** inspect diff for correctness, duplicated logic, ownership, security, logging, dependency and performance concerns. Do not silently fix unrelated code.
7. **Document:** update progress and approved decision log, README/contract only if authorized and affected; keep traceability and explicit residual risks.
8. **Stop:** report READY_FOR_REVIEW, BLOCKED or IN_PROGRESS and checkpoint. Do not transition to APPROVED or start next phase without explicit authorization.

```mermaid
flowchart TD
    A[User authorizes phase] --> B[Read PRDs and audit repository]
    B --> C{Prerequisites and decisions ready?}
    C -->|No| D[Record BLOCKED and ask for resolution]
    C -->|Yes| E[Plan and implement approved scope]
    E --> F[Run tests and review diff]
    F --> G{Required criteria satisfied?}
    G -->|No| H[Fix within scope or report blocker]
    H --> F
    G -->|Yes| I[READY_FOR_REVIEW and evidence]
    I --> J{Explicit user approval?}
    J -->|No| K[Stop; await decision]
    J -->|Yes| L[Record APPROVED]
    L --> M[Next phase only when authorized]
```

### 8.1 Status semantics

| Status | Meaning |
|---|---|
| NOT_STARTED | Phase has not been authorized/executed |
| IN_PROGRESS | Authorized work incomplete |
| BLOCKED | Required dependency, decision or evidence unavailable |
| READY_FOR_REVIEW | Mandatory phase criteria demonstrated; pending user approval |
| APPROVED | User explicitly accepts phase, evidence and recorded residual risks |

No phase becomes approved simply because next design document was requested. A previously approved phase affected by an approved change must be retested and its impacted acceptance evidence reviewed. No silent status escalation.

### 8.2 Definition of Done (every implementation phase)

- [ ] Approved scope and prerequisite decisions satisfied; no unapproved domain/API/schema changes.
- [ ] Required artifacts exist and actual behavior matches approved contracts; no duplicate or unnecessary code.
- [ ] Relevant unit, integration, security and regression tests executed; PASS/FAIL/NOT RUN documented with evidence.
- [ ] Critical invariants (seat uniqueness, payment proof, ticket uniqueness, check-in once, auth, DB ownership) preserved where relevant.
- [ ] Config samples and migrations/seed or runbook updated as applicable; no real secrets committed or logged.
- [ ] Remaining issues, deferred downstream dependencies and test scope clearly stated; no mandatory current-phase test hidden.
- [ ] User receives execution report and explicit checkpoint. Stop before next phase.

## 9. Implementation document template

Each file in `docs/implementation/` must be independently actionable but reference authoritative sections instead of duplicating full PRDs. It must specify exact phase changes, relevant owners, tests and safe prerequisites. Use template:

```markdown
# Phase XX — Name
Status: NOT_STARTED
## 1. Objective
## 2. Prerequisites and approved decisions
## 3. Reference documents and traceability IDs
## 4. Scope and out of scope
## 5. Pre-implementation audit (read-only first)
## 6. Technical specification and owner contracts
## 7. Directory and file structure (adapt to actual repository)
## 8. Ordered implementation tasks
## 9. Business rules and transaction boundaries
## 10. Security requirements
## 11. Test scenarios and actual evidence expectations
## 12. Acceptance criteria
## 13. Definition of Done and rollback/limitations
## 14. Approval checkpoint
```

Do not generate future code solely because a file is created. At phase execution use actual environment to select commands; do not invent installed tools or passwords. Changes to runtime dependencies and user existing files follow AGENTS.

## 10. Progress tracking and decision log

Create `docs/progress/development-progress.md` and `decision-log.md` as separate artifacts during approved documentation/foundation work. Suggested initial schema:

| Phase | Status | Commit/ref or file diff | Tests PASS/FAIL/NOT RUN | Blocker/deferred | Approval evidence |
|---|---|---|---|---|---|
| 00–10 (one row each) | NOT_STARTED | — | — | — | — |

Decision log fields: decision ID, date, originating PRD/section, problem, options, proposed choice, affected files/contracts, risk, decision status PROPOSED/APPROVED/REJECTED/SUPERSEDED, exact user approval reference, required retests. Do not record inferred consent as approval. Never include secrets or full private payloads.

Execution report follows AGENTS.md §11:

```markdown
## Phase XX — Name
Status: READY_FOR_REVIEW | BLOCKED | IN_PROGRESS
### Scope and results
### Files changed and rationale
### Validation
| Source test ID / command | Expected | Actual | PASS/FAIL/NOT RUN | Evidence |
|---|---|---|---|---|
### Traceability
| Requirement/BP | API/owner | Source path | Test ID | Evidence |
|---|---|---|---|---|
### Decisions, risks, blockers and deferred tests
### Approval checkpoint
```

Evidence may be sanitized CLI output, test report, query result counts, correlation IDs or path to artifact; never fabricate output or expose JWT, passwords, checkout tokens, real passenger data, keys, QR secrets. Use synthetic fixtures. User may verify commands locally.

## 11. Delivery prioritization and team coordination

Suggested assignment (not user-confirmed): four members: A foundation/gateway/auth/user; B transport and inventory; C booking and payment orchestration; D ticket/validation/aggregation and integration coordination. For three members merge A and part of D, distribute tests across all owners. Each member owns own service code/tests, not shared DB. No simultaneous incompatible schema/API changes. Parallel documentation and test design can proceed; implementation merge/activation follows dependency gates and stable contracts. Project lead reviews architecture, decision log and cross-domain tests. No automatic Git commit/push/merge.

Delivery order: foundation (00–03), transport and reservations (04–05), real payment and fulfillment (06–07), read models (08), verification and demo (09–10). Effort depends on actual environment, team experience and provider prerequisites; no fixed calendar or completion guarantee without user schedule. Prioritize approved MVP, not new UI, tracking, promo, refunds, marketplace or live deployment.

## 12. Academic demonstration and final deliverables

| Assignment requirement | Design source | Implementation evidence |
|---|---|---|
| a. Explain system plan | PRD-00/01/02 | README and actual business demo |
| b.i Stateless diagram, explanation, security | PRD-03/06 | Auth & Validation with no business DB and JWT/scope tests |
| b.ii Persistence diagram, explanation, security | PRD-03/04/06 | Five owners, DB grants, transaction tests |
| b.iii Aggregation diagram, explanation, security | PRD-03/06 | Aggregation read-only, owner auth and partial response tests |
| b.iv All involved services per process | PRD-07 | Sequence diagrams reconciled to actual API traces, BP-01–20 |
| b.v One public web service | PRD-05/06/07 | Real Midtrans Sandbox checkout/status/notification evidence |

Demo checklist: start DB and all processes; admin create route/fleet/schedule and publish; guest search; customer register/login, hold two seats, pay sandbox; observe confirmed booking and two unique tickets; assigned operator validates/checks in one; admin dashboard; show conflict/unauthorized/duplicate/expiry cases and explain recovery. Use controlled timestamps and synthetic users, no real transaction. Show database ownership and port map; render Mermaid; include known limitations.

Final deliverables: approved PRD set, eleven phase specifications, progress/decision logs, code repository, migrations/seed, `.env.example`, runbook, Postman collection/env template, automated test suite and test evidence, architecture/process diagrams, final audit. Actual deliverables are verified in Phase 10, not assumed from this list.

## 13. Review gate and next step

- [ ] Review RD-D01–13, particularly business defaults, recovery interval separation, schedule cancellation and sandbox requirements.
- [ ] Confirm phase boundaries, staged integration and approval protocol.
- [ ] Confirm testing strategy and performance target before relying on them.
- [ ] Retain the reconciled API registry count (including INT-33) and resolve any other source conflict before implementation.
- [ ] Prepare next documentation `docs/implementation/00-project-initialization.md`; do not run it merely because this PRD exists.

**Status:** READY_FOR_REVIEW (documentation only). No source code implementation, DB migration, HTTP request, security/performance test, Mermaid render or actual sandbox integration executed for this PRD. Implementation phases remain not started/unverified. No previous document changed. Next document: `00-project-initialization.md`.
