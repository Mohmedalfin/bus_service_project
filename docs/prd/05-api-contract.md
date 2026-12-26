# PRD 05 — API Contract

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/prd/05-api-contract.md` |
| Status | READY_FOR_REVIEW — proposed API specification |
| Scope | Public REST API, internal REST contracts, payloads, authorization, error handling, operation evidence, Midtrans adapter |
| References | `AGENTS.md`, `README.md`, PRD-00 through PRD-04 |
| Next | `06-security-architecture.md` |
| Implementation | Phases 02–09, after approval |

## 1. Objective and boundaries

Kontrak ini merupakan acuan implementasi Express.js bagi semua service, bukan bukti endpoint telah tersedia. Sistem backend-only, single operator, rute dan harga ditetapkan admin, 8 microservices, satu gateway, 5 database logis MySQL. Tidak menambah service, database, Redis, broker, ORM, atau frontend. Setiap operasi ditangani pemilik domain; gateway tidak melakukan business logic; aggregation read-only. PRD-02 menentukan aturan bisnis dan transisi, PRD-03 menentukan dependensi, PRD-04 menentukan skema fisik. Ketentuan baru di dokumen ini adalah usulan untuk review, bukan persetujuan otomatis terhadap nilai konfigurasi sebelumnya.

Kontrak menggunakan nama `snake_case` sesuai model data, JSON UTF-8, UTC ISO 8601, integer IDR, UUID v4. Route publik melalui `http://localhost:3000/api/v1`; production di luar scope. Route internal melalui port service tujuan `/internal/v1` dan tidak pernah diproxy publik. TLS wajib untuk traffic non-loopback dan webhook provider. Public route tetap memerlukan otorisasi sesuai tabel, bukan berarti semua terbuka tanpa login.

## 2. Service registry and gateway routing

| Service | Port | Prefix publik (relatif ke `/api/v1`) | Pemilik data |
|---|---:|---|---|
| Gateway | 3000 | `/health/live` (di luar versi) | — |
| Auth | 3001 | `/auth` | — |
| User | 3002 | `/users/me`, `/admin/users` | user_db |
| Transport | 3003 | `/admin/fleets`, `/admin/routes`, `/admin/schedules`, `/operator/schedules` | transport_db |
| Booking | 3004 | `/bookings` (create, status, cancel) | booking_db |
| Payment | 3005 | `/bookings/:booking_id/payment`, `/admin/payments`, `/admin/payment-cases`, `/webhooks/midtrans` | payment_db |
| Ticket | 3006 | `/tickets`, `/bookings/:booking_id/tickets` | ticket_db |
| Ticket Validation | 3007 | `/operator/tickets` | — |
| Aggregation | 3008 | `/trips`, `/bookings` (detail/history), `/admin/dashboard`, `/admin/bookings`, `/operator/schedules/:id/manifest` | — |

Gateway menggunakan allowlist **method + path** di §5–11, bukan proxy wildcard. Register path spesifik (`/bookings/:id/status`, `/bookings/:id/payment`, `/bookings/:id/tickets`) secara eksplisit; route `/bookings/:id` hanya GET menuju Aggregation. `GET /bookings` menuju Aggregation dan `POST /bookings` menuju Booking. Tidak ada fallback proxy pada path tidak dikenal. Reject traversal, encoded separator, duplicate security headers, method override, oversized body. Gateway memvalidasi JWT awal dan rate limit; service tujuan memvalidasi JWT dan hak akses lagi. Header internal/actor buatan client dibuang. Gateway tidak boleh membuat identitas service yang menyamar sebagai caller domain.

Health: seluruh 9 proses `GET /health/live` (200 bila proses hidup) dan `GET /health/ready` (200 jika siap, 503 jika tidak). Hanya liveness gateway dapat diakses client; readiness lokal/operasional, tidak diteruskan gateway. Readiness memeriksa dependensi esensial sesuai PRD-03, bukan melakukan mutation atau menghubungi provider setiap probe. Response minimal `{ "status": "UP" }` atau `{ "status": "NOT_READY" }`.

## 3. Shared HTTP specification

### 3.1 Headers and identity

| Header | Direction | Rule |
|---|---|---|
| `Content-Type: application/json` | JSON body | Required except requests without body; invalid type 415 |
| `Accept: application/json` | Request | JSON only for MVP |
| `Authorization: Bearer <access_token>` | Client protected | Verify signature, allowed algorithm, issuer/audience/expiry; JWT settings PRD-06 |
| `Idempotency-Key` | Selected public commands | Required for register, operator provisioning, booking create, check-in; high entropy UUID v4 recommended, 16–128 ASCII `[A-Za-z0-9_-]`; check-in requires UUID v4 per DB operation ID |
| `X-Request-Id` | Request/response | Gateway generates or normalizes safe value; unique per HTTP attempt, not a credential |
| `X-Correlation-Id` | Internal workflow/response | Stable workflow trace; server-generated or validated, propagated through workers; not operation key |
| `X-Service-Authorization` | Internal only | Service credential/assertion, exact signing protocol PRD-06; must authenticate caller and intended target/operation |
| `X-Actor-Assertion` | Internal only, when user context needed | Proposed signed/delegated actor context bound to caller and purpose; never trust raw `user_id`/`role` header; final scheme PRD-06 |
| `Cache-Control: no-store` | Protected sensitive responses | Token, booking, payment, QR, account, operator manifest |
| `Retry-After` | 429/503 when known | Seconds; never promise outcome from retry delay |
| `Location` | 201/202 as applicable | Relative canonical public status/resource path; not an internal URL |

Internal credentials may differ from gateway-to-domain forwarded JWT. Internal actor assertion identifies subject, role, scope and freshness, not a substitute for active status/ownership/assignment check. Domain services receiving user action can query User identity; read contracts cannot recursively invoke the orchestrator. Internal routes accept only authenticated service identities from §12, deny by default. Do not log any credential, password, raw QR, checkout URL/token, or full provider payload. PRD-06 finalizes cryptographic parameters; until then no implementation using hardcoded shared secret or trusted arbitrary caller header.

### 3.2 Data conventions

| Type | Validation / wire format |
|---|---|
| UUID | Canonical lowercase hyphenated UUID v4; reject invalid input before SQL |
| Timestamp | RFC3339/ISO 8601 UTC `2026-12-20T10:00:00.000Z`; accept explicit offset for admin datetime input, normalize to UTC; no timezone-less timestamps; preserve microsecond precision internally where required |
| Local date | `YYYY-MM-DD`, valid calendar date in Asia/Jakarta; convert local midnight range `[start,end)` to UTC |
| Money | JSON integer IDR, positive, <= Number.MAX_SAFE_INTEGER; safe multiplication/sum; exact conversion from DB BIGINT or provider decimal string, reject nonzero fractional rupiah; no float parsing/truncation |
| Version/count | Nonnegative safe integer; if DB counter exceeds safe representation return explicit range error, never round |
| Name | Trimmed nonblank string <=120 characters; retain meaningful Unicode; no HTML rendering from values |
| Email | Valid normalized trimmed lowercase, <=254; no public echo of account existence at login |
| Phone | Normalized valid contact string <=32; no numeric conversion (leading plus/zero preserved) |
| Code/label | ASCII uppercase normalized, fleet/route code <=32, seat label <=16; no whitespace-only |
| Enum | Exact uppercase domain enum; no generic status patch outside defined transitions |
| Nullable field | Explicit `null` when known absent or not yet available; omitted only for documented optional field; unknown upstream is not null-as-absence |
| Object | Strict request allowlist, reject unrecognized fields except documented provider notification extensibility |

Passwords: propose 12–128 Unicode characters and max 512 UTF-8 bytes; do not trim/normalize, must not silently truncate; exact password policy PRD-06. All body lengths validated in bytes/characters as appropriate. UUIDs in examples illustrative; test fixtures must use actual valid IDs. Public request body cannot include trusted `customer_id`, role, total, payment status, deadline, booking status, provider keys. Derive actor from verified token. For seat selection use `schedule_seat_id` with `seat_label` verification, never fleet-seat IDs.

### 3.3 Response envelopes

Success single-resource `200/201`:

```json
{
  "data": { "id": "a0000000-0000-4000-8000-000000000001", "status": "PENDING_PAYMENT" },
  "meta": { "request_id": "req-demo-01", "correlation_id": "corr-demo-01", "as_of": "2026-12-20T01:00:00.000Z" }
}
```

Success list `200`: `data` is array; `meta` also contains `page`, `limit`, `has_more` (boolean). `page` default 1, `limit` default 20 max 100, page max 10000 (proposal); validate integer and bounded offset, use LIMIT + 1 for `has_more`; no total required. Stable ordering with ID as tie-breaker. Empty array means successful query no matches. Offset pagination may shift with concurrent writes; no global consistent snapshot. Date list filters optional `from`, `to` as local dates (exclusive `to`, require both if either provided; default all for history, max 366-day range when provided). Dashboard requires range (max 366 days). Exact allowed filters in endpoint tables; unknown query keys rejected. `as_of` indicates response composition time, not a global transaction timestamp.

Accepted durable workflow `202`: includes resource ID, current state, `poll_url`, optional operation ID, `retry_after_seconds` (proposal 2). Return only if intent/work committed; if persistence outcome unknown and cannot confirm, return 503/504 and instruct same-key retry. A 202 never means successful payment, hold, cancellation or ticket issuance. Example:

