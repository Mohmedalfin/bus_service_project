# Phase 08 — Aggregation Service

## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Document | `docs/implementation/08-aggregation-service.md` |
| Status | READY_FOR_REVIEW — specification only |
| Previous | `07-ticket-service.md` |
| Next | `09-integration-and-testing.md` (planned) |
| Gate | RD-08 |
| Technology | Node.js, Express.js, REST JSON, JWT/JWS; MySQL only in owner services |
| Scope | Aggregation :3008; PUB-26–28, PUB-43–47; read-only composition |

## 1. Objective

Implementasikan Aggregation Service sebagai satu microservice independen yang menyediakan read model untuk pelanggan, admin, dan operator. Service mengonsumsi projection resmi dari service pemilik data, bukan mengakses MySQL secara langsung. Search dan history merupakan facade terhadap domain owner; detail booking dan dashboard merupakan komposisi multi-source yang membuktikan pola Aggregation sesuai tugas akademik. Jangan memecah domain Transport kembali hanya agar search tampak memiliki banyak dependensi.

Target: pencarian perjalanan terjadwal, seat map, riwayat dan detail booking, daftar booking admin, dashboard periodik dan manifest operator tersedia melalui Gateway. Response harus membedakan data kosong, data historis, kondisi operasional terkini, dan kegagalan sumber. Dokumen ini adalah spesifikasi implementasi, bukan instruksi eksekusi sekarang.

## 2. Prerequisites and approved decisions

- [ ] Pengguna memberikan instruksi eksplisit untuk Phase 08; Phase 00–07 APPROVED berdasarkan bukti aktual.
- [ ] Semua service pemilik dan gateway dapat dijalankan dengan schema serta security contract yang disetujui; seluruh projection yang diperlukan tersedia.
- [ ] Verifikasi seed sintetis, data transaksi hasil alur bisnis, kredensial test terpisah, jam UTC dan konversi Asia/Jakarta.
- [ ] Pastikan Phase 07 membuktikan penerbitan dan penggunaan tiket; jika integrasi Sandbox belum selesai, gate E2E nyata tetap BLOCKED walaupun contract tests lulus.
- [ ] Konfirmasi nilai timeout, pagination, batas periode, freshness dan konfigurasi concurrency berdasarkan decision log. Jangan memperlakukan usulan sebagai keputusan final.

| ID | Baseline / decision | Source |
|---|---|---|
| AGG-D01 | Satu Aggregation Service :3008; tanpa database, migration, repository SQL | PRD-03/04 |
| AGG-D02 | Delapan public GET; tidak ada internal business endpoint milik Aggregation | PRD-05 |
| AGG-D03 | Search dan history menggunakan projection owner tanpa N+1 | PRD-03/05 |
| AGG-D04 | Auth, ownership, assignment sebelum sensitive fan-out; owner recheck | PRD-06 |
| AGG-D05 | Payment dan Ticket kritis untuk detail; live Transport opsional | PRD-05 §10 |
| AGG-D06 | Dashboard partial per sumber; null bukan nol | BR-AGG-03/04 |
| AGG-D07 | Manifest hanya issued tickets termasuk USED, bukan semua paid bookings | PRD-05 §10 |
| AGG-D08 | Periode setengah terbuka WIB, UTC ke owner; nominal IDR integer aman | PRD-02/05 |
| AGG-D09 | Tidak ada cache bisnis atau global atomic snapshot | PRD-03 |
| AGG-D10 | Budget 5 s, per-call 3 s, gateway read 8 s sebagai baseline usulan | PRD-08/Phase 02 |
| AGG-D11 | Tidak ada mutasi, export PII, service atau infrastruktur baru | AGENTS/PRD-03 |

Jika terdapat konflik antar dokumen, catat sumber, dampak dan usulan pada decision log. Perubahan kontrak, akses atau schema memerlukan persetujuan terlebih dahulu.

## 3. Reference documents and traceability

| Reference | Usage |
|---|---|
| [AGENTS.md](../../AGENTS.md) | Workflow dan batasan agent |
| [README.md](../../README.md) | Topologi dan operasi lokal |
| [PRD-00](../prd/00-project-overview.md) | Scope dan aktor |
| [PRD-01](../prd/01-product-requirements.md) | FR-SRC-01–04, FR-AGG-01–05, FR-CHK-06 |
| [PRD-02](../prd/02-business-rules.md) | BR-AGG, snapshot dan metrik |
| [PRD-03](../prd/03-system-architecture.md) | §8, read-only topology |
| [PRD-04](../prd/04-database-architecture.md) | Owner schema, DB-T36 |
| [PRD-05](../prd/05-api-contract.md) | §3/4/7/10/12, public dan internal DTO |
| [PRD-06](../prd/06-security-architecture.md) | Actor JWS, scope dan filtering |
| [PRD-07](../prd/07-business-process-flow.md) | BP-07/15/17/18 |
| [PRD-08](../prd/08-development-roadmap.md) | RD-08, budget dan gate |
| [Phase 00](00-project-initialization.md) | Runtime/common |
| [Phase 01](01-database-foundation.md) | DB isolation |
| [Phase 02](02-api-gateway-foundation.md) | Gateway registry dan shared security |
| [Phase 03](03-auth-and-user-service.md) | Identity INT-03 |
| [Phase 04](04-transport-service.md) | Trip, seat, assignment, metrics |
| [Phase 05](05-booking-service.md) | Booking projection dan history |
| [Phase 06](06-payment-service.md) | Payment projection dan metrics |
| [Phase 07](07-ticket-service.md) | Ticket projection, manifest, metrics |

