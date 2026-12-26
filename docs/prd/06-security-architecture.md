# PRD 06 — Security Architecture

## Travel & Bus Booking Microservices

| Metadata | Keterangan |
|---|---|
| Document ID | PRD-06 |
| Version | 1.0-draft |
| Status | READY_FOR_REVIEW |
| Scope | Backend Express.js, MySQL, REST API, single operator, Midtrans Sandbox |
| References | `../../AGENTS.md`, `../../README.md`, `00-project-overview.md` s.d. `05-api-contract.md` |
| Next | `07-business-process-flow.md` |

> Dokumen ini merupakan spesifikasi keamanan yang diusulkan untuk persetujuan. Nilai parameter, pilihan algoritma dan kebijakan operasional di bawah belum merupakan hasil benchmark atau implementasi. Pertahankan 8 microservices, 1 API Gateway, 5 database logis, 47 public business routes dan 33 internal business routes sebagaimana PRD-03–05. Tidak menambah fitur, endpoint bisnis, tabel, atau infrastruktur tanpa review. Setelah disetujui, gunakan dokumen ini sebagai acuan keamanan untuk setiap fase; jangan melonggarkan kontrol demi demo.

## 1. Objective, scope and security principles

Sistem menjual perjalanan bus/travel terjadwal yang ditetapkan admin. Pelanggan hanya memesan jadwal/kursi yang tersedia. Keamanan meliputi identitas, otorisasi resource, integritas tarif dan pembayaran, reservasi, penerbitan dan penggunaan tiket, kerahasiaan informasi penumpang, serta batas akses antarservice. Security bukan sekadar middleware JWT di Gateway.

| ID | Prinsip wajib setelah persetujuan |
|---|---|
| SEC-CORE-01 | Deny by default. Setiap route punya access policy eksplisit; role yang tidak disebut tidak diizinkan. |
| SEC-CORE-02 | Client, redirect pembayaran, header caller, ID yang dikirim pengguna dan respons timeout bukan bukti kebenaran domain. |
| SEC-CORE-03 | Validasi identitas di Gateway dan service tujuan. Otorisasi kepemilikan dan status terkini berada pada service pemilik. |
| SEC-CORE-04 | Service identity, actor identity dan operation identity berbeda. Idempotency key bukan kredensial. |
| SEC-CORE-05 | Runtime database account hanya milik service terkait; tidak ada query lintas schema. |
| SEC-CORE-06 | Transaksi lokal dan durable evidence menjaga integritas domain; retry tidak memperluas hak akses. |
| SEC-CORE-07 | Secret dan PII tidak masuk log, repo, fixture, Postman export atau error response. |
| SEC-CORE-08 | Dependency security check gagal berarti fail closed; tidak mengarang status atau mengizinkan transaksi. |

### 1.1 Decision register

| ID | Keputusan usulan | Alasan / batasan |
|---|---|---|
| SEC-D01 | Access JWT RS256, 8 jam (DEC-040; semula 15 menit), tanpa refresh token/session | Auth stateless; tidak perlu revisi tabel User; login ulang setelah expiry |
| SEC-D02 | Argon2id m=19456 KiB, t=2, p=1; salt random 16 byte, hash 32 byte | Minimum baseline OWASP; benchmark pada mesin target |
| SEC-D03 | Internal service assertions RS256 per service, TTL maks. 60 detik | Pemisahan kredensial per caller; bukan satu master secret |
| SEC-D04 | Delegated actor assertion + verifikasi JWT asli untuk request interaktif | Bind actor ke request dan service caller; tidak percaya header role arbitrer |
| SEC-D05 | Active identity read on protected request; tanpa cache positif | Revokasi akun/role pada request berikutnya; bukan revocation per token |
| SEC-D06 | Gateway allowlist method/path; internal port private | Mencegah akses internal dari pengguna |
| SEC-D07 | Rate limit lokal per process dan concurrency cap | Cukup untuk single-instance MVP, bukan distributed DDoS protection |
| SEC-D08 | Checkout URL/token encrypted dengan AES-256-GCM | Menggunakan kolom ciphertext PRD-04 tanpa tabel baru |
| SEC-D09 | QR BINARY(32) random, akses ketat, backup terenkripsi | Pertahankan schema MVP; residual risk jika DB bocor |
| SEC-D10 | Signature Secret Key Midtrans terpisah dari Server Key | Mengikuti kontrak classic Snap PRD-05 |
| SEC-D11 | HTTPS untuk publik/deployment; HTTP loopback hanya dev | Private network bukan pengganti autentikasi |
| SEC-D12 | Retensi evidence MVP sesuai PRD-04; tidak ada purge otomatis | Replay safety; kebijakan retensi PII produksi belum final |

## 2. Threat model and trust boundaries

Aset kritis: password hash, private signing keys, service credentials, payment keys, informasi penumpang, QR identifier, checkout token/URL, kursi dan jadwal, bukti pembayaran dan check-in, audit record. Threat actors: guest/pelanggan tidak sah, pelanggan lain, operator di luar assignment, bot, callback palsu, dependency compromised, kesalahan konfigurasi developer. Model ini tidak mengklaim perlindungan penuh terhadap kompromi host/root atau service yang sudah memiliki hak mutasi sah.

```mermaid
flowchart TD
    C[Client / Postman] -->|HTTPS + access JWT| G[API Gateway :3000]
    M[Midtrans Sandbox] -->|HTTPS notification| G
    subgraph Private[Private service network]
        G -->|Allowlisted public routes| A[Auth]
        G --> U[User]
        G --> R[Transport]
        G --> B[Booking]
        G --> P[Payment]
        G --> T[Ticket]
        G --> V[Validation]
        G --> Q[Aggregation]
        A -->|Signed service identity| U
        B -->|Signed commands| R & P & T
        P -->|Verified event| B
        T -->|Evidence read| B
        V -->|Delegated operator context| T & R
        Q -->|Read only scoped| R & B & P & T
    end
    U --> UDB[(user_db)]
    R --> RDB[(transport_db)]
    B --> BDB[(booking_db)]
    P --> PDB[(payment_db)]
    T --> TDB[(ticket_db)]
    P -->|TLS + Server Key| M
```

