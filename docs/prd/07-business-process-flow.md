# PRD 07 — Business Process Flow
## Travel & Bus Booking Microservices

| Metadata | Value |
|---|---|
| Status | DRAFT — proposed for review; not authorization to implement |
| Scope | Backend-only, single operator, E-commerce, Express.js + MySQL |
| Dependencies | AGENTS.md, README.md, PRD-00–06 |
| Next | PRD-08 Development Roadmap |

## 1. Objective, source of truth and notation

Dokumen ini menerjemahkan kebutuhan produk, aturan bisnis, arsitektur, skema fisik, kontrak API dan keamanan menjadi urutan eksekusi yang dapat digunakan AI Agent untuk menulis handler, service, repository, REST client, worker dan integration test. Dokumen juga memenuhi butir iv tugas: gambar seluruh service yang terlibat dalam setiap proses. Diagram bukan skema database baru atau kontrak API baru.

- PRD-02 mengatur guard dan state; PRD-03 mengatur authority; PRD-04 mengatur transaksi lokal dan tabel; PRD-05 mengatur exact route, DTO, HTTP code dan caller; PRD-06 mengatur identitas, assertion, RBAC dan secret. Bila diagram berbeda, laporkan dan hentikan bagian yang konflik; jangan membuat endpoint baru secara sepihak.
- Semua `PUB-xx` melalui Gateway dengan prefix `/api/v1`; semua `INT-xx` langsung ke service owner dengan prefix `/internal/v1`. ID API merujuk PRD-05, bukan path literal. Internal caller menggunakan signed service assertion, ditambah delegated actor assertion jika operasi atas nama pengguna; durable worker memakai service-only scope. Gateway tidak memanggil INT-03 secara default.
- Setiap akses protected memerlukan JWT valid, role sesuai, ownership/assignment dan pemeriksaan identity terkini sesuai PRD-06. Diagram mencantumkan identitas yang penting; pemeriksaan berulang pada service penerima tetap wajib meski tidak digambar sebagai setiap langkah middleware.
- Setiap DB hanya diakses owner-nya. Kotak transaksi lokal berarti begin/lock/validate/write/commit atau rollback; tidak ada HTTP di dalam transaksi. Panah HTTP setelah commit kecuali read/validation sebelum transaksi. Panah balasan menunjukkan hasil, bukan jaminan bahwa peer menerima response.
- `alt`, `else`, `opt`, `par` menunjukkan cabang, kondisi opsional dan fan-out paralel. Timeout operasi mutasi berarti hasil belum pasti, bukan gagal definitif. `202` hanya untuk intent yang durable; `503/504` untuk dependency failure tanpa klaim hasil final. Gunakan ID operasi stabil dan receipt yang sesuai.
- Parameter 4 kursi, hold 900 detik, cutoff 900 detik, check-in 3600 detik, UTC dan WIB mengikuti usulan PRD-02. Tidak mengubah kebijakan yang masih berstatus PROPOSED. Semua contoh nominal, waktu dan armada di bawah adalah simulasi.

## 2. Service map and process catalogue

| Alias | Service | Port | Database | Authority |
|---|---|---:|---|---|
| G | API Gateway | 3000 | — | Public routing, JWT verification, limits |
| A | Auth | 3001 | — | Issue JWT only after User verifies |
| U | User | 3002 | user_db | Account, role, password, identity |
| R | Transport | 3003 | transport_db | Fleet, route, schedule, seat, assignment |
| B | Booking | 3004 | booking_db | Booking lifecycle, orchestration |
| P | Payment | 3005 | payment_db | Provider facts, close fence, cases |
| T | Ticket | 3006 | ticket_db | Issuance, QR, atomic check-in |
| V | Ticket Validation | 3007 | — | Scan coordination, no persistent state |
| AG | Aggregation | 3008 | — | Read-only composition |
| M | Midtrans Sandbox | external HTTPS | external | Provider checkout and transaction facts |

### 2.1 End-to-end overview

```mermaid
flowchart TD
    AD[Admin] --> G[Gateway]
    C[Customer or Guest] --> G
    O[Operator] --> G
    G --> A[Auth]
    G --> U[User]
    G --> R[Transport]
    G --> B[Booking]
    G --> P[Payment]
    G --> T[Ticket]
    G --> V[Validation]
    G --> AG[Aggregation]
    A --> U
    R --> U
    B --> U
    P --> U
    T --> U
    V --> U
    AG --> U
    B --> R
    B <--> P
    B <--> T
    T --> R
    V --> R
    V --> T
    AG --> R
    AG --> B
    AG --> P
    AG --> T
    P <--> M[Midtrans Sandbox]
    M -->|Webhook| G
    U --> UD[(user_db)]
    R --> RD[(transport_db)]
    B --> BD[(booking_db)]
    P --> PD[(payment_db)]
    T --> TD[(ticket_db)]
```

Panah internal hanya menunjukkan dependency yang diizinkan secara konseptual; bukan izin wildcard. Exact operation allowlist ada di PRD-05/06. Midtrans hanya terhubung ke Payment untuk outgoing API; inbound notification masuk gateway public route yang eksplisit.

### 2.2 Process index

| ID | Proses | Aktor | Public/internal API (ringkas) |
|---|---|---|---|
| BP-01 | Registrasi pelanggan | Guest | PUB-01; INT-01 |
| BP-02 | Login dan profil pengguna | Guest / authenticated user | PUB-02–04; INT-02 |
| BP-03 | Provisioning operator dan penugasan | Admin | PUB-05–07, PUB-23–25; INT-03 |
| BP-04 | Pengelolaan master armada, layout dan rute | Admin | PUB-08–16; INT-03 |
| BP-05 | Pembuatan, publikasi dan lifecycle jadwal | Admin / Transport worker | PUB-17–22; INT-03 |
| BP-06 | Pembatalan jadwal oleh admin | Admin | PUB-22; INT-03 |
| BP-07 | Pencarian perjalanan dan pemilihan kursi | Guest / authenticated user | PUB-26–28; INT-04–06 |
| BP-08 | Pembuatan booking dan reservasi kursi | Customer | PUB-29/30; INT-03, INT-07–09 |
| BP-09 | Inisiasi pembayaran dan checkout | Customer | PUB-32/33; INT-03, INT-15 |
| BP-10 | Webhook dan pengiriman fakta pembayaran | Midtrans / Payment worker | PUB-38; INT-16 |
| BP-11 | Konfirmasi booking dan finalisasi kursi | Booking worker | INT-23 (if needed), INT-10, INT-08, INT-33 |
| BP-12 | Penerbitan e-ticket dan pengambilan tiket | Booking worker / Customer | INT-26/27, INT-17/18; PUB-39/40; INT-03 |
| BP-13 | Expiry dan pembatalan booking sebelum bayar | Customer / Booking worker | PUB-31; INT-03, INT-21/22, INT-11, INT-08 |
| BP-14 | Rekonsiliasi pembayaran terlambat dan pengecualian | Booking / Payment worker; Admin read-only | INT-16, INT-23, INT-33, INT-08/09/11; PUB-36/37 |
| BP-15 | Riwayat dan detail booking | Customer / Admin | PUB-43–45; INT-03, INT-18/19, INT-24, INT-30, INT-05 |
| BP-16 | Validasi QR dan check-in penumpang | Operator assigned | PUB-41/42; INT-03, INT-13, INT-28/29 |
| BP-17 | Manifest penumpang | Operator assigned | PUB-47; INT-03, INT-12, INT-31 |
| BP-18 | Dashboard admin | Admin | PUB-46; INT-03, INT-14, INT-20, INT-25, INT-32 |
| BP-19 | Recovery setelah timeout dan restart | Booking / Payment worker | INT-07/08/09/10/11, INT-16, INT-21/22/23, INT-26/27/33 |
| BP-20 | Monitoring pembayaran dan kasus admin | Admin | PUB-34–37; INT-03 |

## 3. Administrative and customer processes — sequence diagrams