Traceability: RD-08; BP-07/15/17/18; FR-SRC-01–04, FR-AGG-01–05, FR-CHK-06; DB-T36; ARCH-T21/22; API-TEST-08/09/31–33/37; SEC-T27/45/46. Gunakan ID ini pada evidence test; jangan menghitung test lintas dokumen sebagai hasil independen.

## 4. Scope and out of scope

| Implement now | Defer / prohibit |
|---|---|
| Public search, trip detail dan seat projection | Reservasi, perubahan harga atau jadwal |
| Customer history dan booking detail | Mutasi booking atau status payment |
| Admin booking list dan dashboard | Refund, manual settlement, financial ledger |
| Assigned operator manifest | Export PII, scan/check-in baru |
| Source metadata, failure mapping, pagination | Cache bisnis, database keenam, direct SQL |
| Gateway activation untuk delapan route | Endpoint tambahan, wildcard proxy, UI |
| Real HTTP integration dan isolated fault fixtures | Fabricated success, production payment |

## 5. Pre-implementation audit

1. Baca referensi di §3, progress dan decision log. Periksa branch, git status, npm lockfile, versi runtime, struktur common package, baseline lint/test dan bukti gate terdahulu.
2. Cocokkan route registry PUB-26–28 dan PUB-43–47; pastikan GET `/bookings` tidak mengalihkan POST booking, dan GET detail tidak menangkap status/payment/tickets milik service lain.
3. Periksa endpoint owner §6.3 dengan HTTP aktual, scope, response schema, pagination, time metadata, role dan service key. Jika belum tersedia atau kontrak berbeda, laporkan blocker; perubahan owner dibatasi koreksi yang disetujui, bukan redesign.
4. Pastikan tidak terdapat DB credential, mysql2 import, SQL repository atau akses jaringan provider pada Aggregation. Verify schema dan owner grants melalui fase sebelumnya; jangan melakukan query lintas schema dalam runtime Aggregation.
5. Audit log sanitization, key registry, timeout, request tracing, fixture test dan isolation. Tidak mengubah data dev untuk membuat test berhasil.

## 6. Technical specification and owner contracts

### 6.1 Topology

```mermaid
flowchart LR
    C[Guest / Customer / Admin / Operator] --> G[Gateway :3000]
    G --> A[Aggregation :3008]
    A --> U[User :3002]
    A --> R[Transport :3003]
    A --> B[Booking :3004]
    A --> P[Payment :3005]
    A --> T[Ticket :3006]
    U --> UD[(user_db)]
    R --> RD[(transport_db)]
    B --> BD[(booking_db)]
    P --> PD[(payment_db)]
    T --> TD[(ticket_db)]
```

Hanya owner memiliki koneksi database. Gateway memvalidasi route dan access JWT awal; Aggregation memvalidasi ulang. Midtrans tidak dipanggil dari Aggregation; fakta pembayaran berasal dari Payment. Auth signing dan Ticket Validation bukan dependency langsung untuk membaca projection. Semua komunikasi internal menggunakan REST dan kredensial service yang sesuai.

### 6.2 Public API registry

Prefix `/api/v1` melalui Gateway; implementasikan path yang sama pada service sesuai proxy Phase 02. Semua GET tanpa body, dengan exact query allowlist. Gunakan DTO dan envelope PRD-05 §3/4, tidak mengubah field name atau status code.

| ID | Method/path | Access | Query | Response `data` |
|---|---|---|---|---|
| PUB-26 | GET `/trips` | Guest / authenticated | origin_city,destination_city,date,page,limit,vehicle_type? | Trip[] |
| PUB-27 | GET `/trips/:schedule_id` | Guest / authenticated | — | Trip |
| PUB-28 | GET `/trips/:schedule_id/seats` | Guest / authenticated | — | schedule_id,bookable,seats:SeatPublic[] |
| PUB-43 | GET `/bookings` | CUSTOMER | page,limit,status?,from?,to? | BookingHistoryItem[] |
| PUB-44 | GET `/bookings/:booking_id` | CUSTOMER owner / ADMIN read | — | BookingDetail |
| PUB-45 | GET `/admin/bookings` | ADMIN | page,limit,status?,schedule_id?,from?,to? | BookingHistoryItem[] |
| PUB-46 | GET `/admin/dashboard` | ADMIN | from,to required | Dashboard |
| PUB-47 | GET `/operator/schedules/:schedule_id/manifest` | OPERATOR assigned | page,limit | ManifestItem[] |