| Threat | Contoh | Control utama | Residual risk |
|---|---|---|---|
| Spoofing | Token palsu, caller palsu, webhook palsu | JWT verification, key allowlist, signed internal assertion, provider verification | Key/host compromise |
| Tampering | Ubah harga, role, booking/customer ID | Strict DTO, owner authority, RBAC, snapshot, DB constraints | Authorized malicious admin |
| Repudiation | Menyangkal check-in/pembayaran | Durable operation receipts, owner audit, correlation | Log bukan bukti non-repudiation hukum |
| Information disclosure | IDOR, QR/checkout leak, cross-schema query | Ownership, projection, encryption, grants, redaction | QR raw pada DB owner |
| Denial of service | Login brute force, fan-out, webhook flood | Body/rate/concurrency limits, timeout, bounded retry | Single node capacity |
| Elevation of privilege | Customer mengirim role ADMIN, internal proxy abuse | Server-derived roles, route allowlist, service scopes, no wildcard proxy | Compromised trusted service |

## 3. Identity and authentication

### 3.1 Account lifecycle and password

- User Service adalah pemilik tunggal `users.password_hash`, role dan status. Auth Service tidak memiliki akses SQL, repository atau salinan hash. Public register hanya menghasilkan ACTIVE CUSTOMER. Operator diprovision ADMIN lewat route PRD-05; admin awal melalui CLI/seed terkendali. Tidak ada endpoint public create ADMIN atau role patch.
- Password 12–128 Unicode code points, maksimum 512 byte UTF-8; tidak di-trim, normalize, truncate, atau diubah case. Tolak invalid encoding/lone surrogate. Izinkan spasi, passphrase dan password manager; tidak memaksa pola simbol. Usulan pemeriksaan password umum menggunakan daftar lokal yang direview; jangan kirim password ke layanan eksternal. MVP tidak menambah reset/ubah password, MFA, email verification atau refresh token.
- Gunakan library Argon2id yang teruji dan kompatibel dengan runtime, encoded PHC string, salt unik random dari CSPRNG, memoryCost=19456 KiB, timeCost=2, parallelism=1, hashLength=32. Verifikasi library, jangan implementasi algoritma sendiri. Benchmark latency/memory dan tingkatkan cost bila layak; penurunan di bawah baseline perlu review. Rehash pada login sukses jika cost lama lebih rendah, conditional update terhadap hash lama agar tidak menimpa perubahan bersamaan.
- Verify credentials di User; unknown email menggunakan dummy hash Argon2id dengan parameter yang sama, tanpa account creation. Disabled, email tidak ditemukan dan password salah memberi generic 401 INVALID_CREDENTIALS. Dummy verify bukan jaminan timing identik; ukur perbedaan yang signifikan. Batasi concurrency hashing sebelum alokasi memori. Kegagalan DB/dependency bukan password salah, return 503/504 tanpa token.
- Registration idempotency PRD-04/05: jangan menyimpan digest password untuk fingerprint. Replay memverifikasi hash yang tersimpan dan kesetaraan field nonsecret. Key tidak memberi akses ke akun. Duplicate email generic conflict, tanpa mengembalikan profil pemilik lain. Audit provisioning, perubahan profil/status tanpa password/hash.

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant A as Auth
    participant U as User
    participant D as user_db
    C->>G: POST /api/v1/auth/login
    G->>G: Validate input + limit
    G->>A: Forward credentials, no logs
    A->>U: INT-02 signed service assertion
    U->>D: Lookup normalized email
    U->>U: Argon2id verify + active check
    alt ACTIVE and valid password
        U-->>A: Safe identity only
        A->>A: Sign access JWT
        A-->>C: TokenResponse via Gateway
    else Invalid credentials
        U-->>A: Generic 401
        A-->>C: INVALID_CREDENTIALS via Gateway
    end
