# Development Progress — Travel & Bus Booking Microservices

> Initialized: 2026-12-16 (Asia/Jakarta). Owner: project lead; maintainer: AI Agent during authorized work.
> This is a living implementation ledger, not a PRD approval, test report, or evidence that runtime code exists.

## 1. Project baseline and current checkpoint

- Project: backend-only scheduled travel/bus ticket booking, E-commerce, single-operator design.
- Stack: Node.js + Express.js, MySQL/InnoDB, raw parameterized SQL via mysql2, REST HTTP/JSON; Midtrans Sandbox is the proposed public integration.
- Design targets: 8 internal microservices, 1 gateway, 5 owner databases (32 tables including migration ledgers), 47 public and 33 internal business endpoints, excluding health routes.
- Current activity: documentation preparation. No implementation phase has been authorized or evidenced in this ledger.
- Next executable phase: Phase 00, only after explicit authorization and review of prerequisite decisions (`RD-D01`, relevant entries in [decision-log.md](decision-log.md)).
- Phase 10 final audit: deferred by explicit user instruction; no implementation specification or approval required now. Do not mark it done or waive earlier phase quality/security gates.
- Baseline reference: [AGENTS.md](../../AGENTS.md), [README.md](../../README.md), [Roadmap](../prd/08-development-roadmap.md), [Business Rules](../prd/02-business-rules.md), [API Contract](../prd/05-api-contract.md).

## 2. Documentation inventory (separate from implementation)

| Group | Drafted | Planned | Status |
|---|---:|---:|---|
| Root documentation (AGENTS/README) | 2 | 2 | Drafted |
| Design PRDs 00–08 | 9 | 9 | Drafted, approval not inferred |
| Implementation PRDs 00–09 | 10 | 10 | Drafted, not executed |
| Implementation PRD 10 | 0 | 1 | Deferred by user |
| Progress and decision documentation | 2 | 2 | Initialized |
| Total | 23 | 24 | 23/23 active-scope documents drafted; 1 deferred |

Optional SKILL.md is outside this original 24-file inventory and has not been requested for creation in this checkpoint. The counts concern documents, not feature readiness. Confirm existence and actual repository integration on Phase 00; do not assume the downloaded documents are already committed to the user's repository.

## 3. Phase status semantics

| Status | Criteria |
|---|---|
| `NOT_STARTED` | No authorized implementation work recorded. A drafted specification alone does not start a phase. |
| `IN_PROGRESS` | Authorized implementation or validation has begun; mandatory work remains. |
| `BLOCKED` | An active phase cannot satisfy a mandatory prerequisite, decision, environment, or test. Record the blocker and safe partial result. |
| `READY_FOR_REVIEW` | Mandatory phase criteria demonstrated with actual evidence; user review pending. |
| `APPROVED` | Explicit user approval of phase results, evidence and accepted residual risks is recorded. |

`DEFERRED` is a scope flag, not a sixth phase status. `PASS`, `FAIL`, `NOT RUN` are test-result labels, not phase statuses. For unavailable or future-phase tests use NOT RUN and record the reason (`BLOCKED`, `DEFERRED`, or `NOT APPLICABLE` where justified). Do not treat a mock as proof of a real integration.

```mermaid
stateDiagram-v2
    [*] --> NOT_STARTED
    NOT_STARTED --> IN_PROGRESS: explicit authorization
    IN_PROGRESS --> BLOCKED: prerequisite or evidence missing
    BLOCKED --> IN_PROGRESS: blocker resolved and work authorized
    IN_PROGRESS --> READY_FOR_REVIEW: mandatory evidence complete
    READY_FOR_REVIEW --> IN_PROGRESS: review requests fixes
    READY_FOR_REVIEW --> APPROVED: explicit user acceptance
    APPROVED --> IN_PROGRESS: approved change affects prior evidence
```

Reopening an approved phase preserves its previous approval history and identifies impacted tests; never erase historical failures or approvals. No status transition is triggered merely by asking for the next PRD.

## 4. Master implementation tracker

All initial states are factual defaults for the documentation handoff, not a claim that the local repository has been inspected. The agent must reconcile them against actual code and user-provided approval evidence before changing any status.