Tidak ada POST/PATCH/PUT/DELETE atau `/internal/v1` business route di service ini. Health routes mengikuti Phase 00.

### 6.3 Consumed internal API registry

Prefix `/internal/v1` pada port owner, bukan Gateway. Tabel ini memuat 14 kontrak yang dikonsumsi, bukan 14 endpoint baru. Gunakan exact caller/scope PRD-05/06, termasuk actor assertion jika diperlukan.

| ID | Owner:port | Method/path | Use case |
|---|---|---|---|
| INT-03 | User:3002 | GET `/identities/:user_id` | Current active actor identity |
| INT-04 | Transport:3003 | GET `/trips` | Search |
| INT-05 | Transport:3003 | GET `/trips/:schedule_id` | Detail/live trip |
| INT-06 | Transport:3003 | GET `/trips/:schedule_id/seats` | Seat map |
| INT-12 | Transport:3003 | GET `/schedules/:schedule_id/assignments/:operator_id` | Assignment evidence |
| INT-14 | Transport:3003 | GET `/metrics` | Dashboard |
| INT-18 | Booking:3004 | GET `/bookings/:booking_id/projection` | Owner + detail |
| INT-19 | Booking:3004 | GET `/bookings` | History/admin list |
| INT-20 | Booking:3004 | GET `/metrics` | Dashboard |
| INT-24 | Payment:3005 | GET `/bookings/:booking_id/projection` | Payment summary |
| INT-25 | Payment:3005 | GET `/metrics` | Dashboard |
| INT-30 | Ticket:3006 | GET `/bookings/:booking_id/projection` | Ticket summary |
| INT-31 | Ticket:3006 | GET `/schedules/:schedule_id/manifest` | Manifest |
| INT-32 | Ticket:3006 | GET `/metrics` | Dashboard |

Service JWT audience = target service, scope = exact allowed read operation, actor bound to verified user when required. Never forward arbitrary client identity header, role or origin URL. Owner still independently authorizes request; Aggregation cannot issue mutation scopes. Guest catalog uses service-only read. Use fresh signed assertions per call/retry according to security contract.

### 6.4 Common validation, pagination and response

- Validate UUID, enum, date real-calendar `YYYY-MM-DD`, scalar query (reject duplicate keys, array/object coercion), trimmed city names, no unknown query fields; use constraints from PRD-05. Reject invalid JWT supplied on optional-auth routes rather than silently downgrade; confirm optional-auth behavior with registry if existing policy differs.
- Page default 1, limit default 20, limit max 100, page max 10000 (prior proposal); safe integer and bounded offset. Pass normalized query to owner; keep owner `has_more` from LIMIT+1, do not fetch all rows or recompute from current page. No total count required. Offset pagination may shift under writes.
- Date `from`/`to` both provided or both absent for history; `to` exclusive, max 366 days when provided. Dashboard requires both. Search local date maps to one WIB calendar day. Example `2026-12-20` to `2026-12-21` -> `2026-12-19T17:00:00.000Z` inclusive to `2026-12-20T17:00:00.000Z` exclusive. Verify leap dates, month/year boundary; do not depend on OS timezone. Owners receive canonical filters or UTC bounds as contract specifies, not a double conversion.
- Response `{data,meta:{request_id,correlation_id,as_of,...}}`; list `meta.page,limit,has_more`. Compose `as_of` at response time; sources preserve owner timestamp when supplied (never invent one). `meta.sources` for composition as PRD-05. HTTP error envelope only; no raw provider/SQL/stack. Set `Cache-Control: no-store` for booking, dashboard, manifest and availability; no business cache in MVP.
- Use explicit allowlist mapping and runtime schema validation. Unknown extra owner fields are stripped, missing/invalid required fields rejected. No direct spread of owner DTO into public response. Check resource IDs, enums, owner IDs, totals and safe integers against contract. No silent numeric coercion or replacement with defaults.

### 6.5 Search and trip detail

```mermaid
sequenceDiagram
    actor C as Client
    participant G as Gateway
    participant A as Aggregation
    participant R as Transport
    C->>G: GET trips / detail / seats
    G->>A: Allowlisted route
    A->>A: Validate filters and optional auth
    A->>R: INT-04 / 05 / 06 signed read
    R-->>A: Public projection + pagination
    A->>A: Validate and map DTO
    A-->>G: 200 or explicit error
    G-->>C: Response
```