```

### 3.2 Access JWT contract

| Field | Rancangan |
|---|---|
| Algorithm | RS256 only, RSA minimum 2048 bit; use established JOSE library |
| Header | `alg=RS256`, `typ=at+jwt`, `kid` known local key ID |
| `iss` | `travel-booking-auth` |
| `aud` | `travel-booking-api` (exact string) |
| `sub` | Canonical UUID user ID |
| `role` | CUSTOMER / ADMIN / OPERATOR |
| `iat`, `nbf`, `exp` | Integer NumericDate UTC seconds; `exp-iat=900` seconds |
| `jti` | Random UUID v4; correlation/security identifier, not replay cache |
| Clock tolerance | Maximum 5 seconds; business deadlines do not inherit tolerance |

Token claims minimal: no email, name, password, contact, payment data or QR. Auth signs only after User verifies credentials and ACTIVE status. Reject unknown claims that alter authorization; do not let request set role. Login response uses PRD-05 TokenResponse with `expires_in:900`. `Authorization: Bearer` only; no URL/query token, no cookie session in backend MVP. Postman token stored locally and not exported. Response `Cache-Control: no-store`.

Validation at Gateway and destination service: parse one Authorization header; require expected scheme, bounded token size (proposed 4096 bytes), explicit alg/typ, pinned key from known kid, valid signature, issuer/audience, timestamps, maximum lifetime, UUID and role shape. Reject `alg:none`, HS/RS substitution, unknown kid, remote `jku`/`x5u`/embedded key and unsupported critical headers. No dynamic key URL from token. Verify before trusting claims; never `decode` as authorization. Separate key rings and validation functions for access vs service vs actor assertion. No private access-signing key outside Auth.

Active status/role checked in User on every protected request at destination; compare token role to current role, fail closed if disabled or mismatch. User checks local DB for own routes, avoids self-HTTP. Gateway checks token only, not current identity (destination responsible). For sensitive operations revalidate immediately before relevant owner mutation; no long-lived positive cache. Internal calls with user context revalidate at owner as needed; service-only recovery does not depend on expired customer token. Cross-service authorization is point-in-time: disable/assignment revocation takes effect on subsequent checks, no claim of globally atomic revocation of already authorized in-flight operations.

### 3.3 Session, revocation and key rotation

No refresh token table, denylist, session store or logout API. Client logout discards token locally; stolen valid token remains usable until expiry or account disable/key removal. Do not claim logout invalidates all copies. Access token replay inherent in bearer design; TLS, short TTL and no logging reduce risk. MFA/password reset are production backlog, not fabricated features. Admin/operator account passwords provisioned through secure out-of-band channel; no default public password. No recovery job stores raw JWT.

Rotate access signing key with new kid: distribute new public key to verifiers, verify readiness, switch signing key, retain old public key through max valid TTL + skew, remove old key. Emergency compromise: remove compromised kid immediately, restart/reload verifiers, require login again; no overlap for compromised key. Private PEM outside repo with restricted file permissions; no remote key fetching. Document version and date, not key bytes. Apply same staged principle to service keys with their shorter TTL.

## 4. Authorization and resource ownership

Role matrix aligns with PRD-05 §11. `ADMIN` is not unrestricted superuser. `OPERATOR` must be ACTIVE and assigned to schedule; `CUSTOMER` can act only on own resource. Public catalog can be read without login.

| Action | Guest | CUSTOMER | ADMIN | OPERATOR |
|---|---|---|---|---|
| Register/login | Yes | Yes | Yes | Yes |
| Search/trip/seat availability | Yes | Yes | Yes | Yes |
| Own profile | No | Own | Own | Own |
| Master fleet/route/schedule, assignments | No | No | Manage | No |
| Provision/disable operator | No | No | Manage | No |
| Booking create/cancel | No | Own | No | No |
| Checkout/init payment | No | Own | No | No |
| Booking history/detail | No | Own | Admin read | No |
| Payment/case lists, dashboard | No | No | Read only | No |
| Ticket QR | No | Own | No | Scan input only |
| Own assigned schedule list (PUB-48) | No | No | No | Own assignments |
| Manifest/validate/check-in | No | No | No | Assigned schedule |
| Internal command | No | No | No | No |

- Validate DTO first after size and access checks; derive actor from verified token, never from body/query. Customer `customer_id` is `sub`. No mass assignment of status, role, amount, owner or deadlines. Apply owner filter at SQL read/update (`id` plus `customer_id`) where local; otherwise require committed owner projection from Booking. Unauthorized resource ID returns same 404 as missing for customer-scoped data. Wrong role/assignment returns 403 before sensitive lookup; expired/invalid credential 401. No leak via counts, timing differences deliberately induced, error or partial DTO.
- Admin read view omits QR, provider secrets, raw contact when unnecessary. Operator manifest only minimum passenger name, seat, ticket number/status and schedule details as PRD-05; no checkout/contact or unrelated schedules. Ticket QR only owner read endpoint. Do not expose raw DB row or `SELECT *` response.
- Aggregation first verifies authorization/ownership/assignment before fan-out; downstream owner service rechecks actor scope. Required source failure 503/504; optional field only explicit unavailable semantics defined PRD-05. No unrestricted search of private data via aggregator. Public seat projection never reveals reservation owner.
- Check-in validates assignment and window both at Validation and Ticket. A read-only successful scan is not proof authorizing later check-in. Ticket does atomic conditional update/receipt. Replayed check-in rechecks current operator identity/assignment before returning original receipt, even if departure passed. New check-in outside allowed window fails. Assignment races across DBs cannot be globally atomic; reject if revocation observed before authoritative check, keep bounded request window and audit.

## 5. Service-to-service authentication and actor propagation

### 5.1 Separation of credentials

Use asymmetric short-lived JWS assertions. Each calling microservice has its own service RSA keypair (minimum 2048 bits); a service that never calls internal API need not hold a signing key. Public key registry is pinned by caller and kid at receiver. Gateway forwards public bearer unchanged, strips internal headers and has no domain caller permission. Auth access-signing key differs from Auth service-signing key. No global shared HMAC secret. No new service discovery/key service needed.

`X-Service-Authorization: Bearer <service_jws>`; `typ=svc+jwt`, `alg=RS256`, known `kid`; claims:

| Claim | Value |
|---|---|
| `iss`, `sub` | Canonical caller app name, equal, e.g. `booking-service` |
| `aud` | Exact destination app name, e.g. `transport-service` |
| `scope` | One exact PRD-05 INT route ID, e.g. `INT-07` |
| `htm` | Uppercase actual HTTP method |
| `htu` | Exact path + raw query as sent, origin excluded |
| `bh` | Base64url SHA-256 of exact UTF-8 HTTP body bytes; empty bytes for no body |
| `ah` | Base64url SHA-256 of exact actor JWS ASCII, or null for service-only |
| `iat`, `nbf`, `exp` | NumericDate, lifetime <=60 s, tolerance <=5 s |
| `jti` | Random UUID v4 per HTTP attempt |

Reject duplicate credential headers, unknown caller/kid/audience/scope, mismatch method/target/body/actor hash, invalid signature or freshness. Hash raw body before parsing; do not reserialize JSON or normalize query after signing. Internal clients use fixed base URL from config, deterministic query serialization, no redirect, no arbitrary URL. Internal receivers use actual route ID and raw request target; reject encoded separators/traversal and ambiguous headers. Hash compare with constant-time equal-length bytes. Signing library creates fresh assertion each retry; durable operation ID stays unchanged. Key lookup never via arbitrary `iss` path/URL. Verify scope against actual route ID **and** receiver-side caller allowlist. Service scope is not domain eligibility.

### 5.2 Delegated actor assertion

For user-triggered internal operations requiring actor context (eligibility, identity, projections, assignment, scan/check-in), forward original access JWT in `Authorization` plus `X-Actor-Assertion: <actor_jws>`. The immediate caller verifies access JWT first, validates its own authorization, then signs a distinct `typ=actor+jwt` assertion with its service key; verifier uses separate type/schema. Claims: `iss=caller`, `sub=user UUID`, `role`, `aud=destination`, `scope=INT route ID`, `ath=base64url SHA-256(original access JWT ASCII)`, `iat`, `nbf`, `exp` (<=60s and no later than original token expiry), random `jti`. Service assertion `ah` binds this JWS to signed request; service and actor issuers must match. Receiver verifies both signatures/types/claims and original access JWT independently, compares sub/role and hash, checks active identity and operation ownership/assignment. Do not substitute a raw user ID, use assertion as user token, forward actor context to unrelated service, or extend expiry at a later hop.

If an internal receiver must call another service on behalf of user, issue fresh service and actor assertions as the immediate caller after verifying incoming context; keep original access token in memory for that request only. Service-only workflow (hold/finalize/release, payment event, issuance, recovery) uses authorized service assertion and committed resource evidence, no fake CUSTOMER token. Register/credential verify by Auth uses service-only scope (no authenticated actor yet). Target operator identity lookup for admin assignment uses delegated ADMIN actor plus narrowly validated target UUID; User returns only minimal identity for OPERATOR target. Identity lookup for actor itself must bind target UUID to sub. User checks own state locally, never recursively calls INT-03. No blanket identity enumeration endpoint. If original access expires mid-request, reject remaining new actor-context action; accepted durable workflow can resume under its narrow system permission without storing token.

```mermaid
sequenceDiagram
    participant O as Operator
    participant G as Gateway
    participant V as Validation
    participant T as Ticket
    participant U as User
    participant R as Transport
    O->>G: Access JWT + scan input
    G->>V: Verified bearer, allowlisted route
    V->>V: Reverify JWT and authorization
    V->>T: INT-29 service JWS + actor JWS + bearer
    T->>T: Verify caller, scope, body, actor binding
    T->>U: INT-03 active identity (fresh assertions)
    T->>R: INT-13 current assignment (fresh assertions)
    T->>T: Check domain guards and atomic commit
    T-->>V: Minimal check-in receipt
    V-->>O: Response via Gateway
