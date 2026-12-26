# Phase 03 — Auth and User Service

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/03-auth-and-user-service.md` |
| Status | READY_FOR_REVIEW — specification only, not implementation evidence |
| Previous | `02-api-gateway-foundation.md` |
| Next | `04-transport-service.md` |
| Gate | RD-03 |
| Technology | Node.js, Express.js, mysql2/promise, MySQL InnoDB, Argon2id, RS256 JWT, REST API |
| Scope | Auth :3001 (stateless), User :3002 (persistence), real Gateway integration |

## 1. Objective

Implementasikan dua microservices bisnis pertama untuk menyediakan identitas pelanggan, admin dan petugas pada sistem pemesanan tiket travel dan bus single operator. Auth menangani autentikasi dan penerbitan access token tanpa menyimpan session atau memiliki koneksi MySQL. User menjadi pemilik tunggal akun, kredensial, profil, role, status, idempotency dan audit. Gateway :3000 tetap menjadi ingress publik. Seluruh service berikutnya menggunakan kontrak identitas yang sama; tidak boleh membuat sistem login atau tabel user sendiri.

Hasil fase ini adalah registrasi pelanggan, login ketiga role, profil sendiri, provisioning dan pengelolaan status operator oleh admin, serta identity lookup internal yang telah diuji terhadap database test nyata. Jangan mengimplementasikan penugasan jadwal, transport, booking, pembayaran, tiket, frontend atau fitur tambahan. Dokumen ini adalah instruksi untuk eksekusi setelah perintah pengguna, bukan persetujuan menjalankan kode sekarang.

## 2. Prerequisites and approved decisions

- [ ] Pengguna memerintahkan eksekusi Phase 03; Phase 00–02 telah APPROVED dengan bukti aktual.
- [ ] Baca decision log, progress, baseline repo, perubahan pengguna, package-lock dan hasil test sebelumnya. Jangan reset, stash, commit atau push tanpa izin.
- [ ] `user_db` dan `user_db_test` sesuai PRD-04, migration checksum valid, runtime credentials terisolasi dan seed admin tersedia melalui mekanisme yang disetujui.
- [ ] Gateway memiliki route registry 47 PUB, verifier access JWT, service/actor JWS helpers, envelope, logging, rate limiter dan upstream client dari Phase 02.
- [ ] Keputusan keamanan RD-D07, SEC-D01–D07 dan konfigurasi Phase 02 yang relevan disetujui. Jangan menganggap dokumen tersusun sama dengan keputusan approved.
- [ ] Kunci runtime dan test terpisah; Auth dapat membaca private signing keys yang disetujui, User/Gateway memiliki public registry yang tepat. Port 3000–3002 tersedia atau proses existing teridentifikasi.
- [ ] Runtime mendukung library Argon2 dan JOSE yang dipilih; benchmark hashing pada mesin aktual. Tidak menurunkan parameter untuk menyembunyikan masalah performa.

| ID | Decision / proposed default | Source / validation |
|---|---|---|
| AU-D01 | Single role per account: CUSTOMER, ADMIN, OPERATOR | PRD-02/04 |
| AU-D02 | Public register creates ACTIVE CUSTOMER; initial ADMIN via controlled seed/CLI | PRD-02/05 |
| AU-D03 | Argon2id m=19456 KiB, t=2, p=1, hashLength=32 | PRD-06; benchmark |
| AU-D04 | RS256 access JWT, 28800 s (DEC-040; semula 900 s), <=5 s tolerance; no refresh/session store | PRD-06 |
| AU-D05 | Signed service/actor JWS <=60 s, per-caller keys, exact scope and request binding | PRD-06 |
| AU-D06 | Login 5/min/account at User, 10/min/IP at Gateway; max 4 concurrent hashes at User | PRD-06; bounded memory |
| AU-D07 | Durable account operation receipt in existing account_operations, no password digest | PRD-04/05 |
| AU-D08 | Owner revalidates ACTIVE status and current role for each protected request | PRD-06 |
| AU-D09 | Auth/User activation only with real service tests; other owners remain disabled | Phase 02 / RD-03 |
| AU-D10 | Prefer no background jobs for accounts; retry same key on uncertain commit | PRD-04/05; no extra table |

Values identified as proposals require approval and measured validation. If prerequisites or canonical contracts conflict, report BLOCKED or a focused change proposal; do not implement a weaker alternative silently.

## 3. Reference documents and traceability

| Reference | Usage |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Agent workflow, coding standards, approval |
| [README.md](../../README.md) | Baseline project and local operations |
| [PRD-00](../prd/00-project-overview.md) | Business model, roles and architecture |
| [PRD-01](../prd/01-product-requirements.md) | FR-AUTH-01–07 |
| [PRD-02](../prd/02-business-rules.md) | BR-USR-01–08 |
| [PRD-03](../prd/03-system-architecture.md) | Service ownership, ARCH-T05/06 |
| [PRD-04](../prd/04-database-architecture.md) | user_db, DB-T05/06 |
| [PRD-05](../prd/05-api-contract.md) | PUB-01–07, INT-01–03, API-TEST-02–04 |
| [PRD-06](../prd/06-security-architecture.md) | SEC-T01–13, SEC-T19–25; identity, JWS and secrecy |
| [PRD-07](../prd/07-business-process-flow.md) | BP-01, BP-02, BP-03 account subset |
| [PRD-08](../prd/08-development-roadmap.md) | RD-03 and phase dependencies |
| [Phase 00](00-project-initialization.md) | Workspace, app/server split, common HTTP helpers |
| [Phase 01](01-database-foundation.md) | Migrations, seed, pool and transaction helper |
| [Phase 02](02-api-gateway-foundation.md) | Gateway registry, JWT/JWS helpers and activation policy |

Trace FR-AUTH-01–07 to actual tests in §11. BP-03 assignment is only implemented in Phase 04. Test helper assertions for future callers do not establish those domain services are implemented. Preserve 8 microservices + Gateway, 5 logical databases, 47 public and 33 internal business endpoint baseline.

## 4. Scope and out of scope

| In scope | Out of scope |
|---|---|
| Auth registration facade and login token issuance | Auth database, session or refresh-token persistence |
| User account creation, credential verification, profile | Email verification, forgot/reset/change password, MFA |
| Admin operator create/list/status | Public admin creation, multi-role, delete account |
| INT-03 minimal active identity with delegated context | Bulk identity export, operator schedule assignment |
| Argon2id, RS256 signing, shared security verifier integration | Custom cryptographic algorithm or additional auth server |
| SQL repository, local transaction and durable idempotency | Cross-database query, ORM, Redis, new service/table |
| Account audit and throttling | Business transaction cancellation on account disable |
| Gateway integration, tests, Postman examples | Frontend, Midtrans, actual transport/booking flows |

## 5. Pre-implementation audit

Record safe evidence before editing:

| Audit | Required evidence |
|---|---|
| Git and repo | Current branch, status, relevant files; preserve user edits |
| Runtime | node/npm versions, workspace package resolution, lockfile, existing JOSE/Argon2 packages |
| DB | Actual server version, schema name, migration ledger and checksums, user_db table/constraint/index verification |
| Privilege | User runtime cannot access other schemas or perform DDL; Auth has no DB env or pool |
| Fixtures | Controlled admin/customer/operator and disabled fixture in test; no secret values in reports |
| Gateway | Registry IDs PUB-01–07, enabled-owner controls, public key verification, existing test results |
| Security | Existing key paths/permissions, known kid, algorithm, access/service key separation, clock and skew |
| Resources | Port occupancy, hash memory/cpu baseline, internal HTTP timeout and body caps |

Do not rerun destructive provisioning or migration on existing databases. Verify target before any test write; require explicit test schema suffix and dedicated credentials. If admin seed absent, use approved Phase 01 provisioning rather than a new public route or SQL with plaintext password. Use synthetic users for tests; no production identity data. Record commands and sanitized output.

## 6. Technical specification and owner contracts

### 6.1 Topology and security boundaries

```mermaid
flowchart LR
    C[Client or Postman] -->|Public REST| G[Gateway :3000]
    G -->|Register and login| A[Auth :3001]
    G -->|Bearer JWT and public profile/admin routes| U[User :3002]
    A -->|Signed INT-01 / INT-02| U
    U -->|Own pool only| D[(user_db)]
    A -->|RS256 access JWT| C
    F[Future authorized domain callers] -.->|Signed INT-03 + delegated actor| U