Setiap BP memiliki precondition, diagram yang dapat dirender Mermaid, aturan transaksi/keamanan, postcondition dan test anchors. Langkah SQL dirinci di PRD-04; kontrak payload dan status lengkap di PRD-05. Semua pengecekan User di diagram dilaksanakan melalui INT-03 atau local User authority, bukan akses SQL lintas service.

### BP-01 — Registrasi pelanggan

**Trigger / actor:** Guest.  
**Contract:** PUB-01; INT-01.  
**Participants:** Gateway, Auth, User, user_db.  
**Precondition:** Email, password, nama dan kontak sesuai Register; Idempotency-Key UUID.

```mermaid
sequenceDiagram
    actor C as Guest
    participant G as Gateway
    participant A as Auth
    participant U as User
    participant D as user_db
    C->>G: PUB-01 Register + key
    G->>A: Validated body, rate limited
    A->>U: INT-01 service assertion + same key
    U->>U: Normalize email, Argon2id hash
    U->>D: TX account + account operation + audit
    alt New account or valid replay
        D-->>U: Durable CUSTOMER identity
        U-->>A: Safe User DTO
        A-->>G: 201 or 200 replay
        G-->>C: Account created
    else Duplicate or conflicting request
        D-->>U: Conflict, no extra account
        U-->>A: 409
        A-->>G: 409
        G-->>C: Safe error
    end
```

**Rules and failure branches**

- Role/status berasal dari server: ACTIVE CUSTOMER. Tolak role injection dan field tak dikenal.
- Hash dan verifikasi password hanya pada User. Jangan memasukkan password atau hash ke fingerprint/log. Replay cek kesamaan field dan password terhadap hash tersimpan.
- Jika response hilang, ulang dengan key sama; tidak boleh menerbitkan token hanya karena register berhasil.

**Postcondition:** Satu akun durable atau penolakan definitif; tidak ada Auth DB.

**Test anchors:** Register normal; replay; email duplikat; password berbeda dengan key sama; injeksi ADMIN.

### BP-02 — Login dan profil pengguna

**Trigger / actor:** Guest / authenticated user.  
**Contract:** PUB-02–04; INT-02.  
**Participants:** Gateway, Auth, User, user_db.  
**Precondition:** Login dengan kredensial sah; profil memerlukan access JWT.

```mermaid
sequenceDiagram
    actor C as Client
    participant G as Gateway
    participant A as Auth
    participant U as User
    participant D as user_db
    C->>G: PUB-02 email + password
    G->>A: Rate limited login
    A->>U: INT-02 verify credentials
    U->>D: Lookup normalized email
    U->>U: Verify Argon2id and ACTIVE
    alt Valid
        U-->>A: Safe identity, no hash
        A->>A: Sign RS256 access JWT
        A-->>G: TokenResponse
        G-->>C: 200 token
        C->>G: PUB-03 or PUB-04 + JWT
        G->>U: Forward after verification
        U->>D: Read current user or TX profile update
        U-->>G: Safe User DTO
        G-->>C: 200
    else Wrong credentials or disabled
        U-->>A: Generic 401
        A-->>G: 401
        G-->>C: INVALID_CREDENTIALS
    end
```

**Rules and failure branches**

- User melakukan dummy hash verify untuk unknown email, sesuai PRD-06; outage DB bukan password salah.
- JWT RS256, TTL 8 jam (DEC-040), tanpa refresh token MVP; login ulang setelah expired.
- Profil tidak boleh mengubah role, status atau credential melalui profile patch.

**Postcondition:** Token valid atau tidak diterbitkan; perubahan profil hanya milik pemegang akun.

**Test anchors:** Valid login; disabled; invalid password; expired JWT; profile role injection; DB offline.

### BP-03 — Provisioning operator dan penugasan

**Trigger / actor:** Admin.  
**Contract:** PUB-05–07, PUB-23–25; INT-03.  
**Participants:** Gateway, User, Transport, user_db, transport_db.  
**Precondition:** Admin aktif; jadwal target ada; akun operator diprovision oleh admin.

```mermaid
sequenceDiagram
    actor AD as Admin
    participant G as Gateway
    participant U as User
    participant UD as user_db
    participant R as Transport
    participant RD as transport_db
    AD->>G: PUB-05 create operator + key
    G->>U: Admin JWT
    U->>UD: TX verify actor, account, audit
    U-->>G: 201 OPERATOR or replay
    G-->>AD: Safe user
    AD->>G: PUB-24 assign operator to schedule
    G->>R: Admin JWT
    R->>U: INT-03 active ADMIN and target OPERATOR
    U->>UD: Read current identities
    U-->>R: Minimal identity
    R->>RD: TX validate schedule, upsert assignment, audit
    R-->>G: Assignment result
    G-->>AD: 200
    opt Revoke assignment or disable operator
        AD->>G: PUB-25 or PUB-07
        alt Revoke assignment
            G->>R: PUB-25 revoke
            R->>U: INT-03 active ADMIN
            R->>RD: TX revoke assignment and audit
            R-->>G: Assignment inactive
        else Disable or enable operator
            G->>U: PUB-07 status command
            U->>UD: TX verify admin, change status and audit
            U-->>G: Updated safe User DTO
        end
        G-->>AD: Result from relevant owner
    end
```

**Rules and failure branches**

- PUB-05 hanya role OPERATOR; admin awal CLI/seed. PUB-06 dan PUB-23 adalah read-only list masing-masing owner.
- Cabang revoke dan disable adalah alternatif independen, bukan dua operasi dalam satu request; deaktivasi tidak menghapus histori check-in.
- Penugasan diperiksa ulang pada setiap tindakan operator. Tidak memberi admin hak check-in otomatis.

**Postcondition:** Operator terdaftar dan assignment aktif, atau ditolak; audit berada di owner.

**Test anchors:** Customer create operator ditolak; assign non-operator/disabled ditolak; revoke memblokir scan berikutnya.

### BP-04 — Pengelolaan master armada, layout dan rute

**Trigger / actor:** Admin.  
**Contract:** PUB-08–16; INT-03.  
**Participants:** Gateway, Transport, User, user_db, transport_db.  
**Precondition:** Admin aktif; master data dan layout mengikuti BR-TRN.

```mermaid
sequenceDiagram
    actor AD as Admin
    participant G as Gateway
    participant R as Transport
    participant U as User
    participant UD as user_db
    participant RD as transport_db
    AD->>G: PUB-08 or PUB-11/12/13/16
    G->>R: Admin JWT + validated DTO
    R->>U: INT-03 current actor
    U->>UD: Read ACTIVE ADMIN
    U-->>R: Identity evidence
    R->>RD: TX validate unique code and layout or route
    alt Valid
        RD-->>R: Master change and audit committed
        R-->>G: 200 or 201
        G-->>AD: Master DTO
    else Invalid or conflict
        RD-->>R: Rollback
        R-->>G: 409 or 422
        G-->>AD: Safe error
    end
```

**Rules and failure branches**

- Rute berarah; titik naik/turun ditentukan admin, bukan permintaan customer. Armada punya label unik dan kapasitas sesuai layout.
- Master nonaktif tidak dipakai membuat/publish jadwal baru; histori snapshot tidak berubah. Tidak ada hard delete master bersejarah.
- PUB-09/10/14/15 membaca data owner dengan admin authorization; tidak perlu memanggil Booking/Payment.

**Postcondition:** Master data siap menjadi referensi jadwal; tidak ada perubahan terhadap jadwal terpublikasi.

**Test anchors:** Duplicate fleet code; label kursi duplikat; asal sama dengan tujuan; nonaktifkan master; histori tetap.

### BP-05 — Pembuatan, publikasi dan lifecycle jadwal

**Trigger / actor:** Admin / Transport worker.  
**Contract:** PUB-17–22; INT-03.  
**Participants:** Gateway, Transport, User, user_db, transport_db.  
**Precondition:** Armada/rute aktif; waktu valid; tarif IDR positif; layout lengkap.

