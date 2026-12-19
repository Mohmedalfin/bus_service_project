# PRD 03 — System Architecture

## Travel & Bus Booking Microservices

| Metadata | Keterangan |
|---|---|
| Document ID | PRD-03 |
| Versi | 1.0-draft |
| Status | READY_FOR_REVIEW |
| Scope | Backend REST API, single operator, Express.js, MySQL |
| Referensi | `../../AGENTS.md`, `../../README.md`, `00-project-overview.md`, `01-product-requirements.md`, `02-business-rules.md` |
| Dokumen berikutnya | `04-database-architecture.md` |

> Dokumen desain, bukan izin implementasi. Baseline service dan aturan bisnis terdahulu dipertahankan. Kebijakan operasional PRD-02 yang PROPOSED tetap belum disetujui; keputusan teknis baru di sini juga memerlukan review. Nama e@ndpoint, skema fisik, versi dependency, detail kriptografi dan mapping provider diselesaikan pada PRD terkait.

## 1. Objective dan prinsip arsitektur

Sistem menjual tiket perjalanan bus/travel terjadwal milik satu operator. Admin menetapkan armada, rute, jadwal, harga dan inventaris; pelanggan memilih perjalanan yang tersedia, memesan kursi, membayar dan mendapatkan tiket. Petugas melakukan validasi dan check-in berdasarkan penugasan. Microservices digunakan untuk memisahkan domain yang memiliki otoritas data, lifecycle dan karakteristik beban berbeda, bukan sekadar memisahkan tabel CRUD.

- **Independensi:** setiap aplikasi Express memiliki proses, konfigurasi, lifecycle, health check dan kontrak API tersendiri.
- **Data ownership:** satu domain memiliki satu database logis; hanya pemilik yang mengaksesnya melalui SQL.
- **Stateless request handling:** tidak ada sesi pengguna atau kebenaran reservasi yang bergantung pada memori proses.
- **Local ACID:** operasi atomik dalam satu database InnoDB; lintas database melalui orchestration, idempotency dan recovery.
- **Security by design:** gateway adalah pintu masuk publik, tetapi otorisasi tetap dilakukan pada service pemilik resource; internal API bukan otomatis tepercaya.
- **Scope akademik:** monorepo, satu MySQL server lokal, REST/JSON, polling recovery lokal, satu integrasi eksternal. Tidak menggunakan Redis, broker, ORM, Kubernetes, service discovery dinamis atau distributed SQL transaction.

## 2. Architecture decision register

| ID | Keputusan | Alasan / status |
|---|---|---|
| ARCH-01 | 8 microservices + 1 gateway | Baseline AGENTS/README, tidak memecah Transport menjadi CRUD service |
| ARCH-02 | 5 database logis pada satu MySQL server | Baseline, isolasi ownership tanpa 5 server fisik |
| ARCH-03 | REST HTTP/JSON synchronous + durable HTTP delivery | Baseline REST; desain delivery durable diusulkan |
| ARCH-04 | Booking sebagai saga orchestrator | PRD-02: lifecycle pemenuhan dan koordinasi reservasi |
| ARCH-05 | Payment fence durable per booking | PRD-02: menutup race create checkout vs release |
| ARCH-06 | Work item lokal dengan lease dan retry | Usulan teknis untuk recovery tanpa broker |
| ARCH-07 | Gateway explicit allowlist routing | Baseline keamanan, tidak meneruskan internal routes |
| ARCH-08 | Auth tanpa DB, User memverifikasi password | Baseline; hash tidak keluar dari User, usulan kontrak |
| ARCH-09 | Ticket Validation tanpa DB; Ticket memutasi check-in | Baseline, single owner untuk status tiket |
| ARCH-10 | Aggregation read-only, tidak punya business DB | Baseline, tidak memindahkan aturan transaksi |
| ARCH-11 | Asymmetric JWT + service credential per caller | Usulan, detail dan rotasi PRD-06 |
| ARCH-12 | Port 3000–3008, MySQL 3306 | Baseline konfigurasi, audit konflik Phase 00 |
| ARCH-13 | Midtrans Sandbox melalui adapter di Payment | Baseline; dukungan metode/expiry perlu verifikasi |
| ARCH-14 | Fail closed untuk mutasi kritis; explicit partial untuk read tertentu | PRD-02, format PRD-05 |
| ARCH-15 | Tidak ada frontend wajib; Postman + automated tests | Baseline akademik |

Tidak ada perubahan keputusan PRD-02 secara implisit. Dokumentasikan perubahan yang disetujui di `docs/progress/decision-log.md`.

## 3. Topologi dan deployment boundary

```mermaid
flowchart TB
    C[Client / Postman]
    M[Midtrans Sandbox]
    subgraph Public[Public entry]
      G[API Gateway :3000]
    end
    subgraph Internal[Internal service network]
      A[Auth :3001]
      U[User :3002]
      R[Transport :3003]
      B[Booking :3004]
      P[Payment :3005]
      T[Ticket :3006]
      V[Ticket Validation :3007]
      Q[Aggregation :3008]
    end
    subgraph SQL[MySQL server :3306 - isolated logical databases]
      DU[(user_db)]
      DR[(transport_db)]
      DB[(booking_db)]
      DP[(payment_db)]
      DT[(ticket_db)]
    end
    C --> G
    M -->|Webhook khusus| G
    G --> A & U & R & B & P & T & V & Q
    U --> DU
    R --> DR
    B --> DB
    P --> DP
    T --> DT
    P -->|HTTPS provider API| M
    classDef stateless fill:#eee8ff,stroke:#6941c6,color:#222;
    classDef persistence fill:#e4f5e9,stroke:#23834a,color:#222;
    classDef aggregation fill:#fff1d8,stroke:#b66d10,color:#222;
    class A,V stateless;
    class U,R,B,P,T persistence;
    class Q aggregation;
```

Diagram ini menunjukkan jalur masuk dan data ownership, bukan seluruh dependency antarservice. Panah gateway hanya berarti route publik yang diizinkan, tidak berarti semua endpoint tersedia untuk setiap role. Arah panggilan antarservice dijelaskan pada bagian 7.

| Komponen / direktori `apps/` | Port | Klasifikasi utama | Penyimpanan bisnis |
|---|---:|---|---|
| `api-gateway` | 3000 | Infrastructure, stateless | — |
| `auth-service` | 3001 | Stateless | — |
| `user-service` | 3002 | Persistence | `user_db` |
| `transport-service` | 3003 | Persistence | `transport_db` |
| `booking-service` | 3004 | Persistence | `booking_db` |
| `payment-service` | 3005 | Persistence | `payment_db` |
| `ticket-service` | 3006 | Persistence | `ticket_db` |
| `ticket-validation-service` | 3007 | Stateless | — |
| `aggregation-service` | 3008 | Aggregation | — |
| Midtrans Sandbox | HTTPS eksternal | Public web service | Provider-owned |

