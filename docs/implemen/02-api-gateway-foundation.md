# Phase 02 — API Gateway Foundation

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/02-api-gateway-foundation.md` |
| Status | READY_FOR_REVIEW — specification, not implementation evidence |
| Previous | `01-database-foundation.md` (Phase 01 must be APPROVED) |
| Next | `03-auth-and-user-service.md` |
| Gate | RD-02 |
| Technology | Node.js, Express.js, REST/JSON, RS256 JWT, MySQL only in persistence owners |
| Scope | Explicit ingress, reusable security/HTTP foundation, isolated proxy harness, no business endpoints implemented |

## 1. Objective

Bangun API Gateway pada port 3000 sebagai satu pintu masuk publik sistem pemesanan tiket travel dan bus single operator. Gateway menerima request pelanggan, admin, operator dan callback provider, memvalidasi bentuk request dan identitas sesuai kebijakan rute, mengarahkan request kepada pemilik domain yang tepat, dan meneruskan hasil secara aman. Delapan microservices tetap independen; gateway bukan service bisnis tambahan, tidak memiliki database, tidak menetapkan harga, menahan kursi, mengubah pembayaran atau menerbitkan tiket.

Pada fase ini Auth/User dan owner bisnis belum diimplementasikan. Hasil yang ditargetkan adalah gateway yang dapat dibuktikan melalui upstream fixture HTTP dan key test terisolasi. Jangan memalsukan respons produksi atau menandai rute bisnis siap. Integrasi Auth aktual menjadi gate Phase 03 dan aktivasi owner lain mengikuti fase masing-masing. Dokumen ini bukan perintah untuk menjalankan fase; tunggu instruksi pengguna.

## 2. Prerequisites and approved decisions

- [ ] Pengguna secara eksplisit meminta eksekusi Phase 02 dan Phase 00–01 berstatus APPROVED dengan bukti aktual.
- [ ] Audit repository, perubahan pengguna, package-lock, runtime, struktur workspace, config dan test baseline; tidak reset/stash/commit/push tanpa izin.
- [ ] PRD-05 §2–3, §5–11, §12 dan PRD-06 §3, §5–6, §10 ditinjau; konflik dicatat dan disetujui sebelum perubahan kontrak.
- [ ] Persetujuan RD-D07 untuk baseline RS256, access token dan service assertion; tidak membuat secret sendiri untuk runtime tanpa persetujuan.
- [ ] Port 3000 dan target loopback diketahui, test memakai ephemeral port; tidak menghentikan proses milik pengguna.
- [ ] Test key dan fixture terisolasi dari runtime, tidak memerlukan kredensial MySQL atau Midtrans untuk Gateway.

| ID | Decision / proposed default | Source / verification |
|---|---|---|
| GW-D01 | Explicit method + path allowlist, 47 PUB routes; no wildcard or internal proxy | PRD-05 |
| GW-D02 | Access JWT RS256, maks. 28800 s (DEC-040; semula 900 s), tolerance <=5 s; public-key-only gateway | PRD-06, RD-D07 |
| GW-D03 | Separate service/actor JWS helper, no domain signing capability in Gateway | PRD-06 §5 |
| GW-D04 | Loopback default, trust proxy off, exact configured origins; no CORS if none | PRD-06 §6 |
| GW-D05 | Route body caps 8/64/256 KiB, query <=4 KiB; bounded headers/depth/keys | PRD-06; parser tests |
| GW-D06 | Fixed targets; no redirects, no automatic retries at gateway | PRD-05/06 |
| GW-D07 | Gateway deadline proposed 8 s read, 15 s command, 25 s payment/webhook; tune against actual owner budget | RD-02; PRD-03/05 |
| GW-D08 | Local in-memory bounded rate limiter; limits PRD-06, configurable | RD-D07 |
| GW-D09 | Enabled owner list defaults empty for business routes; test overrides separate from runtime | RD-02; proposed activation mechanism |
| GW-D10 | Preserve canonical relative resource Location, no-store sensitive responses, provider ACK exception | PRD-05 |

Defaults are proposed where not fixed in source. In particular timeout and activation controls are not previously approved implementation facts. Record resolved settings in decision log; if prerequisites missing, perform permitted read-only audit and mark BLOCKED. Do not loosen verification to make tests pass.

## 3. Reference documents and traceability

| Reference | Usage |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Scope, source of truth, approval and coding standards |
| [README.md](../../README.md) | Baseline architecture and local developer workflow |
| [PRD-00](../prd/00-project-overview.md) | Project baseline |
| [PRD-01](../prd/01-product-requirements.md) | FR-INF, actor requirements |
| [PRD-02](../prd/02-business-rules.md) | Domain invariants; no business logic at gateway |
| [PRD-03](../prd/03-system-architecture.md) | Gateway, topology, ARCH-T03/04 |
| [PRD-04](../prd/04-database-architecture.md) | Database ownership; no gateway DB |
| [PRD-05](../prd/05-api-contract.md) | PUB-01–47, INT routes, HTTP contract, API-TEST |
| [PRD-06](../prd/06-security-architecture.md) | JWT, service assertions, HTTP security, SEC-T |
| [PRD-07](../prd/07-business-process-flow.md) | BP flows and correlation |
| [PRD-08](../prd/08-development-roadmap.md) | RD-02, decisions and phase dependency |
| [Phase 00](00-project-initialization.md) | Workspace, config, health and shared utilities |
| [Phase 01](01-database-foundation.md) | Approved database foundation; gateway remains DB-free |


Gate RD-02 covers FR-INF-01–04, API-TEST-01/36/38, ARCH-T03/04, SEC-T18/32–34. FR-INF-05/06 foundation subset, SEC-T08–10/19–24/47/49 helper/fixture subset only. Real active-user checks, DB isolation, Argon2, provider signature, booking idempotency and domain authorization are deferred to their owner phases. Record exact test coverage, never report full upstream functionality based on mock.

## 4. Scope and out of scope

| In scope | Out of scope |
|---|---|
| Gateway explicit route registry and fixed upstream selection | Implementing 47 business handlers or 33 internal handlers |
| Public JWT verification, role gate, identity/header sanitization | Real login, token issuance, account DB lookup, refresh token |
| Reusable internal JWS primitives and verifier test harness | Giving Gateway a service signing key or caller scope |
| Strict HTTP parsing, route limits, rate limiting, CORS | Redis, distributed limiter, message broker, new service |
| Error/response proxy, deadlines, trace IDs, readiness | Domain recovery worker, payment processing, SQL |
| Isolated HTTP fixtures, automated tests, Postman gateway examples | Opening webhook tunnel or contacting Midtrans |
| Configuration validation, audit and documentation | Frontend, production deploy or network changes |

## 5. Pre-implementation audit

| Check | Evidence / action |
|---|---|
| Existing gateway and shared package | Inventory files/exports and reuse app/server/env/error/logger/health helpers from Phase 00. |
| Dependency baseline | Inspect pinned Node/Express and ESM compatibility; reuse established JOSE/validation library if present. |
| Previous gate | Read progress/decision records and Phase 01 evidence; do not rerun provisioning or DDL. |
| Port and network | Inspect 3000–3008 non-destructively; no external binding or arbitrary proxy host. |
| Contract | Compare 47 IDs, methods, paths, role policies and owner mapping with PRD-05. |
| Key/config | Audit file permissions, ignore patterns and env presence only; never print key values. |
| Tests | Run existing baseline as permitted; record failures before changing code. |

If test tooling or runtime is unavailable, report exact blocker; do not invent PASS. Prefer minimal dependency changes with lockfile diff; no unrequested package upgrades.

## 6. Technical specification and owner contracts

### 6.1 Topology and registry

```mermaid
flowchart LR
    C[Customer / Admin / Operator / Postman] --> G[Gateway :3000]
    M[Midtrans callback - Phase 06] -.-> G
    G --> A[Auth :3001]
    G --> U[User :3002]
    G --> R[Transport :3003]
    G --> B[Booking :3004]
    G --> P[Payment :3005]
    G --> T[Ticket :3006]
    G --> V[Validation :3007]
    G --> Q[Aggregation :3008]
    C -. denied .-> I[Internal API / database]
