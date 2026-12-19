# Decision Log — Travel & Bus Booking Microservices

> Initialized: 2026-12-16 (Asia/Jakarta). Living register for project lead and AI Agent.
> This document distinguishes explicit user decisions from proposed design and actual verification gates. Drafting or requesting the next PRD does not approve its contents. No implementation or environment verification is implied.

## 1. Purpose and decision governance

Use this register to prevent undocumented changes to business rules, architecture, schema, API contracts, security, and phase scope. Read it alongside [AGENTS.md](../../AGENTS.md), [Development Roadmap](../prd/08-development-roadmap.md) and [Development Progress](development-progress.md).

| Status | Meaning |
|---|---|
| `PROPOSED` | A recommended or carried-forward design; not an authorization to implement. |
| `APPROVED` | Explicit user decision recorded with an actual reference and scope. |
| `REJECTED` | User explicitly declined the proposal; retain reasoning and historical record. |
| `SUPERSEDED` | Replaced by a later approved decision; link the replacement. |

Maintain a separate **verification status** (`NOT_VERIFIED`, `PENDING`, `BLOCKED`, `VERIFIED`, `NOT_APPLICABLE`) and scope flag (`ACTIVE`, `DEFERRED`). `OPEN` in older PRDs means unresolved verification/design, not approval. Approved choices may still require technical validation; verified technical feasibility is not user approval. Deferred scope is not rejected architecture.

### Source hierarchy

Explicit latest user instruction and approved decisions take priority; apply AGENTS.md and approved relevant design/phase PRDs. If conflicts remain, record them and request approval before changing critical behavior. An agent cannot treat an implementation PRD, baseline label, or previous assistant recommendation as proof of approval. Do not modify earlier design documents silently; when a decision is approved, synchronize affected PRD sections, API/schema/tests and progress in an authorized change.

## 2. Explicit decisions and review gate

Dates below refer to this documentation conversation, not a Git commit or implementation approval. Only scope stated by the user is approved.

| ID | Date | Decision and reason | Status | Exact user evidence / scope | Affected references and follow-up |
|---|---|---|---|---|---|
| DEC-001 | 2026-12-16 | Select scheduled travel and bus ticket booking as academic microservices case; alternative food ordering/course marketplace not selected. | APPROVED | “**Sistem pemesanan tiket travel dan bus** Saya ambil tema ini untuk tema tugas” | PRD-00/01/02; review domain design separately. |
| DEC-002 | 2026-12-16 | Express.js backend framework; avoid switching frameworks without approval. | APPROVED | “Untuk tech yang digunakan adalah express js dan untuk database mysql saja.” | AGENTS §3, PRD-03, INIT-D02; exact version still open RD-D02. |
| DEC-003 | 2026-12-16 | MySQL database; no substitution or additional datastore without review. | APPROVED | Same explicit stack instruction as DEC-002. | PRD-04, Phase 01; version, schema design and access strategy remain subject to review. |
| DEC-004 | 2026-12-16 | Defer Phase 10 Final Audit for now; alternative was drafting/executing that phase immediately. Earlier quality gates remain. | APPROVED | “Final audit kita skip saja dulu, kita masuk ke prd apa lagi?” | RD-10 scope DEFERRED, implementation PRD 10 not drafted; reactivate only on new instruction. |
| DEC-005 | 2026-12-16 | Review and approve active design and implementation prerequisites before coding. The current documents are draft specifications, not acceptance of all technical details. | PROPOSED | No explicit approval of all PRDs recorded. | RD-D01; AGENTS §2; Phase 00 preflight. Retest affected contracts if revised. |

The user clarified the intended route model by asking whether admin sets routes (e.g. Surabaya–Jakarta) rather than customer requests. This supports the scheduled-service direction; it does not independently confirm every later operational policy. Keep the detailed baseline in DEC-006 for explicit review.

## 3. Consolidated design decisions

All entries in this section are **PROPOSED** until explicitly approved. Date recorded: 2026-12-16. Approval reference: none. Verification: NOT_VERIFIED unless noted. References are existing decision IDs or section names, not new authoritative contracts. Use the original PRD for precise payloads, constraints and guard conditions. Each row states the recommended choice, meaningful alternative and impact/retest gate so an agent can resolve decisions without inventing requirements.