Klasifikasi sesuai tugas merupakan tanggung jawab dominan, bukan tipe teknis yang mutually exclusive: persistence service juga dapat memiliki HTTP handler stateless; aggregator juga stateless secara runtime. Gateway bukan business microservice kesembilan. Total proses aplikasi lokal: 9; proses MySQL: 1; database bisnis: 5.

Local development: backend bind loopback bila seluruh proses satu host, gateway menjadi endpoint demonstrasi. Akses localhost bukan security boundary terhadap proses lokal lain, sehingga autentikasi internal tetap wajib. Bila dibutuhkan webhook sandbox dari internet, gunakan HTTPS ingress/tunnel yang disetujui hanya untuk gateway, bukan MySQL atau port internal; audit exposure dan jangan membuka endpoint debug. Tanpa ingress yang dapat diakses provider, gunakan pemeriksaan status sandbox yang didukung atau test double terisolasi, dan laporkan bahwa webhook eksternal belum teruji. Deployment publik sebenarnya di luar MVP.

## 4. API Gateway (infrastructure)

Gateway menerima HTTP request, membuat/menormalisasi request ID, melakukan validasi awal, JWT verification untuk protected routes, rate limiting, batas ukuran body, routing eksplisit dan error normalization. Gateway tidak membuat booking, menghitung harga, mengubah status payment atau mengakses database bisnis. Jangan menganggap proxy sukses berarti transaksi domain telah selesai.

```mermaid
flowchart LR
    C[Client] --> G[Gateway]
    G --> L[Route allowlist + request limits]
    L --> J{Jenis route}
    J -->|Protected| A[Verify JWT + role awal]
    J -->|Public| R[Route tujuan]
    J -->|Webhook provider| W[Dedicated route]
    A --> R
    R --> S[Domain service - enforce authorization]
    W --> P[Payment - verify provider]
```

| Kelompok route konseptual | Tujuan | Akses |
|---|---|---|
| Register/login | Auth | Guest, rate limited |
| Profil sendiri | User | Authenticated, ownership |
| Admin fleet/route/schedule/assignment | Transport | ADMIN aktif |
| Search/detail perjalanan | Aggregation | Guest / authenticated |
| Seat map read | Transport atau Aggregation sesuai kontrak PRD-05 | Guest / authenticated, data publik saja |
| Create/cancel booking | Booking | CUSTOMER aktif, owner |
| Init/read payment | Payment | CUSTOMER owner; admin read sesuai kebutuhan |
| Ticket retrieval | Ticket | Owner / authorized role |
| Validate/check-in | Ticket Validation | OPERATOR assigned |
| Booking detail/history/dashboard/manifest | Aggregation | Owner / ADMIN / assigned OPERATOR sesuai resource |
| Midtrans notification | Payment | Provider verification, bukan JWT pelanggan |
| Health | Gateway / service lokal | Informasi minimum; internal readiness tidak diproxy publik |

PRD-05 menetapkan method/path/schema yang final. Semua `/internal/*` dan route admin yang tidak ditetapkan harus ditolak, termasuk encoded path, method override dan wildcard bypass. Gateway membuang header identitas/role/internal credential yang datang dari client; service memverifikasi token atau assertion internal yang sah. Webhook mempunyai limit dan timeout sendiri serta mempertahankan field yang diperlukan untuk verifikasi provider. Tidak menandai webhook berhasil sebelum pemrosesan durable sesuai PRD-02.

## 5. Stateless Microservices — gambar, fungsi, keamanan

### 5.1 Auth Service (:3001)

Auth menangani registrasi, login, penerbitan access token. User Service merupakan pemilik akun, hash password dan role. Auth tidak memiliki tabel akun atau refresh-session store sendiri. Untuk login, User melakukan lookup email ternormalisasi, Argon2id verification dan pemeriksaan status akun; hanya mengembalikan identity dan role yang dibutuhkan kepada Auth. Untuk registrasi, User membuat akun CUSTOMER dan melakukan hashing; role dari public payload tidak dipercaya.

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant A as Auth
    participant U as User
    participant D as user_db
    C->>G: Login credentials
    G->>A: Validated public login request
    A->>U: Internal verify credentials
    U->>D: Lookup normalized account
    U->>U: Verify hash and active status
    U-->>A: Minimal verified identity / denial
    A->>A: Sign access JWT on success
    A-->>G: Token or generic auth error
    G-->>C: Response
```

**Mengapa stateless:** setiap login dapat ditangani instance mana saja; tidak ada sticky session. JWT diverifikasi per request. Signing key merupakan konfigurasi rahasia, bukan session state. Revocation, refresh policy dan token lifetime ditetapkan PRD-06; jangan menambahkan refresh token endpoint tanpa keputusan. Protected action sensitif memeriksa status akun/role terkini melalui User atau bukti internal yang masih berlaku sesuai PRD-06; jangan hanya mempercayai role lama di JWT.

**Keamanan:** Argon2id hanya di User; generic credential error, rate limit login/register, issuer/audience/expiry/algorithm verification, key rotation plan, password tidak masuk log, internal credential Auth→User dengan izin verify/register terbatas. User tidak memberikan hash dalam response. Private signing key hanya di Auth, verifier memakai public key bila usulan asymmetric disetujui. Internal verify credentials bukan route publik.

**Failure behavior:** User unavailable → auth gagal secara eksplisit (bukan token fallback); duplicate registration ditolak oleh unique email; tidak mengulang create account secara buta. Registrasi dan login terpisah; keberhasilan registrasi tidak bergantung pada penerbitan token.

### 5.2 Ticket Validation Service (:3007)

Facade untuk petugas. Memvalidasi kode QR terhadap Ticket dan jadwal/penugasan terhadap Transport, serta status akun operator terhadap User bila diperlukan. Validate read-only; check-in request diteruskan ke Ticket sebagai pemilik mutasi. Tidak menyimpan daftar tiket, status USED, atau cache otoritatif.

```mermaid
sequenceDiagram
    participant O as Operator
    participant G as Gateway
    participant V as Ticket Validation
    participant U as User
    participant R as Transport
    participant T as Ticket
    participant D as ticket_db
    O->>G: Validate QR or check-in
    G->>V: Authenticated operator request
    V->>U: Verify active identity and role
    V->>T: Resolve opaque ticket identifier
    V->>R: Verify assignment, schedule and time
    alt Validate only
      V-->>G: Eligibility result (read-only)
    else Check-in requested
      V->>T: Authorized check-in + operation ID
      T->>R: Recheck assignment/schedule evidence
      T->>D: Atomic ISSUED to USED + audit
      T-->>V: Result or conflict
      V-->>G: Result
    end
    G-->>O: Response