```

Gateway only forwards `/api/v1` explicitly registered paths to the same public path on the selected owner; never translate into `/internal/v1`. Service-to-service calls use fixed internal clients separately, not gateway. Table uses canonical owner app names (port mapping from PRD-03). Business owner activation defaults disabled; route registry is static, availability separate. In test, inject fixture origins through a test-only config constructor (not client data); runtime cannot select mock target or bypass auth. Do not introduce a discovery service.

| Owner | Default local origin | Activation phase |
|---|---|---|
| auth-service | http://127.0.0.1:3001 | 03 |
| user-service | http://127.0.0.1:3002 | 03 |
| transport-service | http://127.0.0.1:3003 | 04 |
| booking-service | http://127.0.0.1:3004 | 05 |
| payment-service | http://127.0.0.1:3005 | 06 |
| ticket-service | http://127.0.0.1:3006 | 07 |
| ticket-validation-service | http://127.0.0.1:3007 | 07 |
| aggregation-service | http://127.0.0.1:3008 | 08 |

### 6.2 Complete public route manifest (47)

All paths below relative to `/api/v1`. Manifest is derived from PRD-05; each row maps to exactly one explicit route. `Guest` means no JWT required; login/register do not use incoming user identity. `Optional JWT` accepts no bearer or validates bearer if supplied; no fallback to guest on invalid bearer. `Provider` means no customer JWT, separate provider verification by Payment in Phase 06. Admin/customer/Operator roles are coarse checks, not ownership/assignment checks. `Key` indicates required public Idempotency-Key per PRD-05; payment init is idempotent through booking identity, not a new required key. *Profile mutation limit proposed 30/min/user; review before implementation, not a previous requirement.*

| ID | Method | Path | Owner | Auth policy | Rate bucket | Key |
|---|---|---|---|---|---|---|
| PUB-01 | POST | `/auth/register` | auth-service | Guest | Register | Yes |
| PUB-02 | POST | `/auth/login` | auth-service | Guest | Login | — |
| PUB-03 | GET | `/users/me` | user-service | Any authenticated | Protected read | — |
| PUB-04 | PATCH | `/users/me` | user-service | Any authenticated | Profile mutation* | — |
| PUB-05 | POST | `/admin/users/operators` | user-service | Admin | Admin mutation | Yes |
| PUB-06 | GET | `/admin/users/operators` | user-service | Admin | Protected read | — |
| PUB-07 | PATCH | `/admin/users/operators/:id/status` | user-service | Admin | Admin mutation | — |
| PUB-08 | POST | `/admin/fleets` | transport-service | Admin | Admin mutation | — |
| PUB-09 | GET | `/admin/fleets` | transport-service | Admin | Protected read | — |
| PUB-10 | GET | `/admin/fleets/:id` | transport-service | Admin | Protected read | — |
| PUB-11 | PATCH | `/admin/fleets/:id` | transport-service | Admin | Admin mutation | — |
| PUB-12 | PUT | `/admin/fleets/:id/layout` | transport-service | Admin | Admin mutation | — |
| PUB-13 | POST | `/admin/routes` | transport-service | Admin | Admin mutation | — |
| PUB-14 | GET | `/admin/routes` | transport-service | Admin | Protected read | — |
| PUB-15 | GET | `/admin/routes/:id` | transport-service | Admin | Protected read | — |
| PUB-16 | PATCH | `/admin/routes/:id` | transport-service | Admin | Admin mutation | — |
| PUB-17 | POST | `/admin/schedules` | transport-service | Admin | Admin mutation | — |
| PUB-18 | GET | `/admin/schedules` | transport-service | Admin | Protected read | — |
| PUB-19 | GET | `/admin/schedules/:id` | transport-service | Admin | Protected read | — |
| PUB-20 | PATCH | `/admin/schedules/:id` | transport-service | Admin | Admin mutation | — |
| PUB-21 | POST | `/admin/schedules/:id/publish` | transport-service | Admin | Admin mutation | — |
| PUB-22 | POST | `/admin/schedules/:id/cancel` | transport-service | Admin | Admin mutation | — |
| PUB-23 | GET | `/admin/schedules/:id/operators` | transport-service | Admin | Protected read | — |
| PUB-24 | PUT | `/admin/schedules/:id/operators/:operator_id` | transport-service | Admin | Admin mutation | — |
| PUB-25 | DELETE | `/admin/schedules/:id/operators/:operator_id` | transport-service | Admin | Admin mutation | — |
| PUB-26 | GET | `/trips` | aggregation-service | Optional JWT | Search | — |
| PUB-27 | GET | `/trips/:schedule_id` | aggregation-service | Optional JWT | Search | — |
| PUB-28 | GET | `/trips/:schedule_id/seats` | aggregation-service | Optional JWT | Search | — |
| PUB-29 | POST | `/bookings` | booking-service | Customer | Booking command | Yes |
| PUB-30 | GET | `/bookings/:booking_id/status` | booking-service | Customer/Admin | Protected read | — |
| PUB-31 | POST | `/bookings/:booking_id/cancel` | booking-service | Customer | Booking command | — |
| PUB-32 | POST | `/bookings/:booking_id/payment` | payment-service | Customer | Booking command | — |
| PUB-33 | GET | `/bookings/:booking_id/payment` | payment-service | Customer | Protected read | — |
| PUB-34 | GET | `/admin/payments` | payment-service | Admin | Protected read | — |
| PUB-35 | GET | `/admin/payments/:payment_id` | payment-service | Admin | Protected read | — |
| PUB-36 | GET | `/admin/payment-cases` | payment-service | Admin | Protected read | — |
| PUB-37 | GET | `/admin/payment-cases/:case_id` | payment-service | Admin | Protected read | — |
| PUB-38 | POST | `/webhooks/midtrans` | payment-service | Provider | Webhook | — |
| PUB-39 | GET | `/bookings/:booking_id/tickets` | ticket-service | Customer | Protected read | — |
| PUB-40 | GET | `/tickets/:ticket_id` | ticket-service | Customer | Protected read | — |
| PUB-41 | POST | `/operator/tickets/validate` | ticket-validation-service | Operator | Scan | — |
| PUB-42 | POST | `/operator/tickets/check-in` | ticket-validation-service | Operator | Scan | Yes |
| PUB-43 | GET | `/bookings` | aggregation-service | Customer | Protected read | — |
| PUB-44 | GET | `/bookings/:booking_id` | aggregation-service | Customer/Admin | Protected read | — |
| PUB-45 | GET | `/admin/bookings` | aggregation-service | Admin | Protected read | — |
| PUB-46 | GET | `/admin/dashboard` | aggregation-service | Admin | Protected read | — |
| PUB-47 | GET | `/operator/schedules/:schedule_id/manifest` | aggregation-service | Operator | Protected read | — |


No implicit HEAD, OPTIONS, trailing-slash alias, case-insensitive or wildcard route dispatch. CORS preflight only for an approved origin and allowed path/method/headers, never forwarded. Known path wrong method => 405 and safe Allow where applicable; unknown or internal path => 404, malformed target => 400. Disable automatic Express behavior that bypasses method gate. Validate UUID path parameters before forwarding, reject invalid IDs. Route `/bookings/:booking_id/status` GET -> Booking; `/bookings/:booking_id/payment` GET/POST -> Payment; `/bookings/:booking_id/tickets` GET -> Ticket; `/bookings/:booking_id` GET -> Aggregation. `/bookings` GET -> Aggregation, POST -> Booking. Do not route by prefix alone. Exact query/payload field rules remain PRD-05; implement generic validation and route-specific cheap checks, leave authoritative domain validation to owner. No extra public endpoints.

### 6.3 Request pipeline

```mermaid
flowchart TD
    A[HTTP request] --> B[Request ID and safe target/header checks]
    B --> C{Explicit method and path?}
    C -->|No| X[400 / 404 / 405]
    C -->|Yes| D[Route policy and IP limiter]
    D --> E[Bounded body and query validation]
    E --> F[Access JWT and role if applicable]
    F --> H[Actor rate limit and idempotency header validation]
    H --> I{Owner enabled?}
    I -->|No| J[503 unavailable]
    I -->|Yes| K[Fixed-origin proxy with deadline]
    K --> L[Validate response and allowed headers]
    L --> M[Return owner result or safe error]