```

### 5.3 Receiver allowlist (PRD-05 authoritative exact paths)

| Receiver | Caller | Allowed scope |
|---|---|---|
| User | Auth | INT-01 register, INT-02 verify |
| User | Domain service needing current identity | INT-03 actor or narrowly permitted target; no bulk lookup |
| Transport | Aggregation | INT-04–06 public projection, INT-12 assigned operator evidence, INT-14 metrics |
| Transport | Booking | INT-07–11 hold/read/finalize/release |
| Transport | Validation, Ticket | INT-12–13 assignment/check-in context |
| Booking | Payment | INT-15 eligibility, INT-16 verified payment event |
| Booking | Ticket | INT-17 issuance evidence, INT-18 minimal projection |
| Booking | Aggregation | INT-18–20 projection/list/metrics |
| Payment | Booking | INT-21–23 close/poll/fact, INT-33 reconciliation case |
| Payment | Aggregation | INT-24–25 projection/metrics |
| Ticket | Booking | INT-26–27 issue/receipt |
| Ticket | Validation | INT-28–29 resolve/check-in |
| Ticket | Aggregation | INT-30–32 projection/manifest/metrics |

INT-03 only for current actor/explicit permitted assignment target; no Gateway by default. INT-04–06 guest search uses service-only read; protected projections, metrics and manifest require appropriate actor assertion. Read issuance/fact/receipt for durable orchestration uses service-only evidence, never a public role bypass. All other caller/route combinations denied; Auth, Validation and Aggregation expose no internal business routes. Check exact PRD-05 endpoint metadata rather than generating a wildcard from ranges. No Payment→Transport/Ticket, no Aggregation mutation, no direct Client→internal.

### 5.4 Replay, transport and failure boundaries

A signed request with short TTL and exact body binding can still be replayed within its validity window if captured. No global nonce database or Redis in MVP; `jti` not a claim of one-time use. TLS, local/private binding, narrow scopes and durable idempotency of every internal mutation mitigate risk. For reads, limit throughput and require current scope; for credential verify, throttle. Mutation operation ID + fingerprint + local transaction remains authoritative; reject mismatches, return historical receipt on identical retry where allowed. Do not use `jti` as business dedupe. A fresh valid signature does not imply seat/payment action is valid. Network errors or expired assertions never bypass validation; retry with fresh credentials and same stable operation. Do not automatically retry 401/403. Record safe security error, not signed tokens.

## 6. Gateway, network and HTTP security

| Boundary | Policy |
|---|---|
| Gateway :3000 | Only public allowlist; local bind 127.0.0.1 default; explicit controlled ingress for webhook |
| Services :3001–3008 | Loopback local; private bind in deployment; no external port forwarding |
| MySQL :3306 | Loopback/private; service-specific credentials; no internet exposure |
| External provider | HTTPS only to fixed sandbox host; verify certificate, no custom insecure agent |
| Production-like deployment | HTTPS/TLS at ingress and between hosts/services; private network ACL/firewall; no claim of mTLS unless configured/tested |

```mermaid
flowchart LR
    X[Public client / callback] --> H[Approved HTTPS ingress]
    H --> G[Gateway public allowlist]
    G --> S[Private microservice ports]
    S --> D[(Owner database only)]
    X -. denied .-> I[Internal routes and DB ports]
```

- Reject unknown public method/path before proxying. Never translate `/internal/v1`, expose catch-all proxy, trust `X-HTTP-Method-Override`, or forward arbitrary Host. Normalize/validate path consistently, reject traversal, ambiguous encoding, encoded slash/backslash and duplicate security headers. Gateway strips `X-Service-Authorization`, `X-Actor-Assertion`, untrusted identity headers, proxy forwarding headers from client; generate safe request/correlation IDs per PRD-05. Trust proxy only explicitly known ingress; default off locally. Do not trust arbitrary X-Forwarded-For.
- Use strict JSON content-type, body cap, depth/key count and field allowlist; reject duplicate critical keys before normal JSON parsing (test parser choice); reject prototype keys `__proto__`, `constructor`, `prototype` in untrusted structures. Reject invalid types, unsafe numbers, extra fields, invalid UUID/date/time. GET/DELETE no body per contract. No eval, shell interpolation, dynamic destination or arbitrary file access.
- Suggested body cap 64 KiB default, 8 KiB auth, 256 KiB admin layout, 64 KiB webhook; bounded header size and request timeout (align PRD-03), max query 4 KiB, pagination max per PRD-05. Reject oversize 413, unsupported media 415. Use `helmet` or equivalent for response headers, disable X-Powered-By. No-store sensitive responses. CORS disabled unless approved frontend origin; if enabled exact allowlist/method/header, never wildcard with credentials. CORS is not auth. No cookie session; CSRF threat revisited if cookies added. Browser client XSS/token storage outside backend-only MVP.
- SSRF: outgoing HTTP clients fixed named targets from validated configuration, no URL from request, no follow redirects; provider checkout URL only returned as validated HTTPS sandbox host, never fetched by generic client. Health endpoints minimal, no config/secret/DB host, internal service health not publicly proxied by default.

### 6.1 Rate limiting and abuse controls

Proposed single-instance fixed/sliding-window limits, configurable and benchmarked, separate buckets; in-memory counters not source of domain correctness. Bound map size and expire keys; over-capacity fail safely. Use trusted remote address, not arbitrary forwarded headers. Shared identity key for account limit should be keyed HMAC of normalized email with process-local secret, never log email key; apply uniformly for unknown and known account. Do not implement permanent account lockout (DoS risk). Return 429 + Retry-After when known. No blanket bypass on localhost except isolated test config.

| Route class | Initial limit | Additional control |
|---|---|---|
| Login | 10/min/IP, 5/min/account | User verify per account/caller; max 4 concurrent Argon2 hashes per User instance, tune memory |
| Register | 5/min/IP | Provisioning role check, strict body; bounded hashing |
| Public search/trip/seat | 60/min/IP | Pagination and bounded fan-out |
| Protected reads | 120/min/user | Owner scope and bounded result size |
| Booking create/payment init/cancel | 10/min/user per operation group | Durable idempotency; no duplicate checkout |
| Admin mutations | 30/min/admin | Audit and strict validation |
| Scan/check-in | 60/min/operator | Assignment, idempotent check-in; avoid lockout permanent |
| Webhook | 120/min/IP initial, separate bucket | Signature verification before provider lookup, bounded concurrent checks; never acknowledge unpersisted notification |
| Internal | 120/min/caller/scope initial | Narrow caller policy, bounded concurrency; recovery backoff |

Thresholds are design defaults, not measurements or guarantees. Separate provider webhook controls from customer limits; verify legitimate burst/retry and adjust without disabling authenticity. Internal rate limiting must accommodate durable recovery and not cause retry storms. Gateway and owner limits may both apply; document effective rate. Process restart resets counters; multiple replicas would need distributed enforcement review. No Redis in MVP.

## 7. Security by microservice type

### 7.1 Stateless

```mermaid
flowchart LR
    G[Gateway JWT / public policy] --> A[Auth :3001]
    A -->|Restricted credential API| U[User :3002]
    A -->|Sign with private key| J[Access JWT]
    G --> V[Ticket Validation :3007]
    V -->|Signed scoped calls| R[Transport]
    V -->|Read or check-in delegation| T[Ticket]