```

Ticket rechecks current authorization before mutation; account verification and assignment freshness defined in PRD-06. Ticket owner checks remain necessary; QR alone is not an access credential. No HTTP call inside SQL transaction. Validate may succeed then check-in fail due to race, departure or revocation. For identical replay after previous check-in committed, return original authorized result without another mutation; do not allow arbitrary new request to bypass authorization. Evidence of operation accepted before revocation is retained for audit per BR-CHK.

**Keamanan:** OPERATOR active and assigned; service authentication; identifier opaque and unguessable; minimize manifest/QR data; atomic check-in at Ticket; audit operator, schedule and time; fail closed if upstream evidence unavailable. No admin implicit operator privilege.

**Kriteria stateless:** no business DB, no in-memory state required for correctness, restart without loss of accepted business mutation because owner persisted it. Rate limiting in memory may be best-effort local protection only, not a distributed security guarantee.

## 6. Persistence Microservices — gambar, fungsi, keamanan

### 6.1 User Service (:3002, user_db)

Pemilik akun, email unik, credential hash, role CUSTOMER/ADMIN/OPERATOR, profil dan status akun. Registrasi public hanya CUSTOMER; provisioning admin/operator melalui mekanisme admin/seed yang disetujui PRD-06. Transport menyimpan assignment jadwal, bukan User. User tidak menyimpan booking, ticket atau transaksi.

```mermaid
flowchart LR
    A[Auth - register / credential verify] --> U[User Service]
    G[Gateway - profile / authorized management] --> U
    X[Authorized internal caller - active identity] --> U
    U --> D[(user_db)]
```

Keamanan: Argon2id, unique normalized email, parameterized SQL, role dan ownership check, minimal identity projection, redaction password/hash, audit role/status change. Query internal hanya melalui izin per caller. Jangan mengembalikan profil penuh untuk pemeriksaan akun aktif. Failure: auth/profile protected ditolak jika fakta identitas tidak dapat dipastikan.

### 6.2 Transport Service (:3003, transport_db)

Bounded domain untuk master armada beserta seat layout, rute asal/tujuan dan titik tetap, jadwal, harga, assignment petugas, inventaris per jadwal, reservation dan operation records. Menjadi satu domain karena publish jadwal, overlap armada dan alokasi kursi membutuhkan konsistensi lokal. Harga dikunci berdasarkan jadwal; tidak ada Fare Calculation Service terpisah.

```mermaid
flowchart LR
    G[Gateway - admin / public reads] --> R[Transport Service]
    B[Booking - hold / finalize / release] --> R
    Q[Aggregation - journey projections] --> R
    V[Ticket / Validation - assignment facts] --> R
    R --> D[(transport_db)]
    D --- F[Fleet / Route / Schedule]
    D --- S[Seat inventory / reservation / operations]
```

Mutasi jadwal admin, publish inventory dan overlap guard mengikuti BR-TRN. Hold, finalize, release hanya caller Booking terotorisasi. Transport memeriksa jadwal, deadline yang relevan, ownership booking/reservation dan semua kursi; lock jadwal lalu kursi terurut dalam transaction InnoDB. Lock armada untuk pemeriksaan overlap jadwal secara konsisten pada operasi penjadwalan; detail lock order PRD-04. Tidak membuka HTTP call dalam transaksi. Hold response berisi snapshot resmi dan deadline; retry tidak memperpanjang TTL. HELD expired tetap unavailable sampai safe release. SOLD tidak di-release di MVP.

Keamanan: ADMIN active untuk pengelolaan, no client direct seat mutation, caller allowlist, unique schedule-seat, conditional transition, transaction rollback, audit jadwal dan reservation, validation integer fare. Read publik tidak memuat data pemilik kursi. Failure: timeout setelah commit ditangani operation lookup/replay, bukan asumsi gagal.

### 6.3 Booking Service (:3004, booking_db)

Pemilik lifecycle booking, data penumpang, snapshot jadwal/harga, operation IDs, issuance status, close evidence dan pekerjaan recovery. Mengorkestrasi hold, payment close, finalisasi kursi dan ticket issuance. Tidak mengubah tabel payment/seat/ticket. Satu booking satu jadwal, 1–4 kursi merupakan usulan PRD-02, bukan konstanta hardcoded.

```mermaid
flowchart LR
    G[Gateway - create / cancel] --> B[Booking Service]
    P[Payment - verified result] --> B
    Q[Aggregation - authorized projections] --> B
    B --> D[(booking_db)]
    B --> R[Transport - seat operations]
    B --> X[Payment - close / reconcile]
    B --> T[Ticket - issue]
```

Create menyimpan intent CREATING sebelum meminta hold; menyimpan snapshot lalu PENDING_PAYMENT. Payment eligible hanya sebelum deadline dan dengan bukti hold sah. Verified payment memicu CONFIRMING, finalize Transport, lalu CONFIRMED beserta issuance work atomik. CLOSING memerlukan Payment fence sebelum release; status ambiguous tetap dapat dipulihkan. Booking tidak menerima harga authoritative dari client. Keamanan: CUSTOMER owner, role check, idempotency scoped key/fingerprint, server-owned state transition, minimal passenger exposure, internal command permissions dan audit. Failure: durable work; query hasil operasi yang sama saat response hilang.

### 6.4 Payment Service (:3005, payment_db)

Pemilik transaksi, provider order ID, amount, status, verified payment facts, payment fence, webhook processing/delivery dan payment cases. Midtrans adapter hanya di sini. Payment SUCCESS bukan booking CONFIRMED. Satu payment attempt per booking usulan PRD-02; retry teknis order ID yang sama.

```mermaid
flowchart LR
    G[Gateway - checkout / webhook] --> P[Payment Service]
    B[Booking - close / evidence] --> P
    Q[Aggregation - status projection] --> P
    P --> D[(payment_db)]
    P -->|HTTPS| M[Midtrans Sandbox]
    P -->|Verify eligibility / durable result| B
```

Init membaca ownership, amount dan deadline dari Booking; serialisasi intent dengan fence dalam transaksi Payment. Persist order ID sebelum network call. Verify notification sesuai aturan provider dan konfirmasi status tepercaya; amount/order/status/waktu dan fraud flags relevan harus cocok. Commit hasil dan pekerjaan delivery sebelum ack. Callback internal idempotent ke Booking. Provider timeout → UNKNOWN dan rekonsiliasi; tidak membuat order baru. Keamanan: secret hanya pada Payment, webhook signature dan status verification, sandbox allowlist, no card data, owner check, dedupe, minimal log, no admin mark paid. Tidak menyimpan raw secret/provider payload sensitif tanpa kebijakan.

### 6.5 Ticket Service (:3006, ticket_db)

Pemilik tiket, QR identifier, immutable trip/passenger snapshot dan penggunaan tiket. Hanya Booking dapat meminta issue; Ticket memeriksa booking CONFIRMED, snapshot dan bukti finalisasi yang diperlukan melalui Booking. Issue seluruh tiket dalam satu transaksi lokal dengan unique booking item. Customer membaca miliknya; operator membaca proyeksi minimal.

```mermaid
flowchart LR
    B[Booking - issue] --> T[Ticket Service]
    G[Gateway - ticket retrieval] --> T
    V[Ticket Validation - resolve / check-in] --> T
    Q[Aggregation - ticket / manifest projection] --> T
    T --> D[(ticket_db)]
    T --> X[Booking - confirmation evidence]
    T --> R[Transport - assignment / schedule evidence]