| ID | Source / originating IDs | Problem and proposed choice | Alternative / residual risk | Required before; impacted scope and retest |
|---|---|---|---|---|
| DEC-006 | PRD-00/02; ARCH-15, TR-D01 | Single operator; admin defines directed routes, armada, schedule, fare; customer selects published trips. Backend-only/Postman. | Multioperator, on-demand or frontend increase scope; no GPS/live dispatch, segment pricing or marketplace. | 00 / 04; FR-TRN/SRC, BP-04–08, role and route tests. |
| DEC-007 | ARCH-01/02/08/09/10/12, DB-DEC-01/05 | 8 microservices + gateway, ports 3000–3008; 5 isolated logical databases on one MySQL server. Auth/Validation/Aggregation no business DB; Transport grouped by domain. | Separate CRUD services or shared DB increase coupling/complexity; single MySQL host remains shared failure domain. | 00–01; topology, grant isolation, no direct cross-DB FK/SQL. |
| DEC-008 | ARCH-03/07/14, PRD-05, SEC-D06 | REST/JSON, explicit 47 public + 33 internal route contracts, fixed gateway routing and fail-closed critical mutations. | Wildcard proxy or shared DB not acceptable; contract drift and route ambiguity. | 02 and owner phases; exact method/path/owner/role and internal denial. |
| DEC-009 | BR-DEC-01/09/12, AU-D01/02/08 | Guest search, active CUSTOMER booking; single role/customer-admin-operator, email unique, operator assigned per schedule, current account/role recheck. | Guest checkout/multi-role/general operator access raise authorization complexity. | 03–04; login, IDOR, disabled account, assignment tests. |
| DEC-010 | BR-DEC-02/03/05/06/16, RD-D04 | One schedule per booking, 1–4 unique seats, one passenger per seat, fixed IDR integer fare, fixed boarding/drop-off, cutoff 900s. | Dynamic pricing, segment sales, larger groups; scope/price and capacity complexity. | 01/04/05; money exactness, seat count, all-or-nothing, cutoff tests. |
| DEC-011 | BR-DEC-04, TR-D06/07, BK-D02/06 | Hold TTL 900s authoritative from Transport. Expiry is not automatic release: require safe Payment closure and owner evidence. | Time-only release unsafe; fail closed may temporarily keep seats unavailable. | 04–06; concurrency, expiry/pay race, stale release, restart. |
| DEC-012 | BR-DEC-10/11, TR-D04/05, DB-DEC-04 | UTC storage / Asia/Jakarta business calendar; check-in H-60m to before departure; immutable critical schedule snapshot; lock fleet for non-overlapping schedules. | Local DB clock or direct edits can corrupt history; verify clock and precision. | 01/04/07; timezone, overlap, snapshot and check-in boundary. |
| DEC-013 | BR-DEC-07/08/11, TR-D09, RD-D09 | Cancel customer booking only before success with safe provider closure. Published schedule cancel fails closed until cross-domain proof approved; automatic refund/reschedule outside MVP. | Unconditional admin cancel/refund not allowed; draft-only cancellation proposal reduces scope. | 04 (affected cancel feature), 05/06; unresolved intent, paid/held/unknown tests. |
| DEC-014 | ARCH-04/05/06, DB-DEC-06/07, BK-D04/05 | Booking orchestrator, local ACID only, durable intents/receipts, stable operation IDs, inbox and recovery jobs; payment fence. | Distributed SQL transaction/broker adds complexity; eventual consistency and unresolved jobs require monitoring. | 01/04–07; timeout before/after commit, replay, crash, lease fencing. |
| DEC-015 | ARCH-13, BR-DEC-14, PAY-D01/03/10 | Midtrans Sandbox classic Snap hosted redirect, one attempt and stable order identity per booking; verify methods before enabling. | Other gateway/multiple attempts expand scope; Sandbox method capability not established. | 06; actual checkout, signature, status, closure and reconciliation. |
| DEC-016 | BR-DEC-08, PAY-D04/05/09 | Verified success/amount/order/time only; durable fence and definitive closure before release; late/unfulfillable payment becomes exception, no manual mark-paid or auto refund. | Webhook-only trust or 404-only closure unsafe. | 06; real provider verification, duplicated/reordered webhook, late pay, close-init race. |
| DEC-017 | BR-DEC-13, DB-DEC-08, SEC-D09, TKT-D01–10 | One ticket per booking item, JSON + opaque QR, 32 random bytes base64url/BINARY(32); check-in once, ISSUED→USED with idempotent receipt. | PDF/notifications optional; raw QR at-rest disclosure residual risk; review freshness/retention. | 07; issuance eligibility, rollback, collision, privacy, parallel check-in. |
| DEC-018 | ARCH-10/14, AGG-D01–11 | Aggregation read-only, 8 GET routes, no business cache or DB; critical errors fail, optional data partial; null for unavailable metric, not zero. | Cross-DB join, global atomic snapshot or cache invalidation add scope. | 08; owner-first authorization, source outage, N+1, dashboard null/zero. |
| DEC-019 | DB-DEC-01–05/09/10, FDB-D01–10 | InnoDB, UUID v4 CHAR(36), BIGINT UNSIGNED safe JS range, DATETIME(6), local FK only, READ COMMITTED proposed; versioned checksum migrations, deterministic seeds, isolated test schemas. | Other IDs/isolation/collation may be compatible but require audit; MySQL DDL implicit commits need safe migration. | 01; schema manifest, constraints, locking, checksum, repeat migration, grants. |
| DEC-020 | SEC-D01–05, AU-D03–08, GW-D02/03 | RS256 access JWT 15m, no refresh MVP; Argon2id m19456/t2/p1; per-caller signed service JWT ≤60s, delegated actor proof, active identity recheck. | Shared secret or session storage not selected; key rotation and hashing capacity need evidence. | 02/03; token signature/claims, role, actor spoofing, password benchmark. |
| DEC-021 | SEC-D06/07/11, GW-D04–10 | Exact allowlist, local rate caps, strict parser/body/query limits, fixed origins/no redirects, HTTPS public, HTTP loopback dev only, activation gates. | Local rate limit not distributed protection; gateway deadlines and ingress require test. | 02/06; 400/401/403/413/429, internal denial, SSRF and webhook forwarding. |
| DEC-022 | SEC-D08/10/12, PAY-D05/06, DB-DEC-11/12 | AES-256-GCM checkout ciphertext, separate provider auth and signature credentials, key ACL/redaction and minimal durable evidence. | Raw checkout data or secret in logs unsafe; actual merchant config and retention still open. | 01–06; encryption/tamper, key provisioning, signature and log scans. |
| DEC-023 | BR-DEC-17, ARCH-06, RD-D05/06, BK-D08/09, PAY-D07/08 | Separate deadline scan 30s from due-job poll 2s; bounded batch/lease/retry; no extra broker; preserve evidence at retry exhaustion. | One undifferentiated interval or unbounded retries create load/ambiguity. | 05/06; restart, duplicate jobs, stale lease, bounded backoff, no unsafe release. |
| DEC-024 | INIT-D01–09, RD-D02 | Supported Node LTS, Express 5.x candidate, npm workspaces, JS ESM, node:test/ESLint; preserve compatible existing structure. | Existing CommonJS/tooling may be preferable; no unapproved migration. | 00; inspect actual runtime/lockfile/ports, smoke/lint/health. |
| DEC-025 | FDB-D05–10, RD-D03/08 | Isolated test schemas `_test`, per-owner runtime and migration account, pool 5/queue 20/connect timeout 5s proposed; no auto-migrate boot. | Shared credentials/test on dev DB unsafe; pool sizing and names require audit. | 01; grant denial, migration/reseed, rollback, pool behavior. |
| DEC-026 | BR-DEC-15, NFR-06, RD-D12, INTG-D01–06 | Real Sandbox + actual local E2E; isolated fault fixtures; Postman for demo. Baseline p95 ≤1s search/detail internal, 20 clients, 100 schedules; backup/restore rehearsal. | Mock-only cannot prove provider; measured target not production SLA. | 09; E2E-01–10, performance, restore and trace ledger. |