```

Auth signs only after verifying safe response from User. It does not query MySQL, own account cache, create role from request or verify stored password hashes. User performs all account SQL, hashing, role/status validation, and authorization. Gateway forwards allowed public request and verifies JWT; it has no signing key or internal business scope. Future callers must authenticate with their own service keys; test caller is not a running domain implementation.

### 6.2 Public endpoint inventory

All public paths relative to `/api/v1`, through Gateway :3000. Register/login are guest routes; others require access token and current account status. Existing response envelope and request tracing must be reused.

| ID | Method + path | Owner | Access | Input | Success |
|---|---|---|---|---|---|
| PUB-01 | POST `/auth/register` | Auth | Guest | Register, Idempotency-Key | 201 User; replay 200 |
| PUB-02 | POST `/auth/login` | Auth | Guest | Login | 200 TokenResponse |
| PUB-03 | GET `/users/me` | User | Active authenticated | No body | 200 User |
| PUB-04 | PATCH `/users/me` | User | Active authenticated | ProfilePatch | 200 User |
| PUB-05 | POST `/admin/users/operators` | User | Active ADMIN | Register, Idempotency-Key | 201 User; replay 200 |
| PUB-06 | GET `/admin/users/operators` | User | Active ADMIN | page, limit, status? | 200 User[] |
| PUB-07 | PATCH `/admin/users/operators/:id/status` | User | Active ADMIN | StatusPatch | 200 User |

Use exact route method/path and role metadata from PRD-05 and Phase 02. No wildcard forwarding or alternate public `/users/register` endpoint. Do not activate future owner routes. Status and errors use §6.11 and PRD-05.

### 6.3 DTOs and validation

| DTO | Fields | Validation |
|---|---|---|
| Register | full_name, email, password, phone? | Strict allowlist, trimmed nonblank name <=120, normalized valid email <=254, password policy below, phone <=32 or absent |
| Login | email, password | Normalize email identically; enforce credential input bounds; do not silently alter password |
| ProfilePatch | full_name?, phone? | At least one; phone null allowed, other fields rejected |
| StatusPatch | status | Exact ACTIVE or DISABLED |
| Operator list | page?, limit?, status? | Default 1/20; max page 10000, limit 100; exact enum and bounded offset |
| User | id, email, full_name, phone, role, status, created_at, updated_at | Explicit safe projection, nullable phone, ISO UTC timestamps |
| TokenResponse | access_token, token_type, expires_in, user | Bearer, 900, safe User DTO |
| IdentityInternal | id, role, status, checked_at | Minimal identity only, no profile/credentials |

Reject unexpected fields (including role/status/id in registration, role/password/email in profile), duplicate security headers, non-JSON bodies, invalid UUID v4 and excessive size/depth. Name retains meaningful Unicode. Phone stays string, no numeric conversion. Email uses trim + lowercase and binary unique index from PRD-04. Validate normalized email length and allowed email form consistently; no Gmail-specific alias canonicalization. Password uses 12–128 Unicode code points and <=512 UTF-8 bytes, no trim, normalization or truncation; reject invalid encoding/lone surrogate. Do not add a mandatory complexity pattern or external password service. If login must support a legacy hash with a different password policy, report compatibility decision; do not silently reject a valid seeded account.

Idempotency-Key required for PUB-01/05: 16–128 ASCII `[A-Za-z0-9_-]`, high entropy UUID v4 recommended. Never derive key from password. Errors must not echo body, password, hash or token. Output safe fields explicitly; SQL credential lookup may select hash inside User only.

Example registration through Gateway (synthetic values, do not reuse as real credentials):

```http
POST /api/v1/auth/register HTTP/1.1
Host: localhost:3000
Content-Type: application/json
Idempotency-Key: 9e680168-18ad-4b98-86c3-1ac7b6e72db1