```

Auth: no database, no session. Login credentials only in request memory; User owns Argon2 verification. Limit brute force and enumeration; never log request body. Validation: no QR DB or duplicate check-in ledger; verifies operator and assignment, delegates to Ticket, no mutation authority on its own. API Gateway infrastructure is also stateless in business sense; local rate counters are ephemeral, not persistent sessions. Stateless does not imply absence of external database access through permitted API.

### 7.2 Persistence

```mermaid
flowchart LR
    C[Verified actor or service] --> S[Owner service]
    S --> A[Role / ownership / state checks]
    A --> Q[Parameterized SQL + transaction]
    Q --> D[(Own MySQL schema)]
    Q --> E[Durable evidence / audit]
```

| Service | Mandatory controls |
|---|---|
| User :3002 | Argon2id, role provisioning restrictions, active identity, scoped minimal projections, account operation dedupe, audit |
| Transport :3003 | Admin write policy, assignment verification, authoritative fare, atomic hold/finalize/release, exact ownership, no release on timeout |
| Booking :3004 | Owner check, trusted snapshots, stable operation IDs, verified payment event allowlist, durable inbox/work, no client status update |
| Payment :3005 | Owner eligibility, fence, trusted amount/order/time, webhook signature + GET status, checkout encryption, provider secrets isolation |
| Ticket :3006 | Booking-confirmation evidence, one ticket per item, opaque QR, owner-only QR read, assignment/window, atomic check-in |

### 7.3 Aggregation

```mermaid
flowchart LR
    C[Client] --> G[Gateway]
    G --> A[Aggregation :3008]
    A --> Z[Verify scope / owner / assignment]
    Z -->|Read only| R[Transport projection]
    Z -->|Read only| B[Booking projection]
    Z -->|Read only| P[Payment projection]
    Z -->|Read only| T[Ticket projection]
    Z -->|Minimal identity| U[User]
    A --> O[Filtered composed response]
```

No DB account or mutation scope. Guest search only public data. Customer booking detail first obtains owner proof from Booking; admin metrics only ADMIN, manifest assigned OPERATOR only. Downstream projection verifies authorization; no raw QR/checkout or passenger contacts in aggregate list. Parallel reads bounded (proposed max 4 independent calls at a time per request); timeout/error policy per PRD-03/05. No shared PII cache. Read-only service cannot correct payment, release seat or reissue ticket. A missing dependency is not an empty result or zero count.

## 8. Database isolation and cryptographic storage

- One MySQL instance, 5 schemas per PRD-04. Runtime users `user_app`, `transport_app`, `booking_app`, `payment_app`, `ticket_app` (proposed names) with distinct generated passwords. Each account scoped to own schema and host, not root, no global grants, GRANT OPTION, FILE, DDL or cross-schema access. Separate provisioning/migration credentials, only used for approved migration; no app load of migration secrets. `SHOW GRANTS` and negative cross-schema queries must prove isolation. Use table-level grants where feasible; append-only tables SELECT/INSERT; DELETE only allowed maintenance/layout operations. Auth/Validation/Aggregation/Gateway no DB credentials.
- Use `mysql2/promise` parameterized `execute` for all values. For identifiers/ORDER BY choose from static allowlist; never interpolate input. Multi-statements disabled. Do not leak SQL/error text or DB connection info. Pool bound, TLS with verified CA for remote DB, strict mode, UTC session, least privilege. InnoDB transaction, row-level locks and constraints per PRD-04; no DB transaction held during HTTP call.
- `users.password_hash` PHC only. Booking passenger and account PII use existing restricted schema; no new NIK/card data. For MVP local host use OS access control, private DB, encrypted backups; full-disk/managed encryption for deployed environment and documented risk if unavailable. No claim that MySQL column encryption exists by default. Do not copy production PII into tests/seed. Synthetic fixture only.

### 8.1 Checkout encryption (Payment only)

Use existing `checkout_token_ciphertext` and `checkout_url_ciphertext` VARBINARY(4096) when retaining resumable values. AES-256-GCM, independent random 32-byte key stored outside DB, random 12-byte nonce unique per encryption, 16-byte authentication tag. Use Node crypto or established library, no homemade cipher. Proposed binary envelope: version byte=1, key-id length byte, ASCII key-id (1–64 bytes), nonce 12 bytes, tag 16 bytes, ciphertext remainder. AAD deterministic UTF-8 JSON array `["payment-checkout-v1",payment_id,booking_id,provider_order_id,field_name,key_id]` of exact canonical IDs; field name distinct for token vs URL. Validate envelope length, known version/kid, tag before plaintext use, bound bytes to column capacity; reject malformed/oversize. Never truncate. No fallback plaintext; decryption failure => explicit unavailable/reconciliation, not create another order. URL validated against approved sandbox host and current owner/eligibility after decrypt. Never return checkout when closed/expired/uncertain or owner unknown. Do not store unnecessary token if redirect-only suffices.

Rotation: load approved old/new keys in Payment only, new writes active kid; controlled re-encrypt old fields with fresh nonce; verify decrypt and rollback before retiring old key, account for encrypted backups. Do not log ciphertext, key, plaintext or authentication tag. Historical evidence excludes checkout URL/token; deletion/retention policy reviewed before implementation.

### 8.2 QR representation and check-in

Retain PRD-04 `tickets.qr_identifier BINARY(32)` unique. Generate `crypto.randomBytes(32)` per ticket, encode canonical unpadded base64url (43 chars); reject noncanonical, invalid length, case change; bounded collision retry. No personal data, JWT, sequential ID or predictable hash in QR. `ticket_number` public reference not a credential. QR presented in JSON body only, not URL/query. Only customer owner receives QR in dedicated ticket detail, operator sends scanned QR after authentication/assignment; never in admin/manifest/list/audit/log. QR alone cannot authorize check-in; verify schedule, window, status and assignment. Ticket local transaction conditional ISSUED→USED + receipt, idempotency semantics PRD-02/04/05. DB storage is raw random bytes, not hash/encrypted column: re-render simple but DB compromise exposes QR. Backup encryption/access isolation mitigate; if field-level encryption/hash lookup required, revise PRD-04 before migration; do not silently change schema.

## 9. Midtrans payment security

Use classic Snap Sandbox only, not BI-SNAP or production. Sources rechecked for classic notification signature and credential roles. Keep provider implementation behind Payment adapter. `MIDTRANS_SERVER_KEY` for server-side Basic auth; `MIDTRANS_SIGNATURE_SECRET_KEY` for callback signature. Documentation distinguishes these roles since 28 October 2026; older merchant setup may initially have same value, but configuration and rotation remain separate. No automatic fallback to Server Key on verification failure. Client Key only if integration requires it; no server key in client. Startup rejects production env/host and missing required credentials when payment mode is enabled. No credentials shared with Gateway/Booking/Ticket.

```mermaid
sequenceDiagram
    participant M as Midtrans
    participant G as Gateway
    participant P as Payment
    participant D as payment_db
    participant B as Booking
    M->>G: POST /api/v1/webhooks/midtrans
    G->>P: Bounded payload, no customer JWT
    P->>P: Verify provider signature
    alt Invalid signature
        P-->>M: 401 via Gateway
    else Valid signature
        P->>M: HTTPS GET authoritative status
        P->>P: Validate order, amount, currency, time, status
        P->>D: Commit observation + fact + delivery job
        P-->>M: Durable 200 ACK via Gateway
        P->>B: INT-16 signed verified event
    end