## 4. Roadmap verification gates (RD-D01–13)

These IDs come directly from [PRD-08 §6](../prd/08-development-roadmap.md). All remain unresolved at initialization. `PENDING REVIEW` here is verification/workflow shorthand, not approval. For a blocking gate, fail closed on the affected feature; do not label an unstarted phase BLOCKED merely because its future prerequisites are not yet satisfied.

| Source ID | Related DEC | Required before | Initial condition | Evidence / resolution required |
|---|---|---|---|---|
| RD-D01 | 005–008 | 00 | PENDING REVIEW | Explicit design and active scope approval, list accepted proposals. |
| RD-D02 | 024 | 00 | NOT_VERIFIED | Actual Node/npm/Express support and compatibility, module/tooling, lockfile. |
| RD-D03 | 019/025 | 01 | NOT_VERIFIED | MySQL version, CHECK, collation, UUID, isolation, locks and DDL behavior. |
| RD-D04 | 010–012/015 | 01/04/05 | PENDING REVIEW | Approve business defaults and precise time/money semantics. |
| RD-D05 | 023 | 05/06 | OPEN CONFLICT | Approve separate deadline scanner and job poll, retire/alias old setting. |
| RD-D06 | 023/018 | 05/06/08 | NOT_VERIFIED | Lease, retry, timeout, retention and aggregation budget with measured tests. |
| RD-D07 | 020/021 | 02/03 | PENDING REVIEW | Approve key/token/password/rate policies and benchmark. |
| RD-D08 | 021/022/025 | 02/03, external before 06 | NOT_VERIFIED | TLS, network boundaries, ACL, redaction, parser and secret provisioning. |
| RD-D09 | 013 | 04 | OPEN DESIGN / feature gate | Demonstrate safe cancellation obligations proof; deny ambiguous cancellation. |
| RD-D10 | 015/016/022 | 06 | NOT_VERIFIED / payment gate | Actual merchant method allowlist, expiry, paid_at, cancel/status evidence, signature config and HTTPS callback. |
| RD-D11 | 017/022 | 07 | PENDING REVIEW | QR representation, at-rest residual risk, freshness and check-in evidence retention. |
| RD-D12 | 026 | 09 | NOT_VERIFIED | Approved performance target, environment, backup retention and isolated restore. |
| RD-D13 | 008 | 02 and every owner phase | NOT_VERIFIED | Compare runtime route registry/test coverage to 47 PUB + 33 INT, incl. INT-33. |