```json
{
  "data": {
    "id": "a0000000-0000-4000-8000-000000000001",
    "status": "CREATING",
    "poll_url": "/api/v1/bookings/a0000000-0000-4000-8000-000000000001/status",
    "retry_after_seconds": 2
  },
  "meta": { "request_id": "req-demo-02", "correlation_id": "corr-demo-02", "as_of": "2026-12-20T01:00:00.000Z" }
}
```

Error envelope (no `data`):

```json
{
  "error": {
    "code": "SEAT_UNAVAILABLE",
    "message": "Kursi yang dipilih tidak lagi tersedia.",
    "details": [{ "field": "items", "reason": "SEAT_CONFLICT" }],
    "retryable": false
  },
  "meta": { "request_id": "req-demo-03", "correlation_id": "corr-demo-03" }
}
```

`details` optional, sanitized, no other customer's identity or SQL/stack/provider secret. `retryable` true only when repeating a read or same idempotent operation can be safe; never tells client to create a new booking on uncertainty. For durable definitive rejection of booking create, include safe `error.resource_id` and `error.poll_url` for owner after intent committed; no resource ID for pre-intent validation rejection. Read status returns current state, not a fabricated previous success. All API responses use envelope except minimal health and provider webhook ACK. Internal operation receipts use same envelope with typed data.

### 3.4 HTTP status and stable error codes

| HTTP | Codes (representative registry) | Handling |
|---:|---|---|
| 400 | INVALID_JSON, INVALID_REQUEST, INVALID_QUERY, INVALID_ID, IDEMPOTENCY_KEY_REQUIRED | Fix input; no retry unchanged |
| 401 | AUTH_REQUIRED, INVALID_TOKEN, INVALID_CREDENTIALS, INVALID_SERVICE_IDENTITY, INVALID_PROVIDER_SIGNATURE | Reauthenticate; generic login error incl. disabled |
| 403 | FORBIDDEN, ACCOUNT_DISABLED, OPERATOR_NOT_ASSIGNED, CALLER_NOT_ALLOWED | Valid identity lacks permission |
| 404 | NOT_FOUND, BOOKING_NOT_FOUND, TICKET_NOT_FOUND, PAYMENT_NOT_FOUND, OPERATION_NOT_FOUND | Missing or hidden owner resource; operation lookup absence is not non-execution proof |
| 405 | METHOD_NOT_ALLOWED | Allow header where safe; internal paths hidden at gateway |
| 409 | EMAIL_UNAVAILABLE, CODE_CONFLICT, FLEET_SCHEDULE_OVERLAP, INVALID_STATE, SCHEDULE_IMMUTABLE, SEAT_UNAVAILABLE, PRICE_CHANGED, IDEMPOTENCY_CONFLICT, PAYMENT_FENCE_CLOSED, BOOKING_NOT_PAYABLE, TICKET_ALREADY_USED, CHECKIN_WINDOW_CLOSED, SCHEDULE_NOT_BOOKABLE, PAYMENT_MISMATCH | Definitive state/business conflict; safe replay only if specified |
| 413 | BODY_TOO_LARGE | Limit request body |
| 415 | UNSUPPORTED_MEDIA_TYPE | Require JSON |
| 422 | VALIDATION_FAILED, INVALID_SEAT_SELECTION, INVALID_DATE_RANGE | Syntactically valid but violates field/domain input rules |
| 429 | RATE_LIMITED | Backoff; no retry storm |
| 500 | INTERNAL_ERROR, INTEGRITY_VIOLATION | Sanitized unexpected fault; investigate; no unsafe compensation |
| 502 | UPSTREAM_INVALID_RESPONSE | Malformed upstream; no fabricated data |
| 503 | UPSTREAM_UNAVAILABLE, OPERATION_OUTCOME_UNKNOWN, PAYMENT_METHOD_UNSUPPORTED, PROVIDER_NOT_CONFIGURED | Dependency unavailable/unsafe integration, bounded retry or blocker |
| 504 | UPSTREAM_TIMEOUT | Outcome may be unknown; same operation ID/key only |

Domain exceptions such as `LATE_PAYMENT`, `PAYMENT_TIME_UNVERIFIED`, `FINALIZATION_UNCERTAIN` are resource reason codes, not necessarily HTTP errors when reading a resource. Valid reads of exceptional/failed state return 200. Forbidden owner resource access returns 404 uniformly; operator assignment failure returns 403 before lookup of QR details. Unknown JWT vs insufficient role distinguished. Do not forward raw upstream HTTP errors to public users. Admin email conflict uses generic EMAIL_UNAVAILABLE; rate limit register/login to reduce enumeration risk; no email check endpoint.

### 3.5 Idempotency and retry semantics

| Operation | Durable identity | Replay |
|---|---|---|
| Register | Auth caller + public registration scope derived from normalized email + key, `account_operations` | Verify equivalent non-secret fields and password against hash; same user result; no JWT returned by register |
| Provision operator | Authenticated admin scope + key | Same created operator; password checked against stored hash on replay; never persist plaintext/digest |
| Create booking | CUSTOMER ID + key, `bookings` | Same booking and latest state; original definitive reject remains reject; changed semantic payload -> 409 |
| Init payment | Unique booking ID + persisted provider order ID | Same attempt only; no client amount/method changes; may return 202 if unresolved |
| Cancel booking | Booking ID + stable persisted close operation | Repeat cancel follows original cancellation workflow; incompatible lifecycle returns 409; no new release |
| Check-in | UUID v4 key as operation ID + operator/schedule/ticket | Same successful receipt for authorized replay; different payload -> 409 |
| Internal commands | UUID operation ID + caller + canonical fingerprint | Immutable operation receipt for hold/finalize/release/issue/check-in; close returns latest reconciliation evidence for same command |
| Verified payment event | Stable event ID + payment ID + fact fingerprint | Durable inbox ACK, no duplicate effects; changed payload conflict |

Fingerprint canonicalization per PRD-04: normalize types/IDs, sort object keys and seat/passenger pairs by seat ID, include version/operation/scope and semantic inputs; never persist password-derived fingerprint. Registration scope length must fit `caller_scope` (e.g. server-side hash of normalized email, no plaintext password); avoid unbounded scope. For mutation not listed (admin master edits, publish, assignment, profile), no generic idempotency ledger: read resource on timeout; unique codes, conditional transitions, and set-to-value updates protect where applicable. Do not automatically retry POST creating master with unknown outcome. Assignment PUT and removal DELETE idempotent in intended state; audit log does not imply duplicate business mutation. No generic endpoint to patch arbitrary state or replay jobs publicly.

## 4. Shared resource schemas (wire projection)

Notation: `?` means optional input, `|null` nullable output; all other fields required unless section says otherwise. Output DTOs are allowlisted, never return `SELECT *` or raw DB row. `Id`, `Ts`, `Money` use §3.2. All list responses reuse projection or named summary explicitly.

| DTO | Fields and types |
|---|---|
| User | `id:Id, email:string, full_name:string, phone:string|null, role:CUSTOMER/ADMIN/OPERATOR, status:ACTIVE/DISABLED, created_at:Ts, updated_at:Ts` |
| IdentityInternal | `id:Id, role:enum, status:enum, checked_at:Ts` (no hash, no credential) |
| Fleet | `id, fleet_code, name, vehicle_type:BUS/TRAVEL, capacity:int, status:ACTIVE/INACTIVE, seats:[{seat_label,sort_order:int}], created_at, updated_at` |
| Route | `id, route_code, origin_city, destination_city, boarding_point, dropping_point, status, created_at, updated_at` |
| Trip | `schedule_id, route_id, fleet_id, origin_city, destination_city, boarding_point, dropping_point, fleet_code, fleet_name, vehicle_type, departure_at, arrival_at, unit_price:Money, currency:IDR, capacity:int, available_seats:int, bookable:boolean, status` |
| SeatPublic | `schedule_seat_id:Id, seat_label:string, sort_order:int, availability:AVAILABLE/UNAVAILABLE` (HELD and SOLD mapped unavailable, no owner/deadline) |
| AdminSchedule | Trip plus `published_at:Ts|null, cancelled_at:Ts|null, created_at, updated_at` |
| TripSnapshotV1 | `schema_version:1, schedule_id, route_id, fleet_id, origin_city, destination_city, boarding_point, dropping_point, departure_at, arrival_at, fleet_code, fleet_name, vehicle_type, unit_price, currency, reservation_id, held_at, expires_at, seats:[{schedule_seat_id,seat_label}]` |
| BookingItem | `id, schedule_seat_id, seat_label, passenger_name` |
| BookingStatus | `id, status, issuance_status, schedule_id, seat_count, unit_price:Money|null, total_amount:Money|null, currency, held_at:Ts|null, expires_at:Ts|null, confirmed_at:Ts|null, close_reason:enum|null, exception_reason:string|null, created_at, updated_at` |
| BookingDetailBase | BookingStatus plus `trip_snapshot:TripSnapshotV1|null, items:BookingItem[], contact:{name,email,phone}`; internal `customer_id` required for ownership, omit from customer-facing projection unless needed |
| PaymentSummary | `id, booking_id, status, amount, currency, paid_at:Ts|null, verified_at:Ts|null, updated_at` (null payment only on authoritative no attempt) |
| PaymentCustomer | PaymentSummary plus `checkout:{redirect_url:string, snap_token:string|null, expires_at:Ts}|null`, `booking_status` when authoritative, otherwise explicit unavailable per §10; expose checkout only while eligible and authorized. `snap_token` supports the customer-requested in-app Snap popup; do not log/cache/persist it in client storage. |
| PaymentAdmin | PaymentSummary plus `provider_order_id, provider_transaction_id:string|null, provider_status:string|null, booking_expires_at, fact_version:int` (no checkout) |
| TicketSummary | `id, ticket_number, booking_id, booking_item_id, schedule_id, seat_label, passenger_name, status:ISSUED/USED, issued_at, used_at:Ts|null` |
| TicketOwner | TicketSummary plus `trip_snapshot:{origin_city,destination_city,boarding_point,dropping_point,departure_at,arrival_at}` (reconstructed from Ticket columns), `qr_code:string` (canonical base64url of 32 random bytes, 43 unpadded characters, not JWT); omit QR in lists/admin/manifest |
| ManifestItem | `ticket_number, passenger_name, seat_label, status:ISSUED/USED, checked_in_at:Ts|null` |