| Phase | Specification | Depends on | Gate | Scope flag | Status | Commit/ref or diff | Tests | Blocker/deferred | Approval evidence |
|---|---|---|---|---|---|---|---|---|---|
| 00 | [00-project-initialization.md](../implementation/00-project-initialization.md) | Design review | RD-00 | ACTIVE | READY_FOR_REVIEW | RUN-00-001 (branch `claude/upbeat-bohr-pdz0lk`) | PASS (see §11) | Menunggu review RD-00; MySQL belum terpasang (prasyarat Phase 01) | Belum ada persetujuan APPROVED |
| 01 | [01-database-foundation.md](../implementation/01-database-foundation.md) | 00 APPROVED | RD-01 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 02 | [02-api-gateway-foundation.md](../implementation/02-api-gateway-foundation.md) | 01 APPROVED | RD-02 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 03 | [03-auth-and-user-service.md](../implementation/03-auth-and-user-service.md) | 02 APPROVED | RD-03 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 04 | [04-transport-service.md](../implementation/04-transport-service.md) | 03 APPROVED | RD-04 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 05 | [05-booking-service.md](../implementation/05-booking-service.md) | 04 APPROVED | RD-05 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 06 | [06-payment-service.md](../implementation/06-payment-service.md) | 05 APPROVED | RD-06 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 07 | [07-ticket-service.md](../implementation/07-ticket-service.md) | 06 APPROVED | RD-07 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 08 | [08-aggregation-service.md](../implementation/08-aggregation-service.md) | 07 APPROVED | RD-08 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 09 | [09-integration-and-testing.md](../implementation/09-integration-and-testing.md) | 08 APPROVED | RD-09 | ACTIVE | NOT_STARTED | — | NOT RUN | Not authorized | — |
| 10 | `10-final-audit.md` (not drafted) | 09 APPROVED + new instruction | RD-10 | DEFERRED | NOT_STARTED | — | NOT RUN | User deferred final audit | — |

**Implementation progress:** 0/10 active phases approved; 0/11 original roadmap phases approved. Do not infer progress from file count, scaffold health, or amount of code. Update counts from the table only.

## 5. Phase checkpoint checklist

This is a navigation/checkpoint index, not a replacement for the implementation PRD's full acceptance criteria. Each item starts unchecked. Mark only after the matching evidence is available. A phase cannot reach READY_FOR_REVIEW if a mandatory gate is missing.

### Phase 00 — Project Initialization (RD-00)
- [x] Design review and prerequisite decision approval, actual repo/Git and runtime audit. (keputusan INIT-D dari instruksi pengguna 2026-12-19; belum APPROVED formal)
- [x] npm workspace, exact versions and lockfile.
- [x] Nine independent Express app foundations, config validation and shared utilities (`packages/common`).
- [x] Liveness 200, readiness 503 before activation; smoke/lint/test evidence.
- [x] Environment template, sanitized report.
- [ ] User review / approval RD-00 (pending).

### Phase 01 — Database Foundation (RD-01)
- [ ] Audit MySQL instance, version, engine, constraints, permissions and non-destructive migration plan.
- [ ] Five owner schemas / 32 tables including ledgers, isolated test schemas, runtime grants and separate migration rights.
- [ ] Verify migration replay/checksum, seed idempotency, row locking, rollback and isolation.
- [ ] Pool/transaction helpers, schema manifest, grants and test evidence; no fake paid data.

### Phase 02 — API Gateway Foundation (RD-02)
- [ ] Exact 47-route registry, fixed upstreams, internal route rejection, disabled unimplemented owners.
- [ ] JWT verifier and reusable internal security helpers, rate limits, header/body validation, error mapping and tracing.
- [ ] Fixture-based routing/auth/security/timeout tests; do not claim real owner readiness from fixtures.

### Phase 03 — Auth and User (RD-03)
- [ ] Seven public and three internal contracts, register/login/profile/operator management.
- [ ] User-only credential storage and Argon2id verification; Auth stateless, approved JWT/RBAC.
- [ ] Real User DB and HTTP tests for duplicate registration, disabled user, ownership, keys and replay.