## 5. Conflict and proposed configuration reconciliation

### CON-001 — Recovery polling semantics (RD-D05)

PRD-02 BR-DEC-17 proposes a 30-second polling interval; PRD-03 §10 proposes 2-second polling. PRD-08 §6.1 recommends splitting responsibilities. Keep the following configuration as proposed, not approved or verified. The agent must not run two identical scanners or silently choose one interval.

| Parameter | Proposed default | Purpose |
|---|---:|---|
| `RECOVERY_DEADLINE_SCAN_MS` | 30000 | Discover overdue records and enqueue deduplicated work |
| `RECOVERY_POLL_MS` | 2000 | Claim due durable jobs, not unconditional provider calls |
| `RECOVERY_BATCH_SIZE` | 10 | Bounded job claim |
| `RECOVERY_LEASE_SECONDS` | 60 | Ownership/fencing; renew when appropriate |
| `RECOVERY_MAX_AUTO_ATTEMPTS` | 8 | Escalate unresolved work without discarding evidence |
| `RECOVERY_BACKOFF_BASE_MS` / `RECOVERY_BACKOFF_MAX_MS` | 1000 / 60000 | Bounded backoff with jitter |
| `INTERNAL_HTTP_TIMEOUT_MS` | 3000 | Internal per-call deadline |
| `PROVIDER_HTTP_TIMEOUT_MS` | 10000 | Provider deadline; timeout ≠ definitive failure |
| `AGGREGATION_BUDGET_MS` | 5000 | Total read composition budget |