```mermaid
sequenceDiagram
    actor AD as Admin
    participant G as Gateway
    participant R as Transport
    participant U as User
    participant UD as user_db
    participant RD as transport_db
    AD->>G: PUB-17 create schedule
    G->>R: Admin JWT + schedule DTO
    R->>U: INT-03 ACTIVE ADMIN
    U->>UD: Read identity
    U-->>R: Allowed
    R->>RD: TX lock fleet, validate overlap, create DRAFT and snapshot
    R-->>G: 201 DRAFT or conflict
    G-->>AD: Result
    opt Publish draft
        AD->>G: PUB-21 publish
        G->>R: Admin JWT
        R->>U: INT-03 recheck actor
        U-->>R: Current identity
        R->>RD: TX lock, validate master and inventory, publish
        R-->>G: 200 PUBLISHED or 409
        G-->>AD: Result
    end
    opt Time progression
        R->>RD: Conditional DEPARTED then COMPLETED by server time
    end
```

**Rules and failure branches**

- PUB-18/19 list/detail admin; PUB-20 patch hanya DRAFT untuk data kritis. Buat/publish memakai lock armada dan jadwal menurut PRD-04 agar tidak terjadi bentrok.
- Inventaris kursi lengkap sebelum PUBLISHED; snapshot immutable sesudah publikasi. Publikasi gagal jika cutoff tercapai.
- PUB-22 cancel dibahas BP-06; eligibility selalu hitung waktu aktual walau worker lifecycle tertunda.

**Postcondition:** Jadwal DRAFT/PUBLISHED yang valid atau penolakan; status waktu dapat diperbarui worker.

**Test anchors:** Concurrent overlapping schedule; publish incomplete layout; edit published fare; booking setelah cutoff.

### BP-06 — Pembatalan jadwal oleh admin

**Trigger / actor:** Admin.  
**Contract:** PUB-22; INT-03.  
**Participants:** Gateway, Transport, User, user_db, transport_db.  
**Precondition:** Jadwal DRAFT atau PUBLISHED sebelum berangkat; tidak ada kewajiban aktif.

```mermaid
sequenceDiagram
    actor AD as Admin
    participant G as Gateway
    participant R as Transport
    participant U as User
    participant UD as user_db
    participant RD as transport_db
    AD->>G: PUB-22 cancel schedule
    G->>R: Admin JWT
    R->>U: INT-03 current actor
    U->>UD: Read identity
    U-->>R: Allowed
    R->>RD: TX lock schedule shared with HOLD
    alt Guards definitively satisfied
        R->>RD: Set CANCELLED and audit, commit
        R-->>G: 200
    else Held, sold, unresolved obligation or uncertain
        R->>RD: Rollback
        R-->>G: Conflict or explicit unavailable
    end
    G-->>AD: Actual result
```

**Rules and failure branches**

- Pembatalan dan hold diserialisasi oleh lock jadwal yang sama; hold setelah CANCELLED ditolak.
- Jika ada ketidakpastian kewajiban payment/booking, fail closed. PRD-05 tidak memberi Transport internal read ke Booking; jangan menciptakan endpoint atau akses booking_db. Bila bukti lokal tidak memadai untuk guard PRD-02, tandai blocker desain, tidak membatalkan.
- Tidak ada pembatalan perjalanan berbayar, refund atau reschedule pada MVP.

**Postcondition:** CANCELLED hanya bila guard dipenuhi secara durable; booking aktif tidak dirusak.

**Test anchors:** Cancel draft; cancel race hold; reject sold seat; ambiguous obligation blocks cancel.

### BP-07 — Pencarian perjalanan dan pemilihan kursi

**Trigger / actor:** Guest / authenticated user.  
**Contract:** PUB-26–28; INT-04–06.  
**Participants:** Gateway, Aggregation, Transport, transport_db.  
**Precondition:** Asal, tujuan dan tanggal WIB; jadwal sudah ditetapkan admin.

```mermaid
sequenceDiagram
    actor C as Client
    participant G as Gateway
    participant AG as Aggregation
    participant R as Transport
    participant RD as transport_db
    C->>G: PUB-26 search by city and date
    G->>AG: Validated public query
    AG->>R: INT-04 scoped service read
    R->>RD: Query published eligible schedules and seats
    RD-->>R: Trip projection
    R-->>AG: Page and source timestamp
    AG-->>G: Trips
    G-->>C: 200 or explicit upstream error
    C->>G: PUB-27 detail or PUB-28 seats
    G->>AG: Read request
    AG->>R: INT-05 or INT-06
    R->>RD: Current eligible trip or seat inventory
    R-->>AG: Safe projection
    AG-->>G: Trip or seat map
    G-->>C: Result
```

**Rules and failure branches**

- Transport sudah memiliki rute, jadwal, armada dan kursi; Aggregation tidak perlu fan-out ke domain tak terkait untuk search.
- AVAILABLE bersifat indikatif, bukan reservation. HELD expired tetap unavailable hingga release sah. Jangan tampilkan pemilik hold atau data penumpang.
- Upstream gagal bukan hasil kosong; jadwal sold-out dapat tampil dengan bookable false.

**Postcondition:** Pelanggan mendapatkan pilihan perjalanan yang valid untuk mencoba booking.

**Test anchors:** Guest search; WIB boundary; draft hidden; sold-out; upstream timeout; seat map privacy.

### BP-08 — Pembuatan booking dan reservasi kursi

**Trigger / actor:** Customer.  
**Contract:** PUB-29/30; INT-03, INT-07–09.  
**Participants:** Gateway, Booking, User, Transport, user_db, booking_db, transport_db.  
**Precondition:** CUSTOMER aktif; satu schedule, 1–4 kursi unik, nama per kursi, contact, UUID key.

```mermaid
sequenceDiagram
    actor C as Customer
    participant G as Gateway
    participant B as Booking
    participant U as User
    participant UD as user_db
    participant BD as booking_db
    participant R as Transport
    participant RD as transport_db
    C->>G: PUB-29 booking + Idempotency-Key
    G->>B: JWT and validated body
    B->>U: INT-03 active identity
    U->>UD: Read role and status
    U-->>B: Allowed
    B->>BD: TX CREATING, items, operation IDs, recovery intent
    B->>R: INT-07 hold, stable IDs, no passenger data
    R->>RD: TX lock schedule and ordered seats, check price and eligibility
    alt All seats available
        R->>RD: Commit HELD, snapshot and APPLIED receipt
        R-->>B: Receipt with amount and expiry
        B->>BD: TX evidence + PENDING_PAYMENT
        B-->>G: 201 BookingStatus
    else Definitive rejection
        R->>RD: Record REJECTED receipt without partial hold
        R-->>B: Receipt reason
        B->>BD: TX FAILED and outcome
        B-->>G: 409 or 422
    else Ambiguous response
        B-->>G: 202 durable CREATING
        Note over B,R: Recovery queries INT-08 or retries same INT-07
    end
    G-->>C: Result and status location
```

**Rules and failure branches**

- Transport menghitung harga dan deadline, bukan customer. Harga 350000 x 2 = 700000 IDR. Jika expected price berbeda, tolak tanpa hold.
- All-or-nothing: lock urut konsisten, tidak ada HTTP dalam SQL transaction. Intent Booking durable sebelum REST.
- Replay key/payload sama: hasil booking yang sama; payload berubah 409. PUB-30 membaca state terkini dengan ownership, bukan memulai hold baru.

**Postcondition:** PENDING_PAYMENT hanya setelah bukti hold commit; FAILED hanya untuk hasil definitif; CREATING dipulihkan.

**Test anchors:** Concurrent seat race; multi-seat partial conflict; duplicate key; lost hold response; price changed.

### BP-09 — Inisiasi pembayaran dan checkout

**Trigger / actor:** Customer.  
**Contract:** PUB-32/33; INT-03, INT-15.  
**Participants:** Gateway, Payment, User, Booking, Midtrans, user_db, booking_db, payment_db.  
**Precondition:** Booking milik CUSTOMER aktif, PENDING_PAYMENT, hold sah, belum melewati deadline.