```

Keamanan: QR opaque identifier, tidak berisi PII/JWT; unique ticket number dan booking item; authorize owner; check-in conditional update ISSUED→USED dan audit atomik; request baru tidak diterima di luar check-in window. Retry operasi identik mengembalikan hasil durable. Jangan melakukan check-in melalui update bebas atau endpoint admin. Issue failure tidak membatalkan booking confirmed; recovery dijalankan Booking.

### 6.6 Ringkasan kepemilikan data

| Database | Kelompok entity konseptual (bukan nama tabel final) | Otoritas |
|---|---|---|
| `user_db` | Account, credential, profile, role/status | User |
| `transport_db` | Fleet/layout, route, schedule, assignment, seat inventory, reservation, operation | Transport |
| `booking_db` | Booking, passenger/item, snapshot, idempotency, lifecycle evidence, work item | Booking |
| `payment_db` | Payment attempt, fence, provider observation, event dedupe, case, delivery work | Payment |
| `ticket_db` | Ticket, issue operation, check-in record | Ticket |

Setiap schema memiliki DB account terpisah dengan least privilege. Runtime tidak menggunakan root; migration account dipisahkan bila memungkinkan. Foreign key hanya lokal; ID lintas domain adalah reference, diverifikasi lewat REST. Tidak menggunakan cross-schema JOIN, view lintas domain, shared repository atau akses langsung DB untuk laporan. PRD-04 menetapkan tipe ID, constraints, indexes, migrations, lock ordering, retained operation evidence, UTC dan representasi uang integer IDR sesuai PRD-02.

## 7. Service communication dan dependency contract

### 7.1 Diagram dependency internal

```mermaid
flowchart LR
    A[Auth] -->|Credentials / registration| U[User]
    G[Gateway] -->|Explicit public routes| Q[Aggregation]
    G --> A & U & R & B & P & T & V
    B[Booking] -->|Seat commands| R[Transport]
    B -->|Close / verified facts| P[Payment]
    P -->|Eligibility / verified result delivery| B
    B -->|Issue command| T[Ticket]
    T -->|Confirmation evidence| B
    V[Ticket Validation] -->|Resolve / check-in| T
    V -->|Assignment / trip| R
    V -->|Active operator| U
    T -->|Assignment evidence| R
    Q -->|Read projections| R & B & P & T
    Q -->|Minimal identity if required| U
    P -->|Provider API| M[Midtrans]
```

Pemeriksaan active user oleh domain yang menerima protected action mengikuti PRD-06; jalur tambahan ke User hanya untuk identitas minimal yang diperlukan dan bukan akses DB. Internal call diotorisasi berdasarkan identitas service dan operation, bukan sekadar alamat IP. Tidak ada pemanggilan aggregator untuk membuat mutasi.

### 7.2 Matriks operasi internal (nama logis, bukan endpoint final)

| Caller | Callee | Operasi | Guard / hasil |
|---|---|---|---|
| Auth | User | Register customer, verify credentials | Caller Auth saja; generic error; minimal identity |
| Domain service | User | Read active identity/role | Scope minimal, role/subject check |
| Booking | Transport | Hold seats | Idempotent reservation; authoritative price/snapshot/deadline |
| Booking | Transport | Query hold/finalize/release operation | Reference ownership; durable evidence |
| Booking | Transport | Finalize seats | Verified payment evidence, matching hold, before departure |
| Booking | Transport | Release seats | Safe close/controlled exception evidence, matching hold |
| Payment | Booking | Read payment eligibility | Owner, PENDING_PAYMENT, amount, deadline, hold evidence |
| Payment | Booking | Deliver verified result | Durable event ID, matching attempt/reference, dedupe |
| Booking | Payment | Close/fence/reconcile | Booking ID and reason; safe/pending/success outcome |
| Booking | Payment | Read verified payment facts | Order/booking match; minimal provider facts |
| Booking | Ticket | Issue tickets / read issue result | Confirmed booking snapshot and idempotent operation |
| Ticket | Booking | Read issuance eligibility | CONFIRMED snapshot and finalization evidence |
| Validation | Ticket | Resolve / validate projection | Authorized operator context; opaque QR |
| Validation, Ticket | Transport | Read assignment and schedule facts | Operator ID, schedule, time guard |
| Validation | Ticket | Check-in | Operator context, recheck assignment, atomic operation |
| Aggregation | Transport, Booking, Payment, Ticket, User | Read projections / metrics | Read-only scopes, minimal output, ownership/assignment |

No direct Payment→Transport, Payment→Ticket or client→internal calls. Booking does not ask Payment to issue new checkout automatically in this architecture; customer init goes through gateway to Payment. Payment callbacks and Ticket issuance create bidirectional *dependency*, not recursive synchronous call chains. The following rules prevent deadlocks and cascading latency:

- Read endpoints for eligibility/evidence are local reads (plus required identity check), not orchestration commands; they must not call back into the caller to re-execute the same workflow. If fresh hold evidence is necessary, Booking may read Transport outside DB transaction; no callback into Payment.
- Payment delivers verified result after commit from durable worker; receiving Booking records/dedupes and schedules work, does not require synchronous fulfillment before acknowledgment.
- Booking commits CONFIRMED before calling Ticket; Ticket may read committed Booking evidence; Booking does not hold DB lock or require Ticket to finish within a transaction.
- Transport checks supplied trusted evidence and operation scope without synchronous callbacks to orchestrator in a transaction. If independent evidence lookup is needed, do so before local transaction and recheck local guards under lock; define exact evidence contract in PRD-05/06.
- Close serializes local fence and intent; provider status calls occur outside DB lock; return pending outcome when uncertain.

### 7.3 HTTP conventions

JSON UTF-8, stable API version prefix (proposed `/api/v1` public and `/internal/v1` private), explicit method/path, validated schema, consistent timestamps UTC ISO 8601, monetary integer IDR within safe representation. Public status codes: 400/422 validation per contract, 401 invalid auth, 403/404 authorization policy, 404 missing, 409 conflict, 429 rate limit, 502/503/504 upstream dependency failure as appropriate. A durable accepted operation whose outcome is pending may return 202 with resource/operation reference; no false success. PRD-05 finalizes error envelope, code and polling endpoint. Error payload must not expose stack, SQL or credentials.

Request ID traces a call; correlation ID ties business workflow across HTTP and worker; idempotency key prevents duplicate effects. Each internal command carries authenticated caller, operation ID, relevant booking/resource ID, actor context if applicable and minimal immutable payload. Operation replay same identity+payload returns stored result; mismatched fingerprint returns conflict. Do not use correlation ID as idempotency key.

## 8. Aggregation Microservice — gambar, fungsi, keamanan

Aggregation (:3008) adalah satu service dengan beberapa use case read-only, bukan tiga service terpisah. Tidak memiliki business DB; mengambil projection resmi dari domain service, menggabungkan dan memformat hasil JSON. Tidak boleh mengalokasikan kursi, membuat tiket, mengonfirmasi payment atau menyembunyikan upstream failure.

```mermaid
flowchart LR
    C[Client] --> G[Gateway]
    G --> Q[Aggregation Service]
    Q --> S[Search composer]
    Q --> B[Booking detail / history composer]
    Q --> D[Dashboard / manifest composer]
    S --> R[Transport]
    B --> K[Booking]
    B --> R
    B --> P[Payment]
    B --> T[Ticket]
    D --> K & R & P & T
    D --> U[User - minimal identity if needed]