Search matches configured route origin/destination and departure date; optional BUS/TRAVEL. Owner returns published eligible schedules ordered departure_at ASC, schedule_id ASC, including sold-out when eligible with bookable false. Detail/seat map unavailable or draft follows 404/409 rule from PRD-05; do not leak private schedule. No result only when authoritative owner returns empty result; dependency failure is error. Trip contains `schedule_id,route_id,fleet_id,origin_city,destination_city,boarding_point,dropping_point,fleet_code,fleet_name,vehicle_type,departure_at,arrival_at,unit_price,currency,capacity,available_seats,bookable,status`. SeatPublic contains `schedule_seat_id,seat_label,sort_order,availability` only; HELD/SOLD both UNAVAILABLE, no owner or deadline. No reservation side effect. Booking/Transport revalidate availability and price at hold.

### 6.6 History and admin booking list

Validate active actor through User INT-03 and JWT role. CUSTOMER filter derived from token `sub`, never arbitrary `customer_id`; ADMIN list supports approved schedule filter. Fetch one Booking INT-19 page, preserve owner scope and order `created_at DESC,id DESC`. DTO BookingHistoryItem = BookingStatus plus historical trip summary (origin/destination/departure, nullable before hold); include `customer_id` only admin where specified. No contact/QR/provider info. All permitted states, including CREATING, FAILED, EXPIRED, CANCELLED, PAYMENT_EXCEPTION; preserve authoritative issuance status. No mandatory per-row calls to Payment, Ticket or Transport. Failed owner returns error, not empty history. No extra N+1 requests on 100-row page.

### 6.7 Booking detail composition

```mermaid
sequenceDiagram
    actor C as Customer or Admin
    participant G as Gateway
    participant A as Aggregation
    participant U as User
    participant B as Booking
    participant P as Payment
    participant T as Ticket
    participant R as Transport
    C->>G: GET booking detail + JWT
    G->>A: Forward request
    A->>U: INT-03 current actor
    U-->>A: Active identity
    A->>B: INT-18 scoped projection
    alt Owner verified or admin read allowed
        B-->>A: BookingDetailBase
        par Critical payment
            A->>P: INT-24 projection
            P-->>A: PaymentSummary or authoritative null
        and Critical tickets
            A->>T: INT-30 projection
            T-->>A: TicketSummary list
        and Optional live trip
            A->>R: INT-05 when applicable
            R-->>A: Live trip or unavailable
        end
        A->>A: Validate and compose
        A-->>G: 200 or critical source error
    else Missing or forbidden
        B-->>A: 404 or authorization error
        A-->>G: Denied without fan-out
    end
    G-->>C: Response
```

Booking must be first domain read after identity. Verify returned `id`, `customer_id`, status and actor scope before dependent calls. Payment/Ticket critical even when booking is not CONFIRMED: authoritative absence is valid only via successful projection, never generic 404 or timeout. Live Transport optional; skip if no applicable schedule context or remaining budget, preserve snapshot and mark source explicitly unavailable when not retrieved. For absent/closed live trip, follow owner contract and do not rewrite historical data. If Payment/Ticket owner returns cross-resource or invalid DTO, reject rather than compose. If authorization is denied by any protected owner, fail closed, not partial success. Admin detail strips unnecessary contact per PRD-06; customer receives own contact as specified. Never expose QR, checkout token/url, raw observations, hashes or fence data in this route. Preserve separate booking/payment/issuance status even if temporarily different; do not infer one from another or claim atomic snapshot. No mutation or implicit retry of issuance from a GET.

Output shape `data:{booking:BookingDetailBase,payment:PaymentSummary|null,tickets:TicketSummary[],live_trip:Trip|null}`. Example source metadata (illustrative only):

```json
{
  "booking": {"status":"OK","as_of":"2026-12-20T01:00:00.000Z"},
  "payment": {"status":"OK","as_of":"2026-12-20T01:00:00.050Z"},
  "ticket": {"status":"OK","as_of":"2026-12-20T01:00:00.090Z"},
  "transport": {"status":"UNAVAILABLE","as_of":null,"error_code":"UPSTREAM_TIMEOUT"}
}
```

### 6.8 Dashboard composition and metric semantics

```mermaid
flowchart TD
    A[Admin dashboard request] --> U[Verify active ADMIN]
    U -->|Allowed| Q[Convert WIB range to UTC]
    U -->|Denied| X[401 / 403 / dependency error]
    Q --> B[Booking metrics]
    Q --> R[Transport metrics]
    Q --> P[Payment metrics]
    Q --> T[Ticket metrics]
    B --> M[Validate source results]
    R --> M
    P --> M
    T --> M
    M -->|All valid| C[200 complete]
    M -->|Allowed source failures| D[200 partial; unavailable metrics null]
    M -->|All fail or authorization failure| E[Explicit error]
```

Each owner calculates only its local metrics and returns typed projection, with period and timestamp semantics. Validate one common requested UTC range; parallel fan-out only after authorization. Never use public booking list pagination to compute totals. No live join over database schemas.