```mermaid
sequenceDiagram
    actor C as Customer
    participant G as Gateway
    participant P as Payment
    participant U as User
    participant UD as user_db
    participant B as Booking
    participant BD as booking_db
    participant PD as payment_db
    participant M as Midtrans
    C->>G: PUB-32 start payment
    G->>P: JWT + booking ID
    P->>U: INT-03 current actor
    U->>UD: Read identity
    U-->>P: Allowed
    P->>B: INT-15 eligibility with actor assertion
    B->>BD: Read committed booking and hold evidence
    B-->>P: Eligibility, amount and expiry
    P->>PD: TX lock fence and attempt, persist stable order + dispatch intent
    alt Eligible and fence open
        P->>M: Create Snap checkout outside SQL TX
        alt Verified response and still eligible
            M-->>P: Checkout response
            P->>PD: TX encrypted checkout and state
            P-->>G: 201 or 200 replay
        else Timeout or uncertain
            P->>PD: Persist recovery state
            P-->>G: 202 INITIATING or UNKNOWN
        end
    else Closed or ineligible
        P-->>G: Conflict, no new dispatch
    end
    G-->>C: Checkout or explicit status
    opt Checkout obtained
        C->>M: Pay on hosted checkout
    end
```

**Rules and failure branches**

- Satu payment attempt per booking; stable provider order_id. Jangan mengirim ulang secara buta jika provider mungkin menerima request.
- Fence CLOSED mencegah dispatch baru; in-flight wajib direkonsiliasi. Checkout tidak dikembalikan jika deadline/fence/eligibility tidak sesuai.
- PUB-33 membaca verified local state; tidak query provider pada setiap poll. Client redirect bukan bukti sukses. Method expiry dan safe close harus dibuktikan di sandbox.

**Postcondition:** Checkout durable atau status belum pasti/penolakan; belum ada tiket.

**Test anchors:** Duplicate init; expired booking; provider timeout; close wins race; secret not in log.

### BP-10 — Webhook dan pengiriman fakta pembayaran

**Trigger / actor:** Midtrans / Payment worker.  
**Contract:** PUB-38; INT-16.  
**Participants:** Gateway, Payment, Midtrans, Booking, payment_db, booking_db.  
**Precondition:** Webhook provider atau status reconciliation; order_id dikenal atau ditangani sesuai PRD-05.

```mermaid
sequenceDiagram
    participant M as Midtrans
    participant G as Gateway
    participant P as Payment
    participant PD as payment_db
    participant B as Booking
    participant BD as booking_db
    M->>G: PUB-38 provider JSON
    G->>P: Allowlisted webhook, no customer JWT
    P->>P: Verify signature with Signature Secret Key
    alt Invalid signature or body
        P-->>G: 400 or 401
        G-->>M: Reject
    else Signature valid
        P->>M: HTTPS GET status with Server Key
        M-->>P: Trusted provider evidence or failure
        alt Transient verification or storage failure
            P-->>G: 503 retry
            G-->>M: Retryable failure
        else Verified fact or permitted sanitized review observation
            P->>PD: TX observation, fact when applicable and durable work
            P-->>G: 200 after commit or durable dedupe
            G-->>M: ACK
            opt Verified fact available
                P->>B: INT-16 stable event ID and version
                B->>BD: TX inbox dedupe, verify references, transition and work
                B-->>P: Durable InboxReceipt
                P->>PD: Mark delivery acknowledged
            end
        end
    end
```

**Rules and failure branches**

- Signature menggunakan exact provider strings, constant-time compare; query status server-side dan cocokkan nominal/order/fraud/currency. Jangan menafsirkan transaction_time atau webhook arrival sebagai paid_at tanpa bukti.
- SUCCESS tidak mundur akibat event lama; versi fakta, fingerprint, dedupe dan kasus mismatch mengikuti PRD-05/04. Invalid event tidak mengonfirmasi booking.
- Jika verifikasi atau storage gagal sementara, return 503 sesuai PRD-05; worker tetap dapat merekonsiliasi secara independen. Mismatch/unmatched yang sah hanya boleh ACK setelah sanitized review observation dan recovery durable. ACK bukan tanda fulfillment.

**Postcondition:** Verified fact tersimpan dan dikirim idempotent, atau pekerjaan verifikasi masih tertunda.

**Test anchors:** Forged webhook; duplicate event; stale pending after success; amount mismatch; provider unavailable; inbox response lost.

### BP-11 — Konfirmasi booking dan finalisasi kursi

**Trigger / actor:** Booking worker.  
**Contract:** INT-23 (if needed), INT-10, INT-08, INT-33.  
**Participants:** Booking, Payment, Transport, booking_db, payment_db, transport_db.  
**Precondition:** Verified SUCCESS, fakta pembayaran dan hold cocok; waktu bayar tepercaya.

```mermaid
sequenceDiagram
    participant B as Booking worker
    participant BD as booking_db
    participant P as Payment
    participant PD as payment_db
    participant R as Transport
    participant RD as transport_db
    B->>BD: Claim committed payment work
    opt Need current fact
        B->>P: INT-23 read fact
        P->>PD: Read trusted observation
        P-->>B: PaymentFact
    end
    B->>BD: TX validate and transition CONFIRMING, store finalize intent
    alt Timely payment and eligible hold
        B->>R: INT-10 finalize same reservation
        R->>RD: TX lock and verify ownership, amount, time, all seats
        alt All SOLD committed
            R-->>B: APPLIED receipt with finalized_at
            B->>BD: TX CONFIRMED + issuance work
        else Unknown outcome
            B->>R: INT-08 lookup same operation
            Note over B,R: Remain CONFIRMING until proof
        else Definitive failure
            R-->>B: REJECTED receipt
            B->>BD: TX PAYMENT_EXCEPTION and case work
            B->>P: INT-33 case with stable evidence
            P->>PD: Durable payment case
        end
    else Late or definitive ineligible fact
        B->>BD: TX exception or pending reconciliation
        B->>P: INT-33 when definitive case established
        P->>PD: Persist case
    end
```

**Rules and failure branches**

- Finalisasi harus berdasarkan paid_at <= expires_at dan sebelum departure. Bila waktu bayar belum tepercaya, rekonsiliasi dahulu; jangan issue.
- Jika finalisasi telah commit sebelum departure namun response hilang, receipt historis boleh menyelesaikan CONFIRMED setelah departure; tidak memulai finalize baru setelah departure.
- Jangan release saat finalize masih ambigu. Tidak mengambil kursi yang sudah dimiliki booking lain. INT-33 hanya membuat/mengikat kasus sesuai kontrak; bukan mutasi fakta provider.

**Postcondition:** CONFIRMED dengan bukti SOLD lengkap; atau CONFIRMING/PAYMENT_EXCEPTION sesuai bukti.

**Test anchors:** Timely payment; late payment; ownership lost; finalization timeout; recovery after departure.

### BP-12 — Penerbitan e-ticket dan pengambilan tiket

**Trigger / actor:** Booking worker / Customer.  
**Contract:** INT-26/27, INT-17/18; PUB-39/40; INT-03.  
**Participants:** Booking, Ticket, User, Gateway, booking_db, ticket_db, user_db.  
**Precondition:** Booking CONFIRMED dan bukti finalisasi lengkap; issuance work durable.

```mermaid
sequenceDiagram
    participant B as Booking
    participant BD as booking_db
    participant T as Ticket
    participant TD as ticket_db
    participant G as Gateway
    participant U as User
    participant UD as user_db
    actor C as Customer
    B->>BD: Claim issuance operation
    B->>T: INT-26 issue stable operation ID
    T->>B: INT-17 issuance eligibility
    B->>BD: Read committed confirmation and exact items
    B-->>T: Evidence and snapshot
    T->>TD: TX unique batch, tickets and receipt
    T-->>B: IssueReceipt without QR
    B->>BD: TX issuance_status ISSUED after matching batch
    opt Lost issuance response
        B->>T: INT-27 lookup or replay same INT-26
        T-->>B: Durable receipt
    end
    C->>G: PUB-39 or PUB-40 + JWT
    G->>T: Customer request
    T->>U: INT-03 current identity
    U->>UD: Read actor
    U-->>T: Allowed
    T->>B: INT-18 minimal ownership or issuance projection when needed
    B-->>T: Authorized projection
    T->>TD: Read owner ticket DTO
    T-->>G: Ticket list or owner detail
    G-->>C: 200 or safe error
```