{"full_name":"Pelanggan Demo","email":"customer@example.test","password":"<local-test-password>","phone":"081234567890"}
```

The placeholder is not an actual password. 201 response contains `data` User and `meta` as PRD-05; never auto-issue JWT from register. Login response contains token only after verified ACTIVE credentials, `Cache-Control: no-store`.

### 6.4 Internal endpoint inventory

All internal paths relative to `/internal/v1` on User :3002, never proxied through Gateway.

| ID | Method + path | Caller | Input | Output |
|---|---|---|---|---|
| INT-01 | POST `/accounts/register` | auth-service only | Register + idempotency_key | 201/200 User |
| INT-02 | POST `/credentials/verify` | auth-service only | Login | 200 User; generic 401 on credential failure |
| INT-03 | GET `/identities/:user_id` | Explicit permitted domain caller | Signed actor context and target UUID | 200 IdentityInternal |

INT-01/02 require service-only assertion, no invented CUSTOMER actor before login. For INT-01 Auth maps public key to internal `idempotency_key` body field; canonical request body must be signed exactly. INT-02 accepts password only over authorized private channel. Hash stays in User. INT-03 requires original access token, service assertion, delegated actor assertion. Identity self lookup must bind target UUID to actor sub; only approved Transport assignment-target lookup permits different UUID and requires active ADMIN, target role OPERATOR. Return minimal role/status for authorized target, then consuming domain enforces eligibility. Reject disabled/mismatched actor before target lookup; no arbitrary customer search or recursion. User verifies current actor from its own database, never calls itself via HTTP. Gateway has no caller permission. Register exact caller allowlist from PRD-05/06, not a generic `Domain` wildcard.

### 6.5 User database ownership

Reuse existing migration and repository conventions, no additional tables.

| Table | Purpose | Constraints from PRD-04 |
|---|---|---|
| users | Account, profile, password_hash, role/status | UUID PK, UQ normalized email, IX role/status/created_at/id, status/disabled_at check |
| account_operations | Registration/provision idempotency evidence | FK user_id, UQ operation_type/caller_scope/idempotency_key, fingerprint of nonsecret inputs |
| audit_events | Append-only domain mutation audit | Resource/actor/time indices; minimal details |
| schema_migrations | Migration history | Existing metadata, not business repository |

Use `mysql2/promise`, parameterized SQL, UTC DATETIME(6), strict session settings and explicit field projection. No query against transport_db, booking_db, payment_db or ticket_db. Use Phase 01 transaction helper with same connection for local mutation/audit. Do not open SQL transaction while making network call or performing Argon2 if avoidable; prepare hash outside transaction, recheck under lock. Verify safe handling of duplicate-key error by actual constraint, not every SQL error mapped to EMAIL_UNAVAILABLE.

### 6.6 Registration and provisioning transaction

```mermaid
sequenceDiagram
    actor C as Client
    participant G as Gateway
    participant A as Auth
    participant U as User
    participant D as user_db
    C->>G: PUB-01 + Idempotency-Key
    G->>A: Validated request
    A->>U: Signed INT-01
    U->>U: Validate and bound hashing
    U->>D: Read operation and account
    alt New registration
        U->>U: Argon2id hash
        U->>D: Transaction: user + receipt + audit
        D-->>U: Commit
        U-->>A: 201 safe User
    else Existing equivalent operation
        U->>U: Compare fingerprint and verify password
        U-->>A: 200 same User
    else Conflict
        U-->>A: 409 generic conflict
    end
    A-->>G: Safe response
    G-->>C: Envelope without token