| Field | Owner | Definition |
|---|---|---|
| booking_created | Booking | Count unique booking created_at in period |
| booking_confirmed | Booking | confirmed_at in period |
| booking_status_breakdown | Booking | Current status breakdown of created cohort |
| schedules_departure | Transport | Scheduled departure cohort per owner contract |
| schedules_cancelled | Transport | Cancelled schedules of specified departure cohort per owner contract |
| seats_sold | Transport | SOLD seats on departure cohort |
| payment_gross_idr | Payment | Unique verified SUCCESS amounts, trusted paid_at within period, includes exception funds |
| payment_success_time_unknown | Payment | Success facts with unverified paid_at; not assigned arbitrary period |
| payment_cases_new | Payment | Cases detected_at in period |
| payment_cases_open | Payment | Open cases as of owner read time |
| tickets_issued | Ticket | Unique tickets issued_at in period |
| checkins | Ticket | used_at in period |

`data.period:{from,to,timezone:"Asia/Jakarta",start_utc,end_utc}`; `data.metrics` contains every named metric; `data.partial:boolean`. For failed source, all of that source's fields null, including breakdown object when Booking unavailable. Valid zero stays 0. `meta.sources` identifies each source and safe error codes, timestamps. If all metric sources fail, return 503/504 (malformed-only failure 502 per common contract; review deterministic precedence for mixed errors). Auth failure always fails whole request. Gross is not net revenue; no estimated refund or reconciliation sum. Cohorts are independent, do not enforce booking count = paid count = ticket count in same period. `payment_success_time_unknown` and open cases are as-of indicators, not falsely attributed to paid_at period. Validate actual owner contract if schedule cancellation count differs from departure cohort; raise decision before implementation rather than reinterpret.

Example partial fixture (not actual system data):

```json
{
  "data": {
    "period": {"from":"2026-12-20","to":"2026-12-21","timezone":"Asia/Jakarta","start_utc":"2026-12-19T17:00:00.000Z","end_utc":"2026-12-20T17:00:00.000Z"},
    "metrics": {"booking_created":null,"booking_confirmed":null,"booking_status_breakdown":null,"schedules_departure":1,"schedules_cancelled":0,"seats_sold":4,"payment_gross_idr":null,"payment_success_time_unknown":null,"payment_cases_new":null,"payment_cases_open":null,"tickets_issued":4,"checkins":0},
    "partial":true
  },
  "meta": {"request_id":"req-demo","correlation_id":"corr-demo","as_of":"2026-12-20T02:00:00.000Z","sources":{"booking":{"status":"UNAVAILABLE","as_of":null,"error_code":"INVALID_UPSTREAM_RESPONSE"},"transport":{"status":"OK","as_of":"2026-12-20T02:00:00.000Z"},"payment":{"status":"UNAVAILABLE","as_of":null,"error_code":"UPSTREAM_TIMEOUT"},"ticket":{"status":"OK","as_of":"2026-12-20T02:00:00.000Z"}}}
}
```

### 6.9 Operator manifest

```mermaid
sequenceDiagram
    actor O as Operator
    participant G as Gateway
    participant A as Aggregation
    participant U as User
    participant R as Transport
    participant T as Ticket
    O->>G: GET manifest + JWT
    G->>A: Forward
    A->>U: INT-03 verify active OPERATOR
    A->>R: INT-12 assigned schedule
    alt Authorized
        A->>T: INT-31 scoped manifest page
        T-->>A: ManifestItem list + pagination
        A-->>G: 200 coverage ISSUED_TICKETS
    else Not assigned or evidence unavailable
        A-->>G: 403 or explicit dependency error
    end
    G-->>O: Response
```

Use current identity and assignment before Ticket lookup; Ticket rechecks actor scope. Stable order seat_label ASC,ticket ID ASC. `ManifestItem:{ticket_number,passenger_name,seat_label,status,checked_in_at}` only. Include ISSUED and USED; `meta.coverage:"ISSUED_TICKETS"` explicitly indicates pending issuance may not be included. No contact, QR, provider fields, arbitrary customer search, full manifest export. ADMIN does not inherit operator access. Valid empty list is possible only after authorized successful read; assignment error or Ticket outage must never be empty list. Manifest is not check-in authority and does not mutate status. Do not add check-in window restriction to manifest unless owner contract requires it.

### 6.10 Resilience, source classification and deadlines

| Flow | Critical | Optional | Failure behavior |
|---|---|---|---|
| Search/detail/seats | Transport, auth if required | None | 503/504 for outage/timeout; 502 invalid DTO |
| History/list | User, Booking | None | Fail whole request |
| Booking detail | User, Booking, Payment, Ticket | live Transport | Critical failure -> error; optional unavailable -> 200 with null and source metadata |
| Dashboard | User authorization | Four metric sources individually | 200 partial only with at least one valid metrics source; auth or all failures -> error |
| Manifest | User, assignment, Ticket | None | Fail closed |