```

Middleware order can optimize rejection before parsing large bodies provided tests prove same security semantics. Assign identifiers early even on errors. Reject ambiguous raw targets before any normalization: absolute-form URI, malformed percent escape, encoded slash/backslash, literal backslash, dot segments or encoded traversal, double-encoded ambiguous path, control characters, repeated slash; never re-decode at proxy. Query values are distinct from path; enforce length, safe decoding, duplicate scalar key/unknown key restrictions per endpoint, no arbitrary URL. Use raw header inspection for duplicate Authorization, Host, Content-Type, Content-Length, Transfer-Encoding and Idempotency-Key as applicable; reject conflicting framing and method override. Node HTTP parser may reject invalid framing before Express; record safe actual behavior (connection close acceptable for invalid framing, not a false JSON guarantee). Strip client internal/service/actor identity and forwarded headers; deny spoofed route. Do not pass arbitrary `Host`, Cookie, proxy credentials or hop-by-hop headers. Gateway generates canonical IDs (UUID v4 recommended) and forwards only allowlisted fields. Preserve verified original access bearer on protected/optional routes, drop unrelated bearer on guest/provider routes. No trusted X-User-ID or X-Role.

Headers: allow Content-Type, Accept, Authorization when applicable, Idempotency-Key when relevant, and generated X-Request-Id / X-Correlation-Id. Request IDs unique per attempt; correlation IDs server-generated for ingress and propagated across downstream attempts/worker using source contract. A client-supplied trace ID is never authority; use generated value or validate per approved policy. Limit length and character set. Do not forward arbitrary client trace context into privileged scope. `Accept` defaults JSON; reject unsupported media expectations using agreed error contract. Use no request body for GET/DELETE, including chunked nonempty requests. Require application/json (UTF-8) for JSON commands, including empty object where contract requires. Do not auto-inflate compressed bodies in MVP (reject unsupported encoding). Apply 8 KiB auth/register/login cap, 256 KiB fleet layout, 64 KiB other JSON and webhook, query <=4 KiB. Enforce limits on bytes streamed even when length absent; choose bounded headers, depth, keys and array limits (proposed 16 KiB headers, depth 16, 512 keys total, adjustable to layout/provider fixtures). Validate duplicate JSON keys before standard parse; use tested parser or equivalent proven tokenizer, never regex alone. Reject prototype pollution keys recursively and unsafe numeric values. Preserve exact received bytes for forwarding validated JSON, particularly provider strings `gross_amount`, `status_code`, `signature_key`; do not coerce or reserialize provider body. Reject malformed JSON with stable envelope. Field-level business checks remain owner authoritative.

### 6.4 Access JWT verification

Reuse one pure verifier in shared package, loaded using approved local public key registry. Use maintained JOSE library compatible with actual runtime, not handwritten RSA verification. Gateway has only public keys. Header `alg=RS256`, `typ=at+jwt`, local known `kid`, RSA >=2048 bit. Claims `iss=travel-booking-auth`, `aud=travel-booking-api` exact string, `sub` and `jti` canonical UUID v4, `role` CUSTOMER/ADMIN/OPERATOR, integer `iat`, `nbf`, `exp`, `exp-iat=900`, valid temporal bounds with max 5 s clock tolerance; reject future issuance or invalid ordering. Maximum bearer token length proposed 4096 bytes. Reject unknown kid, none, HS/RS substitution, remote key headers (`jku`, `x5u`, embedded `jwk`), unsupported critical header and wrong type. Never decode-only auth. Fail startup or readiness safely for invalid/missing key configuration; do not enable protected routes without verifier. No production key material in fixture. Login issuance and active identity check are Phase 03. Owner re-verifies JWT and active user role/status on every protected request, then checks resource owner/assignment; Gateway does not query User DB or trust role header. Revocation behavior not proven here.

### 6.5 Internal service and actor assertion primitives

Implement reusable helpers with explicit key injection, without wiring signer into gateway. Follow PRD-06 §5 exactly: service JWS RS256 `typ=svc+jwt`, `iss=sub=caller app`, `aud=destination`, exact INT scope, `htm`, `htu` raw path+query, `bh` base64url SHA-256 raw body, `ah` hash actor JWS or null, integer time claims lifetime <=60 s, `jti` UUID. Receiver checks signature/type/key registry, freshness, target, method, raw bytes, actor binding, route ID and caller allowlist. Compare decoded hash bytes constant-time with equal lengths. Never take target/key lookup URL from untrusted claims. Actor JWS `typ=actor+jwt` with `iss`, `sub`, `role`, `aud`, `scope`, `ath` hash original access JWT, times bounded to both 60 s and access expiry, `jti`; bind caller, actor and bearer, verify all separately. Fresh assertions per HTTP attempt; operation IDs remain stable. Service-only and delegated-actor modes explicit; no fake actor for recovery. PRD-05 INT-01–33 define receiver permissions; owner wiring deferred. Do not implement global nonce storage or claim one-time replay protection. Gateway must not load any service/private signing key, mint actor assertions, or call internal domain endpoints. Test signer in isolated harness or future owner only; no test bypass in runtime code.

### 6.6 Rate limiting and transport

| Class | Proposed default from PRD-06 | Phase 02 behavior |
|---|---|---|
| Login | 10/min/IP; 5/min/account | IP at gateway; account throttle / Argon2 concurrency at User Phase 03; no plaintext email keys |
| Register | 5/min/IP | Separate bucket |
| Search | 60/min/IP | Includes trips/seats, optional auth |
| Protected read | 120/min/user | Verified sub, not raw header |
| Booking create/payment init/cancel | 10/min/user per operation group | Separate bounded buckets; no automatic retry |
| Admin mutation | 30/min/admin | Verified role/sub |
| Scan/check-in | 60/min/operator | Shared scan class, verify assignment at owner |
| Webhook | 120/min/IP | Separate bucket, no customer JWT; tune Phase 06 |
| Internal | 120/min/caller/scope | Helper policy/test only; receiver wiring later |

Use process-local bounded map with expiry/eviction that does not silently allow abuse when full; fail safely with 429/503 as approved. Return Retry-After seconds when known. Apply pre-auth IP bound for invalid-token floods (threshold proposed, tune). Trust remote socket address unless exact controlled ingress approved; no trust proxy=true default. Document IPv4/IPv6 normalization and NAT limitation. Rate limit not business correctness: restart resets counters, durable owner idempotency still required. No Redis. CORS disabled by default; exact origin allowlist when enabled, no wildcard credentials, no cookie session, no origin-based authentication. Disable X-Powered-By; helmet or equivalent security response headers. Loopback HTTP for local demo only, TLS required across untrusted networks. No tunnel now.

### 6.7 Safe proxy and response behavior

Fixed validated origins from config only (http loopback for dev; https/private reviewed for deployment), no path/query/userinfo/fragment in origin, no redirects, no client supplied destination. Build outbound path from matched canonical path and validated parameters/query, preserve raw validated provider body; assert final origin matches configured target. Use bounded HTTP client and AbortController/deadline, close resources on cancellation; cancellation cannot prove downstream rollback. Strip hop-by-hop headers in both directions, including headers named by Connection; do not forward cookies or internal URLs. Bound upstream body bytes (proposed 1 MiB; verify pagination/manifest). Require expected JSON/envelope for API and preserve allowed statuses (including 202 durable, 409, 422, 429, etc.). Preserve owner public error code/message only when conforms safe contract; reject malformed/unexpected type/status or redirect with 502. Do not fabricate a domain response. Allow response Content-Type, canonical public relative Location, Retry-After, safe cache headers and canonical tracing IDs; reject absolute/internal Location and sanitize error details. Gateway must not inspect/log raw token, checkout URL, QR, password or PII; sensitive responses no-store. Provider ACK `{ "received": true }` is forwarded only if Payment returns valid 200 durable ACK; no gateway-generated ACK.

| Condition | Response |
|---|---|
| Invalid path/JSON/header/id | 400 with agreed error code |
| Missing/invalid JWT | 401 AUTH_REQUIRED / INVALID_TOKEN |
| Role denied | 403 FORBIDDEN |
| Unknown/internal route | 404 NOT_FOUND |
| Known path wrong method | 405 METHOD_NOT_ALLOWED |
| Body too large / wrong content type | 413 / 415 |
| Rate limit | 429 + Retry-After if known |
| Owner disabled / refused connection | 503 UPSTREAM_UNAVAILABLE |
| Invalid upstream response / redirect | 502 UPSTREAM_INVALID_RESPONSE |
| Deadline exceeded | 504 UPSTREAM_TIMEOUT |
| Unexpected local error | 500 sanitized envelope |

Use exact PRD-05 error codes rather than introduce synonyms. No automatic retries of any proxy request, even GET in this phase; client/owner retry policy outside gateway. Timeout of mutation is ambiguous, not a failed booking; `retryable` true only when same durable operation or safe read can be repeated. Never create new booking or payment on timeout. Deadline budget proposals above must be reconciled with downstream 3 s per internal call, 5 s aggregation, 10 s provider; leave sufficient bounded margin, return durable 202 from owner when required, never synthesize 202. Separate ingress request receive timeout (slowloris protection) from upstream deadline; tune and test abort during response body. No DB connection held at gateway.

### 6.8 Configuration, lifecycle and health

Reuse Phase 00 env loader. Do not duplicate keys or load root secret bundle. Proposed new names only if no equivalent existing setting:

```dotenv
PORT=3000
HOST=127.0.0.1
ACCESS_JWT_PUBLIC_KEYS_FILE=
ALLOWED_ORIGINS=
TRUSTED_PROXY=
AUTH_SERVICE_URL=http://127.0.0.1:3001
USER_SERVICE_URL=http://127.0.0.1:3002
TRANSPORT_SERVICE_URL=http://127.0.0.1:3003
BOOKING_SERVICE_URL=http://127.0.0.1:3004
PAYMENT_SERVICE_URL=http://127.0.0.1:3005
TICKET_SERVICE_URL=http://127.0.0.1:3006
TICKET_VALIDATION_SERVICE_URL=http://127.0.0.1:3007
AGGREGATION_SERVICE_URL=http://127.0.0.1:3008
GATEWAY_ENABLED_OWNERS=
GATEWAY_READ_TIMEOUT_MS=8000
GATEWAY_COMMAND_TIMEOUT_MS=15000
GATEWAY_PAYMENT_TIMEOUT_MS=25000
```

Validate numeric bounds, exact owner enum list, origins and trusted proxy config at startup, redact values on failure. If no configured key ring, protected verifier not ready and Gateway readiness 503; test key configuration explicitly separate. No `DB_*`, `MIDTRANS_*`, `ACCESS_JWT_PRIVATE_KEY_FILE`, `SERVICE_SIGNING_KEY_FILE` in gateway environment. Service helper config names for future owners follow PRD-06, no actual key generation for runtime without approval. `GET /health/live` returns 200 `{ "status": "UP" }` if process serving. `GET /health/ready` local operational returns 200 only when gateway routing/config/verifier is ready; 503 otherwise. Does not require all future owners live, no DB/provider probe, no secret/owner list. Only liveness externally exposed: a local-only readiness check may be called directly by developer; any future external ingress must explicitly deny readiness (loopback reverse proxy alone is not proof of local caller). Do not forward owner health. Owner activation separate and fails safely when unavailable; scaffold readiness remains 503 until corresponding phase. Graceful shutdown stops accepting requests and aborts/drains bounded in-flight calls, clears limiter timers. No actual service readiness fabricated.

### 6.9 Observability and code quality

Use structured logger with method, route ID/template, owner, request/correlation ID, status, duration and safe error code; no raw URL query, raw body, token, provider response, PII, SQL or key path. Sanitize attacker-controlled values, bound logging, preserve IDs across proxy errors. Capture upstream timing and timeout reason internally, not stack to client. Do not duplicate response factories or config parsing. Keep registry declarative and immutable, matcher and validation pure/testable, proxy adapter isolated. Prefer explicit dependency injection for tests over NODE_ENV bypass. Shared package only generic security/HTTP code, no business domain logic.

## 7. Directory and file structure

Adapt to existing Phase 00 structure; no parallel implementations. Suggested target:

```text
apps/api-gateway/
  package.json
  .env.example
  src/
    app.js
    server.js
    config/env.js
    config/upstreams.js
    routes/health.routes.js
    routes/public-registry.js
    routes/public-router.js
    middlewares/request-guard.js
    middlewares/access-auth.js
    middlewares/rate-limit.js
    middlewares/body-policy.js
    clients/upstream-proxy.js
  tests/
    routing.test.js
    proxy.test.js
    security.test.js
    health.test.js