```

| Use case | Sumber dan urutan | Akses / error behavior |
|---|---|---|
| Search journey | Transport returns published schedules with route/fleet/seat projections and fare | Guest; filter + pagination; availability indicative, hold revalidates; upstream unavailable is not empty results |
| Detail trip/seat | Transport current schedule and inventory | Guest; no owner PII; no false availability |
| Booking detail | Booking first for ownership + historical snapshot; then Payment/Ticket and optional live Transport | CUSTOMER owner or authorized ADMIN; no fan-out before ownership; critical source failure explicit |
| Booking history | Booking paginated by owner; batch enrich Payment/Ticket when required | CUSTOMER owner; preserve historical snapshots; avoid N+1 |
| Admin dashboard | Booking, Transport, Payment, Ticket metrics by PRD-02 period definitions | ADMIN active; gross verified payment not net revenue; explicit unavailable source, timestamps |
| Operator manifest | Verify assignment in Transport; use Ticket manifest projection and Booking data only where necessary | OPERATOR assigned; passenger name, seat, ticket/check-in status only; fail closed on authorization failure |

Search primarily reads one bounded Transport domain after simplification; it is a facade use case, not proof of multi-source aggregation by itself. Booking detail and dashboard are genuine multi-service composition that satisfy Aggregation requirement. Avoid artificially splitting Transport simply to manufacture fan-out.

**Security and resilience:** validate JWT and authorization at entry and owner endpoints; parallelize independent reads only after ownership or assignment verification; service scopes read-only; never pass user-supplied arbitrary URL; bound fan-out and pagination; do not fetch payment secrets or QR for unauthorized role. Proposed MVP default: error when required source unavailable; optional enrichments may return explicit partial with source/error status only when PRD-05 allows it. `null`/unavailable not zero, unpaid, empty or not-issued. No global atomic read snapshot; include retrieval timestamp and distinguish historical snapshot from current operational facts. No business caching in MVP; if later introduced, public reads only with explicit staleness and no security/seat authority.

## 9. Distributed consistency and orchestration

Booking is saga-style coordinator with local durable state, not a distributed ACID transaction. Every remote side effect is outside local SQL transactions. Database row locks and unique constraints are authority; no in-memory lock for cross-request correctness. Steps return durable evidence that can be queried on timeout. No universal rollback of financial facts.

```mermaid
sequenceDiagram
    participant C as Customer
    participant G as Gateway
    participant B as Booking
    participant R as Transport
    participant P as Payment
    participant M as Midtrans
    participant T as Ticket
    C->>G: Create booking + key
    G->>B: Authorized booking request
    B->>B: Commit CREATING intent
    B->>R: Hold seats with reservation ID
    R->>R: Local atomic HELD + snapshot
    R-->>B: Hold evidence
    B->>B: Commit PENDING_PAYMENT
    B-->>G: Booking ID / deadline
    G-->>C: Booking data
    C->>G: Init checkout
    G->>P: Authorized checkout request
    P->>B: Verify eligibility and amount
    B-->>P: Trusted snapshot
    P->>P: Commit intent and fence guard
    P->>M: Create checkout
    M-->>P: Checkout token/URL
    P-->>G: Checkout data
    G-->>C: Checkout data
    C->>M: Sandbox payment
    M->>G: Notification
    G->>P: Dedicated webhook
    P->>M: Verify provider facts
    M-->>P: Status / amount / time evidence
    P->>P: Commit verified result + delivery work
    P-->>G: Durable acknowledgment
    G-->>M: Response
    P->>B: Deliver verified result (idempotent)
    B->>B: Commit event and confirmation work
    B-->>P: Durable acceptance
    B->>R: Finalize owned seats
    R->>R: Local atomic SOLD + evidence
    R-->>B: Finalization evidence
    B->>B: Commit CONFIRMED + issue work
    B->>T: Issue tickets
    T->>B: Read committed confirmation
    B-->>T: Snapshot evidence
    T->>T: Commit tickets and issue result
    T-->>B: Ticket IDs
    B->>B: Mark issuance ISSUED
```

All calls to a protected API also enforce identity/ownership; sequence abbreviates repeated auth and DB arrows for readability. Complete process-level diagrams including management, search, check-in, cancel and errors belong to PRD-07.

### 9.1 State authority and guards

| State / evidence | Owner | Key constraint |
|---|---|---|
| Schedule status, seat AVAILABLE/HELD/SOLD | Transport | Atomic ownership, per-schedule inventory |
| Booking CREATING/PENDING_PAYMENT/CLOSING/CONFIRMING/CONFIRMED/EXPIRED/CANCELLED/FAILED/PAYMENT_EXCEPTION | Booking | Conditional transition; PRD-02 state machine |
| Payment INITIATING/PENDING/UNKNOWN/SUCCESS/FAILED/EXPIRED/CANCELLED | Payment | Provider facts, fence, event monotonicity and corrections |
| Issuance NOT_REQUESTED/PENDING/ISSUED/RETRY_REQUIRED | Booking | Separate from booking lifecycle; proof from Ticket |
| Ticket ISSUED/USED | Ticket | Unique booking item, one atomic check-in |

Do not add enum values silently. State and operation evidence are separate: a timeout is not a terminal state; replay of old hold/release does not touch a new owner. Read PRD-02 for precise exception and historical recovery rules.

### 9.2 Payment fence and expiry

```mermaid
flowchart TD
    B[Booking enters CLOSING] --> F[Payment commits fence per booking]
    F --> I{Attempt or provider request uncertain?}
    I -->|Yes| Q[Reconcile provider / in-flight request]
    Q --> X{Verified outcome}
    I -->|No and safe| S[SAFE_TO_RELEASE]
    X -->|Terminal non-success and safe| S
    X -->|Unknown or still payable| P[PENDING_RECONCILIATION]
    P --> H[Keep HELD; retry / investigate]
    X -->|Verified success| Y[PAYMENT_SUCCESS]
    S --> R[Booking asks Transport release matching hold]
    R --> E[Terminal booking per reason]
    Y --> V{Eligible paid time, ownership, before departure?}
    V -->|Yes| T[CONFIRMING / finalize]
    V -->|No| Z[PAYMENT_EXCEPTION or reconcile uncertain evidence]