Use one overall deadline beginning before auth, proposed `AGGREGATION_BUDGET_MS=5000`; each outbound call timeout min(remaining, `INTERNAL_HTTP_TIMEOUT_MS=3000`). Gateway read timeout 8000 ms proposed. Use AbortController or existing common HTTP client cancellation, cap response body via existing policy, do not accept redirect to unapproved hosts. Independent authorized reads parallelized with bounded concurrency (max four branches per request proposed). Do not start optional work without remaining time. Abort pending calls on deadline/client disconnect and release local resources; cancellation is not a business command. A retry is optional only for transient safe reads with remaining budget; default no retry until measured/approved, never retry denial, malformed DTO, invalid query or domain conflict. Avoid retry storms across gateway and owner; no global circuit breaker required. Record per-source durations, outcome, correlation ID, safe error; no PII or secrets.

Proposed config (reuse actual names and validator if already defined):

```env
PORT=3008
USER_SERVICE_URL=http://127.0.0.1:3002
TRANSPORT_SERVICE_URL=http://127.0.0.1:3003
BOOKING_SERVICE_URL=http://127.0.0.1:3004
PAYMENT_SERVICE_URL=http://127.0.0.1:3005
TICKET_SERVICE_URL=http://127.0.0.1:3006
INTERNAL_HTTP_TIMEOUT_MS=3000
AGGREGATION_BUDGET_MS=5000
```

Reuse key config from Phase 02/03; no DB_*, Midtrans secrets or access-token private signing key in Aggregation. Validate static upstream URLs and environment at startup. Readiness: valid config/security/routing and required initialization; report dependencies according to approved health contract, not mark all business data available based on process liveness. No synthetic 200 placeholder. Preserve approved graceful shutdown and no new request after shutdown starts.

## 7. Directory and file structure

```text
apps/aggregation-service/
├── package.json
├── .env.example
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   ├── routes/
│   ├── controllers/
│   ├── validators/
│   ├── middlewares/
│   ├── clients/
│   │   ├── user.client.js
│   │   ├── transport.client.js
│   │   ├── booking.client.js
│   │   ├── payment.client.js
│   │   └── ticket.client.js
│   ├── services/
│   │   ├── search.service.js
│   │   ├── booking-view.service.js
│   │   ├── dashboard.service.js
│   │   └── manifest.service.js
│   └── mappers/
└── tests/
    ├── search.integration.test.js
    ├── booking-view.integration.test.js
    ├── dashboard.integration.test.js
    ├── manifest.integration.test.js
    ├── failure.test.js
    └── security.test.js
```

This is a target, not mandatory empty scaffolding. Reuse common validators, HTTP client, JWT/JWS, logger, response and errors. Controller HTTP-only; composer coordinates reads; client encapsulates owner HTTP; mapper constructs explicit DTO. No repository, migration, seed or recovery worker needed for read-only aggregation. Avoid duplicated DTO definitions; share technical schemas only where prior common package policy permits, not owner business logic.

## 8. Ordered implementation tasks

| ID | Task | Deliverable and verification |
|---|---|---|
| AGG-I01 | Context audit and decision gate | Prior gate evidence, contract map, approved config |
| AGG-I02 | Bootstrap/config | :3008, health, static origins, no DB credentials |
| AGG-I03 | Shared HTTP/security reuse | Signed read clients, actor propagation, deadlines |
| AGG-I04 | Public validation and routes | Eight exact GET, query schemas, response mapper |
| AGG-I05 | Search/seat facade | Owner projection, sorting, no PII, no mutation |
| AGG-I06 | History/admin list | Scope, pagination, snapshots, no N+1 |
| AGG-I07 | Booking detail | Owner first, critical/optional composition |
| AGG-I08 | Dashboard | Period mapping, four sources, partial/null semantics |
| AGG-I09 | Manifest | Active assigned operator, minimal DTO, coverage |
| AGG-I10 | Gateway activation and observability | Eight routes, preserved owner routing, errors/health |
| AGG-I11 | Integration, security, review | Tests and actual evidence, progress, approval gate |

Execute sequentially except independent unit tests. Do not mark routes available until owner integration verified. No automatic commit/push, destructive SQL, Phase 09 execution or production connection.

## 9. Business rules and transaction boundaries

BR-AGG-01–04, FR-SRC and FR-CHK-06 are authoritative. A read model is not a reservation receipt, payment proof, check-in command or authoritative state transition. All queries and metrics reside in owner services; local read transactions there may provide a consistent owner projection but not a global distributed snapshot. Aggregation holds no transaction or durable job. No hidden mutation through GET, no lazy issuance, no recovery triggered by read, no manual reconciliation via dashboard. Failure remediation happens in owner service workflows. Track discrepancy via sanitized operational evidence rather than edit source records.

## 10. Security requirements