```

Implementation algorithm:

1. Validate caller (Auth INT-01 or active ADMIN PUB-05), payload and key. Server selects operation_type REGISTER_CUSTOMER or PROVISION_OPERATOR and role CUSTOMER or OPERATOR, status ACTIVE. Neither body nor header can override.
2. Derive bounded caller_scope: stable Auth namespace + SHA-256 normalized email for register; admin namespace + verified admin UUID for provision. Fit CODE(128). Same email under another key remains subject to UQ email. Scope hashing is not password hashing and is not an authorization credential.
3. Canonical fingerprint over version, operation, scope and normalized nonsecret requested fields (full_name, email, phone or null); stable JSON ordering; no password, token or password digest. Use HASH representation exactly per PRD-04.
4. Look up successful receipt by unique tuple. On replay verify fingerprint AND supplied password against target stored hash. Return same user identity via current safe projection (do not recreate, reactivate, issue JWT or reset profile/password); mismatch -> 409 IDEMPOTENCY_CONFLICT. For provision recheck admin current status even on replay. Key alone never proves identity. If target status changed since creation, return current status, not a false ACTIVE claim.
5. If absent, acquire bounded Argon2 permit, calculate hash using unique library-generated salt; release permit in finally. Begin local transaction; check operation again, enforce admin active/current role for provisioning, insert user, operation receipt and audit atomically. Do not hold lock during expensive hash verification; if a receipt appears during transaction, roll back read/write attempt then verify replay safely outside lock. Ensure status/role and immutable receipt conditions are consistent with selected outcome.
6. Concurrent inserts: unique key/email is authoritative. On duplicate rollback, re-read committed receipt to distinguish replay vs changed payload vs EMAIL_UNAVAILABLE. No duplicate audit/event on equivalent replay. If commit outcome unknown, return retryable safe error (503/504) and require same key, not new account attempt. Do not return success until commit evidence known.
7. Controlled initial admin stays in seed/provision mechanism from Phase 01; no public create ADMIN. If a seed uses a reviewed existing admin, preserve it; never reset password or role on repeat seed.

No new table or recovery worker for registration. A retry after response loss recovers receipt using same key. For public replay of a disabled account return safe projection with current status only after password matches; login remains denied. If previous PRD interpretation differs, obtain approval before implementation.

### 6.7 Login and password hashing

```mermaid
sequenceDiagram
    actor C as Client
    participant G as Gateway
    participant A as Auth
    participant U as User
    participant D as user_db
    C->>G: PUB-02 email and password
    G->>A: Rate-limited request
    A->>U: Signed INT-02 exact request
    U->>D: Lookup normalized email
    U->>U: Argon2id verify or dummy verify
    alt ACTIVE and correct credentials
        U->>D: Re-read current status/role; conditional rehash if needed
        U-->>A: Safe User projection
        A->>A: Sign RS256 access JWT
        A-->>G: TokenResponse
    else Wrong, missing or disabled
        U-->>A: 401 INVALID_CREDENTIALS
        A-->>G: Generic 401
    else Dependency unavailable
        U-->>A: 503/504
        A-->>G: No token
    end
    G-->>C: Response
```

Argon2id via approved maintained library; encoded PHC string in password_hash VARCHAR(255), memoryCost=19456 KiB, timeCost=2, parallelism=1, hashLength=32, random salt unique per hash. Do not implement crypto manually. Generate process-local dummy hash with matching cost at startup; unknown email runs dummy verification. Disabled account and wrong password both generic INVALID_CREDENTIALS; avoid fast-path revealing disabled status. Use same account throttling policy for known/unknown. Do not promise perfectly identical timing. Benchmark aggregate and percentile latency/memory without logging passwords.

User must verify credential and current account state. After expensive hash, re-read current user state; if credential changed, do not authenticate stale hash (reject/retry according to reviewed policy). Rehash older approved cost after successful login if needed using conditional update on old hash; avoid overwriting concurrent change, audit safe metadata only if required. Rehash uses bounded permit too. A transient DB/rehash error must not create privileged token from an uncertain identity; fail closed if verification/current state cannot be established. Auth validates upstream schema and ACTIVE role before signing; malformed upstream success is 502. Never retry login automatically through gateway or Auth client. No JWT on failed register/login/unknown operation.

### 6.8 Access JWT and keys

| Element | Required contract |
|---|---|
| Algorithm/header | RS256, RSA >=2048-bit, typ=at+jwt, known local kid |
| iss | travel-booking-auth |
| aud | travel-booking-api (exact string) |
| sub, jti | Canonical UUID v4 |
| role | CUSTOMER / ADMIN / OPERATOR from User |
| iat, nbf, exp | Integer NumericDate, exp-iat=900, maximum 5 s skew |
| Transport | Authorization: Bearer, no query/cookie token |
| Secret ownership | Access private key Auth only; separate Auth service private key |
| Session policy | No refresh, denylist, session DB or server logout endpoint |

Reuse approved JOSE library and common verifier from Phase 02. Add signer only where needed, keep private access key outside shared package and never in User/Gateway. Validate header/claim constraints from PRD-06; reject unknown kid, alg none, HMAC substitution, untrusted remote key URL, wrong typ/iss/aud/lifetime, malformed sub or role. Verify public key registry at startup. `Cache-Control: no-store` for token/account responses. Use minimal claims, no email/name/password/phone/QR. Rotate keys with overlapping public key validity until max old TTL + skew; remove compromised key immediately as separate authorized emergency procedure. Tests use ephemeral keys, not runtime private key.

Token remains verifiable after Auth restart if signing policy/key unchanged. Disabling operator invalidates subsequent protected checks through current status query, not by magically revoking JWT signature. User checks ACTIVE and role matches token on every protected route; missing/invalid token 401, disabled account/role mismatch 403 (consistent PRD-05/06). Cross-service authorization is point-in-time; no promise of atomic revocation for already accepted operation. Logout discards token client-side; no logout API. Existing booking obligations must not be cancelled when account disabled.

### 6.9 Internal JWS and actor propagation

Reuse Phase 02 `service-jws`, `actor-jws`, `access-jwt`, key registry; do not create new parallel helper. Service assertion header `X-Service-Authorization: Bearer <service_jws>` typ=svc+jwt, RS256; iss/sub canonical caller, aud=user-service, scope exact INT ID, htm actual method, target exact request target, body SHA-256 and actor binding, iat/nbf/exp <=60 s, random jti. Use exact claim names/encoding in PRD-06 §5.1, not names inferred from this summary. Sign raw UTF-8 body bytes and exact target; verify before parsing; no redirect; fixed origin `http://127.0.0.1:3002` local only.