All fields without explicit type use convention (ID fields UUID, timestamps Ts, other names strings). `booking_status` is independent from payment status. Booking enum: CREATING/PENDING_PAYMENT/CONFIRMING/CLOSING/CONFIRMED/EXPIRED/CANCELLED/FAILED/PAYMENT_EXCEPTION. Issuance enum: NOT_REQUESTED/PENDING/ISSUED/RETRY_REQUIRED. Payment enum: INITIATING/PENDING/UNKNOWN/SUCCESS/FAILED/EXPIRED/CANCELLED. Schedule enum: DRAFT/PUBLISHED/CANCELLED/DEPARTED/COMPLETED. Close reasons: EXPIRY/CUSTOMER_CANCEL/PAYMENT_FAILED/CREATE_FAILURE. Public DTOs cannot leak internal fence, fingerprint, dispatch state, worker lease, credentials, or provider observations.

## 5. Auth and User public API (FR-AUTH-01–07)

All paths below relative to `/api/v1`. Role notation `G` guest allowed, `C` CUSTOMER, `A` ADMIN, `O` OPERATOR, `U` any active authenticated user; role does not replace ownership. For authenticated routes require active status on sensitive actions (including account management, booking/payment, check-in) per PRD-02/06.

| ID | Method + path | Owner | Access | Body/query | Success |
|---|---|---|---|---|---|
| PUB-01 | POST `/auth/register` | Auth | G | Register + key | 201 User (CUSTOMER); replay 200 |
| PUB-02 | POST `/auth/login` | Auth | G | Login | 200 TokenResponse |
| PUB-03 | GET `/users/me` | User | U | — | 200 User |
| PUB-04 | PATCH `/users/me` | User | U | ProfilePatch | 200 User |
| PUB-05 | POST `/admin/users/operators` | User | A | Register + key | 201 User (OPERATOR); replay 200 |
| PUB-06 | GET `/admin/users/operators` | User | A | page,limit,status? | 200 User[] |
| PUB-07 | PATCH `/admin/users/operators/:id/status` | User | A | `{status:ACTIVE/DISABLED}` | 200 User |

Register `{full_name,email,password,phone?}`; public always creates ACTIVE CUSTOMER; operator provision always ACTIVE OPERATOR, admin initial via CLI/controlled seed, no public create ADMIN. Login `{email,password}` returns `{access_token,token_type:"Bearer",expires_in:int,user:User}`; TTL/security policy PRD-06. Auth delegates credential verification to User, which returns minimal safe identity plus profile required for token response, never password hash. Invalid credentials or disabled account use generic 401; upstream unavailable 503/504. ProfilePatch allows only `full_name?`, `phone?` (at least one, phone null allowed); email/password change, forgot password, refresh token and logout revocation are not introduced here; if stateful refresh chosen later, reviewed DB change required. No role escalation via body. Admin operator list sorted created_at DESC, id DESC; operator status mutation only applies to OPERATOR; active assignment still revalidated at check-in.

## 6. Transport administration API (FR-TRN-01–11)

All routes ADMIN active, owner Transport. Public prefix `/api/v1`; list filters exact and bounded.

| ID | Method + path | Body/query | Success |
|---|---|---|---|
| PUB-08 | POST `/admin/fleets` | FleetCreate | 201 Fleet |
| PUB-09 | GET `/admin/fleets` | page,limit,status?,vehicle_type? | 200 Fleet[] |
| PUB-10 | GET `/admin/fleets/:id` | — | 200 Fleet |
| PUB-11 | PATCH `/admin/fleets/:id` | `{name?,status?}` | 200 Fleet |
| PUB-12 | PUT `/admin/fleets/:id/layout` | Layout | 200 Fleet |
| PUB-13 | POST `/admin/routes` | RouteCreate | 201 Route |
| PUB-14 | GET `/admin/routes` | page,limit,status?,origin_city?,destination_city? | 200 Route[] |
| PUB-15 | GET `/admin/routes/:id` | — | 200 Route |
| PUB-16 | PATCH `/admin/routes/:id` | `{origin_city?,destination_city?,boarding_point?,dropping_point?,status?}` | 200 Route |
| PUB-17 | POST `/admin/schedules` | ScheduleCreate | 201 AdminSchedule (DRAFT) |
| PUB-18 | GET `/admin/schedules` | page,limit,status?,route_id?,fleet_id?,from?,to? | 200 AdminSchedule[] |
| PUB-19 | GET `/admin/schedules/:id` | — | 200 AdminSchedule |
| PUB-20 | PATCH `/admin/schedules/:id` | SchedulePatch | 200 AdminSchedule |
| PUB-21 | POST `/admin/schedules/:id/publish` | `{}` | 200 AdminSchedule |
| PUB-22 | POST `/admin/schedules/:id/cancel` | `{}` | 200 AdminSchedule |
| PUB-23 | GET `/admin/schedules/:id/operators` | page,limit | 200 `{operator_id,assigned_at}`[] active assignments |
| PUB-24 | PUT `/admin/schedules/:id/operators/:operator_id` | `{}` | 200 `{schedule_id,operator_id,assigned:true}` |
| PUB-25 | DELETE `/admin/schedules/:id/operators/:operator_id` | — | 200 `{schedule_id,operator_id,assigned:false}` |

Payload contracts:

- FleetCreate `{fleet_code,name,vehicle_type,capacity,seats:[{seat_label,sort_order}]}`; all required. Layout `{capacity,seats:[{seat_label,sort_order}]}` replaces master layout atomically. Count equals capacity, distinct labels/order, positive smallint; proposed operational cap 100 seats for demo, do not add constraint until review. Master code immutable; status ACTIVE default. Layout updates do not alter historical schedule inventories. No physical delete endpoint.
- RouteCreate `{route_code,origin_city,destination_city,boarding_point,dropping_point}`; city max100, point max200. Direction is explicit, normalized exact city match; different cities required; status ACTIVE default. Route code immutable. Patch at least one allowed field. No free-form customer route creation.
- ScheduleCreate `{route_id,fleet_id,departure_at,arrival_at,unit_price}`; currency fixed IDR, must use active references, future departure, arrival > departure, no interval overlap. Transport snapshots route/fleet and creates seat inventory in local transaction. SchedulePatch same fields optional, at least one; only DRAFT with no reservation, rebuild inventory atomically when critical data changes. No generic `status` patch. Publish guards active masters, complete seats, future eligible schedule; cancel only per BR-TRN lifecycle (no live hold/confirmed sales, no unsafe force release). Scheduler advances DEPARTED/COMPLETED; API does not expose forced state change. Publication repeat on already PUBLISHED returns current published record without duplicate mutation; cancel repeat on already CANCELLED returns record; other invalid states 409.
- Assignment PUT verifies active OPERATOR via User and schedule guard; no role inferred from ID. Removal takes effect for future validation/check-in; historical receipts retained; assignment mutation audit. Admin has no implicit operator authority. No cascade disabling account into destructive changes.

Lists fleet/route order code ASC,id ASC; schedules departure_at ASC,id ASC; assignment operator_id ASC. Date filter schedules by departure_at local period. `GET` admin schedule may include aggregate seat counts by state as separately documented extension; do not expose passenger PII from Transport. Mutations return current representation. Conflicting codes, overlap, immutable schedule, active reservation cancellation -> 409. Resource missing -> 404. Layout mismatch -> 422.

## 7. Search and booking public API (FR-SRC-01–04, FR-BKG-01–10)

| ID | Method + path | Owner | Access | Body/query | Success |
|---|---|---|---|---|---|
| PUB-26 | GET `/trips` | Aggregation | G/U | origin_city,destination_city,date,page,limit,vehicle_type? | 200 Trip[] |
| PUB-27 | GET `/trips/:schedule_id` | Aggregation | G/U | — | 200 Trip |
| PUB-28 | GET `/trips/:schedule_id/seats` | Aggregation | G/U | — | 200 `{schedule_id,bookable,seats:SeatPublic[]}` |
| PUB-29 | POST `/bookings` | Booking | C | BookingCreate + key | 201 BookingStatus (hold committed), 202 durable CREATING, 200 replay latest state |
| PUB-30 | GET `/bookings/:booking_id/status` | Booking | C owner / A read | — | 200 BookingStatus |
| PUB-31 | POST `/bookings/:booking_id/cancel` | Booking | C owner | `{}` | 202 CLOSING, 200 CANCELLED or authorized replay |