```

### 9.1 Verification steps (PUB-38)

1. Gateway permits exact POST route; callback uses approved public HTTPS ingress/tunnel only for Gateway, no exposure of internal ports. No JWT for provider notification; do not rely solely on IP or CORS. Validate content type, max size, duplicate security fields, shape. Preserve exact string `order_id`, `status_code`, `gross_amount`, `signature_key`; do not parse amount before signature.
2. Compute SHA-512 over UTF-8 concatenation `order_id + status_code + gross_amount + SignatureSecretKey` per classic provider contract. Require signature 128 hex chars; decode to 64 bytes; compare equal length using `crypto.timingSafeEqual`. Never log source string or expected signature. Reject malformed 400 / invalid signature 401; no provider query or domain update for invalid request. This provider-defined hash is not the internal JWS mechanism.
3. Fetch current authoritative status via fixed HTTPS sandbox API using stable order ID, server key, verified TLS, bounded timeout. Match local attempt/order, exact integer IDR gross amount, currency if supplied, provider transaction identity, relevant fraud status and supported method. Verify successful payment time from documented method-specific evidence; `transaction_time` may mean creation, callback arrival is not paid_at. If evidence absent/mismatch, do not invent value or fulfill.
4. Serialize verified facts per attempt; dedupe provider observations, no regression on stale event, preserve corrections and anomaly cases per PRD-02/04/05. Commit evidence, fact and delivery job before 200 ACK. Valid duplicate after durable receipt returns 200. Valid mismatch/unmatched only acknowledged after durable review evidence and required recovery; transient verification/storage failure => 503, no fake success. No full raw webhook body in DB/log. ACK format PRD-05. Do not synchronously require Booking/Ticket availability to acknowledge durable Payment receipt.
5. Booking receives signed service event INT-16, validates references/amount/version and durable inbox, coordinates Transport finalization and Ticket issuance. Payment success alone cannot issue ticket or set booking CONFIRMED. No public/admin mark-paid or refund endpoint. Redirect/client callback only informational; does not set SUCCESS.

### 9.2 Safe close and failure rules

- Only approved sandbox payment methods demonstrated to satisfy hold deadline and safe close. Snap session expiry alone does not guarantee method nonpayable. Provider GET 404 alone not safe release if create may have been sent. Fence/attempt states, operation evidence and unknown outcomes per PRD-02/04/05; no auto release on provider timeout, invalid callback, worker exhaustion or clock tolerance.
- Verified late/uncertain payment uses existing reconciliation path, not forcibly taking seats assigned to another customer. Provider secret rotation: use active configured credential; if provider supports explicit overlap, verify during phase 06 and document bounded window, no arbitrary old-key fallback; on compromise revoke/rotate, pause init if necessary, reconcile outstanding attempts via trusted API. No automatic refund in MVP.
- Phase 06 must prove actual merchant Signature Secret Key, method allowlist, expiry/close semantics, trusted paid-time availability, URL host, webhook retry/ACK and TLS connectivity. If unsupported, report blocker and seek reviewed business change; do not disable verification or simulate production success. Deterministic fixtures for rare failures clearly labeled mock.

## 10. Secret management and environment contract

| Variable / file | Owner | Purpose |
|---|---|---|
| `ACCESS_JWT_PRIVATE_KEY_FILE`, `ACCESS_JWT_KID` | Auth only | Access signing |
| `ACCESS_JWT_PUBLIC_KEYS_FILE` | Gateway and protected service verifiers | Local kid→public PEM mapping |
| `SERVICE_SIGNING_KEY_FILE`, `SERVICE_SIGNING_KID` | Each authorized caller | Service/actor JWS signing; separate key per caller |
| `SERVICE_TRUST_REGISTRY_FILE` | Internal receivers | Caller/kid→public PEM and receiver-side scopes |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Each persistence app | Own schema only |
| `MIDTRANS_ENV`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_SIGNATURE_SECRET_KEY` | Payment | Sandbox adapter/auth/notification |
| `MIDTRANS_MERCHANT_ID`, `MIDTRANS_CLIENT_KEY` | Payment as needed | Integration config, no private key exposed |
| `CHECKOUT_ENCRYPTION_KEYS_FILE`, `CHECKOUT_ACTIVE_KEY_ID` | Payment | AES key ring outside DB/repo |
| `ALLOWED_ORIGINS`, `TRUSTED_PROXY` | Gateway | Explicit ingress/CORS configuration |
| `ACCESS_JWT_TTL_SECONDS`, `SERVICE_ASSERTION_TTL_SECONDS` | Respective signers/verifiers | Defaults 28800/60 (JWT boleh diperpendek sampai 900); validate upper bounds |