INT-03 actor JWS typ=actor+jwt bound to service assertion (`ah`), original bearer hash (`ath`), scope, audience, caller, role/sub, max TTL and original token expiry. User verifies all three credentials separately and compares identities. No remote key URL, no raw client role, no caller trust from network location. Use fresh JWS per retry but same stable business operation ID/key. Replay within TTL is possible; bounded limits and durable account receipt mitigate mutation replay. Do not claim jti one-time enforcement. For future caller tests use isolated keys and exact approved caller identities; do not grant broad wildcard or install test registry in runtime.

### 6.10 Profile and admin operator management

| Operation | Owner transaction / authorization |
|---|---|
| GET me | Verify JWT; local active current role; select safe projection by sub only |
| PATCH me | Verify JWT; transaction lock own user row, recheck role/status; update only allowlisted name/phone; append audit on actual change |
| POST operator | Verify active ADMIN; use shared provisioning/account creation logic with fixed OPERATOR role; atomic receipt + audit |
| GET operators | Verify active ADMIN; filter role=OPERATOR, optional status, stable created_at DESC/id DESC, LIMIT+1 pagination |
| PATCH operator status | Verify active ADMIN; lock actor and target rows in deterministic UUID order; recheck role/status; target must be OPERATOR; atomic status/disabled_at and audit |

For status update: ACTIVE→DISABLED sets disabled_at UTC; DISABLED→ACTIVE clears it; same state returns current data without duplicate change audit. Never set ADMIN/CUSTOMER status via operator endpoint; nonoperator target returns safe not-found or contract-consistent denial (settle precise behavior during contract review; proposed 404). No deletion, role change or password/email patch. Operator assignment remains Transport Phase 04. Profile edits never propagate into historical booking snapshots. If mutation response lost, use authorized GET/list to confirm; do not invent generic idempotency ledger for profile/status.

### 6.11 Error and reliability contract

| HTTP | Code / condition |
|---:|---|
| 400 | INVALID_REQUEST, INVALID_JSON, INVALID_QUERY, INVALID_ID, IDEMPOTENCY_KEY_REQUIRED |
| 401 | AUTH_REQUIRED, INVALID_TOKEN, INVALID_CREDENTIALS, INVALID_SERVICE_IDENTITY |
| 403 | FORBIDDEN, ACCOUNT_DISABLED, CALLER_NOT_ALLOWED |
| 404 | NOT_FOUND — missing or hidden operator/identity resource |
| 409 | EMAIL_UNAVAILABLE, IDEMPOTENCY_CONFLICT |
| 413/415 | BODY_TOO_LARGE / UNSUPPORTED_MEDIA_TYPE |
| 422 | VALIDATION_FAILED |
| 429 | RATE_LIMITED, Retry-After when known |
| 500 | INTERNAL_ERROR, INTEGRITY_VIOLATION |
| 502 | UPSTREAM_INVALID_RESPONSE |
| 503 | UPSTREAM_UNAVAILABLE, OPERATION_OUTCOME_UNKNOWN |
| 504 | UPSTREAM_TIMEOUT |

Reuse PRD-05 envelope and meta; no raw MySQL errors, stack, input credential or upstream URL. For wrong/unknown/disabled login use same 401 code and message. Distinguish dependency failure from invalid password. Do not automatically retry credential or mutation requests at proxy. Bounded timeout per approved Phase 02 config; if Argon2 budget exceeds internal deadline, measure and propose adjustment instead of reducing security cost. Rate limit known/unknown email consistently. Account limiter HMAC(process-local random secret, normalized email), no raw email or limiter key in logs; bounded key map, expiry and safe saturation. Gateway 10/min/IP login, 5/min/IP register; User 5/min/account login, internal 120/min/caller/scope initial; max four simultaneous Argon2 computations per User instance across register, verify, dummy verify and rehash. Reject excess work with bounded 429 or approved temporary unavailable policy; no unbounded wait queue. Restart resets local limiter; not distributed protection.

### 6.12 Environment and readiness

Names below reuse PRD-06 and Phase 00–02; audit actual names, do not silently introduce duplicates.

| Variable / configuration | Owner | Rule |
|---|---|---|
| PORT, HOST | Auth/User | 3001/3002, 127.0.0.1 dev |
| DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD | User only | user_db, Phase 01 config; test separate |
| ACCESS_JWT_PRIVATE_KEY_FILE, ACCESS_JWT_KID | Auth only | Runtime signing key outside repo |
| ACCESS_JWT_PUBLIC_KEYS_FILE | Gateway, User, other verifiers | Local known kid→public PEM mapping |
| SERVICE_SIGNING_KEY_FILE, SERVICE_SIGNING_KID | Auth and authorized future callers | Separate service key per caller |
| SERVICE_TRUST_REGISTRY_FILE | User | Caller/kid and scope allowlist |
| ACCESS_JWT_TTL_SECONDS | Auth/verifiers as needed | 28800 (DEC-040), minimal 900 |
| SERVICE_ASSERTION_TTL_SECONDS | Callers/verifiers | <=60 |
| USER_SERVICE_URL | Auth | Fixed loopback User origin, no URL from client |
| INTERNAL_HTTP_TIMEOUT_MS | Auth | Approved default 3000, benchmark |
| ARGON2_MAX_CONCURRENCY | User | Proposed 4, bounded |
| Login account limiter config | User | Proposed 5/min/account, bounded map |