Separate Transport lifecycle scanner proposal (30 seconds / 100 records, TR-D08) is not the Booking/Payment job poll. Upon approval synchronize PRD-02/03/08 and affected implementation PRDs; test restart, lease fencing, deadline guards, duplicate enqueue and provider rate limits.

### CON-002 — Published schedule cancellation (RD-D09)

Current contracts do not establish complete evidence for all cross-domain payment obligations under cancellation races. Proposed conservative behavior: permit only safe draft cancellation until approved guard demonstrates no unresolved hold, intent, payment or other obligations. Do not add new API/schema contracts or silently remove a mandatory requirement. If a requirement remains unfulfilled, record the issue and obtain explicit scope decision before claiming the affected gate passes. References: PRD-02/07/08, TR-D09.

### CON-003 — Snap checkout closure (RD-D10)

Provider 404, missing notification, elapsed deadline or checkout page expiry alone do not establish inability to pay. Actual allowed methods and trusted time/closure evidence are not verified. Preserve HELD where payment status is ambiguous, retain payment case, and disable unsupported methods. The Phase 06 agent must consult current provider documentation and prove behavior with the user's actual Sandbox. No production fallback. References: PRD-05 §14, PRD-06 §9, PAY-D01/04/05/10.

## 6. Additional phase-level proposals to review

The decision families below are not approvals. They index local technical details so later agents read only the relevant phase rather than copying every PRD into this log. All are PROPOSED and NOT_VERIFIED; date 2026-12-16; approval reference none. If actual implementation needs a different value or design, append a new decision, compare alternatives, identify changed files and retest.

| Phase | Origin | Review items / alternatives | Impact / required evidence |
|---|---|---|---|
| 00 | INIT-D01–09 | Exact package versions, ESM vs compatible existing CommonJS, npm workspace strategy, env loader, shared utilities and live/ready behavior. | Repo diff, supported runtime, lockfile, no duplicated scaffolds, health tests. |
| 01 | FDB-D01–11 | MySQL 8.x vs compatible installed version; collation, test schema names, advisory lock, grants, pool and exact numeric/time serialization. | Schema/grant manifests, migrations, rollback/locking, seed tests. |
| 02 | GW-D01–10 | Proposed gateway timeouts 8s read/15s command/25s payment-webhook, body caps 8/64/256 KiB, route activation registry and bounded local rate limits. | 47-route test, path/header protections, upstream timeout, JWT fixture isolation. |
| 03 | AU-D01–10 | Login 10/min/IP and 5/min/account; max 4 concurrent hashes, dummy verification, account operation fingerprint without password digest. | Real MySQL and HTTP, memory/latency benchmark, identity and replay tests. |
| 04 | TR-D01–11 | Proposed capacity 100, scanner 30s/batch100, max 2 known-rollback deadlock retries; ambiguous cancellation denied. | Concurrent schedule/hold, stable receipt, no retry of unknown commit. |
| 05 | BK-D01–10 | Separate operation IDs, durable recovery, close pending while Payment disabled; no false success. | Real User/Transport/Booking, lease/restart/timeout and state tests. |
| 06 | PAY-D01–10 | Stable provider order, encryption keyring, merchant method allowlist empty until verified, provider timeout 10s. | Actual Sandbox, auth/signature, status/expiry/closure and case evidence. |
| 07 | TKT-D01–11 | QR storage and exact replay, proposed authorization evidence freshness ≤5s and bounded collision retries (max 3 proposal). | QR privacy, clock/budget tests, concurrent check-in and issuance recovery. |
| 08 | AGG-D01–11 | Proposed 5s overall/3s per-call, max 4 parallel branches, pagination 20/100, 366-day range; no business cache. | Source failure, no N+1, auth-first, actual metric accuracy. |
| 09 | INTG-D01–06 | Performance 30s warmup/60s sample duration, ≥200 responses per endpoint, 3 repetitions; evidence retention and backup plan. | Recorded hardware/dataset/error rate, no provider load test, isolated restore. |

## 7. Decision change protocol