Names proposed for Phase 00; align with existing `.env.example`, no duplicate settings. Key registry public keys not secret but integrity critical, read-only verified config; private key files outside repo restricted to process owner (POSIX 0600 or Windows ACL equivalent). `.env.example` placeholders only; `.env`, `.env.*` secret variants, key directories and real Postman environments ignored with explicit exception for examples. Do not use one root `.env` loaded by all apps containing all credentials. Startup validates required config for enabled components, allowed sandbox hosts, key types/lengths and matching kid, DB/schema; fail fast without printing values. Health readiness must not leak env. Test-only generated keys distinct from runtime. Rotation checklist: inventory key owners, deploy new trust, verify readiness, switch, remove expired/compromised key, verify old key rejected, document safe metadata. Never commit or transmit real keys in chat. If exposed, rotate/revoke, assess logs/Git history and dependent data; deleting file alone insufficient.

## 11. Logging, audit, privacy and operational security

| Log allowlist | Do not log |
|---|---|
| UTC timestamp, service, route template, method, status, elapsed time | Raw URL query with credential, full request/response body |
| Request/correlation ID, stable operation ID, safe resource ID | Authorization, service/actor assertions, password/hash, cookie |
| Safe error code, decision outcome, retry count | Midtrans keys, signature, checkout token/URL, raw provider payload |
| Authenticated actor ID/role when necessary, caller name, kid | Passenger name/contact, raw QR, encryption key or ciphertext |

Use structured JSON logger with allowlisted fields, redaction at source and final sink, bounded strings, sanitize control characters (log injection). Never pass raw Express req/res, axios/fetch config, SQL bind parameters, error cause/stack to public. Dev debug must not weaken redaction. Restricted log access; owner DB audit/operation/receipt append-only according to PRD-04, same transaction as completed mutation when relevant. Denials logged minimally; avoid attacker-controlled unbounded volume. No audit endpoint exposes raw records outside existing projection. Request IDs not authentication. Preserve security incident evidence and domain dedupe for MVP; production retention/purge/consent obligations require separate review, not assumed compliance. Encrypted backup with external protected key; test restoration to isolated DB without exposing data. Local demo synthetic data only. No card number, CVV or government ID collection; hosted checkout.

Operational response: if suspected compromise, stop affected ingress/credential use, rotate impacted keys, inspect safe audit/evidence, revalidate provider facts, preserve seat holds where uncertainty remains, document incident/recovery. Never manually set PAID or release unknown booking just to clear dashboard. Monitor failed logins, invalid service identity, forbidden owner access, webhook mismatch, unusual check-in conflict, payment UNKNOWN, queue/worker age. Alerts via local structured logs/report suffice for MVP; no new monitoring stack.

## 12. Implementation standards and review gates

| Phase | Security task | Evidence |
|---|---|---|
| 00 initialization | Validate config, gitignore, safe logger/errors, key generation script design, dependency lock | Secret scan, config tests, no real keys committed |
| 01 DB foundation | Isolated grants, parameterized SQL, migration account separation, constraints | SHOW GRANTS redacted, cross-schema/DDL denial, rollback test |
| 02 Gateway | Public allowlist, header strip, JWT verifier, rate/body limits, no wildcard | Negative HTTP routing and spoof tests |
| 03 Auth/User | Argon2id, token signing/validation, role/active check, service auth, provisioning | Password/JWT/identity tests and benchmark |
| 04 Transport | Admin guards, assignment, signed operation scopes, transactional seat | Role/caller/concurrency tests |
| 05 Booking | Owner checks, evidence validation, idempotency and recovery permissions | IDOR, forged event, repeated create tests |
| 06 Payment | Sandbox adapter, signature, authoritative query, encryption, safe close | Real sandbox evidence + mock failure cases distinguished |
| 07 Ticket | QR, owner-only access, assignment, atomic check-in | Replay, invalid scan, concurrent check-in tests |
| 08 Aggregation | Read-only scope, DTO filtering, fan-out bound | Unauthorized/partial/timeout tests |
| 09 Integration | E2E security regression, key rotation, failure recovery | Recorded tests and safe HTTP evidence |
| 10 Audit | Dependency review, secret scan, privilege and route inventory | Findings with severity, remediation, residual risks |

Shared packages may provide token verifiers/signers, service client wrapper, validation and redaction utilities, rate middleware and safe error class; no shared private keys, repositories or domain SQL. Keep service-specific authorization rules in owner. Express middleware order: request metadata/size/path gate → rate gate (IP before costly work) → route access & signature/bearer verification → actor/role checks → strict DTO → domain ownership/state guard → repository/client. Where raw body binding required, capture bounded raw bytes before JSON parse; webhook critical-key validation before signature. Error handler last, log sanitized. Verify owner checks before responding with private fields. Do not treat middleware order as substitute for local transactional guards.

Dependency security: pin versions in lockfile after compatibility audit, run package audit and review actionable findings; no blind force-upgrade, no dependency installation scripts from untrusted source. Verify supported runtime/MySQL version at Phase 00/01. Test security using local isolated schemas and synthetic accounts; no external target scanning or real payment. No claim of PCI DSS/ISO or production readiness.

## 13. Security acceptance test matrix

All tests below are planned, not executed. Evidence should include test ID, setup, expected/actual status, safe resource state before/after, PASS/FAIL/BLOCKED. Failure test must prove absence of unauthorized side effect, not only HTTP status.