Last three operational names/defaults are proposals if not established. `.env.example` contains placeholders and nonsecret defaults only; no actual PEM/password/token. Never copy runtime `.env` to test. User readiness checks actual database connectivity, schema prerequisite, valid verifier/trust configuration and initialized hash/limiter; Auth readiness checks signing and internal client configuration plus bounded User readiness probe (not login or mutation). Both liveness 200 while process running; readiness 503 if essential dependency/config unavailable. Gateway activation follows Phase 02 policy; enable real Auth/User owners only when verified, never activate future owners. Production ingress TLS required; local HTTP only loopback development, no network exposure of credential path.

## 7. Directory and file structure

Adapt to actual repository conventions; no empty placeholder directories or duplicate helper.

```text
apps/
├── auth-service/
│   ├── package.json
│   ├── .env.example
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/env.js
│   │   ├── routes/auth.routes.js
│   │   ├── controllers/auth.controller.js
│   │   ├── services/auth.service.js
│   │   ├── services/access-token.service.js
│   │   ├── clients/user.client.js
│   │   └── validators/auth.validator.js
│   └── tests/
├── user-service/
│   ├── package.json
│   ├── .env.example
│   ├── migrations/                 # existing, preserve checksums
│   ├── seeds/                      # existing, preserve fixtures
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/{env,db}.js
│   │   ├── routes/{profile,admin-users,internal}.routes.js
│   │   ├── controllers/
│   │   ├── services/{accounts,credentials,profile,operators,identity}.service.js
│   │   ├── repositories/{users,account-operations,audit}.repository.js
│   │   ├── middlewares/{active-actor,internal-auth,credential-limit}.js
│   │   └── validators/
│   └── tests/
├── api-gateway/                     # reuse registry and enable owners
└── ...                              # future owners unchanged
packages/common/src/security/        # reuse verifier/JWS, no private keys
scripts/                             # reuse approved provisioning, if needed
postman/                             # Auth/User collection or update existing
tests/                               # root integration tests as existing layout
```

Controller handles HTTP; service handles domain decision/transaction; repository handles SQL only. Credentials service owns hashing; account service reused by public register delegate and operator provision, no duplicate registration code. Shared package holds pure DTO/security helpers, not cross-service repositories, global account state or private key bytes. Do not add abstraction for every one-line operation.

## 8. Ordered implementation tasks

| Task | Execution | Evidence |
|---|---|---|
| AU-01 | Read source, audit approvals, repo, DB and key config | Baseline report; blockers listed |
| AU-02 | Resolve compatible Argon2/JOSE dependencies and env validation; reuse common helpers | Lockfile, package versions, safe config tests |
| AU-03 | Implement User repositories and safe DTO projection using existing pool | SQL parameter tests, real DB read/write |
| AU-04 | Implement credential service, dummy verify, rehash and bounded limit | Hash tests, benchmark, no plaintext |
| AU-05 | Implement atomic register/provision and account operation replay | Transaction and concurrency tests |
| AU-06 | Implement User internal routes with caller/actor verification | INT-01–03 positive and negative tests |
| AU-07 | Implement Auth facade and access token signer | Stateless app, fixed User client, claim tests |
| AU-08 | Implement profile and admin operators, active actor/RBAC checks | PUB-03–07 tests and audit proof |
| AU-09 | Integrate Gateway owners, readiness and response policy | Real HTTP through ports/test ephemeral ports |
| AU-10 | Execute functional, DB, security, restart and code quality tests | Actual commands, results, sanitized evidence |
| AU-11 | Update README/progress/decision log, summarize scope and stop | RD-03 review report; no next phase execution |

Order can be adjusted locally for test-first development, but preserve phase scope and dependency gates. Fail fast on unknown schema/key assumptions. Never mock success in runtime. Fixtures only in test harness with explicit environment.

## 9. Business rules and transaction boundaries

| Invariant | Enforcement |
|---|---|
| Public registration only CUSTOMER | Auth/User strict DTO + server role |
| Email unique after normalization | DB UQ; concurrency test |
| No plaintext password persisted | Argon2id only; no password fingerprint |
| Account operation result atomic | User transaction: account + receipt + audit |
| Disabled account cannot login | User generic credential failure |
| Current role/status required for protected operation | Local User lookup, future INT-03 contract |
| Admin only manages OPERATOR via operator routes | Role/status guard, target role filter |
| Account disable preserves existing bookings/history | No cross-domain mutation |
| No user session state in Auth | No pool/table/cache of identities or sessions |
| Actor identity never trusted from request headers/body | Verified JWT/JWS only |

Profile/status write and audit are one transaction. Lock multiple users in deterministic order where applicable; enforce actor authorization under lock before mutation. Hash outside transaction where possible; recheck current account before commit. Local transaction boundaries do not extend over REST calls. On uncertain DB commit, retry same idempotency key for register/provision; on non-idempotent unsupported operations query authorized state. Do not purge evidence or user records to simplify tests. No global ACID or distributed transaction claim.

## 10. Security requirements