### Phase 04 — Transport (RD-04)
- [ ] Armada, layout, directed routes, schedules, publish and assignment; 18 public / 11 internal APIs.
- [ ] Snapshot and per-schedule inventory, overlap checks, transactional all-or-nothing hold/finalize/release.
- [ ] Concurrency and operation receipt evidence, no time-only release; published cancellation gate resolved or disabled with explicit scope disposition.

### Phase 05 — Booking (RD-05)
- [ ] Three public / six internal contracts, verified customer, price snapshot, passenger/seat mapping and lifecycle.
- [ ] Durable intent, idempotent hold, timeout recovery and job lease fencing.
- [ ] Real User/Transport/Booking/MySQL integration; payment/ticket integration not falsely asserted.
- [ ] Closure remains safe if downstream unavailable; no unsupported release or confirmation.

### Phase 06 — Payment (RD-06)
- [ ] Seven public / six internal contracts, one attempt per booking, stable provider order, payment fence.
- [ ] Approved sandbox methods, expiry/closure proof, signature verification, trusted payment time and HTTPS callback.
- [ ] Real Sandbox happy path, actual verified webhook, duplicate/late/unknown event handling, recovery and reconciliation.
- [ ] Booking CONFIRMED only after verified payment and exact SOLD receipt; ticket issuance remains pending until Phase 07.

### Phase 07 — Ticket & Validation (RD-07)
- [ ] Four public / seven internal contracts; all-or-nothing one ticket per booking item, stable issuance receipt.
- [ ] Stateless validation, active assigned operator, approved time window and QR privacy.
- [ ] Real paid booking to ticket, atomic check-in, replay and parallel checks; no duplicate or force issue.

### Phase 08 — Aggregation (RD-08)
- [ ] Eight public GET routes, no SQL/database ownership or mutation.
- [ ] Search, history, detail, dashboard, manifest; ownership/assignment before sensitive reads.
- [ ] Critical dependency failure and explicit partial dashboard metadata; null not zero; bounded fan-out and no unnecessary N+1.
- [ ] Real owner-service integration and sensitive-field redaction.

### Phase 09 — Integration & Testing (RD-09)
- [ ] Nine processes, five schemas, 80 business routes verified against contract.
- [ ] E2E-01–10, actual Sandbox proof, security, concurrency and restart/recovery tests.
- [ ] Migration/reseed/restore in isolated environment, time/money invariants, reproducible local performance.
- [ ] Postman collection and sanitized environment template, demo runbook, traceability and regression results.
- [ ] No unresolved critical defect; report all unexecuted tests and obtain explicit review.

### Phase 10 — Final Audit (RD-10, deferred)
- [ ] No work authorized for this phase. Create its implementation PRD and run its audit only when requested.
- [ ] Prior phases still require their own quality/security review; deferral does not equal approval for production or final release.

## 6. Execution workflow for AI Agent

1. Read AGENTS.md, this ledger, decision log, active phase PRD and only relevant normative sections. Audit actual working tree and dependencies (including `git status --short` if repo exists); preserve existing user work.
2. Confirm explicit scope, prerequisite phase approvals and required decisions. If not authorized, limit work to requested planning/audit; no business code mutation. If an authorized phase is blocked, mark BLOCKED and record the exact dependency and safe next action.
3. Open a dated run entry; set the active phase IN_PROGRESS. Establish intended files, trace IDs, acceptance criteria, risks and safe rollback boundaries before editing.
4. Implement within scope. Reuse existing code, owner contracts and tests; avoid unrelated refactors, duplicate business logic and destructive actions. No automatic commit/push/merge, deployment, provider production transaction, or DB reset.
5. Execute relevant tests on isolated environments. Record actual commands, exit codes, expected/actual outcomes and sanitized evidence, not just a verbal summary. A missing environment is NOT RUN, not PASS.
6. Audit changed code for security, reusability, data ownership and regression. Update decision log for proposed or explicitly approved changes. Any critical invariant violation blocks readiness.
7. Update the master row, checkpoint checklist, evidence and issue registers. Mark READY_FOR_REVIEW only when the gate is actually met. Present results and stop; mark APPROVED only after explicit user acceptance. Next phase requires its own instruction.