- Reverify RS256 bearer with approved issuer/audience/expiry/key registry; validate current active actor for protected use cases, role and owner before sensitive reads. Wrong role 403; foreign customer booking same 404 as absent; no sensitive fan-out on denial. If current identity unavailable, fail closed.
- Internal signed Service JWT + required actor assertion follow PRD-06, read-only scopes and per-target audience; never accept arbitrary role/customer/operator from query or untrusted forwarded headers. Owner checks remain mandatory; do not elevate admin to operator.
- Minimize PII; no QR, checkout URL/token, provider secrets, raw SQL rows, hashes, payment observations, hold owner or reservation deadline in public seat map; no contact in history/manifest. Customer detail only own permitted contact; admin read only required fields. Redact logs, errors, tracing and test reports.
- Fixed upstream origin and exact method/path, strict query and response schema, body-size limits, no redirects to arbitrary hosts, no mass assignment. Bound pagination, period, fan-out and rate limits via Gateway plus service guard if approved; no Redis.
- Test that direct service access cannot bypass JWT/ownership and that attempted mutation using Aggregation caller identity is rejected by owner. No business DB credentials, access JWT signing key, payment secrets. Use loopback dev and TLS for nonlocal deployment per PRD-06.

## 11. Testing scenarios and evidence expectations

Run actual HTTP tests through Gateway and direct owner security tests with separate service processes and MySQL test schemas. Use real owner projections with deterministic synthetic fixture, owner queries for independent verification (test harness uses owner-specific credentials, not Aggregation), and labelled HTTP fault fixtures for timeout/malformed response/unavailability. Never change real data or use mock success as Sandbox proof. Record test ID, requirement, command, exit code, expected/actual, sanitized evidence path and PASS/FAIL/BLOCKED/NOT_RUN. Distinguish unit, contract, integration and E2E. All tests below are designs, not run results.

| ID | Scenario | Expected result |
|---|---|---|
| AGG-T01 | All eight routes through Gateway | Exact owner mapping, no route shadowing |
| AGG-T02 | POST booking and GET booking status after activation | Still routed to Booking |
| AGG-T03 | Payment/ticket subpaths after activation | Still routed to owners |
| AGG-T04 | Guest valid city/date search | Only eligible published journeys |
| AGG-T05 | Vehicle type BUS/TRAVEL | Correct filter |
| AGG-T06 | WIB date crossing UTC midnight | Correct departure range |
| AGG-T07 | Invalid calendar date/duplicate query | 400/422 per contract |
| AGG-T08 | Unknown query or wrong vehicle enum | Rejected |
| AGG-T09 | Default and max pagination | Correct limit/has_more |
| AGG-T10 | Excess page or limit, unsafe offset | Rejected |
| AGG-T11 | Equal departure timestamps | Stable ID tie-breaker |
| AGG-T12 | Sold-out published eligible journey | bookable false |
| AGG-T13 | Draft/private trip detail | No private data, 404 |
| AGG-T14 | Closed published trip | 404/409 according to owner contract |
| AGG-T15 | HELD/SOLD seat projection | UNAVAILABLE, no owner/deadline |
| AGG-T16 | Search returns no matches | 200 empty array |
| AGG-T17 | Transport outage during search | 503/504, not empty array |
| AGG-T18 | Invalid upstream DTO | 502, not fabricated fields |
| AGG-T19 | Customer history with mixed states | Correct owner and all eligible states |
| AGG-T20 | Customer attempts customer_id filter | Rejected; no other owner data |
| AGG-T21 | History with 100 rows | One list projection, no per-row fan-out |
| AGG-T22 | Historical trip changed in master | Original snapshot unchanged |
| AGG-T23 | Admin list by schedule/status/date | Correct results and minimum fields |
| AGG-T24 | Customer tries admin list | 403, no downstream data read |
| AGG-T25 | Authorized detail of confirmed booking | Booking, payment, ticket and live trip mapped |
| AGG-T26 | Foreign booking detail and missing booking | Uniform 404, zero sensitive fan-out |
| AGG-T27 | Authoritative no payment attempt | payment null and source OK |
| AGG-T28 | Authoritative no tickets with pending issuance | [] and true issuance status |
| AGG-T29 | Payment outage in detail | Explicit error, not payment null |
| AGG-T30 | Ticket outage in detail | Explicit error, not [] |
| AGG-T31 | Optional Transport timeout | 200 live_trip null + source UNAVAILABLE |
| AGG-T32 | Upstream mismatched booking/ticket ID | Reject, no cross-resource data |
| AGG-T33 | Downstream authorization denied | Fail closed even if other results ready |
| AGG-T34 | Dashboard four sources succeed | Correct source metrics, partial false |
| AGG-T35 | Legitimate zero metrics | 0 retained |
| AGG-T36 | Payment metric source unavailable | Its four metrics null, partial true |
| AGG-T37 | Booking source returns malformed breakdown | All Booking metrics null, source unavailable |
| AGG-T38 | All metric sources unavailable | Explicit error, no all-null success |
| AGG-T39 | Dashboard identity check fails | No fan-out, explicit error |
| AGG-T40 | Independent metric cohorts and unknown paid_at | No arbitrary period attribution or net revenue claim |
| AGG-T41 | Half-open date boundary, 366-day max | Correct inclusion/exclusion, invalid range rejected |
| AGG-T42 | Assigned active operator manifest | Only issued tickets including USED, coverage metadata |
| AGG-T43 | Operator unassigned or disabled | Denied before ticket lookup |
| AGG-T44 | Admin tries manifest | 403, no implicit operator permission |
| AGG-T45 | Manifest pending issuance / empty | Accurate issued-only scope |
| AGG-T46 | Ticket/assignment unavailable during manifest | Error, not empty manifest |
| AGG-T47 | QR/checkout/contact injected in upstream projection | Stripped from non-authorized output/logs |
| AGG-T48 | Missing, expired, tampered JWT | 401 for protected routes |
| AGG-T49 | Forged service/actor header | No privilege escalation |
| AGG-T50 | Aggregation identity attempts owner mutation | Owner rejects, unchanged data |
| AGG-T51 | User-controlled upstream URL or redirect | Rejected; fixed origins |
| AGG-T52 | Total deadline and slow branches | Bounded 5 s proposal, cancel outstanding work |
| AGG-T53 | Parallel dashboard and detail requests | Bounded fan-out, no mixed actor data |
| AGG-T54 | Restart and graceful shutdown | No durable state needed, no leaked request resources |
| AGG-T55 | Audit runtime dependencies and config | No SQL client, DB credentials or payment secrets |
| AGG-T56 | Compare owner row counts before/after read suite | No business mutations caused by GET |
| AGG-T57 | Actual paid booking from Sandbox in detail/manifest | Correct payment, ticket and check-in projection; real evidence required |
| AGG-T58 | Regression lint/test Phase 00–07 | No regression or documented blocker |