- Apply strict validation at Gateway and destination, plus User owner permission. Never allow public `/internal/v1` through Gateway or trust arbitrary role/status/header.
- Argon2id cost baseline, unique salt, no password logs, no reversible passwords. Bounded hashing and account/IP limiter; generic credential failures and safe error envelope.
- Access RSA private key only in Auth; service key separate; least privilege trust registries, no unknown kid fetch, no decode-only checks. Do not expose public key path or private key material in error/health output.
- Local private HTTP only on loopback; TLS outside loopback. No redirects, no client-chosen upstream, fixed timeout. Internal signed request raw bytes and actor bindings validated before mutation.
- Parameterized SQL and schema isolation. Runtime user cannot migrate, access other DBs or expose raw rows. Never log SQL parameter values for credentials.
- Structured sanitized logs: request_id, correlation_id, route ID, status, duration, stable error code. No Authorization, service/actor JWS, passwords, PHC hash, raw request body, raw email limiter key or key file content. Audit minimal changed fields, actor/resource IDs and action, not full profile dumps.
- Return no-store for credential/account data. Role mismatch or unavailable identity fails closed. No indefinite account lockout; in-memory limits reset on restart, acknowledged residual risk.
- Test keys/passwords synthetic and isolated; Postman collection contains variable placeholders and local token capture only, no exported runtime bearer or secrets.
- Verify dependency changes and run available audit; document advisory severity, reachability and mitigation; do not blindly upgrade unrelated packages.

## 11. Testing scenarios and evidence expectations

Use Node test runner/common harness already approved, real `user_db_test` for repository and integration checks. Unit tests may inject fake clock/HTTP/keys; actual RD-03 requires real Auth/User/Gateway communication and real MySQL. Test DB credentials must be isolated. Deterministic fixture keys and unique test users; teardown only explicitly isolated test data, no destructive dev commands. Use test clock for expiry and rotation, not changing host clock.

| ID | Scenario | Expected result / proof |
|---|---|---|
| AU-T01 | Valid registration via Gateway | 201 ACTIVE CUSTOMER, one user/receipt/audit; FR-AUTH-01 |
| AU-T02 | Role/status/id injection | 400/422; no privileged row; SEC-T01 |
| AU-T03 | Normalized duplicate email with new key | 409 EMAIL_UNAVAILABLE; DB-T05 |
| AU-T04 | Concurrent normalized duplicate emails on independent connections | One account; other conflict; DB-T05 |
| AU-T05 | Same register key and equivalent normalized payload/password | 200 same user; no duplicate audit; DB-T06 |
| AU-T06 | Same key, changed name/phone or wrong password | 409 IDEMPOTENCY_CONFLICT; no credential digest |
| AU-T07 | Concurrent identical registration key | Same committed identity, single receipt; replay outcome safe |
| AU-T08 | Failure before commit | Account/receipt/audit all rollback |
| AU-T09 | Response lost after commit | Same-key retry finds committed account; no duplicate |
| AU-T10 | Invalid/missing Idempotency-Key | 400, no writes |
| AU-T11 | Password boundaries and Unicode | Code-point/byte policy, whitespace retained; SEC-T03 |
| AU-T12 | Same password on two synthetic accounts | Different valid PHC hashes; SEC-T02 |
| AU-T13 | Valid login CUSTOMER, ADMIN, OPERATOR | 200 correct role and signed token; FR-AUTH-02 |
| AU-T14 | Unknown email/wrong password/disabled | Same generic 401; dummy verify executed; SEC-T04 |
| AU-T15 | User DB unavailable | 503/504, no JWT; SEC-T05 |
| AU-T16 | Auth receives malformed User success | 502, no JWT |
| AU-T17 | Old hash cost conditional rehash | Correct password preserved; no race overwrite |
| AU-T18 | Per-account limiter known and unknown | 429 after threshold, Retry-After; no plaintext key |
| AU-T19 | Parallel hash requests | Observed concurrency <= configured cap; SEC-T06 |
| AU-T20 | Access claim and header inspection | RS256, correct iss/aud/typ/kid/role/TTL; no PII |
| AU-T21 | Missing, expired, future JWT | 401; SEC-T08 |
| AU-T22 | Tampered signature, none, HS/RS confusion | 401; SEC-T09 |
| AU-T23 | Wrong iss/aud/typ/kid, remote key header | 401, no external fetch; SEC-T10 |
| AU-T24 | Auth restart with same approved keys | Previously valid token still accepted; ARCH-T05 |
| AU-T25 | Key rotation overlap and retired key removal | Valid new/old during policy, retired rejected; SEC-T13 |
| AU-T26 | GET own profile for all active roles | Safe projection, no credential hash |
| AU-T27 | PATCH name/phone, including null phone | Only allowed fields updated, one audit on change |
| AU-T28 | PATCH role, id, email or password | Rejected; row unchanged; FR-AUTH-04 |
| AU-T29 | Admin provisions operator | 201 ACTIVE OPERATOR; receipt/audit |
| AU-T30 | Provision replay and cross-admin scope | Same admin/key safe replay; other admin cannot claim receipt |
| AU-T31 | Customer/operator attempts admin endpoints | 403, no list or mutation |
| AU-T32 | Operator list filter and pagination | Only OPERATOR, stable ordering and has_more |
| AU-T33 | Disable and re-enable operator | Correct disabled_at; audit; repeat status safe |
| AU-T34 | Attempt status change on ADMIN/CUSTOMER | Denied, no mutation |
| AU-T35 | Existing token after disable or role mismatch | Next protected request denied; SEC-T11 |
| AU-T36 | INT-01/02 valid Auth signed requests | Correct result, no hash response; FR-AUTH-06 |
| AU-T37 | Missing/invalid internal credential | 401; no mutation |
| AU-T38 | Valid signature wrong caller or scope | 403; SEC-T20 |
| AU-T39 | Wrong audience/type/expiry internal JWS | 401; SEC-T21 |
| AU-T40 | Alter body/method/target/actor binding | Rejected; SEC-T22/23 |
| AU-T41 | INT-03 self and permitted operator target | Minimal DTO; active admin target scope enforced |
| AU-T42 | INT-03 arbitrary target, mismatched actor, expired access | Denied; SEC-T24/25 |
| AU-T43 | User identity unavailable during protected operation | Fail closed, no mutation; SEC-T12 |
| AU-T44 | Gateway real routes and internal path denial | PUB-01–07 work; internal not exposed; future owners unavailable |
| AU-T45 | SQL injection in account inputs | Parameterized statements, no unintended rows |
| AU-T46 | Cross-schema and runtime DDL grants | Denied; Auth no SQL dependency |
| AU-T47 | Log/response/secret scan, no-store | No plaintext/hash/token/key in logs or repo; safe responses |
| AU-T48 | Readiness with DB down / User unreachable | 503 readiness; liveness independent; no token |
| AU-T49 | Actual User/Auth restart, shutdown and regressions | Clean lifecycle, prior Phase 00–02 tests still pass |