**Rules and failure branches**

- Satu ticket per booking_item; batch atomik, QR 32 random bytes canonical base64url; unique constraint. Ticket tidak membaca payment_db dan tidak menerima command langsung dari customer.
- Status booking CONFIRMED tetap jika issuance tertunda. Empty ticket list + issuance pending bukan gagal bayar.
- QR detail hanya customer owner; admin summary tanpa QR. Jangan log QR. MVP JSON, PDF tidak wajib.

**Postcondition:** Semua tiket diterbitkan satu kali, atau recovery issuance masih berjalan.

**Test anchors:** Ticket batch rollback; lost response; duplicate issue; customer foreign QR access; issuance lag.

### BP-13 — Expiry dan pembatalan booking sebelum bayar

**Trigger / actor:** Customer / Booking worker.  
**Contract:** PUB-31; INT-03, INT-21/22, INT-11, INT-08.  
**Participants:** Gateway, Booking, User, Payment, Midtrans, Transport, user_db, booking_db, payment_db, transport_db.  
**Precondition:** Booking eligible untuk close atau deadline tercapai; owner untuk cancel manual.

```mermaid
sequenceDiagram
    actor C as Customer
    participant G as Gateway
    participant B as Booking
    participant U as User
    participant UD as user_db
    participant BD as booking_db
    participant P as Payment
    participant PD as payment_db
    participant M as Midtrans
    participant R as Transport
    participant RD as transport_db
    opt Customer cancellation
        C->>G: PUB-31 cancel
        G->>B: JWT and booking ID
        B->>U: INT-03 current actor
        U->>UD: Read identity
        U-->>B: Allowed
    end
    Note over B: Deadline worker may initiate without customer JWT
    B->>BD: TX CLOSING with close operation
    B->>P: INT-21 close
    P->>PD: TX CLOSED fence even if no attempt
    opt Provider dispatch occurred or ambiguous
        P->>M: Reconcile and close supported method
        M-->>P: Provider status or uncertainty
        P->>PD: Record evidence and outcome
    end
    alt SAFE_TO_RELEASE
        P-->>B: Durable CloseEvidence
        B->>BD: Persist close and release intent
        B->>R: INT-11 release matching hold
        R->>RD: TX lock ownership and release receipt
        R-->>B: RELEASED receipt
        B->>BD: EXPIRED or CANCELLED or FAILED per reason
    else PENDING_RECONCILIATION
        P-->>B: 202 keep unavailable
        B->>P: INT-22 poll same close
        Note over B,R: No release while uncertain
    else PAYMENT_SUCCESS
        P-->>B: Verified fact
        B->>BD: CONFIRMING or exception work
    end
    opt Manual request response
        B-->>G: 202 or actual durable outcome
        G-->>C: Result
    end
```

**Rules and failure branches**

- Expiry scan bukan otoritas release; waktu server hanya menutup eligibility. Fence menutup race create checkout vs close. GET status 404 provider saja bukan bukti safe release.
- Tidak menutup paksa booking CONFIRMED. Bila payment sukses bersamaan, ikuti BP-11/14. Jika hold create masih ambigu, resolve operasi hold dahulu dan jangan mengasumsikan tidak ada hold.
- Release timeout: gunakan INT-08 dan replay operasi sama; jangan menyatakan CANCELLED/EXPIRED sebelum bukti release atau bukti definitif tidak ada hold sesuai PRD-02.

**Postcondition:** Terminal nonpayment setelah bukti aman, atau CLOSING/CONFIRMING sampai recovery selesai.

**Test anchors:** No attempt cancellation; pending checkout; init race; provider UNKNOWN; release timeout; concurrent success.

### BP-14 — Rekonsiliasi pembayaran terlambat dan pengecualian

**Trigger / actor:** Booking / Payment worker; Admin read-only.  
**Contract:** INT-16, INT-23, INT-33, INT-08/09/11; PUB-36/37.  
**Participants:** Booking, Payment, Transport, Midtrans, booking_db, payment_db, transport_db; admin read path separately in BP-20.  
**Precondition:** Payment sukses tetapi timing/ownership/finalization tidak memenuhi guard, atau provider anomaly.

```mermaid
sequenceDiagram
    participant P as Payment
    participant PD as payment_db
    participant M as Midtrans
    participant B as Booking
    participant BD as booking_db
    participant R as Transport
    participant RD as transport_db
    P->>M: Verify current fact
    M-->>P: Trusted status and time evidence
    P->>PD: Persist observation and delivery work
    P->>B: INT-16 verified correction or success
    B->>BD: Commit inbox and reconciliation work
    B-->>P: Durable receipt
    B->>R: INT-08 or INT-09 inspect operation and ownership
    R->>RD: Read durable evidence
    R-->>B: Actual outcome
    alt Prior valid finalize or eligible hold
        Note over B,R: Resume BP-11, never issue twice
    else Finalization unresolved
        B->>BD: Keep CONFIRMING or reconciliation work
    else Definitive cannot fulfill
        B->>BD: Record PAYMENT_EXCEPTION and case intent
        B->>P: INT-33 stable reason and evidence
        P->>PD: Commit payment case
        opt Matching HELD and controlled exception release authorized
            B->>R: INT-11 with paid-exception evidence
            R->>RD: TX release only matching HELD, never SOLD
            R-->>B: Durable receipt
            B->>BD: Persist resolution evidence
        end
    end
```

**Rules and failure branches**

- Payment retains actual SUCCESS, even if booking cannot be fulfilled. Unknown paid_at needs investigation before definitive exception; cannot infer from arrival time.
- Already released or sold to another owner: never reclaim or mutate. Post-confirmation refund/chargeback anomaly preserves historical fulfillment; no automatic refund.
- Admin PUB-36/37 via Gateway to Payment, check current ADMIN via User INT-03, read case summary only. No manual success/release/refund endpoint.

**Postcondition:** Case durable with reason, evidence and honest financial status; no false ticket or refund.

**Test anchors:** Late payment; missing paid_at; duplicate correction; released seat owned by other booking; anomaly after confirm.

### BP-15 — Riwayat dan detail booking

**Trigger / actor:** Customer / Admin.  
**Contract:** PUB-43–45; INT-03, INT-18/19, INT-24, INT-30, INT-05.  
**Participants:** Gateway, Aggregation, User, Booking, Payment, Ticket, Transport, all five DBs when needed.  
**Precondition:** Authenticated owner or admin, valid pagination/filter.

```mermaid
sequenceDiagram
    actor C as Customer or Admin
    participant G as Gateway
    participant AG as Aggregation
    participant U as User
    participant UD as user_db
    participant B as Booking
    participant BD as booking_db
    participant P as Payment
    participant PD as payment_db
    participant T as Ticket
    participant TD as ticket_db
    participant R as Transport
    participant RD as transport_db
    C->>G: PUB-43/44/45 with JWT
    G->>AG: Protected read
    AG->>U: INT-03 current actor
    U->>UD: Read identity
    U-->>AG: Allowed
    alt History or admin list
        AG->>B: INT-19 scoped filters
        B->>BD: Owner or admin paginated history
        B-->>AG: Summary projection
    else Detail
        AG->>B: INT-18 owner or admin scope first
        B->>BD: Read immutable snapshot
        B-->>AG: Authorized projection
        par Payment critical
            AG->>P: INT-24 scoped projection
            P->>PD: Read payment summary
            P-->>AG: Fact or authoritative null
        and Ticket critical
            AG->>T: INT-30 scoped projection
            T->>TD: Read ticket summaries
            T-->>AG: Tickets or authoritative empty
        and Optional live trip
            AG->>R: INT-05 live trip
            R->>RD: Read current public projection
            R-->>AG: Live trip or unavailable
        end
    end
    AG-->>G: Scoped DTO and source metadata or upstream error
    G-->>C: Response
```