| ID | Scenario | Expected result |
|---|---|---|
| SEC-T01 | Register attempts role ADMIN/status injection | 400/422; no privileged account |
| SEC-T02 | Same password two users | Different salts/hashes; no plaintext |
| SEC-T03 | Password boundaries/Unicode | Policy enforced without truncation |
| SEC-T04 | Unknown, wrong, disabled credentials | Same generic 401; no token |
| SEC-T05 | User DB down at login | 503/504, no token |
| SEC-T06 | Brute force and hash concurrency | 429/bounded work, no uncontrolled memory |
| SEC-T07 | Valid token after Auth restart | Valid within lifetime; no session dependency |
| SEC-T08 | Missing/expired/future JWT | 401, no mutation |
| SEC-T09 | Tampered JWT, alg none or HS/RS confusion | 401 |
| SEC-T10 | Wrong issuer/audience/type/kid | 401, no remote key fetch |
| SEC-T11 | Account disabled or role mismatch after issuance | Next protected check rejected |
| SEC-T12 | User identity unavailable | Protected action fails closed |
| SEC-T13 | Access key rotation and old key removal | New accepted; retired rejected after policy window |
| SEC-T14 | Customer reads/cancels another booking | 404, no data/state changes |
| SEC-T15 | Customer injects price/customer/status | Rejected; authoritative values only |
| SEC-T16 | Admin attempts owner checkout or mark-paid | Denied/no such route |
| SEC-T17 | Operator unassigned scans valid QR | 403, no passenger detail |
| SEC-T18 | Public direct internal path/header spoof | Gateway rejects/strips; no dispatch |
| SEC-T19 | Direct internal request no service assertion | 401 |
| SEC-T20 | Wrong caller or scope with valid signature | 403; no mutation |
| SEC-T21 | Service assertion wrong audience/expired/type | 401 |
| SEC-T22 | Signed body, method, target or query altered | 401; no processing |
| SEC-T23 | Actor assertion changed/replaced | Rejected by binding/type/signature |
| SEC-T24 | Delegated actor role/sub differs from access JWT | Rejected |
| SEC-T25 | Actor token expired / downstream identity disabled | Fail closed; no new actor action |
| SEC-T26 | Recovery without customer token | Only allowed durable service scope succeeds |
| SEC-T27 | Aggregation tries mutation scope | 403, owner unchanged |
| SEC-T28 | Repeat signed hold same operation | Idempotent receipt, no extra seats |
| SEC-T29 | Same op ID different semantic payload | 409, original effect retained |
| SEC-T30 | SQL injection in search/login/sort | Validation/parameterization; no unauthorized rows |
| SEC-T31 | Runtime account cross-schema or DDL | MySQL denies |
| SEC-T32 | Oversize/malformed/duplicate keys/body type | 400/413/415 as applicable |
| SEC-T33 | Path traversal, duplicate Authorization, proxy spoof | Rejected; no internal bypass |
| SEC-T34 | SSRF input / arbitrary redirect host | No outbound request/unsafe redirect |
| SEC-T35 | Invalid Midtrans signature | 401; no provider query/fact change |
| SEC-T36 | Valid signature but mismatched verified amount/order | No fulfillment; durable review |
| SEC-T37 | Duplicate/stale webhook | Durable dedupe, no duplicate ticket/regression |
| SEC-T38 | Provider timeout / missing paid time | Unknown/review; no unsafe release |
| SEC-T39 | Client success callback / forged internal event | No payment success from client; unauthorized rejected |
| SEC-T40 | Checkout ciphertext altered or swapped between records | GCM auth failure; no plaintext or new order |
| SEC-T41 | Checkout access after deadline/other owner | No URL/token exposed |
| SEC-T42 | QR malformed/wrong schedule/used | Invalid result or conflict, no PII leak |
| SEC-T43 | Concurrent check-ins different operation IDs | Only one USED transition/receipt |
| SEC-T44 | Same check-in op replay with revoked assignment | 403; no historical receipt leak |
| SEC-T45 | Aggregation dependency unavailable | Explicit error/allowed unavailable; no invented data |
| SEC-T46 | Inspect public/admin/manifest response fields | No unauthorized QR/contact/secret |
| SEC-T47 | Inspect logs, errors, git and exported Postman | No real secrets/passwords/JWT/raw QR/PII |
| SEC-T48 | Production env / TLS cert failure | Startup or provider call rejected |
| SEC-T49 | Rate limit recovery/restart | No duplicate effect; counters not business authority |
| SEC-T50 | Restore backup / rotate checkout key | Controlled successful decrypt/restore; old keys handled safely |

### 13.1 Definition of done

- [ ] Route-level role and caller allowlists match PRD-05 48/33 endpoints; health handled separately.
- [ ] Access JWT and service/actor verifiers independently tested with invalid types/keys/claims.
- [ ] Every persistence service proven isolated using own runtime credential.
- [ ] Security diagrams distinguish Stateless, Persistence and Aggregation.
- [ ] Midtrans signature, status verification and safe close demonstrated in sandbox before payment phase marked complete.
- [ ] Logs and exports inspected for sensitive data; no hidden bypass or default credentials.
- [ ] All negative tests relevant to phase executed and results recorded; failures not silently ignored.
- [ ] Review residual risks (single-instance limits, bearer replay, raw QR DB, distributed authorization race) and obtain approval before coding/deployment.

## 14. Handoff, references and approval checkpoint

PRD-07 must include process diagrams with trust boundary, actor identity, Gateway access, internal signed caller, current authority, owner DB, failure/alternate flow and safe response. PRD-08 and implementation phases must include security prerequisites, test IDs and approval gates. If any contract differs from earlier documents, record decision in `docs/progress/decision-log.md` and update affected PRDs only after approval. This document does not create migrations, keys, credentials, service code, test results or deployment.

Open verification: Node/Express/MySQL/library versions, Argon2 resource benchmark, exact operational rate limits, parser handling duplicate JSON keys and raw body signature, private networking/HTTPS setup, key registry format and provisioning, Windows file ACL, Midtrans merchant method/expiry/paid-time capabilities, backup encryption/restore, retention policy. No real secrets required for this review. No additional dependency except reviewed small libraries (JOSE, Argon2id, validation/rate limiting, safe logger) and Node built-ins; no Redis, broker, external identity provider or new DB tables. All SEC-D decisions remain proposals until approved; requesting next PRD is not automatic authorization to execute code.

### References (external guidance; project-specific parameters are design proposals)

- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html — Argon2id minimum baseline and cost tuning.
- OWASP Authentication Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html — password policy, generic errors and throttling.
- OWASP Cryptographic Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html — authenticated encryption and key handling.
- RFC 8725, JWT Best Current Practices: https://www.rfc-editor.org/rfc/rfc8725 — validation and separation of token types.
- Midtrans Access Keys: https://docs.midtrans.com/docs/access-keys — separate Signature Secret Key and Server Key.
- Midtrans HTTP(S) Notification / Webhooks: https://docs.midtrans.com/docs/https-notification-webhooks — classic notification signature and provider status verification.
- Midtrans Get Transaction Status: https://docs.midtrans.com/reference/get-transaction-status — authoritative provider query; method-specific behavior to verify.

Review gate: confirm security defaults and accepted MVP residual risks; approve specification before Phase 00–10 execution. Next document: `07-business-process-flow.md`.