```

Payment fence and attempt creation serialized by booking ID on durable row. Fence exists even before attempt. If creation wins, persist intent and provider request claim before network; close treats claimed/in-flight as uncertain until resolved. No new create dispatch after fence; a previously claimed request that may have been sent must be reconciled, not ignored. SAFE_TO_RELEASE requires durable fence plus evidence no payable/in-flight/ambiguous checkout. Never derive safe state from timer alone or absence of local attempt without checking fence. Booking records close outcome then releases matching reservation; Transport does not auto-release. If success conflicts with expiry, compare verified paid_at with deadline and actual finalization evidence; do not take seats back after release. Late success may be a payment fact even when booking PAYMENT_EXCEPTION. Controlled exception release follows BR-CLS-05 only (no fulfillment/finalize in-flight and ownership matches). No automatic refund or SOLD release. No finalization started after departure; historical committed finalize may be recovered later.

## 10. Durable recovery design without message broker

Use work items and operation records in owning MySQL databases. This is a small polling worker module within Booking and Payment processes; no ninth business service or external queue. Transport/Ticket persist command result alongside domain mutation; optional local consistency scanner reports anomalies without unsafe autonomous cross-domain changes. A process restart must preserve pending work.

| Owner | Work types (logical) | Transactional creation |
|---|---|---|
| Booking | Recover CREATING, start close at expiry/cancel, finalize, issue tickets, reconcile uncertain result | Same transaction as relevant intent/state change where possible; startup scan repairs missing scheduling |
| Payment | Create/reconcile provider attempt, close reconciliation, deliver verified result, investigate mismatch | Same transaction as attempt/fence/verified fact |
| Transport | Hold/finalize/release operation evidence, orphan detection | Same transaction as seat mutation; notify/reconcile through Booking, never blind release |
| Ticket | Issue and check-in operation evidence | Same transaction as ticket mutation |

### 10.1 Work item logical contract (physical schema PRD-04)

`work_id`, `type`, `resource_id`, `operation_id`, `dedupe_key`, minimal payload/reference, `status`, `attempt_count`, `next_run_at`, `lease_owner`, `lease_token`, `lease_until`, `last_error_code`, created/updated timestamps, completion/investigation evidence. Proposed work lifecycle READY → RUNNING → DONE / RETRY / NEEDS_REVIEW. These are technical work states, not new booking/payment states. Unique dedupe key per effect; event receiver stores delivery ID/fingerprint atomically with local transition/work creation.

```mermaid
flowchart LR
    D[(Owner DB: domain + work)] --> W[Poll due work]
    W --> C[Atomic claim + lease token]
    C --> H[HTTP call outside transaction]
    H --> K{Outcome}
    K -->|Verified| S[Commit result / DONE]
    K -->|Retryable or ambiguous| R[Persist retry / query evidence]
    K -->|Exhausted / business exception| N[NEEDS_REVIEW + alert log]
    S --> D
    R --> D
    N --> D
```

Claim due rows using short transaction and row lock/conditional update; use SKIP LOCKED only if selected MySQL version supports it and verified in Phase 01. Lease token prevents stale worker from committing after lease takeover; lease expiry is not proof remote effect did not happen. Operation handlers must remain idempotent because delivery is at-least-once. Worker crash between remote success and local commit → query/replay same operation. Do not hold DB connection in network wait. Retry technical failure with exponential backoff + jitter and bounded automatic attempts; after limit persist NEEDS_REVIEW, keep domain ambiguity visible and allow audited recovery. A scheduler must not release seats solely because job ran late or attempts exhausted. Time-driven guards enforced on request paths independently of polling.

### 10.2 Proposed configurable operational defaults

| Parameter | Initial proposal | Notes |
|---|---|---|
| `RECOVERY_POLL_MS` | 2000 | Local demo; no tight busy loop |
| `RECOVERY_BATCH_SIZE` | 10 | Limit claim/fan-out |
| `RECOVERY_LEASE_SECONDS` | 60 | Exceed bounded handler budget or renew safely |
| `RECOVERY_MAX_AUTO_ATTEMPTS` | 8 | Mark NEEDS_REVIEW, do not delete or force terminal |
| `RECOVERY_BACKOFF_BASE_MS` | 1000 | Exponential + jitter |
| `RECOVERY_BACKOFF_MAX_MS` | 60000 | Cap interval; provider constraints may override |
| `INTERNAL_HTTP_TIMEOUT_MS` | 3000 | Per-call deadline; adjust by measured local tests |
| `PROVIDER_HTTP_TIMEOUT_MS` | 10000 | Ambiguous timeout requires reconciliation |
| `AGGREGATION_BUDGET_MS` | 5000 | Overall deadline, cancel/skip optional work |

These values are proposals, not benchmark results or approved configuration. Business deadline and provider expiry take precedence. Do not retry validation, unauthorized, definitive conflict or malformed request. Read retries bounded within budget; mutations only when idempotent and status checked where necessary. Long-running/in-flight provider requests must not become safe solely due to worker lease expiry. Recovery cadence must respect provider rate limits and sandbox contract (verify in Payment phase).

## 11. Public web service — Midtrans Sandbox

```mermaid
flowchart LR
    C[Customer] --> G[Gateway]
    G --> P[Payment Service]
    P --> B[Booking - eligibility]
    P --> D[(payment_db)]
    P -->|Server-side HTTPS API| M[Midtrans Sandbox]
    M -->|Checkout token / URL| P
    C -->|Sandbox checkout| M
    M -->|Webhook| G
    G -->|Dedicated webhook| P
    P -->|Verify status| M
    P -->|Durable verified result| B