Search returns published eligible schedules only (sold-out allowed with bookable false); date uses WIB. Sort departure_at ASC, id ASC. Trip detail/seat map for currently published eligible trip; unavailable/draft/private returns 404 or 409 SCHEDULE_NOT_BOOKABLE for previously published but closed trip (never reveal draft). Seats are indicative, not reservations. `bookable` false if cutoff/sold-out/not eligible. Response should not cache availability as authoritative; propose `no-store` during MVP. Search upstream failure returns 503/504, never empty array.

BookingCreate example (price expectation optional but recommended):

```json
{
  "schedule_id": "a0000000-0000-4000-8000-000000000010",
  "expected_unit_price": 350000,
  "items": [
    {"schedule_seat_id":"a0000000-0000-4000-8000-000000000011","seat_label":"1A","passenger_name":"Penumpang A"},
    {"schedule_seat_id":"a0000000-0000-4000-8000-000000000012","seat_label":"1B","passenger_name":"Penumpang B"}
  ],
  "contact":{"name":"Pelanggan Demo","email":"demo@example.test","phone":"+6281234567890"}
}
```

Only one schedule and unique seat IDs/labels, 1–4 items per proposed config; one passenger per seat. Contact fields required snapshots, not profile mutation. Server assigns booking ID, reservation ID, operation IDs and booking_item IDs before external hold; commits intent/work before REST. Booking must not return PENDING_PAYMENT until authoritative hold evidence stored. Expected unit price mismatch -> 409 PRICE_CHANGED and no hold; customer must reconfirm/new key after definitive reject. Client cannot submit total or set expiry. A successful hold yields BookingStatus with total 700000 in example, original `held_at/expires_at`, issuance NOT_REQUESTED. Response location `/api/v1/bookings/:id/status`. If hold committed but response lost, recovery same operation. For replay with existing FAILED due definitive rejection return matching error/resource reference, not new hold; other existing outcomes read latest state. A retry must not extend deadline. Client may poll `status` even when Aggregation unavailable.

Cancel: allowed before successful payment under PRD-02. Persist close command/reason, install Payment fence; only release when safe. Return 202 while CLOSING or when finalization of cancellation unresolved; 200 only after cancellation durable. EXPIRED/CANCELLED repeat returns terminal record (no mutation), CONFIRMED/SUCCESS not cancellable (409 INVALID_STATE), unresolved payment may move to CONFIRMING if success discovered; never promise refund. If cancellation races with success, report actual state, not force CANCELLED. No seat change, reschedule, booking DELETE, manual confirm, or expiry endpoint for client.

## 8. Payment public API (FR-PAY-01–10)

| ID | Method + path | Access | Body/query | Success |
|---|---|---|---|---|
| PUB-32 | POST `/bookings/:booking_id/payment` | C owner | `{}` | 201 PaymentCustomer when checkout durable, 202 INITIATING/UNKNOWN, 200 replay |
| PUB-33 | GET `/bookings/:booking_id/payment` | C owner | — | 200 PaymentCustomer or 404 PAYMENT_NOT_FOUND |
| PUB-34 | GET `/admin/payments` | A | page,limit,status?,booking_id?,from?,to? | 200 PaymentAdmin[] |
| PUB-35 | GET `/admin/payments/:payment_id` | A | — | 200 PaymentAdmin |
| PUB-36 | GET `/admin/payment-cases` | A | page,limit,status?,booking_id?,from?,to? | 200 PaymentCase[] |
| PUB-37 | GET `/admin/payment-cases/:case_id` | A | — | 200 PaymentCase |
| PUB-38 | POST `/webhooks/midtrans` | Provider | Provider JSON (§14) | 200 durable ACK |

All routes owner Payment. Gateway allowlist includes `/admin/payment-cases` in addition to registry above. Init uses unique booking ID, no new order when duplicate; check current active user, Booking eligibility, fence, expiry, trusted amount. No payment method input in MVP: allowed methods configured on Payment provider adapter. No `success`/`confirm` callback from client. Public checkout uses redirect URL (proposed Snap hosted checkout) only when verified eligible and before deadline; if provider method incompatible, 503 PAYMENT_METHOD_UNSUPPORTED; never extend hold. Checkout URL treated secret-like, no logs, encrypted storage decision PRD-06. Status GET read-only, no provider query on every poll; durable reconciliation worker verifies facts. Check booking ownership via authoritative Booking if payment absent; owner with no attempt 404, other user indistinguishable. Admin list dates by created_at, cases by detected_at; sort DESC timestamp,id DESC. PaymentCase DTO `{id,booking_id,payment_id|null,reason,status,amount:Money|null,detected_at,updated_at}` projected from PRD-04 actual columns. No raw evidence, no refund action or manual set status. If Booking status source unavailable on PaymentCustomer GET, return explicit `booking_status:null` and `meta.sources.booking.status:"UNAVAILABLE"`; checkout omitted/null and init eligibility fails closed. Payment status fact may still be returned to authorized owner if ownership proven from attempt and active identity.

## 9. Ticket and check-in public API (FR-TKT-01–05, FR-CHK-01–06)

| ID | Method + path | Owner | Access | Body/query | Success |
|---|---|---|---|---|---|
| PUB-39 | GET `/bookings/:booking_id/tickets` | Ticket | C owner | — | 200 `{issuance_status,tickets:TicketSummary[]}` |
| PUB-40 | GET `/tickets/:ticket_id` | Ticket | C owner | — | 200 TicketOwner |
| PUB-41 | POST `/operator/tickets/validate` | Validation | O assigned | ScanInput | 200 ValidationResult |
| PUB-42 | POST `/operator/tickets/check-in` | Validation | O assigned | ScanInput + UUID key | 200 CheckinReceipt |

Ticket list must verify booking owner even if no tickets issued yet; get Booking issuance eligibility/status read projection. Empty tickets list with PENDING/RETRY_REQUIRED is explicit, not evidence of payment failure. A confirmed booking still needs issuance; no public issuance command. Admin reads non-QR ticket summary via aggregation/manifest policies only, no customer QR by default. QR opaque random value (PRD-06 sets cryptographic/at-rest implementation); JSON is deliverable, PDF not required. `ScanInput` `{schedule_id:Id,qr_code:string}`; canonical 43-character unpadded base64url decoding to 32 bytes, exact case-sensitive opaque string, never log or put in URL. Validate read-only after operator active and assigned verification. 200 ValidationResult `{valid:boolean,reason_code:string|null,ticket:ManifestItem|null,checked_at:Ts}`; unknown QR, wrong schedule, used, invalid state, outside time window yield valid false with a reason. Unknown QR and wrong schedule return `ticket:null`; used and outside-window tickets of the assigned schedule return the ManifestItem, which the operator can already read in PUB-47 (DEC-042); forbidden operator 403; upstream error 503/504, not valid false. Check-in repeats all guards at Ticket authority, atomic conditional update and checkins insert. `CheckinReceipt {operation_id,ticket_id,schedule_id,ticket_number,status:"USED",checked_in_at}`. Independent repeat after used -> 409 TICKET_ALREADY_USED. Same UUID key authorized replay returns original receipt even after departure; no new check-in; recheck current identity/assignment before exposing receipt. Validation service must not persist a second check-in ledger. Timeout unknown -> retry same UUID key, never generate new key blindly.

## 10. Aggregation API (FR-AGG-01–05, FR-CHK-06)

| ID | Method + path | Access | Query | Success |
|---|---|---|---|---|
| PUB-43 | GET `/bookings` | C | page,limit,status?,from?,to? | 200 BookingHistoryItem[] |
| PUB-44 | GET `/bookings/:booking_id` | C owner / A read | — | 200 BookingDetail |
| PUB-45 | GET `/admin/bookings` | A | page,limit,status?,schedule_id?,from?,to? | 200 BookingHistoryItem[] |
| PUB-46 | GET `/admin/dashboard` | A | from,to (required) | 200 Dashboard |
| PUB-47 | GET `/operator/schedules/:schedule_id/manifest` | O assigned | page,limit | 200 ManifestItem[] |

PUB-48 is owned by Transport (:3003), not Aggregation; approved 2026-12-26 (DEC-042):

| ID | Method + path | Access | Query | Success |
|---|---|---|---|---|
| PUB-48 | GET `/operator/schedules` | O | page,limit,from?,to? | 200 OperatorSchedule[] |

`OperatorSchedule = {schedule_id,origin_city,destination_city,boarding_point,dropping_point,fleet_code,fleet_name,vehicle_type,departure_at,arrival_at,status}`. Only non-revoked assignments of the operator in the token; operator ID is never accepted as input. Status PUBLISHED, DEPARTED or COMPLETED, ordered by `departure_at, schedule_id`. `from`/`to` are timestamps on `departure_at`, half-open, as PUB-18. No price or sales figures.