## 7. Environment baseline record (fill during Phase 00/01)

| Item | Design target | Actual observation | Evidence |
|---|---|---|---|
| Repository path / branch / HEAD | Monorepo | `/home/user/bus_service_project`, `claude/upbeat-bohr-pdz0lk` | `git status`, 2026-12-19 |
| Node.js / npm / Express version | Supported, pin actual | Node 22.23.5, npm 10.9.9, Express 5.3.0 (exact pin) | `node -v`, `package-lock.json` |
| MySQL version / host / port | MySQL 8.x candidate, local 3306 | MySQL tidak terpasang di lingkungan ini (prasyarat Phase 01) | `which mysql mysqld` kosong |
| Owner schemas and table counts | 5 / 32 | NOT VERIFIED | — |
| Process ports | 3000–3008 proposed | Bebas sebelum smoke; 9 app berjalan di 3000–3008 saat smoke lalu dihentikan | `npm run test:smoke` |
| Test DB isolation | Five separate test schemas | NOT VERIFIED | — |
| JWT keys and service identities | Approved key provisioning | NOT VERIFIED | — |
| Sandbox merchant and ingress | Sandbox only, HTTPS callback | NOT VERIFIED | — |

Only record configuration names and safe metadata. Never record passwords, actual token strings, key material, checkout URLs/token, QR identifier, or real passenger information.

## 8. Blocker and dependency register

Initial preflight gates below are planned verification items, not proven runtime failures. Set an issue to BLOCKED only for an authorized phase with an actual unmet dependency.

| ID | Phase | Gate / risk | Current condition | Safe next action | Decision ref |
|---|---|---|---|---|---|
| GATE-01 | 00 | Design and scope approval | PENDING REVIEW | Confirm active design and phase authorization | RD-D01 / DEC-005 |
| GATE-02 | 00–01 | Runtime/MySQL compatibility and access | NOT VERIFIED | Audit actual repository, runtime, MySQL and grants | RD-D02/03 |
| GATE-03 | 02–03 | JWT keys and network settings | PENDING REVIEW | Approve and provision keys without exposing secrets | RD-D07/08 |
| GATE-04 | 04 | Published schedule cancellation obligations | OPEN DESIGN | Fail closed until safe cancellation contract approved | RD-D09 |
| GATE-05 | 05–06 | Recovery configuration | PENDING REVIEW | Resolve scanner/poller defaults and verify lease semantics | RD-D05/06 |
| GATE-06 | 06 | Midtrans methods, trusted paid_at, closure and callback | NOT VERIFIED | Verify capabilities with actual Sandbox; do not assume 404 means closed | RD-D10 |
| GATE-07 | 07 | QR at-rest risk and check-in freshness | PENDING REVIEW | Approve representation and evidence window | RD-D11 |
| GATE-08 | 09 | Performance and backup evidence | NOT VERIFIED | Approve targets, rehearse restore in test environment | RD-D12 |
| GATE-09 | 02–09 | Route registry drift | NOT VERIFIED | Compare actual method/path/owner against 80 entries | RD-D13 |

## 9. Phase execution record template (copy once per run)

Use stable `RUN-<phase>-<sequence>` and `ISSUE-<phase>-<sequence>` IDs. Append rather than overwriting prior evidence. If a run spans several sessions, link the previous entry and state remaining work.

