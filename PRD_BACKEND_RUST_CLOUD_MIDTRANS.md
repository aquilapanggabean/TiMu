# PRODUCT REQUIREMENTS DOCUMENT (PRD) — ARSITEKTUR BACKEND RUST, CLOUD AWS, & PAYMENT GATEWAY MIDTRANS (TiMu RELEASE 1.0)

| Field | Spesifikasi |
| :--- | :--- |
| **Nama Produk** | TiMu (Titik Temu) — Backend Production & Cloud Architecture |
| **Versi Dokumen** | v1.0 (Spesifikasi Teknis Backend Rust + AWS Cloud + Midtrans Gateway) |
| **Basis Dokumen** | Rekonsiliasi [PRD_TIMU.md](PRD_TIMU.md) (Kontrak API Prototipe v2.1) & [PRD_TIMU_v2.md](PRD_TIMU_v2.md) (Standar Produksi Release 1.0) |
| **Target Branch** | `backend` (Service Backend Terpisah yang Kompatibel dengan Frontend React Eksisting) |
| **Tujuan Strategis** | Pondasi Backend Produksi, Keamanan Finansial Escrow, Integrasi Cloud AWS, Payment Gateway Midtrans, & Kelengkapan Arsitektur Pendaftaran HAKI |
| **Tim Pengembang** | Tim Kata Venus Terserah — Universitas Telkom, Bandung (2026) |

---

## 1. Ringkasan Eksekutif & Visi Arsitektur

Dokumen ini mendefinisikan **Product Requirements Document (PRD) Teknis Khusus Backend** untuk memigrasikan sistem TiMu dari arsitektur prototipe awal (Express in-memory `Map` + Vercel Serverless Function pada `server.ts` & `server/vercelApiRouter.ts`) menuju **arsitektur produksi Release 1.0** berbasis:

1. **Rust Backend (`Axum` + `Tokio` + `SQLx`)** dengan *Clean / Hexagonal Architecture* dan *Type-State Machine* yang menjamin integritas transaksi Escrow, dompet talenta, dan ekonomi token tanpa *race condition*.
2. **Database Relasional Transaksional (PostgreSQL di AWS)** dengan isolasi *multi-tenant* untuk akun *Dual-Mode*, enkripsi PII **AES-256-GCM** *at-rest*, serta tabel **`audit_logs` bersifat *append-only* (UTC+7 / WIB)**.
3. **Infrastruktur Cloud AWS Mandiri** mencakup *Compute* (**Amazon EC2** dengan hardening IMDSv2 & SSM), *Object Storage* privat yang aman (**Amazon S3** + Presigned URL + Server Access Logging + CloudTrail), manajemen secret/kunci, dan kontrol biaya ketat (**AWS Budgets**).
4. **Payment Gateway Midtrans (Sandbox → Production-Ready)** melalui pola *Adapter (`PaymentProvider` trait)* untuk pembayaran QRIS/Virtual Account, verifikasi kriptografis webhook **SHA-512**, mekanisme *idempotency*, dan dukungan mode kompatibel untuk frontend React yang sudah ada (`src/context/WorkspaceContext.tsx`).

---

## 2. Rekonsiliasi Spesifikasi (`PRD_TIMU.md` v2.1 vs `PRD_TIMU_v2.md` Release 1.0)

Karena frontend React saat ini (`src/`) dibangun mengikuti kontrak prototipe [PRD_TIMU.md](PRD_TIMU.md) sementara target produksi mengikuti [PRD_TIMU_v2.md](PRD_TIMU_v2.md), backend Rust **wajib menjembatani keduanya** agar tidak memutus UI eksisting sekaligus memenuhi standar Release 1.0.

| Aspek Sistem | Prototipe Eksisting (`PRD_TIMU.md` / `src/`) | Target Release 1.0 (`PRD_TIMU_v2.md`) | Keputusan Arsitektur Backend Rust |
| :--- | :--- | :--- | :--- |
| **Runtime & Hosting** | Express (`server.ts`) + 1 Vercel Function (`api/index.ts`) | Server stateful produksi terpisah | Service Rust mandiri di **AWS EC2** (Frontend tetap bisa di Vercel atau S3+CloudFront) |
| **Penyimpanan Data** | In-memory `Map<string, WorkspaceState>` | Database relasional multi-tenant terisolasi | **PostgreSQL** (`SQLx` dengan transaksi ACID `SELECT ... FOR UPDATE`) |
| **Autentikasi** | Header `x-timu-session` (3 akun demo) | Email/Password + Google SSO (Login-First Gateway) | **Dual-Auth Middleware**: Bearer JWT / Firebase ID Token **+** `x-timu-session` (hanya aktif jika `ALLOW_DEMO_SESSION=true`) |
| **Starter Token UMKM** | `STARTER_EMPLOYER_TOKENS = 5` (`domain.ts`) | `3 Token Gratis` setelah verifikasi UMKM | Configurable via env `STARTER_EMPLOYER_TOKENS` (default Release 1.0: `3`, mode demo QA: `5`) |
| **Revisi & Auto-Release** | Unlimited revisi; batas 72 jam hanya timestamp | **Maksimal 2x revisi**; penolakan ke-2 → `ST-06` (*Disputed*); timer 72 jam cair otomatis | Ditegakkan di DB (`revision_count <= 2`) + **Background Scheduler** Rust (`tokio::time` + `scheduled_jobs`) |
| **Auto-Refund Token** | Belum ada scheduler otomatis | Refund 1 Token jika talenta tidak balas **2×24 jam**; refund proyek jika 0 pelamar **7 hari kerja** | Dijalankan **Background Scheduler** + tercatat di `token_ledger` & `audit_logs` |
| **Payment Gateway** | `SandboxPaymentSimulator` sinkron 1-klik | PJP berizin BI (QRIS & Virtual Account BCA/Mandiri/BRI/BNI) | Trait `PaymentProvider` dengan **Midtrans Sandbox API + Webhook SHA-512** & mode `sync_compatible_sandbox` / `async_snap` |
| **File Bukti & Avatar** | String URL eksternal saja | Drag & drop berkas bukti sengketa & unggah foto profil | **Amazon S3 Private Bucket** via Presigned URL + validasi tautan eksternal `http/https` |
| **Enkripsi & Audit** | Plaintext in-memory; tanpa audit log khusus | Enkripsi **AES-256** PII *at-rest*, **TLS 1.3** *in-transit*, **Append-Only Audit Log (WIB)** | `aes-gcm` di lapisan Repository + tabel `audit_logs` *append-only* |
| **Rating & Min. Withdraw** | Belum ada rating & min. withdraw | Rating bintang 1–5 pasca `ST-05`; min. tarik saldo **Rp50.000** | Endpoint rating + validasi `MIN_WITHDRAW_IDR_MINOR=50000` (configurable untuk QA) |

---

## 3. Arsitektur Backend Rust (*Clean / Hexagonal Architecture*)

### 3.1 Pemilihan Crate & Dependensi Resmi

| Kategori | Crate Rust | Fungsi & Alasan Teknis |
| :--- | :--- | :--- |
| **HTTP & WebSocket** | `axum` (fitur `ws`, `macros`), `tokio` (`full`) | Performa tinggi di atas `hyper`, mendukung HTTP REST dan WebSocket `/ws` dalam satu runtime dan port |
| **Middleware HTTP** | `tower`, `tower-http` (`cors`, `trace`, `limit`, `request-id`) | Pembatasan payload (`512kb`), CORS ketat ke origin frontend, *distributed request tracing* |
| **Database & ORM** | `sqlx` (`postgres`, `runtime-tokio`, `tls-rustls`, `chrono`, `uuid`, `migrate`) | Verifikasi query SQL saat *compile-time*, connection pool, transaksi ACID, migrasi versi SQL |
| **Serialisasi & DTO** | `serde`, `serde_json` | Konversi otomatis struct Rust `snake_case` ↔ JSON `camelCase` (`#[serde(rename_all = "camelCase")]`) agar 100% cocok dengan `src/types/timu.ts` |
| **Validasi Input** | `validator`, `url` | Menggantikan `zod`: validasi panjang karakter, email, dan protokol URL aman (`http`/`https`, tolak `javascript:`/`data:`) |
| **Keamanan & Kriptografi** | `aes-gcm`, `sha2`, `hmac`, `hex`, `subtle`, `argon2`, `jsonwebtoken` | Enkripsi PII AES-256-GCM, verifikasi webhook Midtrans SHA-512 *constant-time*, hashing password Argon2id, verifikasi JWT/JWKS |
| **AWS SDK** | `aws-config`, `aws-sdk-s3`, `aws-sdk-ssm` (opsional KMS) | Pembuatan Presigned URL S3 menggunakan IAM Role instance EC2 (tanpa access key statis) |
| **HTTP Client (Midtrans)** | `reqwest` (`json`, `rustls-tls`) | Komunikasi TLS ke API Midtrans Sandbox/Production tanpa ketergantungan OpenSSL sistem |
| **Dokumentasi OpenAPI** | `utoipa`, `utoipa-swagger-ui` | Menghasilkan spesifikasi OpenAPI 3.0 & Swagger UI otomatis dari kode Rust (lampiran dokumentasi HAKI & sinkronisasi tipe TS) |
| **Observabilitas & Waktu** | `tracing`, `tracing-subscriber` (`json`), `chrono` (`serde`), `chrono-tz` | Structured JSON logging (siap ke CloudWatch Logs) + format timestamp **UTC+7 (`Asia/Jakarta`)** untuk Audit Log |