History: source Booking only is sufficient for summary; `BookingHistoryItem` = BookingStatus + trip summary (origin/destination, departure_at from snapshot, nullable before hold). No mandatory N+1 payment calls. Order created_at DESC,id DESC; admin sees customer_id for necessary audit, no contact in list. Filter date by created_at. Detail: Booking first, verify ownership or admin before fan-out; Payment and Ticket by booking; optional live Transport. `BookingDetail = {booking:BookingDetailBase,payment:PaymentSummary|null,tickets:TicketSummary[],live_trip:Trip|null}`. Payment/Ticket critical sources for detail; their failure returns 503/504. Authoritative no attempt is `payment:null`; authoritative zero tickets plus issuance state is `[]`. `live_trip` optional, if upstream failed use null + source UNAVAILABLE, never rewrite immutable snapshot. Example `meta.sources`:

```json
{
  "booking":{"status":"OK","as_of":"2026-12-20T01:00:00.000Z"},
  "payment":{"status":"OK","as_of":"2026-12-20T01:00:00.050Z"},
  "ticket":{"status":"OK","as_of":"2026-12-20T01:00:00.090Z"},
  "transport":{"status":"UNAVAILABLE","as_of":null,"error_code":"UPSTREAM_TIMEOUT"}
}
```

Dashboard response `data:{period:{from,to,timezone:"Asia/Jakarta",start_utc,end_utc},metrics:{booking_created,booking_confirmed,booking_status_breakdown,schedules_departure,schedules_cancelled,seats_sold,payment_gross_idr,payment_success_time_unknown,payment_cases_new,payment_cases_open,tickets_issued,checkins},partial:boolean}`. Metric definitions PRD-02 §12: booking created vs confirmed timestamps, schedule departure, SOLD seats on departure cohort, SUCCESS gross by trusted paid_at, unknown timestamp separate, tickets issued_at, checkins used_at, cases detected_at/open at read time. Breakdown status of bookings created within period; no assumption all metrics same cohort. Per-source partial allowed only dashboard: failed source metrics `null` and source UNAVAILABLE, `partial:true`; if all fail 503/504; authorization source failure always fail closed. A metric with actual zero is 0. No sum of partial metrics presented as complete. Payment gross not net revenue. Use checked integer sums; no aggregation SQL cross-db. Manifest first verify operator assignment and active user, then Ticket projection for assigned schedule; include only issued tickets (including USED), not payment contact; if ticket issuance pending, manifest may not yet include passenger, report scope in meta `coverage:"ISSUED_TICKETS"`; do not imply all paid bookings covered. Stable seat_label ASC,ticket ID ASC. No export PII in MVP.

## 11. Public route access and ownership summary

| Resource | Guest | CUSTOMER | ADMIN | OPERATOR |
|---|---|---|---|---|
| Register/login | Yes | Yes | Yes | Yes |
| Search/trip/seat public | Yes | Yes | Yes | Yes |
| Own profile | No | Own | Own | Own |
| Master, schedule, provisioning | No | No | Manage | No |
| Booking/create/cancel | No | Own | Read only | No |
| Payment/init | No | Own | Read only (admin paths) | No |
| Ticket QR | No | Own | No | Scan input only |
| Booking history/detail | No | Own | Admin read | No |
| Dashboard/payment cases | No | No | Read only | No |
| Manifest, scan, check-in | No | No | No | Assigned schedule only |
| Internal routes | No | No | No | No |

There are 48 explicitly registered public business routes (PUB-01–48); health separate. Do not expose routes from internal registry by prefix translation. All protected queries verify owner/role before response or fan-out. No arbitrary `customer_id` query on customer endpoints. Provider callback separate from actor matrix.

## 12. Internal API contracts and caller allowlist

Paths below relative to `/internal/v1` on destination service port. Only allow caller(s) listed, with verified service identity plus required actor context. `Domain` means Auth/User/Transport/Booking/Payment/Ticket/Validation/Aggregation as needed for current actor check (not Gateway by default); service cannot query bulk user identities. All successful responses 200 unless noted; mutation receipts are durable before ACK. Internal reads may return 404 for absent resource or operation; absence must not imply safe release. Internal body/query strict; no raw database access. Add no generic proxy route. `operation_id` UUID stable, `schema_version:1` on durable evidence DTOs.

### 12.1 User (:3002)

| ID | Caller | Method + path | Input | Output |
|---|---|---|---|---|
| INT-01 | Auth | POST `/accounts/register` | Register, idempotency_key | 201/200 User (safe projection) |
| INT-02 | Auth | POST `/credentials/verify` | Login | User (safe), 401 generic mismatch |
| INT-03 | Domain | GET `/identities/:user_id` | actor or permitted target scope | IdentityInternal |

Credential verification performed inside User; Auth signs JWT only on verified ACTIVE result. Provisioning operator is public admin action handled locally User, no duplicate Auth database. Identity lookup for Transport assignment target checks only OPERATOR; other domains query actor as necessary. Do not include email/password in identity lookup. Active role cannot be supplied as trusted from request body.

### 12.2 Transport (:3003)

| ID | Caller | Method + path | Input | Output |
|---|---|---|---|---|
| INT-04 | Aggregation | GET `/trips` | Search query PUB-26 | Trip[] + pagination |
| INT-05 | Aggregation | GET `/trips/:schedule_id` | — | Trip |
| INT-06 | Aggregation | GET `/trips/:schedule_id/seats` | — | Public seat projection |
| INT-07 | Booking | POST `/reservations/hold` | HoldCommand | SeatOperationReceipt |
| INT-08 | Booking | GET `/seat-operations/:operation_id` | booking_id required | SeatOperationReceipt |
| INT-09 | Booking | GET `/reservations/:reservation_id` | booking_id required | ReservationEvidence |
| INT-10 | Booking | POST `/reservations/:reservation_id/finalize` | FinalizeCommand | SeatOperationReceipt |
| INT-11 | Booking | POST `/reservations/:reservation_id/release` | ReleaseCommand | SeatOperationReceipt |
| INT-12 | Validation, Ticket, Aggregation | GET `/schedules/:schedule_id/assignments/:operator_id` | authenticated operator scope | AssignmentEvidence |
| INT-13 | Validation, Ticket | GET `/schedules/:schedule_id/checkin-context` | operator_id, actor assertion | AssignmentEvidence + current trip state |
| INT-14 | Aggregation | GET `/metrics` | start_utc,end_utc | schedule counts and seats_sold |

HoldCommand `{schema_version:1,operation_id,booking_id,reservation_id,schedule_id,items:[{schedule_seat_id,seat_label}],expected_unit_price?}`; no passenger/contact. Transport computes amount and deadline. Receipt `{schema_version:1,operation_id,operation_type:HOLD/FINALIZE/RELEASE,booking_id,schedule_id,reservation_id,outcome:APPLIED/REJECTED,result_code,committed_at,evidence:object}`; evidence typed by operation below. Definitive rejection persisted and returned as receipt HTTP 200 internally (Booking maps to 409/422 externally); transient error no APPLIED/REJECTED receipt. Payload mismatch on reused ID -> 409 IDEMPOTENCY_CONFLICT. Operation lookup requires caller and booking binding. Receipt replay historical even if reservation state changes; `GET reservations` returns current ReservationEvidence separately.

Hold APPLIED evidence `{status:"HELD",seat_count,unit_price,total_amount,currency,held_at,expires_at,trip_snapshot:TripSnapshotV1}`. REJECTED evidence `{reason_code}` (no other owner info). ReservationEvidence `{schema_version:1,reservation_id,booking_id,schedule_id,status:HELD/RELEASED/SOLD,seat_count,held_at,expires_at,finalized_at|null,released_at|null,unit_price,total_amount,currency,trip_snapshot}`. Expired HELD remains HELD until authorized release. Matching all seat IDs required on finalization/release; operation references do not authorize other booking.

FinalizeCommand `{schema_version:1,operation_id,booking_id,schedule_id,payment_fact:PaymentFact}`; path reservation_id must match fact and local owner. Fact SUCCESS, exact amount/currency, verified paid_at <= expiry and timely finalize, authenticated Booking as sole caller. Transport trusts Booking's validated evidence under service-auth boundary and independently verifies local hold/time guards; no synchronous callback to Booking/Payment under SQL lock. APPLIED evidence `{status:"SOLD",finalized_at,seats:[{schedule_seat_id,seat_label}]}`; exact N. Unknown outcome -> query same operation before release.

ReleaseCommand `{schema_version:1,operation_id,booking_id,schedule_id,close_evidence:CloseEvidence,exception_reason?}`. Accept only SAFE_TO_RELEASE or explicit controlled paid-exception evidence from Booking after finalization uncertainty resolved and cannot fulfill; for exception include verified PaymentFact and stable reason (LATE_PAYMENT/PAYMENT_TIME_UNVERIFIED definitively resolved/TRIP_DEPARTED/SEAT_OWNERSHIP_LOST where relevant); only matching HELD can release, never SOLD, never another owner. Controlled exception path records case; not a shortcut for UNKNOWN. APPLIED evidence `{status:"RELEASED",released_at,seats:[{schedule_seat_id,seat_label}]}`. No new operation ID after timeout. `AssignmentEvidence {schedule_id,operator_id,assigned:boolean,checked_at,departure_at,schedule_status}`; verify actor matches operator, no private contact; Ticket rechecks assignment prior to check-in. Freshness policy PRD-06, time guard enforced locally. Transport metrics use UTC half-open range.