```markdown
### RUN-XX-001 — Phase XX — <name>
- Date/time (ISO 8601 with offset):
- Status: IN_PROGRESS | BLOCKED | READY_FOR_REVIEW | APPROVED
- Authorization reference (exact user message / date):
- Approved decisions and prerequisite phase refs:
- Repository/branch/HEAD or diff reference (actual):
- Environment and test mode (real local / real Sandbox / isolated fixture):

#### Scope and results
| Task ID | Planned work | Actual result / reused component | Status | Evidence |
|---|---|---|---|---|

#### Files changed
| Path | Added/modified/reused | Reason | Related PRD/API/test ID |
|---|---|---|---|

#### Validation
| Test ID / actual command | Expected | Actual (exit code/HTTP/assertion) | PASS/FAIL/NOT RUN | Mode / evidence path |
|---|---|---|---|---|

#### Traceability
| FR/NFR/BR/BP | PUB/INT/owner | Source path | Test ID | Evidence |
|---|---|---|---|---|

#### Risks, blockers, deferred tests
| Issue ID | Severity | Condition and impact | Next action / owner | Decision ID | Status |
|---|---|---|---|---|---|

#### Definition of Done
- [ ] All mandatory acceptance criteria in the phase PRD satisfied.
- [ ] Relevant actual tests and regressions passed, evidence sanitized.
- [ ] No critical business/security violation or unapproved changes.
- [ ] Documentation, progress and decision ledger synchronized.
- [ ] Outstanding items and rollback boundaries documented.

#### Approval checkpoint
- Gate RD-XX outcome:
- Test summary (counts PASS/FAIL/NOT RUN, no double-counting):
- User review requested:
- Actual user approval reference: —
- Approved residual risks (if any): —
- Next permitted action: stop; wait for explicit authorization.
```

## 10. Test evidence and traceability rules

- Record source IDs from PRD-01 (FR/NFR), PRD-02 (BR), PRD-03 (ARCH-T), PRD-04 (DB-T), PRD-05 (API-TEST/PUB/INT), PRD-06 (SEC-T), PRD-07 (BP) and PRD-08 (RD/E2E). Use the phase PRD's exact IDs, not invented aliases.
- Evidence can be a sanitized test report, CLI output, query row counts, provider status fact, correlation ID or relative artifact path. Proposed location `docs/testing/evidence/<run-id>/` or ignored local artifacts; create only when actual evidence exists and approved retention permits it.
- Count distinct executed test cases; mark reruns and distinguish fixture from live MySQL/Sandbox. When a test has multiple assertions, report assertion coverage separately from test-case counts. Preserve failures and report the latest result with linkage to earlier attempts.
- Mandatory NOT RUN or FAIL prevents READY_FOR_REVIEW unless the underlying requirement is explicitly changed through approved decision and corresponding tests; no waiver of double booking, payment integrity, ticket uniqueness, access control or database ownership.
- Log performance environment, dataset, concurrency, sample count and metrics; do not use mock provider latency as Sandbox evidence. Record no secret/PII in evidence.

## 11. Execution history and approval history

| Entry | Date | Event | Implementation impact | Approval evidence |
|---|---|---|---|---|
| DOC-INIT-01 | 2026-12-16 | Main docs, design PRDs and Phase 00–09 specifications drafted; progress/decision files initialized | None recorded | User requested documentation, not implementation |
| DOC-INIT-02 | 2026-12-16 | Phase 10 specification/audit deferred | Phase 10 NOT_STARTED; no claim of final audit completion | User: “Final audit kita skip saja dulu, kita masuk ke prd apa lagi?” |

| RUN-00-001 | 2026-12-19 | Phase 00 dieksekusi: npm workspaces, ESM, 9 scaffold app, `packages/common`, ESLint, `node:test`. Lint PASS; unit tests PASS (9 app × 1 + common 4); `test:smoke` 9/9 PASS (live 200, ready 503); config invalid → exit 1; port conflict (EADDRINUSE) → exit 1; `npm ci` pada salinan bersih + lint + test PASS; tidak ada flag bypass; `.env` di-ignore, `.env.example` terlacak | Status READY_FOR_REVIEW, bukan APPROVED. Test belum dijalankan: SIGINT/SIGTERM graceful shutdown otomatis (hanya diverifikasi manual via smoke SIGTERM) | Instruksi pengguna 2026-12-19 untuk memulai fase roadmap |

No execution run, actual test result, phase acceptance, commit, or repository modification is recorded at initialization. Append new events and explicit approvals; do not backfill invented history.

## 12. Current handoff

Before implementing Phase 00: review decision log; resolve decisions required for that phase; inspect actual repository; obtain explicit implementation instruction. Keep `development-progress.md` and `decision-log.md` synchronized. A successful documentation checkpoint never constitutes a successful system test. No Phase 10 audit or optional SKILL.md is included in the current task.