For concurrency/fault tests assert HTTP call count and order (authorization first), no downstream requests on denied resource, cancellation/timeout behavior and owner data integrity. Capture redacted JSON for one guest search, customer detail/history, admin dashboard complete and partial, and assigned manifest. Do not store real QR or secret in test report.

## 12. Acceptance criteria

| ID | Criterion | Evidence |
|---|---|---|
| AGG-AC01 | Independent Express service :3008; no database or internal mutation route | Runtime/route audit, dependency check |
| AGG-AC02 | Eight public endpoints activated and earlier routes unaffected | Gateway integration tests |
| AGG-AC03 | Search/detail/seats correct for WIB, availability and pagination | Actual Transport projection comparison |
| AGG-AC04 | Customer/admin booking lists and detail correct, snapshots preserved | Actual Booking/Payment/Ticket response tests |
| AGG-AC05 | Dashboard four-source metrics and partial semantics correct | Fixed fixture comparisons and fault cases |
| AGG-AC06 | Operator manifest assigned only, issued-only coverage and minimum fields | Assignment, manifest and denial tests |
| AGG-AC07 | Authorization before fan-out, internal read-only scopes, no sensitive leakage | Negative access and mutation tests |
| AGG-AC08 | Bounded deadline, explicit errors and source metadata | Timeout, malformed, partial and shutdown tests |
| AGG-AC09 | Actual integration, no regressions, review evidence recorded | Test commands and results, progress/decision updates |

## 13. Definition of Done and rollback

All approved scope implemented, nine criteria evidenced, mandatory tests pass or explicitly BLOCKED with user review (not claimed complete). No unapproved schema/API changes, no duplication, no unhandled promise rejection or swallowed dependency error. Run existing lint/test scripts and inspect git diff, route registry, secret scan and dependency inventory. Update README only with actual behavior, `docs/progress/development-progress.md` and `decision-log.md` (create initial records if absent according to roadmap; do not fabricate prior approval). Keep test evidence sanitized. Rollback: deactivate eight Gateway routes via approved registry mechanism, stop Aggregation process, revert only phase-owned changes with user authorization; do not reset owner database or remove earlier work. Any owner projection fixes require independent review and regression tests. Document unresolved failures and safe current state.

## 14. Approval checkpoint and handoff

Deliver execution report: scope, files changed/reused, routes enabled, environment versions, owner dependency health, acceptance/test summary, sanitized evidence, deviations/risks and decision requests. Mark READY_FOR_REVIEW only after evidence; otherwise BLOCKED or IN_PROGRESS as appropriate. Do not mark APPROVED yourself. Ask user to approve phase before Phase 09 and do not auto-run next phase.

Open verification items: confirm optional-auth handling, exact owner metric cohort semantics, timeout budget feasibility including identity checks and owner rechecks, malformed/mixed upstream failure precedence, and optional live-trip absence metadata. The proposed per-request maximum four concurrent branches and no default retry require validation against actual runtime. If implementation cannot satisfy required auth/owner evidence within budget, request an approved adjustment rather than bypassing checks. Phase 09 integrates all 47 public and 33 internal business routes (including eight Aggregation reads), tests recovery and failure across all owners, and prepares final academic demonstration. No new service or database is required.