### 3.2 Struktur Direktori Backend (`backend/`)

```text
backend/
├── Cargo.toml
├── Dockerfile                        # Multi-stage build (builder rust:1.xx -> debian:bookworm-slim / distroless)
├── docker-compose.yml                # Dev lokal tim: Rust API + PostgreSQL 16 + Adminer/pgAdmin
├── .env.example                      # Template variabel environment (tanpa secret asli)
├── migrations/                       # SQLx migrations berurut (0001_init.sql, 0002_audit_triggers.sql, ...)
├── src/
│   ├── main.rs                       # Bootstrap config, DB pool, AWS client, Scheduler spawn, Axum router
│   ├── config.rs                     # Typed configuration & secret validation saat startup
│   ├── error.rs                      # Unified AppError -> HTTP Status (400/401/402/403/404/409/500) + { "error": "..." }
│   ├── domain/                       # PURE DOMAIN LAYER (Zero I/O, 100% Unit-Tested)
│   │   ├── mod.rs
│   │   ├── money.rs                  # ISO 4217 minor units (IDR=0, USD/SGD/EUR/GBP=2) & split 90%/10%
│   │   ├── state_machine.rs          # OpportunityStatus & EscrowStatus transition guards (ST-01..ST-07, max 2x revisi)
│   │   ├── ranking.rs                # Weighted Score (maks 100) + Fair Rookie Rotation (slot #2 & kelipatan 4 / 30%)
│   │   ├── blind_card.rs             # Blind Discovery PII Stripper (TM-XXXX)
│   │   ├── first_quest.rs            # Validasi 5 langkah [17, 17, 17, 16, 33], Tier Lv 0..4, kuota lamaran aktif
│   │   └── validators.rs             # is_safe_external_url, sanitasi session key, format kode TIMU-YYYY-XXXXXX
│   ├── application/                  # USE-CASE / SERVICE LAYER (Orkestrasi Transaksi + Audit Log)
│   │   ├── auth_service.rs
│   │   ├── workspace_service.rs
│   │   ├── discovery_service.rs      # Unlock talent atomik 1 Token + auto-create chat + schedule 48h refund check
│   │   ├── opportunity_service.rs    # Draft ST-01, Confirm Escrow (5/10 Token), Cancel & Refund, Apply + Tier guard
│   │   ├── escrow_service.rs         # Fund, Deliverable (+72h deadline), Revision (max 2x), Dispute Freeze, Release 90/10
│   │   ├── billing_service.rs        # Token Packs (1/5/15), Subscriptions (30d), Talent Wallet Withdraw
│   │   ├── chat_service.rs           # Persist pesan, opt-in WhatsApp decrypt, broadcast WS event
│   │   ├── certificate_service.rs    # Verifikasi publik TIMU-YYYY-XXXXXX + ringkasan audit trail
│   │   └── upload_service.rs         # Otorisasi & generate S3 Presigned PUT/GET URL
│   ├── infrastructure/               # ADAPTERS (DB, Crypto, AWS, Midtrans, WS, Scheduler)
│   │   ├── db/
│   │   │   ├── mod.rs
│   │   │   ├── repositories.rs       # Implementasi SQLx + SELECT ... FOR UPDATE
│   │   │   ├── audit_repo.rs         # Append-only audit writer (UTC+7 + SHA-256 hash chain)
│   │   │   └── seed.rs               # Seed 3 akun demo + kandidat blind discovery + sertifikat awal
│   │   ├── crypto/
│   │   │   └── pii_cipher.rs         # AES-256-GCM encrypt/decrypt untuk KTP, phone_private, email
│   │   ├── storage/
│   │   │   └── s3_storage.rs         # Adapter aws-sdk-s3 (presign PUT/GET, MIME & max size enforcement)
│   │   ├── payment/
│   │   │   ├── mod.rs                # Trait PaymentProvider + PaymentIntentResult
│   │   │   ├── midtrans.rs           # Midtrans Sandbox/Prod Snap & Core API + SHA-512 Webhook verifier
│   │   │   └── sandbox.rs            # SandboxPaymentSimulator fallback
│   │   ├── ws/
│   │   │   └── hub.rs                # Room-based WebSocket broadcast (room:join, room:joined, message:created)
│   │   └── scheduler/
│   │       └── worker.rs             # Background Tokio loop: 72h Auto-Release, 48h & 7d Token Auto-Refund
│   └── presentation/                 # HTTP & WS TRANSPORT LAYER
│       ├── middleware/
│       │   ├── auth.rs               # Ekstraksi JWT / x-timu-session -> AuthContext
│       │   └── rate_limit.rs
│       ├── dto/                      # Request/Response structs (#[serde(rename_all = "camelCase")], ToSchema utoipa)
│       └── routes/
│           ├── mod.rs
│           ├── health.rs
│           ├── auth.rs
│           ├── workspace.rs
│           ├── talent.rs
│           ├── employer.rs
│           ├── contracts.rs
│           ├── chat.rs
│           ├── billing.rs
│           ├── webhooks.rs           # POST /api/webhooks/midtrans
│           ├── uploads.rs            # POST /api/uploads/presign
│           └── certificates.rs
└── tests/                            # Integration tests API + DB + Midtrans webhook signature
```

### 3.3 Aturan Domain Inti & State Machine (`domain/`)

1. **ISO 4217 Minor Units (`money.rs`)**:
   - Semua nominal disimpan sebagai integer **`BIGINT` (`i64`)** — dilarang memakai floating point (`f32`/`f64`) pada saldo atau escrow.
   - `IDR`: `minor_units = 0` (`250000` = Rp250.000). `USD`, `SGD`, `EUR`, `GBP`: `minor_units = 2` (`4550` = `$45.50`).
   - **Perhitungan Escrow (`calculate_escrow_breakdown`)**:
     - `platform_fee_minor = (gross_amount_minor * 10 + 5) / 100` (pembulatan terdekat 10%).
     - `net_talent_minor = gross_amount_minor - platform_fee_minor` (90%).
     - Invarian wajib: `platform_fee_minor + net_talent_minor == gross_amount_minor` dan `gross_amount_minor > 0`.

2. **State Machine Ketat Escrow & Proyek (`state_machine.rs`)**:
   - **Status Proyek (`OpportunityStatus`)**: `pending_payment` (ST-01) → `open` (ST-02) → `active` (ST-03) → `awaiting_approval` (ST-04) → `completed` (ST-05) / `disputed` (ST-06) / `closed` (ST-07).
   - **Status Kontrak (`EscrowStatus`)**: `pending_funding` → `funded` → `deliverable_submitted` → `revision_requested` → `released` / `disputed` / `refunded`.
   - **Aturan Transisi & Guard Release 1.0**:
     - `submit_deliverable`: hanya sah saat `funded` atau `revision_requested` (`pending_funding` → HTTP `409`). Mengatur `review_deadline_at = submitted_at + 72 jam` dan menjadwalkan job `auto_release_escrow`.
     - `request_revision`: hanya sah saat `deliverable_submitted`. **Batas maksimal 2x revisi** (`revision_count < 2`); jika UMKM menolak setelah revisi ke-2 (atau mengajukan penolakan ke-3), kontrak otomatis bertransisi ke `disputed` (ST-06) dan dana dibekukan!
     - `approve_release`: hanya sah saat `deliverable_submitted` (belum `released` dan bukan `disputed`). Mengkredit 90% ke dompet talenta, mencatat 10% `platform_fee`, menambah `+75 EXP`, menaikkan `completed_gigs_count`, menerbitkan `SkillBadge` + `VerifiableCertificate` (`TIMU-YYYY-XXXXXX`), dan membatalkan job `auto_release_escrow`.
     - `file_dispute`: sah untuk kedua peran (`employer` / `talent`) saat `funded`, `deliverable_submitted`, atau `revision_requested`. Langsung membekukan dana ke `disputed` (`ST-06`), menyematkan transkrip chat, dan menjadwalkan SLA mediasi CS **72 jam kerja**.
     - `cancel_with_refund`: hanya sah saat `pending_payment` atau (`open` dan `quota_filled == 0`); jika `quota_filled > 0` → HTTP `409 Conflict`.
     - `cancel_shortlist`: hanya sah jika `app.status == 'shortlisted'` dan belum ada kontrak Escrow aktif (`escrow_status != 'refunded'`); jika ada → HTTP `409 Conflict`.
     - **Terminal State Lock**: Kontrak berstatus `released` atau `refunded` bersifat permanen (*immutable*); segala upaya mutasi lanjutan ditolak dengan HTTP `409 Conflict`.