### 12.3 Booking (:3004)

| ID | Caller | Method + path | Input | Output |
|---|---|---|---|---|
| INT-15 | Payment | GET `/bookings/:booking_id/payment-eligibility` | actor CUSTOMER owner | EligibilityEvidence |
| INT-16 | Payment | POST `/payment-events` | PaymentDelivery | InboxReceipt |
| INT-17 | Ticket | GET `/bookings/:booking_id/issuance-eligibility` | — | IssuanceEvidence |
| INT-18 | Aggregation, Ticket | GET `/bookings/:booking_id/projection` | actor scope | Booking projection; Ticket minimal ownership/issuance for public ticket list |
| INT-19 | Aggregation | GET `/bookings` | actor scope, page,limit,status?,schedule_id?,from?,to? | BookingHistoryItem[] + pagination |
| INT-20 | Aggregation | GET `/metrics` | start_utc,end_utc | booking metrics |

EligibilityEvidence `{schema_version:1,booking_id,customer_id,status,reservation_id,schedule_id,unit_price,total_amount,currency,expires_at,departure_at,seat_count,hold_operation_id,state_version,eligible:boolean,checked_at}`; read committed booking, optionally fresh Transport evidence outside SQL transaction; no call back into Payment. Ineligible state -> eligible false with reason, not checkout; owner failure 404; unavailable critical source 503/504. Payment rechecks expiry and fence locally. No new checkout from Booking automatically.

PaymentFact `{schema_version:1,payment_id,booking_id,reservation_id,provider_order_id,amount,currency,status,fact_version,observation_id,verified_at:Ts|null,paid_at:Ts|null,provider_status:string|null}`. Only committed verified facts from Payment; event may be non-success status, no client setting. PaymentDelivery `{schema_version:1,event_id, fact:PaymentFact,payment_case_id:Id|null,reason_code:string|null}`; event_id stable provider observation ID (PRD-04), no raw provider payload. Booking locks booking, checks matching refs/amount/currency, dedupes fingerprint and commits inbox, transition and work in one tx. `InboxReceipt {event_id,booking_id,outcome:APPLIED/IGNORED_STALE/NEEDS_REVIEW,result_code,received_at}`. 200 means durable receipt only; Payment marks delivery ACKed, not booking fulfilled. Changed fingerprint 409; transient failure 503/504 retry same event. Unknown/mismatched booking captured NEEDS_REVIEW according to DB, no mutation of wrong booking. Older facts do not regress; correction of terminal non-success requires newer trusted fact; confirm only after Transport finalize. No synchronous Payment or Ticket callback in inbox handler.

IssuanceEvidence `{schema_version:1,booking_id,customer_id,schedule_id,reservation_id,status,issuance_status,confirmed_at,finalized_at,payment_id,verified_paid_at,trip_snapshot,items:BookingItem[],finalize_operation_id}`; only CONFIRMED and proof finalization before departure; Ticket checks exact item set. Nonconfirmed 409 INVALID_STATE. Read-only; no recursive issuance. `GET projection` enforces actor CUSTOMER owner or ADMIN, for Ticket minimal projection excludes contact if only ownership needed. Internal history CUSTOMER scope derived from actor, admin scope allows schedule filter; no arbitrary operator history. Metrics only ADMIN context through Aggregation.

### 12.4 Payment (:3005)

| ID | Caller | Method + path | Input | Output |
|---|---|---|---|---|
| INT-21 | Booking | POST `/bookings/:booking_id/close` | CloseCommand | CloseEvidence (200 final, 202 pending) |
| INT-22 | Booking | GET `/bookings/:booking_id/close` | operation_id | CloseEvidence latest |
| INT-23 | Booking | GET `/bookings/:booking_id/fact` | — | PaymentFact or 404 (not safe release proof) |
| INT-24 | Aggregation | GET `/bookings/:booking_id/projection` | actor scope | `{payment:PaymentSummary|null}` |
| INT-25 | Aggregation | GET `/metrics` | start_utc,end_utc | payment metrics/case counts |

CloseCommand `{schema_version:1,operation_id,reason:EXPIRY/CUSTOMER_CANCEL/PAYMENT_FAILED/CREATE_FAILURE}`. Booking path ID is authority; Payment locks fence/attempt and installs CLOSED even with no attempt, before return. CloseEvidence `{schema_version:1,operation_id,booking_id,fence_status:"CLOSED",reason,outcome:PENDING_RECONCILIATION/SAFE_TO_RELEASE/PAYMENT_SUCCESS,closed_at,outcome_at,payment_fact:PaymentFact|null,evidence_ref:string|null}`. SAFE_TO_RELEASE only after durable proof never dispatched or provider definitively nonpayable/no unresolved dispatch. PENDING_RECONCILIATION means keep hold; 202 POST and GET 200 current state. PAYMENT_SUCCESS triggers timely finalization or exception, never safe-release by default. Same close command replay returns latest corrected facts; different operation cannot reopen fence. `GET fact` authoritative local status, may UNKNOWN; not direct provider lookup per request. Internal projection for authorized owner/admin can return null on authoritative absence (verify actor via Booking before fan-out, Payment checks matching ownership or trusted scope when no row). No Payment→Transport/Ticket call.

### 12.5 Ticket (:3006)

| ID | Caller | Method + path | Input | Output |
|---|---|---|---|---|
| INT-26 | Booking | POST `/issuances` | IssueCommand | 201/200 IssueReceipt |
| INT-27 | Booking | GET `/issuances/:operation_id` | booking_id | IssueReceipt |
| INT-28 | Validation | POST `/tickets/resolve` | ScanInput + actor assertion | ValidationProjection |
| INT-29 | Validation | POST `/tickets/check-in` | CheckinCommand + actor assertion | CheckinReceipt |
| INT-30 | Aggregation | GET `/bookings/:booking_id/projection` | actor scope | `{tickets:TicketSummary[]}` |
| INT-31 | Aggregation | GET `/schedules/:schedule_id/manifest` | actor scope,page,limit | ManifestItem[] + pagination |
| INT-32 | Aggregation | GET `/metrics` | start_utc,end_utc | ticket issued and check-in counts |

IssueCommand `{schema_version:1,operation_id,booking_id}`. Ticket reads committed IssuanceEvidence from Booking, verifies finalization, exact items and snapshot, then commits issuance receipt + all tickets atomically. `IssueReceipt {schema_version:1,operation_id,booking_id,outcome:"ISSUED",issued_at,tickets:[{id,booking_item_id,ticket_number}]}` no QR; receipt lookup/replay exact batch, same ID different booking -> 409. Booking marks issuance ISSUED only after full matching batch. Ticket has no direct Payment DB/API dependency. Provider success alone not enough.

ValidationProjection `{valid,reason_code,ticket:ManifestItem|null,checked_at}`; Ticket resolves opaque QR in JSON body (never query URL), verifies matching assigned schedule and current status/time, returns minimum. Validation service can compose/check context with Transport, Ticket remains authoritative. CheckinCommand `{schema_version:1,operation_id,schedule_id,qr_code}` actor operator derived from signed assertion; Ticket rechecks assignment/active identity, QR, eligibility, conditional update and checkins insert in one local transaction; check-in receipt as PUB-42. Replay checks historical access, same op fingerprint; stale validate result never authorization. Manifest and metrics verify trusted actor scope, assigned schedule; no contact/QR. Ticket public reads may query Booking INT-18 for ownership/issuance before any ticket exists.

No business internal API for Auth, Validation or Aggregation (stateless/composition); only health endpoints. Count 33 internal domain routes including INT-33 reconciliation case (§14.4), health excluded. Internal evidence contract extends DTO only, no new tables. If stored column naming differs, explicit repository mapping, not migration by assumption.

## 13. Sequence contracts and consistency

### 13.1 Booking create and recovery

```mermaid
sequenceDiagram
    participant C as Customer
    participant G as Gateway
    participant B as Booking
    participant R as Transport
    C->>G: POST /bookings + Idempotency-Key
    G->>B: JWT + validated body
    Note over B: Commit CREATING + operation + job
    B->>R: INT-07 hold (stable operation ID)
    Note over R: Local transaction and durable receipt
    alt applied
        R-->>B: APPLIED + snapshot
        Note over B: Commit PENDING_PAYMENT
        B-->>G: 201 BookingStatus
    else timeout / unknown outcome
        B-->>G: 202 durable CREATING
        B->>R: INT-08 lookup / same INT-07
    else definitive rejection
        R-->>B: REJECTED receipt
        B-->>G: 409 or 422 after local outcome persisted
    end
    G-->>C: status or safe error
```

### 13.2 Payment, verified event, fulfillment

```mermaid
sequenceDiagram
    participant C as Customer
    participant P as Payment
    participant B as Booking
    participant M as Midtrans
    participant R as Transport
    participant T as Ticket
    C->>P: PUB-32 via Gateway
    P->>B: INT-15 eligibility
    Note over P: Persist fence, attempt, order ID, work
    P->>M: Create checkout outside SQL transaction
    P-->>C: Checkout URL or 202 via Gateway
    M->>P: PUB-38 notification via Gateway
    P->>M: GET status verification
    Note over P: Commit observation + delivery job
    P-->>M: 200 durable ACK
    P->>B: INT-16 verified result
    Note over B: Inbox + transition + work commit
    B-->>P: Durable receipt (not fulfillment)
    B->>R: INT-10 finalize same hold
    R-->>B: SOLD receipt
    Note over B: CONFIRMED + issuance work commit
    B->>T: INT-26 issue batch
    T->>B: INT-17 read committed eligibility
    T-->>B: Issue receipt
    Note over B: issuance_status ISSUED
```