**Rules and failure branches**

- Booking first enforces owner/admin before detail fan-out. Mismatched owner 404 without fan-out. History does not need N+1 Payment/Ticket calls.
- Critical Payment/Ticket unavailable -> 503/504, not null/empty. Optional live_trip unavailable -> explicit null with source metadata; immutable snapshot unchanged.
- No QR, checkout secrets, hashes or raw provider data in aggregated output.

**Postcondition:** Read-only history/detail, with explicit as_of and source status.

**Test anchors:** IDOR; missing payment vs failed payment source; optional trip failure; admin summary privacy; pagination.

### BP-16 — Validasi QR dan check-in penumpang

**Trigger / actor:** Operator assigned.  
**Contract:** PUB-41/42; INT-03, INT-13, INT-28/29.  
**Participants:** Gateway, Ticket Validation, User, Transport, Ticket, user_db, transport_db, ticket_db.  
**Precondition:** OPERATOR aktif ditugaskan pada jadwal; QR + schedule_id; check-in key UUID.

```mermaid
sequenceDiagram
    actor O as Operator
    participant G as Gateway
    participant V as Validation
    participant U as User
    participant UD as user_db
    participant R as Transport
    participant RD as transport_db
    participant T as Ticket
    participant TD as ticket_db
    O->>G: PUB-41 validate QR
    G->>V: Operator JWT + ScanInput
    V->>U: INT-03 active identity
    U->>UD: Read operator
    U-->>V: Allowed
    V->>R: INT-13 check-in context
    R->>RD: Read current assignment and schedule
    R-->>V: Scoped context
    V->>T: INT-28 resolve QR with actor assertion
    T->>U: INT-03 current actor
    T->>R: INT-13 fresh assignment and trip context
    T->>TD: Read ticket eligibility
    T-->>V: ValidationResult, no mutation
    V-->>G: Result
    G-->>O: Valid or reason
    O->>G: PUB-42 check-in + stable UUID key
    G->>V: Operator JWT
    V->>U: INT-03 current actor
    V->>R: INT-13 current assignment
    V->>T: INT-29 command and actor assertion
    T->>U: INT-03 recheck
    T->>R: INT-13 recheck
    T->>TD: TX lock ticket, verify state/time, insert receipt and set USED
    T-->>V: Receipt, replay or conflict
    V-->>G: Result
    G-->>O: Check-in response
```

**Rules and failure branches**

- Validation read-only, tidak menjadi izin mutasi berikutnya. QR opaque via body, exact case-sensitive, no URL/log. Invalid QR return reason minimum; dependency error bukan valid false.
- Ticket authority mengulang guard role, assignment, schedule, status dan window (H-60 sampai sebelum berangkat). Assignment freshness mengikuti PRD-06; tidak mengklaim atomicity lintas DB.
- Dua check-in bersamaan: satu ISSUED→USED; key sama replay receipt setelah reauthorization; key berbeda 409 TICKET_ALREADY_USED.

**Postcondition:** Ticket USED tepat satu kali dengan receipt, atau tetap tidak berubah.

**Test anchors:** Wrong schedule; unassigned operator; validate then revoke; concurrent scan; same-key replay; outside window.

### BP-17 — Manifest penumpang

**Trigger / actor:** Operator assigned.  
**Contract:** PUB-47; INT-03, INT-12, INT-31.  
**Participants:** Gateway, Aggregation, User, Transport, Ticket, user_db, transport_db, ticket_db.  
**Precondition:** Operator aktif dan assigned; jadwal valid.

```mermaid
sequenceDiagram
    actor O as Operator
    participant G as Gateway
    participant AG as Aggregation
    participant U as User
    participant UD as user_db
    participant R as Transport
    participant RD as transport_db
    participant T as Ticket
    participant TD as ticket_db
    O->>G: PUB-47 manifest + JWT
    G->>AG: Protected read
    AG->>U: INT-03 operator identity
    U->>UD: Read identity
    U-->>AG: Allowed
    AG->>R: INT-12 assignment for this schedule
    R->>RD: Read assignment
    R-->>AG: Evidence
    AG->>T: INT-31 scoped manifest query
    T->>R: INT-12 recheck assignment
    T->>TD: Read issued tickets and used status
    T-->>AG: ManifestItem page
    AG-->>G: Scoped manifest
    G-->>O: 200 or safe error
```

**Rules and failure branches**

- Manifest berasal dari Ticket, bukan search seat inventory. Jangan tampilkan QR, kontak pembayaran, atau credential.
- Assignment gagal atau source tidak tersedia -> forbidden atau upstream error. Jangan mengembalikan manifest kosong seolah tidak ada penumpang.

**Postcondition:** Daftar penumpang bertiket untuk jadwal yang diizinkan, read-only.

**Test anchors:** Unassigned manifest denied; QR absent; correct pagination; upstream unavailable.

### BP-18 — Dashboard admin

**Trigger / actor:** Admin.  
**Contract:** PUB-46; INT-03, INT-14, INT-20, INT-25, INT-32.  
**Participants:** Gateway, Aggregation, User, Transport, Booking, Payment, Ticket, five DBs.  
**Precondition:** ADMIN aktif; from/to tanggal WIB sesuai batas PRD-05.

```mermaid
sequenceDiagram
    actor AD as Admin
    participant G as Gateway
    participant AG as Aggregation
    participant U as User
    participant UD as user_db
    participant R as Transport
    participant RD as transport_db
    participant B as Booking
    participant BD as booking_db
    participant P as Payment
    participant PD as payment_db
    participant T as Ticket
    participant TD as ticket_db
    AD->>G: PUB-46 from/to + JWT
    G->>AG: Admin read
    AG->>U: INT-03 active ADMIN
    U->>UD: Read identity
    U-->>AG: Allowed
    par Transport metrics
        AG->>R: INT-14 UTC period
        R->>RD: Count schedule and sold seats
        R-->>AG: Metrics + as_of
    and Booking metrics
        AG->>B: INT-20 UTC period
        B->>BD: Count created/confirmed/status
        B-->>AG: Metrics + as_of
    and Payment metrics
        AG->>P: INT-25 UTC period
        P->>PD: Sum verified gross and cases
        P-->>AG: Metrics + as_of
    and Ticket metrics
        AG->>T: INT-32 UTC period
        T->>TD: Count issuance and check-ins
        T-->>AG: Metrics + as_of
    end
    AG-->>G: Dashboard with partial flag and source status
    G-->>AD: 200 or explicit failure
```

**Rules and failure branches**

- Konversi periode WIB menjadi rentang UTC half-open. Cohort metric berbeda: created_at, confirmed_at, departure_at, paid_at, issued_at, used_at. Tidak menggabungkan sebagai satu snapshot atomik.
- Partial dashboard boleh bila source tertentu gagal: nilai metrik terkait null dan source UNAVAILABLE, bukan nol; total source gagal explicit error menurut PRD-05.
- Pendapatan = gross payment SUCCESS dengan paid_at tepercaya; bukan net profit atau settlement bank. Unknown payment time terpisah.

**Postcondition:** Dashboard read-only yang dapat ditelusuri ke masing-masing domain.

**Test anchors:** Non-admin denied; partial source failure; date boundary; gross metric with unknown paid_at; all sources unavailable.

### BP-19 — Recovery setelah timeout dan restart

**Trigger / actor:** Booking / Payment worker.  
**Contract:** INT-07/08/09/10/11, INT-16, INT-21/22/23, INT-26/27/33.  
**Participants:** Booking, Payment, Transport, Ticket, Midtrans, four owner DBs.  
**Precondition:** Intent, receipt atau recovery_jobs durable sesuai PRD-04.