3. **Ekonomi Token & Kuota Tier (`first_quest.rs`)**:
   - **Biaya Token**: Buka kontak/Jemput Bola = `1 Token`; Proyek Individu (`escrow_gig`, `quotaTotal = 1`) = `5 Token`; Proyek Tim (`quotaTotal > 1`, `1..=20`) atau `part_time` / `full_time` = `10 Token`.
   - **Pemotongan Atomik**: Menggunakan transaksi PostgreSQL `UPDATE employer_profiles SET token_balance = token_balance - $cost WHERE user_id = $id AND token_balance >= $cost RETURNING token_balance`. Jika 0 baris terpengaruh → HTTP `402 Payment Required` (`{ "insufficientTokens": true }`). Saldo tidak pernah negatif.
   - **First Quest 5 Langkah**: Bobot EXP `[17, 17, 17, 16, 33]` (Total `100 EXP`). Kelengkapan profil tambahan memberi `+20 EXP` satu kali.
   - **Tier & Pembatasan Kuota Release 1.0**:
     - `Lv 0 Pemula (0–99 EXP)`: maks. **2** lamaran aktif bersamaan.
     - `Lv 1 Rookie (100–249 EXP)`: masuk kuota Rookie Rotation.
     - `Lv 2 Rising (250–499 EXP)`: maks. **5** lamaran aktif, boleh melamar proyek bernilai `> Rp500.000`.
     - `Lv 3 Proven (500–899 EXP)`: maks. **10** lamaran aktif, lencana bintang terverifikasi.
     - `Lv 4 Master (≥ 900 EXP)`: bebas batas lamaran aktif.
   - *(Catatan Mode QA/Demo: pembatasan kuota lamaran & plafon Rp500.000 dapat dikontrol via flag konfigurasi `STRICT_TIER_QUOTAS=true|false` agar test suite lama maupun Release 1.0 keduanya berjalan mulus).*