1. Discover exact originating PRD/section and whether the existing choice is approved or only proposed. State the problem and alternatives (including keeping current design).
2. Assign a unique ID `DEC-027` onward; never reuse an ID. Record date, owner, rationale, security/business risks, affected contracts, required phase and retest plan. New choices start PROPOSED.
3. Ask for explicit acceptance for material business/security/architecture/API/schema changes. Record the exact approval reference and scope, not a paraphrase that expands it. If rejected, preserve the record.
4. For a superseding decision, link previous/new IDs and mark old approved entry SUPERSEDED only after the replacement is approved. Keep original history, including risk acceptance.
5. Apply only authorized changes, synchronize relevant docs and implementation tests, and record actual verification separately. Reopen impacted phase evidence in development-progress.md; stop at checkpoint.
6. Never store passwords, JWT, signing keys, Midtrans credentials, QR values, checkout tokens/URLs or customer PII. A decision about storing/securing such values must use only names and sanitized references.

### New decision template

```markdown
### DEC-0XX — <short title>
- Date/time (ISO 8601 with offset):
- Origin (PRD/section/requirement ID):
- Requested by / owner:
- Required before phase:
- Problem and constraints:
- Options considered (including no change):
- Proposed choice and rationale:
- Alternatives rejected / trade-offs / residual risks:
- Affected files, API, schema, business rules and test IDs:
- Required retests / verification criteria:
- Decision status: PROPOSED | APPROVED | REJECTED | SUPERSEDED
- Verification: NOT_VERIFIED | PENDING | BLOCKED | VERIFIED | NOT_APPLICABLE
- Scope flag: ACTIVE | DEFERRED
- Exact user approval/rejection reference and date: —
- Supersedes / superseded by: —
- Actual implementation/evidence reference: —
```

## 9. Phase 00 execution notes (2026-12-19)

| ID | Keputusan / temuan | Status | Referensi |
|---|---|---|---|
| EXEC-00-01 | Instruksi pengguna 2026-12-19 ("masuk ke phase ... 08-development-roadmap.md, eksekusi") ditafsirkan sebagai memulai Phase 00 (fase pertama roadmap) dan berhenti di gate RD-00. Tafsir ini perlu dikonfirmasi pengguna. | ASSUMPTION | Pesan pengguna |
| EXEC-00-02 | Baseline INIT-D (DEC-024) diterapkan: Node 22.x (`.nvmrc` 22.23.5, engines `^22.13.0 \|\| >=24`), Express 5.3.0, npm workspaces, ESM, `node:test`, ESLint 10.17.0. Status keputusan tetap PROPOSED sampai pengguna menyetujui eksplisit. | IMPLEMENTED_PENDING_APPROVAL | RUN-00-001 |
| EXEC-00-03 | Docs di repo memakai `docs/implemen/` (bukan `docs/implementation/`) dan log di `docs/` (bukan `docs/progress/`); dua salinan roadmap berbeda (`docs/prd/` vs `docs/implemen/`). Tidak diubah; dilaporkan. | OPEN | Audit pre-flight |
| EXEC-00-04 | Dependensi runtime hanya `express`; `dotenv` tidak dipakai (Node `process.loadEnvFile`). Tidak ada `mysql2`/JWT/Argon2. | IMPLEMENTED_PENDING_APPROVAL | `package-lock.json` |

## 8. References and next action

- [Project Overview](../prd/00-project-overview.md) and [Product Requirements](../prd/01-product-requirements.md)
- [Business Rules](../prd/02-business-rules.md), [System Architecture](../prd/03-system-architecture.md), [Database Architecture](../prd/04-database-architecture.md)
- [API Contract](../prd/05-api-contract.md), [Security Architecture](../prd/06-security-architecture.md), [Business Process Flow](../prd/07-business-process-flow.md)
- [Development Roadmap](../prd/08-development-roadmap.md), [Phase 00](../implementation/00-project-initialization.md), [Phase 09](../implementation/09-integration-and-testing.md)

At this checkpoint, review DEC-005 and Phase 00 prerequisites before executing code. Later phase decisions can be reviewed before their required gates; do not introduce new technical dependencies by assumption. Phase 10 remains deferred. No runtime verification, migration, integration, security test, or phase approval has been recorded by preparing this decision log.