### 13.3 Expiry / cancel and payment fence

```mermaid
sequenceDiagram
    participant B as Booking
    participant P as Payment
    participant M as Midtrans
    participant R as Transport
    Note over B: CLOSING and stable close operation
    B->>P: INT-21 close
    Note over P: Lock fence + attempt, commit CLOSED
    P->>M: Reconcile / close supported checkout if needed
    alt definitive nonpayable and no ambiguous dispatch
        P-->>B: SAFE_TO_RELEASE
        B->>R: INT-11 release with matching evidence
        R-->>B: RELEASED receipt
        Note over B: EXPIRED / CANCELLED / FAILED
    else uncertain
        P-->>B: 202 PENDING_RECONCILIATION
        Note over B,R: Keep seats unavailable
        B->>P: INT-22 poll same operation
    else verified payment success
        P-->>B: PAYMENT_SUCCESS + fact
        Note over B: CONFIRMING or PAYMENT_EXCEPTION per guards
    end
```

### 13.4 Validate vs check-in

```mermaid
sequenceDiagram
    participant O as Operator
    participant V as Validation
    participant U as User
    participant R as Transport
    participant T as Ticket
    O->>V: Scan via Gateway
    V->>U: INT-03 active identity
    V->>R: INT-13 assigned schedule
    V->>T: INT-28 resolve QR
    T-->>V: Read-only validation
    V-->>O: ValidationResult
    O->>V: Check-in + UUID key via Gateway
    V->>T: INT-29 same operation and actor
    T->>U: INT-03 recheck identity
    T->>R: INT-13 recheck assignment
    Note over T: Atomic ISSUED to USED + receipt
    T-->>V: CheckinReceipt
    V-->>O: Original receipt
```

All diagrams simplify Gateway forwarding in internal legs; no customer direct access to service ports. No HTTP inside held SQL transaction. Booking orchestration durable, Payment observation authoritative, Transport inventory authoritative, Ticket usage authoritative. Do not use `Promise.all` for domain mutations with independent outcomes; parallel read fan-out only after access checks. If response lost, query operation receipt then replay same command as appropriate. A 404 lookup is absence at query time, not proof that an in-flight operation can never commit. Close path must serialize against dispatch; finalize/release cannot overlap blindly. Critical timeout never turned into a successful default response.

## 14. Midtrans public web service — adapter contract

### 14.1 Documentation verification (16 December 2026)

Proposal: use classic Midtrans Snap hosted redirect in Sandbox, not BI-SNAP Core API nor production. API reference verified against official documentation; actual merchant settings, credentials, allowed methods, notification URL, expiry and paid-time evidence still need sandbox tests in Phase 06. Sources:

- [Snap Integration Guide](https://docs.midtrans.com/docs/snap-snap-integration-guide) — create checkout, unique order ID, hosted redirect.
- [Snap response](https://docs.midtrans.com/reference/sample-response) — token and redirect URL.
- [Get Transaction Status](https://docs.midtrans.com/reference/get-transaction-status) — server-side status check.
- [HTTP(S) Notification / Webhooks](https://docs.midtrans.com/docs/https-notification-webhooks) — authenticity, state and notification handling.
- [Access Keys](https://docs.midtrans.com/docs/access-keys) — server credential and separate Signature Secret Key (updated policy since 28 October 2026).
- [Expire a Snap Session](https://docs.midtrans.com/reference/expire-a-snap-session) — expiry controls and limitations.
- [Cancel a Snap Session](https://docs.midtrans.com/reference/cancel-a-snap-session) — capability to verify per integration and payment state.
- [Transaction Status Cycle](https://docs.midtrans.com/docs/transaction-status-cycle) — provider status lifecycle.

### 14.2 Provider boundary

| Adapter operation | External contract | Local result |
|---|---|---|
| `createCheckout(intent)` | POST `https://app.sandbox.midtrans.com/snap/v1/transactions` | Validated token/redirect URL, or definitive rejection/ambiguous outcome |
| `queryStatus(orderId)` | GET `https://api.sandbox.midtrans.com/v2/{order_id}/status` | Normalized provider observation; method-specific ID restrictions must be validated |
| `closeCheckout(attempt)` | Supported Snap session cancellation and/or transaction cancel/expire API as applicable to method/state | Never safe by command success alone; verified terminal/nonpayable evidence and no dispatch ambiguity required |
| `verifyNotification(payload)` | Verify configured notification signature and query authoritative status | Verified fact, mismatch or ambiguous; not raw payload |

Use server-side HTTPS Basic authentication per classic Snap contract. Store `MIDTRANS_ENV=sandbox`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_SIGNATURE_SECRET_KEY`, optional `MIDTRANS_CLIENT_KEY`, `MIDTRANS_MERCHANT_ID` as required, and approved method allowlist/notification configuration. No actual credentials in repository, examples, Postman export or log. Reject production endpoints/env at startup. Credential roles differ: server key authorizes API requests, Signature Secret Key verifies notifications. The current documentation says the latter replaced the former in signature computation starting 28 October 2026; never assume their values are equal. PRD-06 must carry this distinction into security design and key rotation. Do not automatically fallback to server key for a failed signature.

Stable order ID proposal `BKG-` + booking UUID (40 ASCII characters, within documented Snap maximum 50; physical schema 64 remains sufficient). Persist order ID before network, same order on all recovery attempts. No automatic second checkout for duplicate order/timeout; reconcile first, do not assume provider idempotency. Amount from Booking only. Hosted checkout returned to customer as validated HTTPS redirect (approved sandbox host); no arbitrary redirects. Example illustrative adapter request, not an executed payment:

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

Actual expiry fields derived from authoritative hold start/deadline, never fixed 15 minutes from a late retry. Provider minimum for documented Snap custom expiry is 5 minutes; if remaining time cannot satisfy expiry constraints, reject init without sending. Page expiry alone does not necessarily terminate a payable method. Enable only verified methods whose checkout and payment expiry meet booking deadline, accounting for rounding, in-flight processing and provider clock. The example omits `enabled_payments`; production of an actual sandbox request requires explicit validated allowlist, no default unrestricted methods. If no method can meet requirement, report blocker and request approved business-rule revision instead of weakening safe release. A GET Status 404 can occur before method selection despite a usable Snap session; not evidence of nonpayable checkout. Cancel/expire capability and definitive status must be tested for the selected method. No invented provider guarantees.

### 14.3 Notification endpoint PUB-38

Gateway forwards only POST `/api/v1/webhooks/midtrans` to Payment. No customer JWT, no client CORS requirement; public HTTPS callback accessible to Midtrans through approved deployment/tunnel in Phase 06, never expose internal ports. Request JSON maximum proposed 64 KiB; allow extra provider-defined fields but parse only required allowlist. `order_id`, `status_code`, `gross_amount`, `signature_key` required for signature verification as exact provider strings; `transaction_status`, `transaction_id`, `fraud_status?`, `currency?`, `payment_type?`, `settlement_time?`, and other method-specific fields validated when relevant. Preserve exact text of amount before signature computation; do not convert `700000.00` to `700000` first. Reject duplicate security-critical JSON keys or ambiguous types. SHA-512 hex of concatenated `order_id + status_code + gross_amount + configured Signature Secret Key`, compare fixed-length bytes in constant time. Never log inputs containing secret or expected signature. Verify current trusted provider status through HTTPS GET; check order, amount, currency when available, provider transaction ID and relevant fraud status. `transaction_time` can represent creation rather than successful payment; do not treat it as paid_at by default. Use only proven successful payment timestamp normalized from provider timezone; absent/unverified time => exception/reconciliation. Webhook arrival time and client timestamps are not payment time.

| Provider observation | Internal interpretation |
|---|---|
| `settlement` with matching facts and acceptable fraud evidence | SUCCESS; paid_at independently verified |
| `capture` with acceptable fraud evidence | SUCCESS only for a verified supported method; cards not assumed enabled |
| `pending` | PENDING if trusted and not stale |
| `deny` / `failure` | FAILED only with definitive verified terminal evidence |
| `expire` | EXPIRED only if no remaining payable session or uncertain dispatch for release |
| `cancel` | CANCELLED subject to equivalent close guards |
| `authorize`, ambiguous/challenge, unknown status, mismatch | UNKNOWN or review case; no fulfillment |
| Refund/chargeback after SUCCESS | Preserve success history, record POST_CONFIRMATION_ANOMALY; no auto refund or release |

This mapping is conservative MVP policy, not universal mapping for all Midtrans products. Trusted status and fact_version updates serialized per attempt. Accepted observation + fact update + delivery job committed before 200 ACK. Valid duplicate acknowledged 200 after durable dedupe; invalid signature 401; malformed JSON 400; transient verification/storage failure 503 (retry), do not claim SUCCESS. Valid notification that is mismatched/unmatched may be acknowledged 200 only after sanitized review observation and necessary recovery are durable; do not create fake booking ID or send confirmation. Do not acknowledge unpersisted events. ACK exception to common envelope: HTTP 200 JSON `{ "received": true }`; no customer data. Provider retry behavior and required response verified again in Phase 06; durable query worker independently reconciles missed notifications. Do not require Booking or Ticket synchronous success for webhook ACK.

### 14.4 Booking-detected reconciliation case

INT-33 (Booking → Payment): `POST /internal/v1/bookings/:booking_id/reconciliation-cases`. Body `{schema_version:1,operation_id,payment_id,observation_id,reason,finalize_operation_id?,evidence_ref?}`; reason restricted to verified fulfillment exception codes from PRD-02. Payment independently validates matching attempt/observation and trusted fact; no amount supplied by caller as authority. Derive stable case_key from booking/payment/operation/reason; same key with incompatible semantic evidence => conflict. Persist case and minimal evidence (operation ID and fingerprint in existing `evidence` JSON); no new table. Output 201/200 `{case_id,booking_id,payment_id,reason,status,detected_at}`. Booking associates case ID in local state/work; retry same operation. This is a proposal implementing PRD-04 §7.4, not a financial action. No refund, no forced SUCCESS, no seat release by Payment. If Payment unavailable keep durable Booking work pending. Total internal routes including INT-33: 33.

## 15. Reliability, implementation conventions and validation

- Express Router per explicit group; validation middleware, actor auth, controller, domain service, repository/HTTP client. No SQL in gateway or aggregation; parameterized MySQL queries in owner repositories. Shared package may contain DTO validators, response factory, correlation/error classes, HTTP client, no shared business logic. Use explicit JSON schema or equivalent validated runtime contract; optional OpenAPI 3.1 export in implementation, not a generated or verified spec yet.
- Proposed body cap 64 KiB default, 256 KiB admin layout if approved; login smaller limit. Rate limit login/register/public search/scan/webhook separately; detailed thresholds in PRD-06. Provider body limit must allow legitimate payloads. Reject unknown query fields, prototype pollution keys, nested depth excessive, content type mismatch. No request body for GET/DELETE. `{}` on commands means empty JSON object (no arbitrary fields), allow omission only if route explicitly normalized before validation.
- Internal HTTP per-call timeout proposed 3 s, provider 10 s, aggregation budget 5 s from PRD-03; gateway route timeout must encompass downstream budget but keep client timeout bounded. Long operations return durable 202; worker retry exponential+jitter and bounded leases. PRD-02 proposed recovery polling 30 s vs PRD-03 proposed worker polling 2 s: distinguish deadline scan from work-queue poll or resolve in PRD-08 before locking config, do not silently pick one. Retry safe reads and same durable command; no automatic retry on auth/validation/conflict. Do not hold DB connection while waiting HTTP.
- Use response allowlists and actor-scoped access checks. No raw JWT in logs, no provider credentials, no raw QR, no full email/phone or contact details in ordinary logs. Correlate stable operation IDs. `as_of` from source read/commit, `request_id` per attempt. All error middleware consistent and safe on malformed input; route handler must not leak exception text. Readiness local, no mutation.
- Contract changes versioned; incompatible changes require PRD/decision-log update and reviewed client/service compatibility; do not change field semantics in v1. Durable evidence schema_version remains explicit. Before implementation compare existing files and actual schemas; if a field requires schema revision (e.g. new refresh storage), obtain approval first.

## 16. Acceptance and contract test matrix

| ID | Scenario | Expected evidence |
|---|---|---|
| API-TEST-01 | Public `/internal/v1/*`, encoded path and spoofed service header | 404/400, no upstream internal dispatch |
| API-TEST-02 | Invalid/missing JWT, wrong role, disabled actor | 401/403, no protected mutation |
| API-TEST-03 | Register role/status injection, duplicate email, replay changed password | Strict validation, no elevation, one account, 409 mismatch |
| API-TEST-04 | Valid login vs wrong/disabled credentials | Generic 401 failures, no hash/password/token in log |
| API-TEST-05 | Admin fleet/layout invalid duplicate labels or capacity mismatch | 422, no partial changes |
| API-TEST-06 | Parallel overlapping schedule creates | One definitive success at most; conflict receipt/error |
| API-TEST-07 | Publish incomplete inventory / patch published fare | 409, no invalid published schedule |
| API-TEST-08 | Guest search by WIB date, invalid date and pagination | Correct window/sort, 400/422 on invalid |
| API-TEST-09 | Search upstream timeout vs no matches | 504 vs 200 empty array |
| API-TEST-10 | Seat map held/sold | No ownership, PII or hold deadline leaked |
| API-TEST-11 | Booking create 0/5/duplicate seats or mismatch fare | 422/409, no partial hold |
| API-TEST-12 | Two customers race same seat | One hold; other 409 definitive or 202 then failed |
| API-TEST-13 | Booking replay same key same/changed payload | Same resource, unchanged deadline / 409 mismatch |
| API-TEST-14 | Hold commit response lost, restart | Same operation receipt; durable 202 and status poll |
| API-TEST-15 | Customer reads others' booking/payment/ticket | 404 uniform, no unauthorized fan-out |
| API-TEST-16 | Payment init noneligible/foreign booking, amount injection | Reject; no provider request |
| API-TEST-17 | Payment init duplicate and ambiguous provider timeout | Same order only; INITIATING/UNKNOWN visible |
| API-TEST-18 | Provider expiry incompatible or remaining time too short | Fail closed, no unrestricted checkout |
| API-TEST-19 | Invalid signature, wrong amount/order/fraud | No confirmation; safe reject or durable case |
| API-TEST-20 | Correct webhook duplicate and out-of-order pending | Durable ACK; no downgrade or duplicate ticket |
| API-TEST-21 | Verified success timely + hold valid | SOLD receipt then CONFIRMED; one ticket/item |
| API-TEST-22 | Webhook ack while Booking unavailable | Payment durable delivery, later replay; ACK not fulfillment |
| API-TEST-23 | Cancel/expiry vs dispatch race | CLOSED fence; uncertain seat remains HELD |
| API-TEST-24 | Provider 404 with possibly active session | No SAFE_TO_RELEASE solely from absence |
| API-TEST-25 | Late success / unknown paid_at / lost ownership | Exception/reconciliation; no stolen seat/ticket |
| API-TEST-26 | Finalize response lost then lookup/replay | Original SOLD evidence; no release |
| API-TEST-27 | Ticket batch issue replay and recovery | Same ticket IDs, no partial duplicates |
| API-TEST-28 | Validate read-only / concurrent check-in | No mutation from validate; one USED receipt |
| API-TEST-29 | Operator assignment revoked, wrong schedule, outside check-in window | Fail closed; no unauthorized check-in |
| API-TEST-30 | Check-in same UUID replay vs new key on USED | Original receipt vs 409 |
| API-TEST-31 | Aggregation critical failure vs optional live trip failure | Explicit 503/504 vs source UNAVAILABLE |
| API-TEST-32 | Dashboard partial source failure / zero metrics | Null for unavailable, 0 only actual zero; source timestamps |
| API-TEST-33 | Operator manifest | Assigned only, no payment/contact/QR; issued coverage |
| API-TEST-34 | Internal caller not allowed or operation ID changed payload | 403/409; no mutation |
| API-TEST-35 | Service restart while Payment case/delivery work pending | Durable evidence and recovery; no fake refund |
| API-TEST-36 | Unsupported content type, oversized body, malformed schema | 415/413/400/422; safe envelope |
| API-TEST-37 | Dashboard local day vs UTC boundary | Correct half-open ranges and metric timestamps |
| API-TEST-38 | Health readiness failed and liveness healthy | 503 vs 200, no credential leak |

Contract tests require actual HTTP calls with isolated test DB/fixtures, negative authorization and controlled concurrency. Test doubles for provider timeouts/late events clearly labeled; real sandbox success and signature/expiry capability separately evidenced. Postman collection demonstrates public routes only, internal collection restricted to local test identities and env placeholders. No secret committed. No test run claimed by this PRD.

## 17. Handoff, open decisions and review gate

| Item | Status / next action |
|---|---|
| API naming, 48 public / 33 internal routes, snake_case, error envelope | Proposed contract ready for review; no code generated |
| JWT TTL, signing algorithm/key distribution, refresh/revocation | PRD-06; do not introduce refresh table silently |
| Service credential and signed actor assertion | PRD-06; cryptographic protocol and operation allowlist required |
| Password limits, rate limit, QR at-rest, checkout encryption | PRD-06; proposed values not final |
| Midtrans classic Snap redirect, signature secret key, method allowlist | Phase 06 sandbox verification; expiry, paid_at, cancellation and reachability blockers remain |
| Polling intervals and timeout budgets | Resolve PRD-02/03 proposals in PRD-08 and phase implementation |
| Public manifest issued-ticket coverage, admin read scope | Proposal for review; no unapproved feature expansion |
| OpenAPI, Postman, validators | Implement and test in relevant phases; not existing artifacts |

AI Agent checklist before implementation: read AGENTS.md and PRD-00–05 + approved decisions; verify actual repository and DB; enforce explicit route/caller mapping; match payload schema to owner table; validate state before mutation; test retry and authorization; report conflicts without altering previous PRDs; do not execute next phase without approval. Do not treat design as available server or successful integration. Confirm review of contract, then proceed to `06-security-architecture.md`. No prior files modified except creation of this PRD.