packages/common/src/
  http/                 # reuse existing response/error/trace utilities
  security/access-jwt.js
  security/service-jws.js
  security/actor-jws.js
  security/key-registry.js
packages/common/tests/
  jwt.test.js
  service-assertion.test.js
tests/gateway/fixtures/ # HTTP test owners on ephemeral ports, test keys in temp dir
postman/                # gateway foundation smoke examples, no secret environment export
```

Names illustrative. Avoid empty directories. Fixture code not imported by runtime entry point; key files generated in temp location and cleaned up. Keep dependencies in owning workspaces and root lockfile. Add no extra application process to production topology.

## 8. Ordered implementation tasks

| ID | Work | Required evidence |
|---|---|---|
| GW-I01 | Audit and resolve decisions | Baseline test, file inventory, prerequisite gate |
| GW-I02 | Registry, owner config and activation policy | 47 unique method/path entries and role mapping parity |
| GW-I03 | Target/header/body/query guard | Malformed target, duplicate keys, bytes and header test proof |
| GW-I04 | Access JWT verification and role policies | Positive/negative key fixtures, no private key in gateway |
| GW-I05 | Internal and delegated actor JWS primitives | Signed body/path/actor binding and caller denial tests |
| GW-I06 | Rate limiting, CORS, safe headers | Separate buckets, bounded map, preflight tests |
| GW-I07 | Proxy adapter and error mapping | HTTP fixtures, response limits, timeout/abort, no retry |
| GW-I08 | Health, lifecycle, logging | Readiness vs liveness, sanitized logs, shutdown |
| GW-I09 | Automated route/security/HTTP integration tests | Actual runner output and upstream call counters |
| GW-I10 | Documentation and demo smoke | README/scripts as actually usable, safe Postman examples |
| GW-I11 | Clean code/security audit and checkpoint | Diff scope, evidence matrix, decision/progress update; stop |

## 9. Business rules and transaction boundaries

Gateway does not own resource state or transaction. Customer ownership, operator assignment, current account role/status, price, schedule, expiry, finalization and ticket usage checked by authoritative owner. No `customer_id`/role injection trusted. Preserve idempotency keys for PUB-01/05/29/42; check format 16–128 ASCII `[A-Za-z0-9_-]`, check-in UUID v4, reject missing or duplicate. No generation of replacement key or dedupe in memory. Same key retries directed to same owner. Do not hold any business locks. A 503/504 never releases seats or proves payment failed. Gateway cannot mark paid/confirmed or simulate provider response. User-facing `202` only forwarded from owner when valid. Guest search not guarantee seats. Do not cache private response or fake empty list on unavailable owner. No phase changes to the five DB schemas.

## 10. Security requirements

| ID | Requirement |
|---|---|
| GW-S01 | Default deny routes and caller scope; no internal proxy, traversal or override |
| GW-S02 | Explicit JWT verification and separate key rings, public-only gateway |
| GW-S03 | Strip spoof headers, allowlist outbound request/response headers |
| GW-S04 | Fixed origins, no redirects, bounded timeout/body/concurrency; no SSRF |
| GW-S05 | Role checks at gateway plus future owner authorization; provider route separate |
| GW-S06 | Strict JSON with duplicate-key protection, bounded parsing, no unsafe query |
| GW-S07 | Rate limit with bounded storage; no in-memory business authority |
| GW-S08 | Key/secret files ignored, no secret logs, safe public errors and no-store |
| GW-S09 | Loopback/private bind, approved TLS ingress only, CORS exact |
| GW-S10 | Test fixtures never reachable in normal runtime; no signing key or DB credential gateway |

## 11. Testing scenarios and evidence expectations

Use actual HTTP fixture servers, test keys generated at runtime, frozen/controlled clock when testing expiry, and ephemeral ports. Capture invocation counts and sanitized response metadata, including zero calls when denied. Run existing regression suite and lint as available; no real provider/DB calls needed. Use fake clock for rate boundaries, real bounded timeout for HTTP abort, avoid flaky sleep. Test commands aligned to repository scripts, record exact invocation and exit code. Status PASS/FAIL/BLOCKED/DEFERRED per assertion; separate fixture vs real owner evidence.

| Test ID | Scenario | Expected |
|---|---|---|
| GW-T01 | Route parity all PUB-01–47 | 47 unique routes; owner/method/role exact, no hidden route |
| GW-T02 | Booking route overlap GET/POST and suffixes | Correct owner for all seven method/path variants; no prefix capture |
| GW-T03 | Internal paths incl encoded traversal | 400/404, zero outbound requests |
| GW-T04 | Unknown path / method / implicit HEAD | 404/405, no dispatch |
| GW-T05 | Trailing slash / case / duplicate slash | Denied as noncanonical |
| GW-T06 | Absolute URI, encoded separators, backslash, invalid escapes | 400; no arbitrary outbound destination |
| GW-T07 | Duplicate security headers / conflicting framing | Rejected, no upstream; HTTP parser may close connection |
| GW-T08 | Spoof service, actor, role and forwarding headers | Stripped or rejected; no identity elevation |
| GW-T09 | Valid access token and permitted role | Fixture receives unchanged bearer; correct route |
| GW-T10 | No bearer on protected route | 401; no dispatch |
| GW-T11 | Expired / not-yet-valid / excessive lifetime token | 401; no dispatch |
| GW-T12 | Tampered JWT, none, HS/RS confusion | 401 |
| GW-T13 | Unknown kid, issuer, audience, typ, remote key header | 401; no remote key lookup |
| GW-T14 | Invalid UUID/role claim and malformed bearer | 401 |
| GW-T15 | Customer calls admin; admin calls customer checkout | 403; no dispatch |
| GW-T16 | Guest search and optional valid/invalid JWT | Guest and valid accepted; invalid rejected |
| GW-T17 | Guest login/register and provider callback | No customer JWT required; provider not treated as user |
| GW-T18 | Missing/malformed/repeated idempotency key | 400; valid key forwarded unchanged |
| GW-T19 | Invalid JSON or duplicate critical keys | 400; no dispatch |
| GW-T20 | Nested prototype pollution and unsafe number | 400/422; no processing |
| GW-T21 | Oversized fixed-length and chunked body | 413; bounded reads |
| GW-T22 | Auth/layout/webhook route-specific caps | Correct route cap applied |
| GW-T23 | Unsupported media/encoding; body on GET/DELETE | 415/400 as applicable |
| GW-T24 | Invalid UUID path and unknown/duplicate query | 400; no dispatch |
| GW-T25 | IP/user limits and independent provider bucket | 429 with Retry-After; separate scope |
| GW-T26 | Limiter expiry/map capacity/restart | Bounded memory, safe deny; no claim of domain dedupe |
| GW-T27 | CORS disabled, approved/unapproved origin and preflight | Exact policy; no wildcard or proxy preflight |
| GW-T28 | Valid upstream JSON 200/201/202/409 | Safe status and envelope forwarded; no fabricated 202 |
| GW-T29 | Connection refused or disabled owner | 503; no fallback or fixture in runtime |
| GW-T30 | Upstream timeout and client disconnect | 504 if possible, abort resources, no retry or outcome assumption |
| GW-T31 | Malformed JSON/oversized response/redirect | 502; no redirect follow |
| GW-T32 | Location and response hop-by-hop headers | Only safe canonical relative Location and permitted headers |
| GW-T33 | Webhook amount strings preserved / ACK forwarded | Exact body; no fabricated ACK; fixture only |
| GW-T34 | Correlation IDs and log redaction | IDs consistent, no credentials, token, raw QR or PII |
| GW-T35 | Health when routing/key config unavailable | Live 200, ready 503 or startup fail as designed |
| GW-T36 | Healthy gateway with future owners unavailable | Local ready 200 if config valid; business routes 503 |
| GW-T37 | Service JWT valid / invalid caller, scope, audience, expiry | Valid fixture only; 401/403 as applicable |
| GW-T38 | Service request method/target/query/body changed | Signature/binding rejected |
| GW-T39 | Actor JWT mismatch, expired, hash changed | Rejected, no actor escalation |
| GW-T40 | No service signer in Gateway / runtime fixture separation | No key or test bypass in normal runtime |
| GW-T41 | Graceful shutdown and bounded in-flight work | Process closes resources; no hanging timers |
| GW-T42 | Regression, lint and dependency lockfile | Actual exit status; no unrelated changes |


Traceability: GW-T01–08 -> ARCH-T03/04, API-TEST-01, SEC-T18/33/34; GW-T09–17 -> SEC-T08–10 and role gate subset; GW-T18–24 -> API-TEST-36, SEC-T32; GW-T25–27 -> SEC-T06/49 foundation subset; GW-T28–34 -> FR-INF-03/04, SEC-T34/47; GW-T35–36 -> API-TEST-38; GW-T37–39 -> SEC-T19–24 helper subset; GW-T40–42 -> Phase 00 regression and RD-02. SEC-T35–39 real provider verification, SEC-T11/12 live account checks, SEC-T28/29 durable owner idempotency remain deferred. Evidence must state fixture, not actual domain integration.

## 12. Acceptance criteria

| ID | Criterion | Required proof |
|---|---|---|
| GW-AC01 | Existing foundation preserved and prerequisites approved | Audit, baseline, decision log |
| GW-AC02 | 47 public routes exact, internal inaccessible | Registry parity and HTTP call counts |
| GW-AC03 | Access verification and coarse RBAC fail closed | Real signature fixtures including negative cases |
| GW-AC04 | Service/actor primitives enforce signed binding and scope without gateway private key | Isolated verifier tests and config audit |
| GW-AC05 | HTTP limits, rate control, CORS and headers safe | Negative tests and bounded resources |
| GW-AC06 | Proxy errors/status/trace correct, no unsafe retry or fake owner result | HTTP fixture tests incl timeout and ACK |
| GW-AC07 | Readiness and activation distinguish foundation from unavailable business features | Local probes and disabled-route proof |
| GW-AC08 | Security/quality review and reproducible documentation complete | Test output, safe logs, diff, progress and review report |

All critical tests must PASS in actual fixture run for RD-02; unavailable prerequisites or test blockers => BLOCKED, not READY_FOR_REVIEW. No mandatory real Auth/User/Payment calls in Phase 02. Do not report production-grade security based on local testing.

## 13. Definition of Done and rollback

- All changes limited to gateway/shared foundation and related tests/docs. Five DB schemas unchanged; no business state mutation or provider call.
- No duplicate routing/security/config helper; dependency additions justified and pinned by lockfile; no code outside scope.
- Test evidence stored safely with ID, expected/actual, command and result; no secrets. All required acceptance criteria pass or gate explicitly blocked.
- README and `.env.example` reflect actual commands/config; no fake run instructions. Progress/decision log records new decisions, unresolved items and real status.
- Rollback plan: stop only processes started for this phase; remove generated temporary keys/fixtures; identify own changed files and dependency additions; do not reset repository, overwrite user changes or revert DB. Request approval for destructive rollback; preserve diagnostic evidence. Do not expose gateway externally or change firewall.

## 14. Approval checkpoint and handoff

Output report: phase/status, reference and approvals, changes by file, route coverage (47), fixture-vs-real status, security matrix, actual test commands/results, config proposals, blockers, residual risk, rollback notes and next-phase prerequisites. Use READY_FOR_REVIEW only after gate RD-02 passes; APPROVED only after user explicitly approves. Stop; do not auto-execute Phase 03.

Phase 03 receives access JWT verifier, separate service/actor JWS helpers, exact Auth/User routes, health/error/trace contracts and tested proxy foundation. Auth owns private access-signing key; User owns database credentials and Argon2 verification. Activate Auth/User only after approved actual tests. Remaining owners stay disabled until their implementation phases. Open decisions: exact dependency versions, gateway timeout budget, key provisioning/rotation plan, limiter thresholds (including profile and invalid-token IP), activation config naming, and actual provider ACK/expiry validation in Phase 06. No new role, service, database or API contract change accepted silently.