```mermaid
sequenceDiagram
    participant B as Booking worker
    participant BD as booking_db
    participant P as Payment worker
    participant PD as payment_db
    participant R as Transport
    participant RD as transport_db
    participant T as Ticket
    participant TD as ticket_db
    participant M as Midtrans
    par Booking recovery
        B->>BD: TX claim due job with lease
        opt Hold/finalize/release uncertain
            B->>R: INT-08 lookup or same command
            R->>RD: Read receipt or idempotent TX
            R-->>B: Durable result
        end
        opt Payment close/fact uncertain
            B->>P: INT-22/23 or same INT-21
            P-->>B: Current committed evidence
        end
        opt Ticket issuance uncertain
            B->>T: INT-27 or same INT-26
            T->>TD: Read receipt or idempotent TX
            T-->>B: Result
        end
        B->>BD: Conditional commit result and job completion or retry
    and Payment recovery
        P->>PD: TX claim due job with lease
        opt Provider state uncertain
            P->>M: Query status or supported reconciliation
            M-->>P: Evidence or failure
            P->>PD: Persist observation and delivery intent
        end
        opt Undelivered fact
            P->>B: INT-16 same event ID
            B->>BD: TX inbox and work
            B-->>P: Durable receipt
        end
        P->>PD: Conditional ACK or retry schedule
    end
```

**Rules and failure branches**

- Tidak ada worker service baru; recovery hidup di owner. Claim lease atomik, commit sebelum HTTP, conditional complete berdasarkan lease/versi, retry bounded dan backoff.
- Restart scan intent dan pekerjaan pending; perbaiki missing job jika aman. Jangan mengubah ID command atau mengulang provider create yang ambigu. DEAD/needs investigation tidak menghapus kewajiban.
- Deadline scan 30s vs work queue 2s masih perlu pemisahan konfigurasi pada PRD-08; guard bisnis tidak bergantung pada polling.

**Postcondition:** Operasi pulih dengan satu hasil logis atau tetap durable untuk investigasi, bukan silent success.

**Test anchors:** Crash before hold; after hold commit; after provider dispatch; lost inbox ACK; after ticket issue; expired worker lease.

### BP-20 — Monitoring pembayaran dan kasus admin

**Trigger / actor:** Admin.  
**Contract:** PUB-34–37; INT-03.  
**Participants:** Gateway, Payment, User, payment_db, user_db.  
**Precondition:** ADMIN aktif, filter dan pagination sesuai PRD-05.

```mermaid
sequenceDiagram
    actor AD as Admin
    participant G as Gateway
    participant P as Payment
    participant U as User
    participant UD as user_db
    participant PD as payment_db
    AD->>G: PUB-34/35 payments or PUB-36/37 cases
    G->>P: Admin JWT and validated filters
    P->>U: INT-03 active ADMIN
    U->>UD: Read current role and status
    U-->>P: Minimal identity
    P->>PD: Read scoped payment or case projection
    PD-->>P: Records and pagination if applicable
    P-->>G: Safe DTO or explicit error
    G-->>AD: 200 or safe error
```

**Rules and failure branches**

- List transaksi memakai created_at; list kasus memakai detected_at. Data provider mentah, signature, checkout URL dan secret tidak disertakan.
- Customer/Operator ditolak. Tidak ada aksi refund, force success, release atau edit fakta finansial di jalur admin. Detail kasus mengacu BP-14, bukan trigger recovery baru.
- Tidak ada query lintas DB atau panggilan provider setiap read. Admin melihat fakta lokal yang telah diverifikasi beserta status dan waktu aktual; jika belum pasti, tampilkan status belum pasti.

**Postcondition:** Informasi transaksi/kasus read-only, tidak ada mutasi bisnis.

**Test anchors:** Admin payment list/detail; case filters; non-admin denied; redaction; unknown payment still visible as unknown.

## 4. Critical decision flowcharts

### 4.1 Seat hold concurrency

```mermaid
flowchart TD
    A[Booking intent durable] --> B[Transport locks schedule and requested seats]
    B --> C{Schedule eligible and price matches?}
    C -->|No| X[Reject all without hold]
    C -->|Yes| D{All seats AVAILABLE?}
    D -->|No| X
    D -->|Yes| E[Commit all HELD and receipt]
    E --> F{Booking receives receipt?}
    F -->|Yes| G[Persist PENDING_PAYMENT]
    F -->|No| H[Keep CREATING and query same operation]
    X --> I[Persist definitive rejection]
    H --> F
```

Parallel requests for seat 1A are serialized by Transport; the loser cannot obtain an overlapping hold. An expiry timestamp never changes availability by itself.

### 4.2 Verified payment fulfillment versus exception

```mermaid
flowchart TD
    A[Verified SUCCESS fact] --> B{References and amount match?}
    B -->|No| X[Case and no fulfillment]
    B -->|Yes| C{Paid time trusted?}
    C -->|No| R[Reconcile time and preserve hold safely]
    C -->|Yes| D{Paid before or at deadline?}
    D -->|No| X
    D -->|Yes| E{Prior valid finalize receipt?}
    E -->|Yes| H[CONFIRMED]
    E -->|No| F{Hold owned and before departure?}
    F -->|No| X
    F -->|Yes| G[Finalize all seats]
    G --> I{Result}
    I -->|Applied| H
    I -->|Unknown| J[CONFIRMING and recover same operation]
    I -->|Rejected| X
    H --> K[Issue batch idempotently]
    R --> C
    J --> I
```

`X` represents review/exception according to definitive evidence, not blanket terminal transition. Do not use it to bypass ambiguity handling or release SOLD seats. Payment SUCCESS is retained as financial fact.

### 4.3 Close fence and release

```mermaid
flowchart TD
    A[Expiry or owner cancel] --> B[Booking CLOSING]
    B --> C[Payment commits CLOSED fence]
    C --> D{Dispatch or payable session uncertain?}
    D -->|Yes| E[Keep held and reconcile provider]
    E --> D
    D -->|No| F{Verified success?}
    F -->|Yes| G[Fulfill or paid exception]
    F -->|No| H{Definitive safe evidence?}
    H -->|No| E
    H -->|Yes| I[Release matching hold]
    I --> J{Release receipt confirmed?}
    J -->|No| K[Lookup same release]
    K --> J
    J -->|Yes| L[Terminal nonpayment status]
```

### 4.4 State ownership and independent lifecycle

| Owner | State transition relevant to flow | Trigger / evidence |
|---|---|---|
| Transport | AVAILABLE → HELD → SOLD | Hold and finalize receipts |
| Transport | HELD → AVAILABLE (reservation RELEASED) | Authorized release; matching owner; safe or controlled exception evidence |
| Booking | CREATING → PENDING_PAYMENT | Hold APPLIED and snapshot persisted |
| Booking | CREATING → FAILED | Definitive rejection with no unresolved hold |
| Booking | PENDING_PAYMENT → CLOSING | Deadline or authorized close |
| Booking | CLOSING → EXPIRED/CANCELLED/FAILED | Safe closure and resolved hold |
| Booking | PENDING_PAYMENT/CLOSING → CONFIRMING → CONFIRMED | Verified eligible payment then exact finalize receipt |
| Booking | CONFIRMING or other allowed source → PAYMENT_EXCEPTION | Definitive failure to fulfill; durable investigation |
| Payment | INITIATING/PENDING/UNKNOWN → SUCCESS or terminal non-success | Verified provider evidence and version guard |
| Ticket | No row → ISSUED → USED | Valid issuance evidence then atomic check-in |

This table is a reading aid only; exhaustive allowed transitions and corrections remain in PRD-02/04. Never derive state equality between domains (Payment SUCCESS does not imply booking CONFIRMED; CONFIRMED does not imply issuance ISSUED).

## 5. Cross-process failure and recovery matrix