4. **Blind Discovery & Weighted Ranking (`blind_card.rs`, `ranking.rs`)**:
   - Saat `is_unlocked == false`, DTO `BlindTalentCardData` **secara tipe data** tidak mengizinkan field `revealedIdentity` (`Option<TalentRevealedIdentity>` wajib `None`) dan nomor telepon pribadi (`phone_private`) tidak pernah di-query atau diserialisasi.
   - **Weighted Ranking**: Komponen bidang & skill (maks. 40 + base 20), Tier & EXP (maks. 22), sinyal kepercayaan (`isVerified` +8, `firstQuestCompleted` +5, `isPremium` +3), skor akhir `[50..99]`.
   - **Fair Rookie Rotation**: Talenta dengan `tier_level <= 1 || completed_gigs_count <= 1` dipisahkan dan disisipkan ke posisi indeks `1` (slot #2) dan setiap kelipatan `4` (atau minimal **30%** di baris atas hasil pencarian) dengan `isRookieSpotlight: true`.

### 3.4 Real-Time WebSocket Engine (`/ws`)

Harus mempertahankan kompatibilitas penuh dengan [WorkspaceContext.tsx](src/context/WorkspaceContext.tsx#L454-L530):
- Endpoint: `GET /ws` (upgrade HTTP → WebSocket; di produksi `wss://`).
- **Autentikasi Koneksi**: Mendukung query token (`?token=...` atau session key pada koneksi awal) dan validasi bahwa user merupakan `employer_id` atau `talent_id` pada `conversation_id` saat menerima pesan `room:join`.
- **Protokol Pesan JSON**:
  - Client → Server: `{ "type": "room:join", "conversationId": "<id>" }`
  - Server → Client: `{ "type": "room:joined", "conversationId": "<id>" }`
  - Server → Room Broadcast:
    ```json
    {
      "type": "message:created",
      "message": { "...": "ChatMessage" },
      "contract": { "...": "EscrowContract (opsional)" },
      "certificate": { "...": "VerifiableCertificate (opsional)" }
    }
    ```

### 3.5 Background Scheduler Worker (`scheduler/worker.rs`)

Dijalankan oleh `tokio::spawn` bersama server Axum menggunakan tabel `scheduled_jobs` di PostgreSQL dengan **`FOR UPDATE SKIP LOCKED`** (aman jika suatu saat dijalankan lebih dari 1 container):

| Jenis Job | Pemicu | Batas Waktu | Aksi Otomatis Sistem |
| :--- | :--- | :--- | :--- |
| `auto_release_escrow` | Talenta submit hasil kerja (`ST-04`) | **72 jam (3×24 jam)** | Jika status masih `deliverable_submitted` & belum ada dispute → jalankan transaksi `release` 90% ke talenta, 10% fee, terbit `+75 EXP`, Badge, Sertifikat, & Audit Log |
| `auto_refund_unlock_token` | UMKM buka kontak talenta (`1 Token`) | **48 jam (2×24 jam)** | Cek apakah talenta sudah mengirim minimal 1 pesan balasan di `conversation_id`. Jika 0 balasan → kembalikan `+1 Token` ke `token_ledger` dengan alasan *Auto-Refund 2x24 jam* |
| `auto_refund_open_project` | Proyek tayang (`ST-02`) | **7 hari kerja** | Jika status masih `open`, `quota_filled == 0`, dan `applications` berjumlah 0 (atau belum ada yang sesuai) → tutup proyek, kembalikan `5/10 Token` dan refund dana Escrow 100% |
| `dispute_sla_reminder` | Sengketa diajukan (`ST-06`) | **72 jam kerja** | Menandai tiket mediasi sebagai prioritas CS untuk keputusan final rilis/refund |

---

## 4. Desain Database PostgreSQL, Enkripsi PII, & Append-Only Audit Log

### 4.1 Entitas Multi-Tenant & Isolasi Dual-Mode

Satu `users.id` dapat memiliki **1 baris di `talent_profiles`** dan/atau **1 baris di `employer_profiles`**. Seluruh data transaksi terikat pada `user_id` dan `role_context` yang aktif:
- **Sisi Talenta**: `talent_profiles`, `talent_identities_encrypted`, `applications`, `wallet_transactions`, `skill_badges`.
- **Sisi UMKM**: `employer_profiles`, `opportunities`, `talent_unlocks`, `token_ledger`.
- **Bersama (Dua Pihak)**: `escrow_contracts`, `dispute_reports`, `conversations`, `chat_messages`, `verifiable_certificates`, `reviews`, `payment_intents`.

### 4.2 Skema Tabel Inti PostgreSQL (Ringkasan DDL)

```sql
-- 1. Pengguna Inti & Dual-Mode Flags
CREATE TABLE users (
    id                  TEXT PRIMARY KEY,
    email_hash          TEXT UNIQUE NOT NULL,         -- SHA-256 lowercase email untuk lookup login
    email_enc           BYTEA NOT NULL,               -- AES-256-GCM encrypted email
    password_hash       TEXT,                         -- Argon2id (null jika Google SSO / demo)
    auth_provider       TEXT NOT NULL DEFAULT 'local',-- local | google | demo
    email_verified      BOOLEAN NOT NULL DEFAULT FALSE,
    full_name           TEXT NOT NULL,
    avatar_s3_key       TEXT,
    avatar_url          TEXT NOT NULL DEFAULT '',
    active_mode         TEXT NOT NULL CHECK (active_mode IN ('talent', 'employer')),
    has_talent_profile  BOOLEAN NOT NULL DEFAULT FALSE,
    has_employer_profile BOOLEAN NOT NULL DEFAULT FALSE,
    easy_mode           BOOLEAN NOT NULL DEFAULT FALSE,
    birth_year          INT,                          -- Jika usia >= 45 saat daftar UMKM -> easy_mode = true
    country_code        TEXT NOT NULL DEFAULT 'ID',
    city                TEXT NOT NULL DEFAULT 'Bandung',
    lat                 DOUBLE PRECISION NOT NULL DEFAULT -6.9175,
    lng                 DOUBLE PRECISION NOT NULL DEFAULT 107.6191,
    timezone            TEXT NOT NULL DEFAULT 'UTC+7',
    preferred_currency  TEXT NOT NULL DEFAULT 'IDR' CHECK (preferred_currency IN ('USD','IDR','EUR','GBP','SGD')),
    preferred_locale    TEXT NOT NULL DEFAULT 'id' CHECK (preferred_locale IN ('en','id')),
    theme_preference    TEXT NOT NULL DEFAULT 'light' CHECK (theme_preference IN ('light','dark')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PII Terenkripsi AES-256-GCM (Terpisah dari Profil Publik)
CREATE TABLE user_pii_vault (
    user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    phone_private_enc   BYTEA,                        -- AES-256-GCM(nonce || ciphertext || tag)
    ktp_number_enc      BYTEA,                        -- Nomor identitas KTP terenkripsi AES-256-GCM
    ktp_s3_key          TEXT,                         -- S3 Private key foto KTP verifikasi
    key_version         INT NOT NULL DEFAULT 1,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Profil Talenta Publik (Bebas PII untuk Blind Discovery)
CREATE TABLE talent_profiles (
    user_id                     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    candidate_code              TEXT UNIQUE NOT NULL, -- Mis. TM-5190
    category                    TEXT NOT NULL,
    education_detail            TEXT NOT NULL DEFAULT '',
    experience_summary          TEXT NOT NULL DEFAULT '',
    has_no_formal_experience    BOOLEAN NOT NULL DEFAULT FALSE,
    career_field                TEXT NOT NULL,
    interests                   JSONB NOT NULL DEFAULT '[]'::jsonb,
    top_skills                  JSONB NOT NULL DEFAULT '[]'::jsonb,
    work_modes                  JSONB NOT NULL DEFAULT '["remote"]'::jsonb,
    bootcamp_history            TEXT NOT NULL DEFAULT '',
    portfolio_url               TEXT NOT NULL DEFAULT '',
    linkedin_url                TEXT NOT NULL DEFAULT '',
    headline                    TEXT NOT NULL DEFAULT '',
    exp_points                  INT NOT NULL DEFAULT 0 CHECK (exp_points >= 0),
    tier_level                  INT NOT NULL DEFAULT 0 CHECK (tier_level BETWEEN 0 AND 4),
    first_quest_completed       BOOLEAN NOT NULL DEFAULT FALSE,
    profile_completion_exp_awarded BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified                 BOOLEAN NOT NULL DEFAULT FALSE,
    is_premium                  BOOLEAN NOT NULL DEFAULT FALSE,
    completed_gigs_count        INT NOT NULL DEFAULT 0 CHECK (completed_gigs_count >= 0),
    avatar_palette              TEXT NOT NULL DEFAULT '#4F46E5',
    last_active_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Profil UMKM & Saldo Token
CREATE TABLE employer_profiles (
    user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    business_name       TEXT NOT NULL,
    industry            TEXT NOT NULL,
    city                TEXT NOT NULL,
    country_code        TEXT NOT NULL DEFAULT 'ID',
    timezone            TEXT NOT NULL DEFAULT 'UTC+7',
    token_balance       INT NOT NULL DEFAULT 3 CHECK (token_balance >= 0),
    is_verified         BOOLEAN NOT NULL DEFAULT FALSE,
    is_premium          BOOLEAN NOT NULL DEFAULT FALSE,
    premium_expires_at  TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Catatan Unlock Kontak (1 Token) + Status Balasan 2x24 Jam
CREATE TABLE talent_unlocks (
    id                  TEXT PRIMARY KEY,             -- '{employer_id}_{talent_id}'
    employer_id         TEXT NOT NULL REFERENCES users(id),
    talent_id           TEXT NOT NULL REFERENCES users(id),
    tokens_spent        INT NOT NULL DEFAULT 1,
    talent_replied      BOOLEAN NOT NULL DEFAULT FALSE,
    refunded_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (employer_id, talent_id)
);

-- 6. Ledger Mutasi Token (Immutable Ledger)
CREATE TABLE token_ledger (
    id                  TEXT PRIMARY KEY,
    employer_id         TEXT NOT NULL REFERENCES users(id),
    delta               INT NOT NULL,                 -- Negatif (-1/-5/-10) atau Positif (+1/+5/+15/+3)
    reason              TEXT NOT NULL,
    reference_id        TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Proyek / Lowongan UMKM
CREATE TABLE opportunities (
    id                  TEXT PRIMARY KEY,
    employer_id         TEXT NOT NULL REFERENCES users(id),
    opportunity_type    TEXT NOT NULL CHECK (opportunity_type IN ('escrow_gig','part_time','full_time')),
    title               TEXT NOT NULL,
    description         TEXT NOT NULL,
    deliverable_scope   TEXT NOT NULL,
    career_field        TEXT NOT NULL,
    work_mode           TEXT NOT NULL CHECK (work_mode IN ('remote','onsite','hybrid')),
    city                TEXT NOT NULL,
    lat                 DOUBLE PRECISION NOT NULL,
    lng                 DOUBLE PRECISION NOT NULL,
    timezone            TEXT NOT NULL,
    budget_minor        BIGINT NOT NULL CHECK (budget_minor > 0),
    currency            TEXT NOT NULL CHECK (currency IN ('USD','IDR','EUR','GBP','SGD')),
    deadline            TEXT NOT NULL,
    quota_total         INT NOT NULL DEFAULT 1 CHECK (quota_total BETWEEN 1 AND 20),
    quota_filled        INT NOT NULL DEFAULT 0 CHECK (quota_filled >= 0 AND quota_filled <= quota_total),
    is_priority         BOOLEAN NOT NULL DEFAULT FALSE,
    status              TEXT NOT NULL CHECK (status IN ('pending_payment','open','active','awaiting_approval','completed','disputed','closed')),
    publish_token_cost  INT NOT NULL DEFAULT 5,
    escrow_funded_minor BIGINT,
    escrow_payment_ref  TEXT,
    escrow_paid_at      TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Lamaran (Anti-Duplikat Deterministik)
CREATE TABLE applications (
    id                  TEXT PRIMARY KEY,             -- '{opportunity_id}_{talent_id}'
    opportunity_id      TEXT NOT NULL REFERENCES opportunities(id),
    employer_id         TEXT NOT NULL REFERENCES users(id),
    talent_id           TEXT NOT NULL REFERENCES users(id),
    pitch               TEXT NOT NULL,
    portfolio_link      TEXT NOT NULL DEFAULT '',
    status              TEXT NOT NULL CHECK (status IN ('applied','shortlisted','hired','closed')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (opportunity_id, talent_id)
);

-- 9. Kontrak Escrow (Pre-Funded Lock, 90/10 Split, 72h Review Window, Max 2x Revision)
CREATE TABLE escrow_contracts (
    id                          TEXT PRIMARY KEY,
    opportunity_id              TEXT NOT NULL,
    employer_id                 TEXT NOT NULL REFERENCES users(id),
    talent_id                   TEXT NOT NULL REFERENCES users(id),
    title                       TEXT NOT NULL,
    scope_summary               TEXT NOT NULL,
    gross_amount_minor          BIGINT NOT NULL CHECK (gross_amount_minor > 0),
    platform_fee_minor          BIGINT NOT NULL CHECK (platform_fee_minor >= 0),
    net_talent_minor            BIGINT NOT NULL CHECK (net_talent_minor > 0),
    currency                    TEXT NOT NULL CHECK (currency IN ('USD','IDR','EUR','GBP','SGD')),
    escrow_provider             TEXT NOT NULL CHECK (escrow_provider IN ('sandbox_simulator','stripe_connect_express','regional_psp')),
    escrow_status               TEXT NOT NULL CHECK (escrow_status IN ('pending_funding','funded','deliverable_submitted','revision_requested','released','disputed','refunded')),
    provider_payment_intent_id  TEXT NOT NULL,
    deliverable_url             TEXT NOT NULL DEFAULT '',
    deliverable_s3_key          TEXT,
    deliverable_note            TEXT NOT NULL DEFAULT '',
    deliverable_submitted_at    TIMESTAMPTZ,
    review_deadline_at          TIMESTAMPTZ,
    revision_count              INT NOT NULL DEFAULT 0 CHECK (revision_count BETWEEN 0 AND 2),
    revision_notes              JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (platform_fee_minor + net_talent_minor = gross_amount_minor)
);

-- 10. Laporan Sengketa Dua Arah
CREATE TABLE dispute_reports (
    id                      TEXT PRIMARY KEY,
    contract_id             TEXT UNIQUE NOT NULL REFERENCES escrow_contracts(id),
    opportunity_id          TEXT,
    reported_by_user_id     TEXT NOT NULL REFERENCES users(id),
    reported_by_role        TEXT NOT NULL CHECK (reported_by_role IN ('employer','talent')),
    reason                  TEXT NOT NULL,
    chronology              TEXT NOT NULL,
    evidence_file_name      TEXT,
    evidence_s3_key         TEXT,
    evidence_url            TEXT,
    chat_transcript_attached BOOLEAN NOT NULL DEFAULT TRUE,
    conversation_id         TEXT,
    status                  TEXT NOT NULL CHECK (status IN ('under_review','resolved')),
    resolution_note         TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at             TIMESTAMPTZ
);

-- 11. Ruang Chat & Pesan
CREATE TABLE conversations (
    id                  TEXT PRIMARY KEY,
    employer_id         TEXT NOT NULL REFERENCES users(id),
    talent_id           TEXT NOT NULL REFERENCES users(id),
    contract_id         TEXT REFERENCES escrow_contracts(id),
    last_message_preview TEXT NOT NULL DEFAULT '',
    last_message_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE chat_messages (
    id                      TEXT PRIMARY KEY,
    conversation_id         TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id               TEXT NOT NULL,            -- user_id atau 'system'
    sender_name             TEXT NOT NULL,
    body                    TEXT NOT NULL,
    attachment_url          TEXT,
    attachment_s3_key       TEXT,
    shared_contact_payload  JSONB,
    read_at                 TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Dompet Talenta, Sertifikat, Badge, Review, & Langganan
CREATE TABLE wallet_transactions (
    id                  TEXT PRIMARY KEY,
    talent_id           TEXT NOT NULL REFERENCES users(id),
    contract_id         TEXT REFERENCES escrow_contracts(id),
    tx_type             TEXT NOT NULL CHECK (tx_type IN ('escrow_release','platform_fee','withdrawal')),
    description         TEXT NOT NULL,
    amount_minor        BIGINT NOT NULL CHECK (amount_minor > 0),
    currency            TEXT NOT NULL CHECK (currency IN ('USD','IDR','EUR','GBP','SGD')),
    status              TEXT NOT NULL CHECK (status IN ('pending','available','completed')),
    payout_destination  TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE verifiable_certificates (
    id                  TEXT PRIMARY KEY,
    verification_code   TEXT UNIQUE NOT NULL,         -- Format: TIMU-YYYY-XXXXXX
    contract_id         TEXT UNIQUE NOT NULL REFERENCES escrow_contracts(id),
    talent_id           TEXT NOT NULL REFERENCES users(id),
    talent_name         TEXT NOT NULL,
    employer_id         TEXT NOT NULL REFERENCES users(id),
    business_name       TEXT NOT NULL,
    project_title       TEXT NOT NULL,
    skills_validated    JSONB NOT NULL DEFAULT '[]'::jsonb,
    audit_hash          TEXT NOT NULL,                -- Tautan integritas audit log untuk QR Code
    issued_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE skill_badges (
    id                      TEXT PRIMARY KEY,
    talent_id               TEXT NOT NULL REFERENCES users(id),
    badge_name              TEXT NOT NULL,
    career_field            TEXT NOT NULL,
    earned_from_contract_id TEXT NOT NULL REFERENCES escrow_contracts(id),
    awarded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reviews (
    id                  TEXT PRIMARY KEY,
    contract_id         TEXT NOT NULL REFERENCES escrow_contracts(id),
    reviewer_id         TEXT NOT NULL REFERENCES users(id),
    reviewee_id         TEXT NOT NULL REFERENCES users(id),
    rating              INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment             TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (contract_id, reviewer_id)
);

CREATE TABLE subscriptions (
    id                          TEXT PRIMARY KEY,
    user_id                     TEXT NOT NULL REFERENCES users(id),
    plan_type                   TEXT NOT NULL CHECK (plan_type IN ('talent_premium','employer_premium','verification_badge')),
    status                      TEXT NOT NULL CHECK (status IN ('active','cancelled')),
    amount_minor                BIGINT NOT NULL,
    currency                    TEXT NOT NULL,
    current_period_end          TIMESTAMPTZ NOT NULL,
    provider_subscription_id    TEXT NOT NULL,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Payment Intents & Midtrans Webhook Idempotency
CREATE TABLE payment_intents (
    id                      TEXT PRIMARY KEY,         -- order_id yang dikirim ke Midtrans
    user_id                 TEXT NOT NULL REFERENCES users(id),
    purpose                 TEXT NOT NULL CHECK (purpose IN ('escrow_opportunity','escrow_contract','token_pack','subscription','withdrawal')),
    reference_id            TEXT NOT NULL,            -- opportunity_id / contract_id / pack_id / plan_type
    provider                TEXT NOT NULL,            -- midtrans_sandbox | midtrans_prod | sandbox_simulator | stripe_connect
    amount_minor            BIGINT NOT NULL CHECK (amount_minor > 0),
    currency                TEXT NOT NULL,
    status                  TEXT NOT NULL CHECK (status IN ('pending','captured','settled','failed','expired','refunded')),
    snap_token              TEXT,
    redirect_url            TEXT,
    payment_type            TEXT,                     -- qris | bank_transfer | gopay | simulator
    va_numbers              JSONB,
    provider_transaction_id TEXT,
    raw_metadata            JSONB NOT NULL DEFAULT '{}'::jsonb,
    expires_at              TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payment_webhook_events (
    id                  TEXT PRIMARY KEY,
    provider            TEXT NOT NULL,
    order_id            TEXT NOT NULL,
    transaction_status  TEXT NOT NULL,
    signature_verified  BOOLEAN NOT NULL,
    idempotency_key     TEXT UNIQUE NOT NULL,         -- '{order_id}:{transaction_status}:{status_code}'
    payload             JSONB NOT NULL,
    processed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Background Scheduler Queue
CREATE TABLE scheduled_jobs (
    id                  UUID PRIMARY KEY,
    job_type            TEXT NOT NULL,
    target_id           TEXT NOT NULL,
    run_at              TIMESTAMPTZ NOT NULL,
    status              TEXT NOT NULL CHECK (status IN ('pending','processing','completed','cancelled','failed')),
    attempts            INT NOT NULL DEFAULT 0,
    last_error          TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_scheduled_jobs_due ON scheduled_jobs (status, run_at) WHERE status = 'pending';

-- 15. Append-Only Immutable Audit Log (WIB / UTC+7)
CREATE TABLE audit_logs (
    seq_id              BIGSERIAL PRIMARY KEY,
    event_id            UUID UNIQUE NOT NULL,
    actor_user_id       TEXT,
    actor_role          TEXT,
    entity_type         TEXT NOT NULL,                -- opportunity | escrow_contract | token_ledger | wallet | dispute | payment
    entity_id           TEXT NOT NULL,
    action              TEXT NOT NULL,                -- STATE_TRANSITION | TOKEN_DEDUCT | ESCROW_RELEASE | DISPUTE_FREEZE | ...
    before_state        JSONB,
    after_state         JSONB NOT NULL,
    prev_hash           TEXT NOT NULL,                -- SHA-256 entry sebelumnya (tamper-evident chain)
    entry_hash          TEXT NOT NULL,                -- SHA-256(seq + event + entity + action + after_state + prev_hash + wib_ts)
    occurred_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    occurred_at_wib     TEXT NOT NULL                 -- Format ISO-8601 +07:00 eksplisit
);

-- Proteksi Database: Larang UPDATE dan DELETE pada tabel audit_logs (PostgreSQL penuh / RDS)
CREATE OR REPLACE FUNCTION forbid_audit_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only and immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_no_update
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation();
```

### 4.3 Skema Enkripsi PII (AES-256-GCM)

- **Algoritma**: `AES-256-GCM` (*Authenticated Encryption with Associated Data*).
- **Kunci Master (256-bit)**: Disuntikkan melalui `PII_ENCRYPTION_KEY_B64` (dari AWS Secrets Manager / SSM Parameter Store SecureString, bukan di `.env` Git).
- **Format Penyimpanan**: `[12-byte random CSPRNG nonce] || [ciphertext] || [16-byte GCM authentication tag]`, dengan **AAD (Additional Authenticated Data)** berisi `user_id` agar *ciphertext* milik satu user tidak dapat dipindah ke baris user lain.
- **Data yang Wajib Dienkripsi *At-Rest***: `phone_private`, `ktp_number`, `email` (dengan `email_hash` SHA-256 terpisah untuk pencarian login), serta payload sensitif kontak WhatsApp sebelum persetujuan opt-in.

---

## 5. Katalog Lengkap API & Kontrak Data

### 5.1 Konvensi Global & Kompatibilitas Frontend

- **Format JSON**: Seluruh field DTO menggunakan `camelCase` agar identik dengan `src/types/timu.ts`.
- **Format Error Seragam**: `{ "error": "<pesan ramah pengguna ID/EN>", "code": "<MACHINE_CODE>", "insufficientTokens": false }` dengan HTTP status tepat (`400`, `401`, `402`, `403`, `404`, `409`, `500`).
- **Autentikasi Transisi**:
  - Jika `Authorization: Bearer <JWT>` dikirim → validasi signature JWT / Firebase JWKS (`uid`, `email_verified`).
  - Jika mode demo aktif (`ALLOW_DEMO_SESSION=true`) dan header `x-timu-session` dikirim → sanitasi `[a-zA-Z0-9_-]` maks. 64 karakter untuk workspace demo terisolasi.

### 5.2 Daftar Endpoint (24 Endpoint Eksisting + 7 Endpoint Release 1.0)

| Kategori | Method & Path | Fungsi & Aturan Guard Utama |
| :--- | :--- | :--- |
| **Sistem** | `GET /api/health` | Cek konektivitas PostgreSQL, status scheduler, dan `paymentProviders` (`isSandbox`, `regionalProvider`) |
| **Auth (v2)** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google` | Registrasi, login email/sandi (Argon2id), Google SSO; auto-aktifkan `easyMode` jika usia pendaftar UMKM `>= 45` |
| **Workspace** | `GET /api/workspace` | Memuat seluruh state workspace user (menggunakan `buildBlindTalentCard` sehingga talenta terkunci bebas PII) |
| **Workspace** | `POST /api/workspace/preferences` | Simpan `activeMode`, `preferredLocale`, `preferredCurrency`, `themePreference`, `easyMode` |
| **Workspace** | `POST /api/workspace/activate-role` | Opt-in Dual Mode (`role`: `talent` / `employer`); wajib `businessName` + `industry` untuk UMKM; beri starter token jika baru aktivasi |
| **Discovery** | `GET /api/blind-talents` | Daftar kandidat tersanitasi (`BlindTalentCardData`), skor terhitung, dan rotasi Rookie |
| **Talenta** | `POST /api/talent/first-quest` | Validasi 5 langkah `[17,17,17,16,33]`, minimal 3 skill, `>= 1` minat, karier kustom, URL aman, +100 EXP → Rookie Lv 1 |
| **Talenta** | `POST /api/talent/profile` | Update profil, bidang/keahlian/minat kustom, bonus +20 EXP satu kali saat profil lengkap |
| **Talenta** | `POST /api/opportunities/:id/apply` | Lamar proyek (Guard: `status == 'open'`, anti-duplikat `{opp_id}_{talent_id}`, kuota aktif per Tier & plafon > Rp500.000 pada mode strict) |
| **Talenta** | `POST /api/wallet/withdraw` | Tarik saldo tersedia ke Bank (BCA/Mandiri/BRI) atau E-Wallet (GoPay/OVO/DANA); validasi `amountMinor <= availableMinor` & minimal Rp50.000 (`strict` mode) |
| **UMKM** | `POST /api/employer/profile` | Update profil usaha UMKM |
| **UMKM** | `POST /api/employer/unlock-talent` | Jemput Bola: potong **1 Token atomik** (402 jika kurang), buka `revealedIdentity`, buat `Conversation`, jadwalkan job **48h Auto-Refund** |
| **UMKM** | `POST /api/employer/opportunities` | Buat draft proyek (`status = 'pending_payment'` / `ST-01`, belum memotong token) |
| **UMKM** | `POST /api/employer/opportunities/:id/confirm-escrow` | Potong **5 Token** (individu) / **10 Token** (tim/part-time/full-time) secara atomik + inisiasi Escrow **Midtrans** (`ST-01 → ST-02`) |
| **UMKM** | `POST /api/employer/opportunities/:id/cancel-refund` | Batal & refund 100% Escrow jika `pending_payment` atau (`open` dan `quotaFilled == 0`), selain itu `409 Conflict` |
| **Pelamar** | `POST /api/applications/:id/open-chat` | Buka chat pelamar dengan biaya 0 Token (tercakup biaya tayang proyek) |
| **Pelamar** | `PATCH /api/applications/:id/status` | Ubah status (`applied`/`shortlisted`/`hired`/`closed`); tolak pembatalan shortlist (`409`) jika kontrak Escrow sudah aktif |
| **Escrow** | `POST /api/contracts/fund` | Buka kontrak Escrow (90% net / 10% fee), set `active`, naikkan `quotaFilled`, set lamaran `hired`, sisipkan pesan sistem |
| **Escrow** | `POST /api/contracts/:id/deliverable` | Unggah hasil kerja (Guard: `funded`/`revision_requested`, tolak `pending_funding` 409), set batas **+72 jam**, jadwalkan `auto_release_escrow` |
| **Escrow** | `POST /api/contracts/:id/revision` | Minta revisi (wajib catatan min. 5 karakter, maks. **2x revisi**; penolakan ke-2 memicu `disputed` / `ST-06`) |
| **Escrow** | `POST /api/contracts/:id/dispute` | Laporan sengketa dua arah (`employer`/`talent`), lampirkan bukti & transkrip chat otomatis, bekukan dana ke `disputed` |
| **Escrow** | `POST /api/contracts/:id/release` | Pencairan atomik 90% ke dompet talenta, 10% platform fee, `+75 EXP`, `SkillBadge`, `VerifiableCertificate`, & Audit Log |
| **Escrow (v2)** | `POST /api/contracts/:id/review` | Tukar rating bintang `1..5` + ulasan setelah kontrak `released` (`ST-05`) |
| **Chat** | `POST /api/conversations/:id/messages` | Simpan pesan + lampiran, dukung opt-in share WA (dekripsi `phone_private`), tandai `talent_replied=true` (batalkan refund 48h), broadcast `/ws` |
| **Billing** | `POST /api/billing/tokens` | Checkout paket token (`pack_1`, `pack_5`, `pack_15`) via **Midtrans Snap/Core** atau `SandboxSimulator` |
| **Billing** | `POST /api/billing/subscription` | Checkout langganan 30 hari (`talent_premium`, `employer_premium` +5 bonus token, `verification_badge`) |
| **Payment (v2)** | `GET /api/payments/:orderId/status` | Polling status `payment_intents` (untuk checkout Midtrans Snap/QRIS/VA async) |
| **Webhook (v2)** | `POST /api/webhooks/midtrans` | Endpoint publik penerima notifikasi Midtrans (verifikasi **SHA-512** + idempotency + proses `settlement`/`expire`/`refund`) |
| **Upload (v2)** | `POST /api/uploads/presign`, `GET /api/uploads/presign` | Generate **S3 Presigned PUT/GET URL** untuk avatar, dokumen KTP, hasil kerja, & bukti sengketa |
| **Publik** | `GET /api/certificates/:code` | Verifikasi publik sertifikat `TIMU-YYYY-XXXXXX` (tanpa login, mengembalikan hash integritas audit log, bebas enumerasi) |

---

## 6. Arsitektur Cloud AWS Mandiri (*Lean Production Architecture*)

### 6.1 Diagram Topologi Sistem Cloud & Payment

```mermaid
flowchart LR
    U["Pengguna / PWA (Desktop & Mobile)"] -->|HTTPS TLS 1.3| FE["Frontend React + Vite (Vercel / S3+CloudFront)"]
    FE -->|REST API & WSS /ws| RP["Reverse Proxy Caddy / ALB (TLS 1.3)"]
    RP -->|Port 8080| RUST["AWS EC2 (Docker: Rust Axum API + WS + Tokio Scheduler)"]

    RUST -->|SQLx TLS + SELECT FOR UPDATE| DB[("PostgreSQL: AWS RDS / Aurora DSQL")]
    RUST -->|Presigned URL & IAM Role| S3["Amazon S3 Private Bucket (Block Public Access + SSE-S3/KMS)"]
    RUST -->|Get Parameters / Keys| SSM["AWS SSM Parameter Store / Secrets Manager"]
    RUST -->|JSON Structured Logs| CW["Amazon CloudWatch Logs & Alarms"]

    RUST -->|Snap / Core API| MT["Midtrans Sandbox / Production API"]
    MT -->|POST /api/webhooks/midtrans (SHA-512)| RP
```

### 6.2 Spesifikasi Komponen AWS & Praktik Keamanan Wajib

1. **Compute — Amazon EC2 (Mockup Awal → Produksi Ringan)**
   - **Instance**: 1 instance **Graviton (`t4g.small` / `t4g.micro`)** atau **`t3.micro`/`t3.small`** di region terdekat Indonesia (`ap-southeast-3` Jakarta atau `ap-southeast-1` Singapura).
   - **Container Runtime**: Docker menjalankan 1 image Rust hasil *multi-stage build* (binary statis/minimal ~25–40 MB, pemakaian RAM operasional rendah) + **Caddy** sebagai reverse proxy TLS otomatis (Let's Encrypt) untuk mendukung `https://` dan `wss://` (dibutuhkan untuk webhook Midtrans & PWA).
   - **Hardening EC2**:
     - Wajib mengaktifkan **IMDSv2** (`HttpTokens=required`, dan jika container memakai mode bridge, atur `HttpPutResponseHopLimit=2` agar IAM credential container tidak gagal/timeout).
     - Jangan membuka port SSH `22` ke `0.0.0.0/0`; gunakan **AWS Systems Manager (SSM) Session Manager** lewat IAM Role `AmazonSSMManagedInstanceCore`.
     - **Peringatan Biaya T3/T4g**: Instance `t3`/`t4g` memakai *unlimited CPU credit mode* secara default (bisa menagih biaya tambahan jika CPU rata-rata 24 jam melewati baseline). Untuk tahap mockup, pantau metrik CPUCreditBalance atau atur ke *standard mode* bila beban tidak boleh melebihi batas gratis.

2. **Database — PostgreSQL di AWS (Perbandingan Opsi)**
   - **Opsi A (Direkomendasikan untuk Fitur Penuh Release 1.0 & Trigger Audit Log): Amazon RDS for PostgreSQL**
     - Menyediakan **Community PostgreSQL penuh**, mendukung **Trigger & Stored Procedure** (kunci utama untuk mengaktifkan `trg_audit_logs_no_update` langsung di level database), mendukung `LISTEN/NOTIFY`, dan transaksi ACID penuh.
     - Tersedia kredit AWS Free Tier untuk akun baru ($100 saat daftar + hingga $100 tambahan, berlaku 12 bulan untuk layanan eligible termasuk RDS/Aurora), setelah itu instance kecil mulai sekitar ~$15/bulan. Membutuhkan penempatan di VPC privat (Security Group hanya mengizinkan port `5432` dari Security Group EC2).
   - **Opsi B (Alternatif Paling Hemat / *Always Free* Mockup Tanpa Kelola Server): Amazon Aurora DSQL**
     - *Serverless operations* (tanpa kelola VPC atau instance, *scale-to-zero* instan, *PostgreSQL wire-compatible* untuk driver `SQLx`), dengan kuota **Always Free: 100.000 DPUs/bulan + 1 GB storage**.
     - **Catatan Batasan Penting**: Aurora DSQL **tidak mendukung** trigger/stored procedure, ekstensi (`pgvector`, `PostGIS`, `pg_trgm`), maupun `LISTEN/NOTIFY`. Jika memakai Aurora DSQL di tahap mockup awal, proteksi *append-only* pada `audit_logs` ditegakkan melalui hak akses IAM/SQL role (`REVOKE UPDATE, DELETE ON audit_logs`) dan *hash-chaining* di kode Rust.
   - **Opsi C (Alternatif Mockup Lokal Tim)**: Container PostgreSQL 16 di dalam `docker-compose.yml` untuk pengembangan lokal laptop masing-masing kolaborator sebelum *push* ke staging AWS.

3. **Object Storage — Secure Amazon S3 General Purpose Bucket**
   - **Fungsi**: Menyimpan dokumen privat (bukti sengketa `disputes/{contract_id}/...`, foto verifikasi KTP `kyc/{user_id}/...`, lampiran hasil kerja & chat, serta avatar pengguna).
   - **Aturan Keamanan Bucket (Wajib Sejak Pembuatan)**:
     - **Block Public Access**: Aktifkan seluruh 4 pengaturan *Block all public access* di level bucket; matikan ACL dengan **`BucketOwnerEnforced`**.
     - **Enkripsi *At-Rest***: Aktifkan enkripsi default saat pembuatan bucket (**SSE-S3** gratis sebagai baseline, atau **SSE-KMS** dengan *Bucket Key* untuk dokumen sengketa/KTP agar pemakaian kunci tercatat di CloudTrail).
     - **Enkripsi *In-Transit***: Pasang Bucket Policy eksplisit `Effect: Deny` untuk semua `s3:*` apabila kondisi `aws:SecureTransport == false`.
     - **IAM Least Privilege + Condition Keys**: Role EC2 hanya diberi izin `s3:PutObject`, `s3:GetObject` pada prefix tertentu di ARN bucket tersebut, disertai condition key (`aws:SourceAccount`, `aws:SourceArn` bila diakses layanan AWS).
     - **Akses Pengguna via Presigned URL**: Klien tidak pernah memegang credential AWS; backend Rust memvalidasi kepemilikan kontrak/dispute terlebih dahulu sebelum menerbitkan Presigned `PUT` (maks. 5–10 MB, MIME `image/jpeg|png|webp|application/pdf`) atau Presigned `GET` (kedaluwarsa 5–15 menit).
     - **Proteksi Integritas & Retensi**: Aktifkan **S3 Versioning**; untuk arsip bukti sengketa dapat memanfaatkan **S3 Object Lock (Governance/Compliance)** agar bukti mediasi tidak dapat dihapus selama sengketa berlangsung.
     - **Observabilitas & Anti-Tagihan**: Aktifkan **S3 Server Access Logging** (ke bucket log terpisah yang terenkripsi), **AWS CloudTrail Data Events**, **CloudWatch Metrics & Alarms**, serta **Lifecycle Rule `AbortIncompleteMultipartUpload`** (bersihkan upload gagal setelah 1–3 hari).
     - **Implikasi Biaya S3**: Tagihan S3 mencakup kapasitas penyimpanan per storage class, jumlah request (`PUT`/`GET`/`LIST`), transfer data keluar (*data transfer egress*), dan lifecycle transitions (referensi resmi: [Amazon S3 Pricing](https://aws.amazon.com/s3/pricing/) & [S3 Security Best Practices](https://docs.aws.amazon.com/AmazonS3/latest/userguide/security-best-practices.html)).

4. **Secrets, Logs, & Pengendalian Biaya (AWS Mandiri)**
   - Simpan `MIDTRANS_SERVER_KEY`, `PII_ENCRYPTION_KEY_B64`, `JWT_SECRET`, dan `DATABASE_URL` di **AWS SSM Parameter Store (`SecureString`)** atau **AWS Secrets Manager**.
   - Semua resource ditempatkan di **1 Region tunggal** (menghindari biaya *cross-region data transfer*).
   - Pasang **AWS Budgets** dengan alert email pada ambang `$1`, `$5`, dan `$10` sejak hari pertama.

---

## 7. Spesifikasi Lengkap Payment Gateway Midtrans (Sandbox → Production)

### 7.1 Arsitektur `PaymentProvider` Trait

```rust
#[async_trait]
pub trait PaymentProvider: Send + Sync {
    fn kind(&self) -> EscrowProviderKind; // regional_psp | sandbox_simulator | stripe_connect_express
    fn is_sandbox(&self) -> bool;
    async fn create_checkout(&self, req: CheckoutRequest) -> Result<CheckoutResponse, AppError>;
    async fn check_status(&self, order_id: &str) -> Result<ProviderTxStatus, AppError>;
    async fn refund_transaction(&self, order_id: &str, amount_minor: i64, reason: &str) -> Result<RefundResult, AppError>;
    async fn verify_webhook(&self, raw_body: &[u8]) -> Result<VerifiedWebhookEvent, AppError>;
}
```

Aturan pemilihan provider (`resolve_payment_provider(currency)`):
- Jika `currency == IDR` dan `MIDTRANS_SERVER_KEY` tersedia → gunakan **`MidtransAdapter`** (`Sandbox` bila `MIDTRANS_IS_PRODUCTION=false`, mengarah ke `https://app.sandbox.midtrans.com` & `https://api.sandbox.midtrans.com`).
- Jika `currency != IDR` (`USD`, `SGD`, `EUR`, `GBP`) atau `MIDTRANS_SERVER_KEY` kosong → gunakan **`SandboxSimulatorAdapter`** (atau `StripeConnectAdapter` jika `STRIPE_SECRET_KEY` diisi).

### 7.2 Alur End-to-End Transaksi Midtrans (Escrow, Token, & Langganan)

#### Alur A — Setoran Escrow Proyek Pra-Tayang (`ST-01 → ST-02`)
1. UMKM mengisi form proyek → `POST /api/employer/opportunities` menyimpan status **`pending_payment` (`ST-01`)**.
2. UMKM menekan **"Bayar Escrow Wajib & Tayangkan"**:
   - Backend memvalidasi ketersediaan saldo Token (`5 Token` proyek individu / `10 Token` proyek tim). Jika `< token_cost` → tolak HTTP `402` sebelum memanggil Midtrans.
   - Backend membuat baris di `payment_intents` dengan `order_id = "TIMU-ESC-{opp_id}-{timestamp}"`, `gross_amount = budget_minor` (IDR bulat, integer), `status = 'pending'`.
   - Backend memanggil **Midtrans Snap API** (`POST /snap/v1/transactions`) menggunakan header `Authorization: Basic Base64(MIDTRANS_SERVER_KEY + ":")` dengan daftar channel `["qris", "gopay", "shopeepay", "bca_va", "mandiri_va", "bri_va", "bni_va"]` dan `expiry: { unit: "hours", duration: 24 }`.
   - Midtrans mengembalikan `{ token: snap_token, redirect_url }`.
3. **Dua Mode Eksekusi untuk Transisi Frontend**:
   - **Mode Produksi (`MIDTRANS_FLOW_MODE=async_snap`)**: Response mengembalikan `{ paymentIntent, snapToken, redirectUrl, status: "pending_payment" }`. Frontend membuka Snap Popup / QRIS / VA; setelah dibayar, webhook Midtrans mengubah proyek ke `open` (`ST-02`) dan memotong `5/10 Token` secara atomik.
   - **Mode Kompatibel Demo (`MIDTRANS_FLOW_MODE=sync_compatible_sandbox`, khusus sebelum UI frontend ditambah Snap Popup)**: Backend tetap menembak Midtrans Sandbox Snap API agar `order_id` & `snap_token` tercatat nyata di dashboard Midtrans Sandbox, kemudian menandai intent sebagai `sandbox_auto_captured` dan memproses state `open` (`ST-02`) serta token agar UI `WorkspaceContext.tsx` eksisting tetap berjalan lancar tanpa error, sambil tetap mengaktifkan endpoint webhook `/api/webhooks/midtrans` untuk simulasi via Midtrans Simulator.

#### Alur B — Top-Up Paket Token & Langganan 30 Hari
- `pack_1` (Rp10.000), `pack_5` (Rp50.000), `pack_15` (Rp140.000 — hemat 7%).
- `verification_badge` (Rp50.000), `talent_premium` (Rp100.000), `employer_premium` (Rp100.000 + bonus 5 Token).
- **Wajib Server-Side Pricing**: Nominal rupiah dihitung murni oleh backend Rust dari ID paket/plan — backend **tidak pernah memercayai nominal harga dari request body client**.

#### Alur C — Penarikan Dana Talenta (`POST /api/wallet/withdraw`)
- Validasi saldo tersedia (`sum(escrow_release) - sum(withdrawal) >= amount_minor`), validasi minimal `Rp50.000` (pada `STRICT_WITHDRAW_MIN=true`), tujuan rekening (BCA, Mandiri, BRI) atau e-wallet (GoPay, OVO, DANA).
- Di tahap Sandbox/Mockup, penarikan diproses melalui `SandboxDisbursementAdapter` (atau disiapkan integrasi **Midtrans Iris Payout API** untuk produksi) dan dicatat atomik di `wallet_transactions` + `audit_logs`.

### 7.3 Spesifikasi Keamanan Webhook Midtrans (`POST /api/webhooks/midtrans`)

Setiap notifikasi HTTP POST dari Midtrans **wajib** melewati 5 lapis validasi berikut secara berurutan:

1. **Verifikasi Signature Kriptografis (SHA-512)**:
   - Ambil `order_id`, `status_code`, `gross_amount`, dan `signature_key` dari payload JSON Midtrans.
   - Hitung hash di server:
     `expected = SHA512_HEX(order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY)`
   - Bandingkan `expected` dengan `signature_key` menggunakan **`subtle::ConstantTimeEq`** (mencegah *timing attack*). Jika tidak cocok → tolak HTTP `401 Unauthorized` & catat insiden keamanan.
2. **Validasi Nominal & Kepemilikan**:
   - Cocokkan `order_id` di tabel `payment_intents`. Pastikan `gross_amount` (dikonversi aman tanpa float error, mis. parsing string `"250000.00"` ke integer `250000`) sama dengan `payment_intents.amount_minor`.
3. **Idempotency Guard**:
   - Masukkan kunci unik `{order_id}:{transaction_status}:{status_code}` ke `payment_webhook_events`. Jika `UNIQUE constraint` terpicu (webhook duplikat/retry dari Midtrans), langsung kembalikan HTTP `200 OK` tanpa memproses mutasi saldo ulang!
4. **Mapping Status Transaksi Midtrans (Dengan Transaksi SQL `SELECT ... FOR UPDATE`)**:
   - `settlement` atau (`capture` dengan `fraud_status == 'accept'`) → ubah `payment_intents.status = 'settled'`; jalankan aksi bisnis sesuai `purpose` (`ST-01 → ST-02` + potong token, kredit token top-up, atau aktifkan langganan) + tulis `audit_logs`.
   - `pending` → pertahankan status `pending`, simpan `payment_type` & `va_numbers`.
   - `deny`, `cancel`, `expire` → ubah `payment_intents.status = 'failed'|'expired'`; proyek tetap di `pending_payment` (`ST-01`), token tidak terpotong (atau dikembalikan jika sudah ter-hold).
   - `refund` / `partial_refund` → ubah status ke `refunded` dan catat di `audit_logs`.
5. **Reconciliation Fallback**:
   - Jika webhook tertunda, `GET /api/payments/:orderId/status` boleh melakukan active check ke Midtrans `GET /v2/{order_id}/status` dengan guard transaksi database yang sama.

---

## 8. Keamanan Aplikasi & Strategi Pengujian (QA)

### 8.1 Mitigasi Ancaman ("Dirty Dozen" + Financial Security)

1. **Zero Client Trust pada Nominal & Role**: Harga paket, potongan 10%/90%, biaya token 1/5/10, dan ID user selalu diambil dari token/session terautentikasi dan konstanta server.
2. **Isolasi Blind Discovery**: Endpoint publik maupun `/api/workspace` / `/api/blind-talents` dilarang menyertakan `fullName`, `avatarUrl`, `headline`, atau `phonePrivate` untuk kandidat yang belum memiliki baris di `talent_unlocks`.
3. **Anti-Tampering Escrow & Sertifikat**: Kontrak berstatus `released` tidak bisa dimodifikasi lagi (`409`); `/api/certificates/:code` hanya mengizinkan lookup 1 kode spesifik (tanpa endpoint list massal untuk mencegah *scraping*).
4. **Input & URL Sanitization**: Tolak seluruh URL non-`http/https` (`javascript:`, `data:`, `file:`); batasi ukuran payload JSON (512 KB) dan ukuran upload S3 (maks. 10 MB).
5. **Rate Limiting**: Batasi endpoint publik (`/api/auth/*`, `/api/certificates/:code`, `/api/webhooks/midtrans`) per IP menggunakan `tower` rate limiter.

### 8.2 Rencana Pengujian Otomatis (`cargo test` & End-to-End)

| Lapisan Uji | Target Verifikasi |
| :--- | :--- |
| **Domain Unit Tests** | Kalkulasi Escrow 90%/10% across 5 mata uang, pembulatan minor unit, First Quest `[17,17,17,16,33]`, batas maksimal 2x revisi, seluruh guard `ST-01..ST-07`, algoritma Weighted Ranking + Rookie Rotation, sanitasi Blind Card |
| **Crypto & Payment Tests** | Roundtrip enkripsi/dekripsi `AES-256-GCM` + kegagalan AAD mismatch; verifikasi signature `SHA-512` Midtrans valid vs palsu; pengujian *hash-chain* `audit_logs` |
| **Database Concurrency Tests** | Simulasi 10 request konkuren membuka kontak (saldo 1 Token) atau menarik saldo bersamaan → tepat 1 berhasil (`200`), 9 ditolak (`402`/`400`), saldo akhir tetap `>= 0` |
| **Webhook Idempotency Test** | Mengirim payload webhook `settlement` Midtrans 3 kali berturut-turut → saldo token/status proyek hanya berubah 1 kali |
| **API & E2E Flow Verification** | Pengujian alur penuh: 3 akun demo (`talenta@timu.demo`, `umkm@timu.demo`, `dual@timu.demo`) → Opt-in Dual Mode → Jemput Bola 1 Token → Buat Proyek 5/10 Token + Midtrans Sandbox → Fund Escrow → Deliverable → Revisi / Dispute / Release 90% → Verifikasi `/verify/:code` |

---

## 9. Roadmap Eksekusi & Kelengkapan Lampiran HAKI

### 9.1 Pembagian Fase Realistis

- **Fase 1 — Core Backend Rust + PostgreSQL + Midtrans Sandbox + AWS Staging (Target Demo / HAKI Awal)**:
  - Setup proyek Cargo (`backend/`), migrasi SQL PostgreSQL, 24 endpoint kompatibel frontend, WebSocket `/ws`, AES-256 PII cipher, append-only `audit_logs`, `MidtransAdapter` (Snap Sandbox + Webhook SHA-512 dalam mode kompatibel), S3 Presigned URL service, Scheduler 72h/48h, serta deploy Docker di AWS EC2 + DB + S3 Private Bucket.
- **Fase 2 — Full Async Snap & Hardening Produksi**:
  - Koordinasi popup Snap.js di frontend (`MIDTRANS_FLOW_MODE=async_snap`), verifikasi Google SSO JWT penuh di production, pencairan otomatis Midtrans Iris, dashboard admin mediasi CS untuk `ST-06`, serta CloudWatch alarms & CI/CD GitHub Actions.

### 9.2 Artefak Teknis yang Dihasilkan untuk Dokumen HAKI (DJKI)

1. **Diagram Arsitektur Cloud & Keamanan Sistem** (Topologi AWS EC2, PostgreSQL, S3 Private Bucket, TLS 1.3, AES-256-GCM).
2. **Diagram Alur Transaksi Escrow & Payment Gateway** (Sequence Diagram `ST-01..ST-07`, integrasi Midtrans Snap & verifikasi Webhook SHA-512).
3. **Entity-Relationship Diagram (ERD) & Desain Immutable Audit Log**.
4. **Spesifikasi API OpenAPI (`openapi.json` dari `utoipa`)** sebagai dokumentasi antarmuka resmi.
5. **Listing Source Code Terstruktur (`backend/src/`)** beserta hasil uji otomatis (`cargo test`) dan bukti transaksi Sandbox Midtrans.