Report test commands, actual pass/fail/skip count, environment classification (unit/mock/test DB/real HTTP), representative sanitized request trace and before/after row counts. Record DB rollback/concurrency evidence with independent connections and bounded test deadline. Never claim 49 tests passed just because matrix exists. A skipped required gate is not PASS. Benchmark Argon2 memory/latency, effective rate limits and internal timeout; document measured values and residual risks. Use no live provider or real customer credentials.

## 12. Acceptance criteria

| ID | Criteria | Required evidence |
|---|---|---|
| AC-AU-01 | Auth stateless and User sole owner of user_db; all 7 PUB + 3 INT routes follow contract | Source/route audit, actual HTTP coverage |
| AC-AU-02 | Registration/provision atomic and idempotent, normalized email unique | Real DB concurrency, rollback, replay proof |
| AC-AU-03 | Login verifies password and ACTIVE role, RS256 policy, generic failures, restart safe | Argon2 and JWT tests; real login |
| AC-AU-04 | Profile/admin permissions, active identity and operator lifecycle enforced | Positive/negative API and DB audit evidence |
| AC-AU-05 | Internal caller/actor proof and scope binding reject unauthorized requests | INT-01–03 security matrix |
| AC-AU-06 | Rate/concurrency, SQL isolation, secret handling and fail-closed behavior | Benchmark, negative tests, log scan |
| AC-AU-07 | Real Gateway Auth/User integration, readiness and inactive future owners | End-to-end request trace and health results |
| AC-AU-08 | Code quality, documentation, prior regression tests and review report | Actual lint/tests/diff, decision/progress updates |

RD-03 passes only with all mandatory criteria and resolved blockers; optional backlog explicitly distinguished. No fake fixture login success counted as runtime identity proof. User approval is separate from passing technical tests.

## 13. Definition of Done and rollback

- [ ] Source documents reconciled, decisions approved, no unapproved schema/API change.
- [ ] Seven public and three internal endpoints implemented with strict contracts and role/caller scope.
- [ ] Existing `user_db` migration integrity unchanged; no Auth database; account/audit transactions tested.
- [ ] Argon2 and RS256 policy, local key separation, protected revalidation, rate/concurrency tests complete.
- [ ] Gateway actual integration validated, future owners remain disabled; no test fixture enabled in runtime.
- [ ] Clean code review: no duplicate account logic, no duplicated JWT helper, no SQL in controller, no secret exposure.
- [ ] Required tests executed, failures resolved or explicitly BLOCKED; progress and decision log updated if present or approved to initialize.
- [ ] User review report delivered; stop before Phase 04.

Rollback plan: deactivate Auth/User public owner activation safely if integration fails; preserve existing database and migration history. Revert only changes introduced in current phase with user-approved version-control strategy, not unrelated edits. Do not delete user/audit rows, reset passwords, rotate runtime keys, or drop schema as rollback. If test cleanup required, target verified isolated test schema with explicit permission. If compromised key suspected, stop affected route and propose emergency rotation/revocation separately; do not expose key. Record partially completed operations and preserve account receipts to enable safe same-key retry.

## 14. Approval checkpoint and handoff

Report format:

```text
Phase: 03 — Auth and User Service
Status: READY_FOR_REVIEW | BLOCKED | IN_PROGRESS
References and approved decisions:
Actual runtime / packages / environment (redacted):
Files changed and reused:
Public routes: x/7 verified
Internal routes: x/3 verified
Database evidence and isolation:
Security and key ownership evidence:
Tests executed (command, pass/fail/skip, environment):
Argon2 benchmark and effective limiter/timeout:
Gateway and readiness evidence:
Open decisions / blockers / residual risk:
Rollback notes:
Phase 04 handoff:
```

Only use READY_FOR_REVIEW after RD-03 passes; APPROVED only with explicit user approval. Do not auto-execute next phase. Update existing progress documents per AGENTS.md, or obtain authorization to initialize if absent. Document spec status separately from execution status.

Phase 04 receives stable User identity lookup INT-03, approved operator provisioning, admin access JWT/RBAC, common JWS/actor helper, working Gateway and User DB. Transport implements schedule assignment and checks active OPERATOR via delegated ADMIN target scope; no need to duplicate identity store. Remaining open decisions: exact compatible dependency versions, Argon2 benchmark and timeout, canonical scope/DTO corner cases, key provisioning and rotation, nonoperator status error mapping, optional common-password local denylist, approved activation configuration. No refresh-token table or new endpoint without reviewed PRD change.