| Case | Observable result | Durable evidence / action | Never do |
|---|---|---|---|
| Gateway cannot reach owner | 503/504, outcome possibly unknown for mutation | Retry same key/status lookup when supported | Assume mutation not executed |
| Booking crashed before sending hold | CREATING | booking_operations + recovery_jobs; same hold ID | New booking on same key |
| Transport committed hold but lost reply | CREATING, seats held | seat_operations APPLIED; INT-08 | Mark FAILED or release blindly |
| All-or-nothing hold rejected | FAILED after receipt | REJECTED; zero new held seats | Keep partial inventory |
| Payment init lost provider response | INITIATING/UNKNOWN | payment_attempts, dispatch intent and reconciliation | New provider order |
| Expiry races payment init | CLOSING | payment_fences CLOSED and attempt reconciliation | Release using clock alone |
| Provider webhook duplicate/out of order | No duplicate effect | provider_observations and payment_inbox version | Regress SUCCESS |
| Provider status unavailable | Pending verification/UNKNOWN | recovery_jobs and safe hold | Trust customer redirect |
| Finalize response lost | CONFIRMING | seat_operations and reservation evidence | Issue ticket without proof or release |
| Payment succeeded after deadline | PAYMENT_EXCEPTION after definitive review | payment_cases + booking reference | Reclaim another owner's seat |
| Ticket issuance response lost | CONFIRMED, issuance pending | issuance_operations; INT-27 | Duplicate ticket batch |
| Check-in response lost | Outcome uncertain to caller | checkins receipt, same operation ID | Retry with a new ID |
| Operator removed after validation | New check-in rejected | Fresh assignment read | Trust old validation result |
| Dashboard source fails | Partial metadata or explicit error | Source timestamp and error | Replace unknown metrics with zero |

## 6. Example academic demonstration (not actual operation)

Data seed proposal: Rute Surabaya → Jakarta, armada BUS-DEMO-01, seat labels 1A/1B, jadwal departure 20 Dec 2026 17:00 WIB, unit price Rp350.000. Dates must be generated relative to actual test clock or controlled clock, not depend on this static example.

| Step | Action | Expected owner state |
|---|---|---|
| 1 | Admin creates route, fleet, schedule and publishes | Transport PUBLISHED; seats AVAILABLE |
| 2 | Customer A finds trip and logs in | User ACTIVE; Auth returns token |
| 3 | Customer A books 1A and 1B | Transport HELD; Booking PENDING_PAYMENT, total 700000 |
| 4 | Customer B tries 1A | 409; no partial hold or checkout |
| 5 | A initiates payment and completes sandbox checkout | Payment verified SUCCESS with trustworthy paid_at |
| 6 | Booking receives fact and finalizes | Transport SOLD; Booking CONFIRMED |
| 7 | Ticket issuance completes | 2 distinct tickets, one per item |
| 8 | A reads booking detail and e-ticket | Correct snapshot, no other user data |
| 9 | Assigned operator scans and checks in 1A within window | Ticket USED + one checkin receipt |
| 10 | Operator attempts independent second check-in | 409, no duplicate receipt |
| 11 | Admin reads dashboard | Metrics composed with correct period and source metadata |

Second scenario: unpaid booking B with an unused seat → expiry/close → prove SAFE_TO_RELEASE → release receipt → EXPIRED; search shows available only after release. Third scenario: timeout after provider dispatch → UNKNOWN/CLOSING while unresolved → provider verification → legitimate success or safe release. Use isolated provider test double for deterministic failure injection, clearly distinguish from actual Midtrans Sandbox verification. Do not alter clock or mock signature in production mode.

## 7. Process acceptance and traceability

Each BP is also a test case family. PRD-01 functional requirement IDs, PRD-02 guards, PRD-04 transaction tests, PRD-05 API-TEST and PRD-06 security tests remain authoritative; do not duplicate or weaken them.

| Process | Requirements | Evidence to collect in implementation |
|---|---|---|
| BP-01–03 | FR-AUTH, FR-TRN assignment | Auth response, user audit, assignment state, unauthorized negative test |
| BP-04–06 | FR-TRN | Master/schedule snapshots, inventory completeness, conflict/cancel guard |
| BP-07 | FR-SRC, FR-AGG | Search DTO, source failure, eligibility/cutoff test |
| BP-08 | FR-BKG, NFR consistency | Concurrent HTTP requests, hold receipts, exact seat and booking state |
| BP-09–10 | FR-PAY | Single attempt, provider evidence, webhook and inbox dedupe |
| BP-11–12 | FR-BKG, FR-TKT | Finalization timestamp, exact SOLD owner, ticket batch receipt |
| BP-13–14 | FR-BKG, FR-PAY | Fence, close evidence, no release during uncertainty, case record |
| BP-15 | FR-AGG, FR-BKG | Scoped read and error metadata; no cross-owner exposure |
| BP-16–17 | FR-CHK, FR-TKT | Assignment check, atomic receipt, manifest projection |
| BP-18 | FR-AGG | Metric cohort verification and partial response |
| BP-19 | FR-INF, NFR reliability | Crash/restart and durable operation replay evidence |
| BP-20 | FR-PAY | Read-only admin payment/case projection and authorization |

Minimum end-to-end gates before claiming implementation complete:

- [ ] Happy path admin setup → guest search → booking → real sandbox payment verified → exact seats SOLD → e-ticket → check-in → dashboard.
- [ ] Unauthorized route, IDOR, expired/disabled JWT, wrong assignment and spoofed service assertion rejected without mutation.
- [ ] Two buyers racing the same seat; multi-seat all-or-nothing; duplicate booking and payment request; no double sell.
- [ ] Crash/timeout at each durable commit boundary, recovery preserving operation IDs and exact result.
- [ ] Safe expiry without payment, pending/unknown checkout kept held, late success recorded as exception, no refund claim.
- [ ] Duplicate/out-of-order webhook, invalid signature, mismatch, missing paid_at, one verified delivery effect.
- [ ] Ticket issuance replay, simultaneous check-in, authorization recheck and QR redaction.
- [ ] Search critical failure is explicit; dashboard partial metrics null; all failures and source status handled per PRD-05.
- [ ] Database grants prove each persistence owner accesses its own schema only; no cross-schema SQL.

## 8. AI Agent handoff and open decisions

1. Read AGENTS.md and PRD-00–07 before implementing. Select BP identifiers relevant to the approved implementation phase, locate exact API paths and schemas in PRD-05, and implement business guards in owning service (not Gateway or shared library).
2. Convert each sequence step into route middleware, controller, service, repository, client or worker responsibility. Do not create one microservice per BP, one endpoint per arrow, or new tables from diagram labels. For every local transaction use the lock order in PRD-04; preserve evidence schema versions and stable identifiers.
3. Use dependency injection/test doubles in isolated tests; actual external integration must be verified against the sandbox, not claimed from mocked results. No external infrastructure beyond agreed baseline. Never commit real credentials.
4. Produce a traceability table in execution report mapping BP → public/internal API → service source files → test result and durable evidence. Mask PII, QR, JWT and secrets. Mark unexecuted scenarios NOT RUN, not PASS.
5. Stop at each implementation approval checkpoint; document conflicts in decision-log, obtain explicit approval before schema/API/business changes.

| Open item | Impact | Next action |
|---|---|---|
| Payment method-specific expiry, trusted paid_at, definitive cancel and safe close | BP-09–14 | Verify real sandbox and current provider docs in Payment phase; block unsupported method, no weakened fence |
| Schedule cancel guard with cross-domain unresolved obligations | BP-06 | Resolve whether local ownership/intent evidence suffices; if additional contract necessary, amend PRD-02/03/04/05 with approval |
| Deadline scan vs work queue polling config | BP-19 | Resolve proposed 30s scan vs 2s queue poll in PRD-08 |
| Operational defaults, cutoff and check-in windows | Multiple | Review proposed PRD-02 parameters before code; do not hardcode |
| Mermaid rendering and integration tests | All | Render diagrams in chosen Markdown viewer; execute test matrix in approved phases |

**Review gate:** document prepared for user review. This is an architecture/process design, not implementation evidence. No code, database migration, HTTP test, Mermaid rendering, or sandbox verification performed in this phase. Next: `08-development-roadmap.md`.