```

Only Payment knows provider credentials. `MIDTRANS_ENV=sandbox`, merchant/server/client configuration as required; private server key in env/secret storage, never repo or client. Adapter exposes logical create checkout, query status, close/cancel/expire if supported, verify notification and normalize provider facts. Provider endpoint paths, signature calculation, status mapping, method eligibility, expiry granularity and trusted paid_at must be verified against official Midtrans documentation during PRD-05/06 and Phase 06 before implementation. Do not assume any specific method supports 15-minute hold or safe close. Block unsupported method or seek explicit rule revision. No production fallback. Webhook notification is not trusted solely because URL is correct; use provider-defined signature and trusted server-side verification. Check currency where provided, order, amount, status/fraud condition and payment timestamp; persist dedupe/correction history. A client callback may trigger status refresh but cannot set SUCCESS.

Sandbox demonstration: create valid booking; init checkout before deadline; use sandbox payment simulation; verify provider result; observe SOLD/CONFIRMED/tickets. Also test invalid webhook, duplicate event, expired attempt, provider timeout and late payment using deterministic test doubles where sandbox cannot reproduce cases. Distinguish mocked result from actual sandbox integration. No provider credentials or network calls executed in this document.

## 12. Security architecture summary

Detailed algorithm/configuration/permission matrix will be PRD-06. This section establishes boundaries required by academic task.

| Boundary | Threat | Required design |
|---|---|---|
| Client → Gateway | Unauthorized request, abuse, header spoof | TLS for external, JWT verification, limits, explicit route allowlist, strip spoof headers |
| Gateway → Domain | Bypass gateway, forged actor | Service credential plus verifiable end-user context as applicable; domain authorization |
| Service → Service | Lateral access, privilege escalation | Per-caller credential/scopes, operation/resource checks, private bind/network, TLS for nonlocal deployment |
| Auth → User | Password leak, brute force | Restricted verify endpoint, Argon2id in User, redaction, rate limiting |
| Domain → MySQL | SQL injection, privilege abuse | Parameterized queries, own DB account, no root/runtime DDL, transactions |
| Booking/Transport | Double booking, stale release | Lock/unique constraint, ownership, operation ID, safe evidence |
| Payment → Provider | Secret leak, forged result | Sandbox credentials, HTTPS, provider verification, dedupe and audit |
| Ticket/Validation | QR guessing, reuse, unauthorized manifest | Opaque identifier, assigned operator, conditional update, minimal projections |
| Aggregation | BOLA/IDOR, PII leak | Validate owner before fan-out, read-only scopes, no arbitrary URL, explicit partial |
| Worker/recovery | Replay, stale lease, lost work | Scoped internal auth, durable operation IDs, lease fencing, audit |

JWT access token must use explicit algorithm allowlist, issuer/audience/expiration validation; asymmetric signing proposed, no shared private key across all services. Service authentication proposal: independent per-caller credential with receiver-side allowlist/scopes and rotation, not a universal master key; exact scheme and propagation of actor subject finalized PRD-06. Internal service identity does not bypass business rules. Account activity and role/assignment checked close to sensitive mutations, including check-in. No secret in code, logs, sample configs or seed. For local development loopback HTTP may be documented; public provider webhook must use secure ingress when deployed. Do not claim compliance or production security based solely on these controls.

## 13. Code organization and shared packages

```text
travel-booking-microservices/
├── AGENTS.md
├── README.md
├── docs/{prd,implementation,progress}/
├── apps/
│   ├── api-gateway/
│   ├── auth-service/
│   ├── user-service/
│   ├── transport-service/
│   ├── booking-service/
│   ├── payment-service/
│   ├── ticket-service/
│   ├── ticket-validation-service/
│   └── aggregation-service/
├── packages/
├── tests/
└── postman/
```

Illustrative structure for a persistence service (create only needed modules):

```text
apps/booking-service/
├── package.json
├── .env.example
├── src/
│   ├── app.js                  # Express wiring, no listen for test import
│   ├── server.js               # process lifecycle and listen
│   ├── config/
│   ├── routes/                 # public-facing domain and internal router separation
│   ├── controllers/
│   ├── services/               # domain rules and orchestration
│   ├── repositories/           # parameterized MySQL only for booking_db
│   ├── validators/
│   ├── middlewares/
│   ├── clients/                # Transport, Payment, Ticket HTTP adapters
│   └── workers/                # local recovery, only where required
├── migrations/
├── seeds/
└── tests/
```

Stateless and Aggregation services omit repositories, migrations and DB config. Gateway omits business controllers/repositories/workers. Shared packages only for stable infrastructure utilities (logger, error format, HTTP client, token verify, correlation context), never shared business SQL, cross-domain repository or global mutable state. Each app declares dependencies, has separate startup script and lockfile strategy chosen Phase 00. Use one module system (ESM/CommonJS) chosen after repo audit. No generated placeholder services that claim feature success. Configuration validation on startup; fail fast for missing required secret/DB URL; avoid hardcoded host/port. Domain service does not import code from another app to bypass HTTP.

## 14. Reliability, observability and operations

- Each process exposes minimal liveness (process responds) and readiness (own required config and local DB available for persistence). Remote dependency failures visible separately, not recursive health cascades; no secret/connection string in response. Gateway can provide its own status without claiming all domain services healthy.
- Structured logs: timestamp UTC, service, request/correlation ID, operation ID, safe resource reference, outcome, duration, error code. Exclude passwords, JWT, provider keys, QR secret, payment credential and passenger PII. Audit records for critical business mutations belong to owner DB.
- Proposed counters: request/error latency, upstream timeout, unresolved work count/age, payment UNKNOWN, booking CLOSING/CONFIRMING, exception count, seat conflict, issuance retries and check-in conflicts. Local log/report suffices for MVP; no monitoring platform required.
- Graceful shutdown: stop accepting work, stop claiming new work, finish or safely abandon in-flight within deadline, close HTTP server/pool. Leases enable recovery; no unsafe success on shutdown.
- Data isolation: dev/test distinct databases and credentials, migrations by owner, deterministic fakes/seeds; never run reset/drop on unverified database. Backup and restore of 5 databases is not atomic globally; reconcile cross-service facts after partial restore. No claim of high availability from one host/server.
- Performance: use pool bounds, pagination, bulk projections, SQL indexes, request deadlines. A single MySQL server is a shared failure domain; horizontal stateless replicas possible conceptually but not required or tested. No fabricated throughput/SLA.

### 14.1 Failure matrix

| Failure | Expected behavior | Recovery owner |
|---|---|---|
| User unavailable on login/protected action | Fail closed; no token/unauthorized operation | Auth/domain |
| Transport unavailable at hold | Booking intent durable; no claim seats reserved | Booking |
| Hold commit, response lost | Query/replay same reservation | Booking + Transport |
| Payment provider create timeout | UNKNOWN; same order ID; reconcile | Payment |
| Payment notification invalid or mismatch | Reject/quarantine per contract; no confirmation | Payment |
| Verified payment delivery interrupted | SUCCESS durable; retry event | Payment |
| Expiry with uncertain provider | CLOSING; HELD unavailable | Booking + Payment |
| Finalize commit, response lost | Query operation evidence; no speculative release | Booking + Transport |
| Confirmed booking, Ticket unavailable | CONFIRMED + issuance pending/retry | Booking |
| Check-in response lost | Replay same operation; no second use | Ticket |
| Aggregation upstream unavailable | Required source error; optional explicit partial | Aggregation |
| MySQL outage | Persistence unavailable; no in-memory fallback | Each owner |
| Worker lease expires | Reclaim safely; remote effects remain idempotent | Booking/Payment |

## 15. Process coverage and academic traceability

| Proses | Service dan DB yang terlibat (selain gateway pada akses publik) | Diagram detail |
|---|---|---|
| Register/login | Auth → User → user_db | §5.1 / PRD-07 |
| Armada/rute/jadwal/assignment | Transport → transport_db; User identity bila diperlukan | §6.2 / PRD-07 |
| Search dan seat map | Aggregation/Transport → transport_db | §8 / PRD-07 |
| Create booking/hold | Booking → booking_db; Transport → transport_db | §9 / PRD-07 |
| Checkout | Payment → payment_db; Booking → booking_db; Midtrans | §9/11 / PRD-07 |
| Webhook dan finalisasi | Payment → Booking → Transport; DB masing-masing; provider verify | §9/11 / PRD-07 |
| Expiry/cancel/reconciliation | Booking ↔ Payment → Midtrans; Booking → Transport; DB masing-masing | §9.2 / PRD-07 |
| E-ticket | Booking → Ticket → ticket_db; Ticket reads Booking evidence | §6.5/9 / PRD-07 |
| Detail/history/dashboard | Aggregation → owner APIs and own DBs | §8 / PRD-07 |
| Validate/check-in/manifest | Validation/Ticket/Transport/User or Aggregation read; owner DBs | §5.2/8 / PRD-07 |

| Ketentuan tugas | Pemenuhan desain |
|---|---|
| a. Rencana sistem | PRD-00/01 dan §1 |
| b.i Stateless gambar + penjelasan + keamanan | §5 (Auth, Ticket Validation) |
| b.ii Persistence gambar + penjelasan + keamanan | §6 (5 service) |
| b.iii Aggregation gambar + penjelasan + keamanan | §8 |
| b.iv Gambar semua service per proses | Topologi §3, dependency §7, sequence §9, coverage §15; PRD-07 memperinci semua proses |
| b.v Satu public web service | §11 Midtrans Sandbox |

## 16. Verification and acceptance criteria

Test design only; none executed. Integration and concurrency tests require actual MySQL test schemas and separate service processes. Provider cases that cannot be reliably induced in sandbox use labeled test double, not fake evidence of integration.

| ID | Test scenario | Expected result |
|---|---|---|
| ARCH-T01 | Start 9 processes with isolated config | Independent startup/health; intended ports, no conflicts |
| ARCH-T02 | Inspect DB grants and attempted cross-schema query | Own DB permitted, other business DB denied |
| ARCH-T03 | Direct internal route from external client/gateway | Denied; no wildcard forwarding |
| ARCH-T04 | Spoof actor/header/service identity | Denied; no trust of user-supplied internal identity |
| ARCH-T05 | Auth restart after login | Valid JWT still verifiable within policy; no local session dependency |
| ARCH-T06 | User unavailable during login | Generic upstream failure; no JWT |
| ARCH-T07 | Two bookings same seat in parallel | Exactly one ownership succeeds |
| ARCH-T08 | Multi-seat request with one conflict | No partial reservation |
| ARCH-T09 | Lost hold response + retry | Same reservation and deadline |
| ARCH-T10 | Duplicate key with changed payload | Conflict; no new effect |
| ARCH-T11 | Payment init races close | Fence prevents unsafe release or new checkout |
| ARCH-T12 | Provider timeout after possible create | UNKNOWN; no new order ID |
| ARCH-T13 | Forged/replayed/out-of-order webhook | No false success/duplicate effects/regression |
| ARCH-T14 | Payment SUCCESS + delivery crash | Recovery delivers durable event, no duplicate booking effect |
| ARCH-T15 | Expiry with UNKNOWN provider | HELD remains unavailable, CLOSING visible |
| ARCH-T16 | Late payment after release and reallocation | Exception; no ownership theft or ticket |
| ARCH-T17 | Finalize response lost after commit | Operation evidence reconciles; no speculative release |
| ARCH-T18 | Confirmed booking then issuance worker restart | One ticket per item; booking stays confirmed |
| ARCH-T19 | Concurrent check-in same ticket | One USED mutation; replay returns original result |
| ARCH-T20 | Operator assignment revoked / wrong schedule | New check-in denied |
| ARCH-T21 | Unauthorized booking detail | No fan-out exposing another customer's data |
| ARCH-T22 | Aggregation source fails | Error or allowed explicit partial; no false 0/unpaid |
| ARCH-T23 | Worker lease takeover after remote commit | No stale local commit/duplicate side effect |
| ARCH-T24 | Sandbox payment happy path | Verified provider facts → SOLD → CONFIRMED → ticket; actual evidence |
| ARCH-T25 | Unsupported provider expiry method | Checkout blocked; no unilateral TTL extension |
| ARCH-T26 | DB or process restart | No lost durable work or in-memory authority |

Preserve PRD-01 and PRD-02 acceptance scenarios, especially BR-TEST-01–32. This list supplements them. Phase 09 must record test command, environment, result, failing cases and limitations; never mark tests PASS without execution.

## 17. Handoff and unresolved design decisions

| Next document | Required output |
|---|---|
| PRD-04 Database Architecture | 5 DB schemas, ERD per owner, local constraints, cross-reference ID format, operation records, worker lease/fence, idempotency, transaction and lock order, indexes, migration/grants and seed plan |
| PRD-05 API Contract | Public/internal methods and paths, caller permissions, evidence schemas, error/status format, provider adapter contract, durable ack and operation lookup |
| PRD-06 Security Architecture | JWT TTL/key/revocation/refresh decision, Argon2id parameters, service credentials, actor propagation and freshness, webhook verification, role/ownership matrix, PII/QR handling |
| PRD-07 Business Process Flow | Complete sequence diagrams per process including owner DB and security boundary, alternate/error paths |
| PRD-08 Development Roadmap | Dependencies and phases, integration checkpoints, acceptance traceability and demo plan |

Open decisions: operational defaults in §10.2, exact API prefix/path, service credential scheme/key rotation, JWT lifetime/refresh, MySQL/Node/Express versions, DB physical schema and ID format, QR secret representation, dedupe retention, scheduler claim/lease recovery specifics, Midtrans expiry and trusted timestamp capability, sandbox webhook exposure. Business decisions in PRD-02 remain PROPOSED unless explicitly approved. No new dependency added at this stage.

**Checkpoint:** PRD-03 READY_FOR_REVIEW. Next: `04-database-architecture.md`. No source code, database mutation, prior PRD revision or provider call authorized by this document.
