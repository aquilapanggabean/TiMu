# PRODUCTION & SECURITY HARDENING — TiMu (Titik Temu) Release 1.0

| Atribut Dokumen | Detail |
| :--- | :--- |
| **Proyek** | TiMu (Titik Temu) — Escrow-Backed P2P Talent & UMKM Marketplace |
| **Versi Target** | Release 1.0 (Transisi Render/Neon → Skala Produksi AWS) |
| **Standar Acuan** | OWASP ASVS 5.0.0 (Level 2), OWASP API Security Top 10:2023, RFC 9700 / OAuth 2.1, UU PDP Indonesia No. 27/2022, ISO/IEC 27001:2022 |
| **Cakupan Audit** | Backend Rust (`Axum 0.7`, `Tokio`, `SQLx 0.8`), Neon PostgreSQL 16, Neon Object Storage (S3), Midtrans Gateway, Docker/Render, & `GRAPH_REPORT.md` |
| **Tanggal Audit** | 16 Desember 2026 |

---

## 1. Ringkasan Eksekutif & Matriks Risiko (Threat Model STRIDE)

Backend **TiMu Release 1.0** telah membangun fondasi keamanan yang kuat untuk tahap *modular monolith* Rust, mencakup enkripsi PII **AES-256-GCM** dengan AAD `user_id` (`pii_cipher.rs`), *hash-chain* `audit_logs` *append-only* berzona waktu WIB (`audit_repo.rs`), verifikasi webhook Midtrans SHA-512 *constant-time* (`midtrans.rs`), *idempotency* pada 7 mutasi finansial (`idempotency.rs`), serta pemisahan probe `/livez` dan `/readyz`.

Namun, sebelum membuka akses publik dengan transaksi uang riil (*real-money escrow*), audit kode menemukan beberapa celah kritis (**P0**) yang harus ditutup—antara lain *fail-open* pada otorisasi WebSocket room, absennya proteksi BOLA pada `POST /api/uploads/presign`, risiko aktifnya `ALLOW_DEMO_SESSION` secara *default*, *spoofing* header `X-Forwarded-For` pada *rate limiter*, serta belum terverifikasinya Google OIDC ID Token via JWKS.

### Matriks Threat Model STRIDE (Marketplace Escrow P2P TiMu)

| Ancaman Spesifik TiMu | Kategori STRIDE | Aset / Endpoint Terdampak | Status Kontrol Saat Ini | Risiko Residual | Prioritas |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Penyalahgunaan `ALLOW_DEMO_SESSION`** | Spoofing / Elevation of Privilege | `middleware/auth.rs`, `ws/hub.rs`, `config.rs` | **Sudah ada** flag env, namun default `true` di `config.rs` | **Kritis** jika lupa di-set `false` di produksi (bypass auth penuh) | **P0** |
| **BOLA pada Upload S3 & Chat WS** | Tampering / Info Disclosure | `POST /api/uploads/presign`, `/ws` (`handle_socket`) | **Parsial**: `GET /api/uploads/presign` sudah ada BOLA; `POST` **belum ada**; WS `is_conversation_participant` `.unwrap_or(true)` (*fail-open*) | **Kritis** (overwrite/inject file bukti sengketa atau KYC user lain; intip chat saat DB error) | **P0** |
| **Double-Spend Token & Penarikan Saldo** | Tampering / Repudiation | `POST /api/employer/unlock-talent`, `POST /api/wallet/withdraw` | **Sudah ada** `Idempotency-Key` & SQL atomik `token_balance >= $cost` | **Sedang**: `Idempotency-Key` bersifat opsional (jika header tidak dikirim, tetap bergantung penuh pada row-lock DB); `withdraw` butuh *pessimistic lock* di `wallet_transactions` | **P0** |
| **Race Condition Auto-Release vs Dispute** | Tampering / Repudiation | `scheduler/worker.rs` (`handle_auto_release`), `POST /api/contracts/:id/dispute`, `release` | **Sudah ada** `FOR UPDATE SKIP LOCKED` pada `scheduled_jobs` | **Tinggi**: Jika `handle_auto_release` dan `file_dispute` berjalan bersamaan tanpa `SELECT ... FOR UPDATE` pada `escrow_contracts`, dana bisa cair saat sengketa masuk | **P0** |
| **Replay / Spoofing Webhook Midtrans** | Spoofing / Tampering | `POST /api/webhooks/midtrans` (`webhooks.rs`, `midtrans.rs`) | **Sudah ada** SHA-512 `ConstantTimeEq`, cek `amount_minor`, & `payment_webhook_events` (`UNIQUE`) | **Sedang**: `partial_refund` menandai seluruh intent `refunded` tanpa rekonsiliasi saldo; `sync_compatible_sandbox` menelan error Midtrans | **P0** |
| **Bypass Blind Discovery (PII Leakage)** | Information Disclosure | `GET /api/blind-talents`, `GET /api/workspace`, `blind_card.rs` | **Sudah ada** `build_blind_talent_card()` stripping PII & `user_pii_vault` terenkripsi | **Rendah–Sedang**: Perlu jaminan `avatars` di `GET /api/uploads/presign` tidak memuat foto wajah asli kandidat yang masih terkunci | **P1** |
| **Bypass Rate Limit & DoS Memori** | Denial of Service | `middleware/rate_limit.rs` (`IpRateLimiter`) | **Sudah ada** per-IP in-memory di `/api/auth/*`, `/api/certificates/:code`, `/api/webhooks/midtrans` | **Tinggi**: Memercayai IP paling kiri `x-forwarded-for` (mudah di-spoof); tidak terdistribusi jika multi-instans; endpoint `/api/uploads/presign` & `/ws` belum di-rate-limit | **P1** |

---

## 2. Audit Celah Implementasi Saat Ini (Berdasarkan Kode & `GRAPH_REPORT.md`)

Bagian ini memisahkan secara tegas antara kontrol yang **sudah terimplementasi** dan **celah aktual** yang ditemukan pada berkas sumber backend Rust.

### 2.1 Ringkasan Temuan Celah Kode Sumber

| # | Lokasi File & Fungsi | Status Saat Ini | Celah Keamanan / Arsitektur yang Ditemukan |
| :- | :--- | :--- | :--- |
| **G-01** | `backend/src/config.rs` (`AppConfig::from_env`) & `middleware/auth.rs` | Dual-Auth (`Bearer JWT` + `x-timu-session`) | `ALLOW_DEMO_SESSION` ber-default `true`. Jika di-deploy ke produksi tanpa eksplisit menyetel `false`, siapa pun bisa mengakses workspace atau membuat akun demo tanpa autentikasi. |
| **G-02** | `backend/src/presentation/routes/uploads.rs` (`presign_upload`) | BOLA hanya ada di `presign_download` (`GET`) | `presign_upload` (`POST`) tidak memverifikasi kepemilikan `req.reference_id`. Penyerang dapat meminta Presigned PUT URL untuk `disputes/{contract_id_korban}/...` atau `kyc/{user_id_korban}/...`. Selain itu, `Content-Length` tidak dikunci (*signed*) di Presigned PUT URL sehingga klien bisa mengunggah file >10 MB meski mengirim `contentLengthBytes: 100` di JSON. |
| **G-03** | `backend/src/infrastructure/ws/hub.rs` (`handle_socket`) | WS auth via `Authorization` / frame `auth` + Ping/Pong 30s | Pada `room:join`, kode menulis `state.is_conversation_participant(&room_id, uid).await.unwrap_or(true)` — ini adalah **fail-open**. Jika query DB timeout/error, penyerang otomatis diizinkan bergabung ke ruang chat milik orang lain. |
| **G-04** | `backend/src/presentation/routes/auth.rs` (`google_auth`) & `state.rs` | Login lokal Argon2id + JWT `jsonwebtoken` | `google_auth` perlu memverifikasi **Google OIDC ID Token** menggunakan public key **JWKS** Google (`https://www.googleapis.com/oauth2/v3/certs`), memeriksa `aud`, `iss`, `exp`, dan `email_verified == true`. Selain itu, JWT berumur panjang (7 hari) tanpa *refresh token rotation* dan tanpa mekanisme *revocation* saat logout/kompromi akun. |
| **G-05** | `backend/src/presentation/middleware/rate_limit.rs` (`extract_client_ip`) | In-memory `IpRateLimiter` (`HashMap`) | 1) Mengambil IP pertama dari `x-forwarded-for` (bisa dipalsukan klien dengan mengirim header palsu `X-Forwarded-For: 1.2.3.4`). 2) State in-memory tidak dibagi antar-instans saat *horizontal scaling* di Render/AWS. 3) Endpoint sensitif (`/api/uploads/presign`, `/api/wallet/withdraw`, `/ws`) belum dibatasi. |
| **G-06** | `backend/src/infrastructure/crypto/pii_cipher.rs` (`PiiCipher`) | AES-256-GCM + AAD `user_id` | Hanya memegang satu kunci statis `key: [u8; 32]` dari `PII_ENCRYPTION_KEY_B64`. Kolom `user_pii_vault.key_version` sudah ada di `0001_init.sql`, namun belum dimanfaatkan untuk *key rotation* maupun *envelope encryption* (KMS). |
| **G-07** | `backend/src/infrastructure/db/audit_repo.rs` (`append_audit_log`) | `pg_advisory_xact_lock(918273645)` + SHA-256 chain WIB | Menggunakan `pg_advisory_xact_lock` sudah **aman** untuk PgBouncer *transaction mode* (otomatis dilepas saat commit/rollback). Namun, satu *lock ID* global `918273645` menserialisasi seluruh transaksi mutasi finansial di seluruh platform, berisiko memicu antrean *lock* tinggi dan timeout saat trafik naik. |
| **G-08** | `backend/src/presentation/middleware/idempotency.rs` & `0002_idempotency_keys.sql` | Lease 5 menit, retensi 24 jam, simpan `response_body` JSONB | Penghapusan baris kedaluwarsa (`expires_at <= NOW()`) hanya terjadi *on-demand* saat kunci yang sama dipanggil ulang. Tidak ada *background pruning job* di `scheduler/worker.rs`, sehingga tabel `idempotency_keys` (yang menyimpan JSON hingga 2 MB/baris) akan terus membengkak (*table bloat*). |
| **G-09** | `backend/Dockerfile` | Multi-stage `rust:1-bookworm` → `debian:bookworm-slim` | Kontainer runtime berjalan sebagai **`root`**, tidak menggunakan *pinned image digest* (`@sha256:...`), dan belum memiliki *security scanning* (`cargo-audit` / `cargo-deny`) atau SBOM. |
| **G-10** | `graphify-out/GRAPH_REPORT.md` (*Import Cycles*) | 3 siklus ketergantungan 2-file terdeteksi | 1) `ws/hub.rs ↔ presentation/state.rs`<br>2) `payment/midtrans.rs ↔ payment/mod.rs`<br>3) `payment/mod.rs ↔ payment/sandbox.rs`<br>Siklus `ws/hub.rs ↔ state.rs` melanggar batas *Clean Architecture* (lapisan *infrastructure* mengimpor lapisan *presentation*). |
| **G-11** | `backend/src/presentation/routes/mod.rs` (`build_router`) | CORS, `DefaultBodyLimit` 512 KB, `TraceLayer` | Belum menyuntikkan HTTP Security Headers (`Strict-Transport-Security`, `X-Content-Type-Options`, `Content-Security-Policy`, `Referrer-Policy`). |

---

## 3. Hardening Keamanan Aplikasi & Identitas (OWASP ASVS 5.0 & API Top 10)

### 3.1 Transisi Aman Dual-Auth Demo → Production Auth (OAuth 2.1 / RFC 9700)

- **Status Sudah Ada**: Argon2id password hashing, JWT Bearer auth di `middleware/auth.rs`, dan isolasi demo via `ALLOW_DEMO_SESSION`.
- **Rekomendasi Hardening Baru**:
  1. **Fail-Closed `ALLOW_DEMO_SESSION` di Produksi**: Ubah default `parse_bool_env("ALLOW_DEMO_SESSION", false)` di `config.rs`, dan tambahkan *startup guard*: jika `APP_ENV=production` dan `ALLOW_DEMO_SESSION=true`, proses **wajib panic/abort** saat startup.
  2. **Short-Lived Access Token + Rotating Refresh Token**:
     - Turunkan TTL Access Token JWT menjadi **15 menit** (atau ≤ 5–15 menit sesuai profil RFC 9700).
     - Tambahkan tabel `refresh_tokens (id, user_id, token_hash, family_id, expires_at, revoked_at, created_at)` dengan *reuse detection*: jika *refresh token* yang sudah dipakai kembali dikirim, segera cabut seluruh `family_id` (indikasi pencurian token).
     - Kirim *refresh token* dalam `HttpOnly; Secure; SameSite=Strict; Path=/api/auth/refresh` cookie.
  3. **Verifikasi Google OIDC ID Token via JWKS (`POST /api/auth/google`)**:
     - Jangan pernah memercayai email/sub yang dikirim mentah dari frontend. Frontend mengirim `idToken` dari Google Sign-In, lalu backend memverifikasi tanda tangan RS256 terhadap JWKS Google yang di-cache sesuai header `Cache-Control: max-age`.

```rust
// Ringkasan alur verifikasi Google OIDC ID Token di backend/src/presentation/routes/auth.rs
use jsonwebtoken::{decode, decode_header, Algorithm, DecodingKey, Validation};
use serde::Deserialize;

#[derive(Debug, Deserialize)]
struct GoogleIdClaims {
    sub: String,
    email: String,
    email_verified: bool,
    aud: String,
    iss: String,
    exp: usize,
}

pub async fn verify_google_id_token(
    id_token: &str,
    expected_client_id: &str,
    jwks_cache: &GoogleJwksCache, // Fetch & cache https://www.googleapis.com/oauth2/v3/certs
) -> Result<GoogleIdClaims, AppError> {
    let header = decode_header(id_token)
        .map_err(|_| AppError::unauthorized("Header Google ID Token tidak valid."))?;
    let kid = header.kid.ok_or_else(|| AppError::unauthorized("Missing kid in Google JWT."))?;

    let jwk = jwks_cache.get_key(&kid).await?;
    let decoding_key = DecodingKey::from_rsa_components(&jwk.n, &jwk.e)
        .map_err(|_| AppError::unauthorized("Kunci RSA JWKS Google tidak valid."))?;

    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_audience(&[expected_client_id]);
    validation.set_issuer(&["https://accounts.google.com", "accounts.google.com"]);
    validation.validate_exp = true;

    let data = decode::<GoogleIdClaims>(id_token, &decoding_key, &validation)
        .map_err(|_| AppError::unauthorized("Verifikasi Google ID Token gagal."))?;

    if !data.claims.email_verified {
        return Err(AppError::forbidden("Email akun Google belum terverifikasi."));
    }
    Ok(data.claims)
}
```

### 3.2 Rotasi Kunci AES-256-GCM & Envelope Encryption (`user_pii_vault.key_version`)

- **Status Sudah Ada**: Enkripsi AES-256-GCM dengan AAD `user_id` (`pii_cipher.rs`) dan kolom `user_pii_vault.key_version INT NOT NULL DEFAULT 1` (`0001_init.sql`).
- **Rekomendasi Hardening Baru**:
  - **Tahap Render (Multi-Key Ring)**: Ubah `PiiCipher` agar memuat `HashMap<i32, [u8; 32]>` beserta `active_version: i32` (mis. dari `PII_ENCRYPTION_KEYS_JSON` atau `PII_KEY_V1`, `PII_KEY_V2`). Saat `encrypt`, selalu gunakan `active_version` dan simpan versinya di `user_pii_vault.key_version`. Saat `decrypt`, pilih kunci berdasarkan `key_version` baris tersebut. Jalankan *background re-encryption job* bertahap untuk memigrasikan baris versi lama ke versi baru.
  - **Tahap AWS (Envelope Encryption dengan KMS)**: Gunakan AWS KMS CMK untuk membungkus (*wrap*) Data Encryption Key (DEK) per versi kunci, sehingga kunci master tidak pernah meninggalkan KMS dan seluruh dekripsi tercatat di CloudTrail.

### 3.3 Security Headers HTTP, CORS Strict, & Proteksi SSRF

- **Status Sudah Ada**: CORS allowlist dari `CORS_ALLOWED_ORIGINS` dan validasi skema `http`/`https` di `domain/validators.rs`.
- **Rekomendasi Hardening Baru**:
  1. **Security Headers Middleware** di `routes/mod.rs` (via `tower_http::set_header::SetResponseHeaderLayer` atau middleware kustom):
     - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
     - `X-Content-Type-Options: nosniff`
     - `Referrer-Policy: strict-origin-when-cross-origin`
     - `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (untuk API JSON)
     - `Permissions-Policy: geolocation=(), microphone=(), camera=()`
  2. **Proteksi SSRF pada `deliverable_url` & `portfolio_url`**:
     - Jika di masa depan backend melakukan *link preview* / *metadata fetch* pada URL pengguna, wajib terapkan: tolak IP privat/loopback/link-local (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1`, `fc00::/7`), matikan *auto-redirect* di `reqwest::Client`, dan lakukan **IP pinning** setelah resolusi DNS untuk mencegah *DNS rebinding*.

### 3.4 Hardening Upload S3 Private Bucket & Perbaikan BOLA

- **Status Sudah Ada**: Validasi ekstensi/MIME & ukuran di JSON request (`s3_storage.rs`), serta BOLA guard pada `GET /api/uploads/presign`.
- **Rekomendasi Hardening Baru**:
  1. **Tutup BOLA pada `POST /api/uploads/presign` (`uploads.rs`)**: Terapkan pengecekan kepemilikan yang sama dengan `presign_download` sebelum menerbitkan Presigned PUT URL:
     - `kyc` & `avatars`: `ref_part` **wajib** sama dengan `auth.user_id` (abaikan `req.reference_id` dari klien).
     - `disputes` & `deliverables`: query `escrow_contracts` untuk memastikan `auth.user_id` adalah `employer_id` atau `talent_id`.
     - `chat`: query `conversations` untuk memastikan `auth.user_id` adalah partisipan.
  2. **Sign `Content-Length` pada Presigned PUT**: Sertakan `.content_length(req.content_length_bytes)` saat membangun `PutObject` presigned request di `s3_storage.rs` agar S3/Neon Object Storage otomatis menolak (`403 SignatureDoesNotMatch`) jika klien mencoba mengunggah ukuran berbeda.
  3. **Validasi Magic Bytes & Antivirus**: Untuk berkas `kyc`, `disputes`, dan `deliverables`, jalankan verifikasi *magic bytes* (mis. membaca 16 byte pertama via S3 `Range: bytes=0-15` sebelum mengizinkan *attachment* dipakai) dan di tahap AWS aktifkan *event-driven malware scanning* (GuardDuty Malware Protection for S3 atau ClamAV Lambda).
  4. **Perbaiki Fail-Open WebSocket (`ws/hub.rs`)**: Ubah `.unwrap_or(true)` menjadi `.unwrap_or(false)` pada `is_conversation_participant`, dan tolak koneksi tanpa autentikasi saat `allow_demo_session == false`.

---

## 4. Hardening Integritas Finansial, Escrow & Payment Gateway Midtrans

### 4.1 Transisi Aman `sync_compatible_sandbox` → `async_snap`

- **Status Sudah Ada**: `MidtransAdapter` (Snap API + SHA-512 `ConstantTimeEq`), tabel `payment_intents` & `payment_webhook_events`, serta endpoint polling `GET /api/payments/:orderId/status`.
- **Rekomendasi Hardening Baru**:
  1. **Startup Guard Produksi**: Di `config.rs`, jika `MIDTRANS_IS_PRODUCTION=true`, **paksa** `MIDTRANS_FLOW_MODE=async_snap` dan tolak startup jika `MIDTRANS_SERVER_KEY` kosong atau berawalan `SB-`.
  2. **Penanganan Expiry 24 Jam & Rekonsiliasi Status**: Tambahkan *job* berkala di `scheduler/worker.rs` untuk memindai `payment_intents` berstatus `pending` yang telah melewati `expires_at` (atau `created_at < NOW() - INTERVAL '24 hours'`), lakukan active check ke Midtrans `GET /v2/{order_id}/status`, lalu perbarui status ke `settled` atau `expired`.
  3. **Penanganan `partial_refund` & `chargeback` (`webhooks.rs`)**:
     - Pisahkan penanganan `refund` penuh vs `partial_refund` (catat nominal refund di kolom baru `refunded_amount_minor` pada `payment_intents`).
     - Jika terjadi `chargeback` atau `refund` pada proyek yang sudah `active`/`released`, otomatis bekukan akun terkait (`disputed`) dan kirim alert darurat ke tim FinOps/CS.
  4. **Rekonsiliasi Ledger Harian Otomatis**: Jalankan query rekonsiliasi harian yang memverifikasi invarian:
     $$\sum \text{escrow\_contracts.gross\_amount\_minor (funded/released)} = \sum \text{platform\_fee\_minor} + \sum \text{net\_talent\_minor}$$
     serta kesesuaian saldo dompet talenta (`SUM(escrow_release) - SUM(withdrawal) >= 0`).

### 4.2 Pencegahan Race Condition & Double-Payout (Scheduler vs Manual/Dispute)

- **Status Sudah Ada**: `scheduled_jobs` diproses dengan `FOR UPDATE SKIP LOCKED` (`scheduler/worker.rs`).
- **Rekomendasi Hardening Baru**:
  - Di dalam `handle_auto_release` (`worker.rs`), `release_contract`, dan `file_dispute` (`contracts.rs`), **wajib** mengunci baris kontrak terlebih dahulu menggunakan `SELECT escrow_status FROM escrow_contracts WHERE id = $1 FOR UPDATE` di dalam transaksi yang sama, lalu memvalidasi ulang `escrow_status == 'deliverable_submitted'` sebelum mengkredit `wallet_transactions`.
  - Pada `POST /api/wallet/withdraw`, kunci baris `talent_profiles` (`SELECT user_id FROM talent_profiles WHERE user_id = $1 FOR UPDATE`) sebelum menghitung saldo tersedia (`SUM(escrow_release) - SUM(withdrawal)`) agar dua permintaan penarikan paralel tidak dapat lolos bersamaan (*TOCTOU / double-withdrawal*).

### 4.3 Penguatan `idempotency_keys` & Pruning Terjadwal

- **Status Sudah Ada**: Tabel `idempotency_keys` dengan lease 5 menit, retensi 24 jam, dan `Idempotency-Key` middleware pada 7 endpoint finansial.
- **Rekomendasi Hardening Baru**:
  - Tambahkan *pruning task* di `scheduler/worker.rs` (berjalan setiap 1 jam) untuk menghapus baris kedaluwarsa secara bertahap agar tidak memicu *table lock*:
    ```sql
    -- Pruning aman tanpa full-table lock (dijalankan periodik di worker.rs)
    DELETE FROM idempotency_keys
    WHERE ctid IN (
        SELECT ctid FROM idempotency_keys
        WHERE expires_at <= NOW()
        LIMIT 1000
    );
    ```
  - Di produksi, wajibkan header `Idempotency-Key` pada 7 mutasi finansial (kembalikan `400 Bad Request` jika header absen pada mode `STRICT_IDEMPOTENCY=true`), serta batasi penyimpanan `response_body` maksimal 64 KB (cukup untuk DTO finansial, mencegah *payload bloat*).

---

## 5. Hardening Database Neon PostgreSQL & Audit Trail Kepatuhan (UU PDP / ISO 27001)

### 5.1 Praktik Aman PgBouncer Transaction Mode & Timeout

- **Status Sudah Ada**: `statement_cache_capacity(0)` pada `create_pool()` (`db/mod.rs`) dan `DATABASE_URL_UNPOOLED` khusus migrasi, serta `SET lock_timeout = '5s'` di `0002_idempotency_keys.sql`.
- **Rekomendasi Hardening Baru**:
  1. **Setel Batas Timeout & Pool di `db/mod.rs`**:
     ```rust
     // Tambahkan pada PgPoolOptions & PgConnectOptions di backend/src/infrastructure/db/mod.rs
     let connect_opts = PgConnectOptions::from_str(database_url)?
         .statement_cache_capacity(0)
         .options([
             ("statement_timeout", "10000"),                  // 10 detik maks per query
             ("lock_timeout", "5000"),                        // 5 detik maks tunggu lock
             ("idle_in_transaction_session_timeout", "15000") // 15 detik cegah transaksi menggantung
         ]);
     ```
  2. **Optimasi Contention `audit_repo.rs`**: `pg_advisory_xact_lock(918273645)` sudah aman untuk PgBouncer *transaction mode*, namun saat konkurensi meningkat (>50 TPS), pertimbangkan mempartisi *hash-chain* per `entity_type` (menggunakan `hashtext(entity_type)`) atau memindahkan penulisan *hash-chain* ke pola *Transactional Outbox* agar tidak menjadi *single global lock*.

### 5.2 Integritas Audit Trail, WORM S3, & PITR Neon

- **Status Sudah Ada**: Trigger `trg_audit_logs_no_update` dan rantai SHA-256 WIB (`audit_logs`).
- **Rekomendasi Hardening Baru**:
  1. **Verifikasi Hash-Chain Periodik**: Buat *CLI/cron verifier* harian yang membaca `audit_logs` berurutan berdasarkan `seq_id`, menghitung ulang `compute_audit_entry_hash`, dan memverifikasi `row[n].prev_hash == row[n-1].entry_hash`. Kirim alert kritis jika ditemukan ketidaksesuaian.
  2. **Ekspor WORM / S3 Object Lock**: Ekspor *batch* `audit_logs` harian (format NDJSON terkompresi + *root hash* harian) ke bucket S3 terpisah dengan **S3 Object Lock (Compliance Mode)** untuk kepatuhan ISO 27001:2022 (Annex A.8.15) dan audit sengketa.
  3. **Backup & Uji PITR Neon**: Aktifkan *Point-in-Time Recovery* (PITR) Neon minimal 7–30 hari dan lakukan *restore drill* kuartalan ke *branch* Neon terisolasi untuk memverifikasi target **RPO ≤ 5 menit** dan **RTO ≤ 30 menit**.

### 5.3 Kepatuhan UU PDP Indonesia No. 27/2022 (Hak Subjek Data vs Immutability Audit)

- **Tantangan**: UU PDP (Pasal 8 & Pasal 43) memberi hak penghapusan/pengakhiran pemrosesan data pribadi, sementara `audit_logs` bersifat *append-only* dan tidak boleh diubah/dihapus.
- **Solusi Arsitektur (*Crypto-Shredding* & *PII-Free Audit*)**:
  1. **Jaga `audit_logs` Bebas PII**: Pastikan `before_state` dan `after_state` di `audit_logs` hanya menyimpan `user_id` (pseudonim), nominal, dan status—**tidak pernah** menyimpan email, nomor HP, atau nomor KTP.
  2. **Alur Penghapusan Akun (Right to Erasure)**: Saat user meminta penghapusan akun (dan tidak memiliki kontrak `active`/`disputed`), hapus baris di `user_pii_vault`, ganti `users.full_name = 'Deleted User'`, acak `users.email_hash` & `email_enc`, serta hapus objek `kyc/{user_id}/*` di S3. Dengan cara ini, data pribadi musnah total sementara *hash-chain* finansial `audit_logs` tetap utuh 100%.

---

## 6. Hardening Container, Supply Chain & Deployment (Render → AWS)

### 6.1 Hardening `backend/Dockerfile` (Non-Root, Minimal Runtime, Pinned Digest)

- **Status Sudah Ada**: Multi-stage build `rust:1-bookworm` → `debian:bookworm-slim` (masih berjalan sebagai `root`).
- **Rekomendasi Hardening Baru**: Gunakan user *non-root* (`timu`, UID 10001), *pin* base image dengan SHA-256 digest, dan pastikan binary hanya memiliki izin baca+eksekusi.

```dockerfile
# Hardened Multi-stage Dockerfile untuk TiMu Rust Backend
# Catatan: Ganti <DIGEST> dengan hasil `docker buildx imagetools inspect` saat rilis
FROM rust:1.83-bookworm AS builder

WORKDIR /app
COPY Cargo.toml Cargo.lock ./
RUN mkdir -p src && echo "fn main() {}" > src/main.rs \
    && cargo build --release --locked \
    && rm -rf src

COPY src ./src
COPY migrations ./migrations
RUN touch src/main.rs && cargo build --release --locked

FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 timu \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --no-create-home timu

WORKDIR /app
COPY --from=builder --chown=10001:10001 /app/target/release/timu-backend /usr/local/bin/timu-backend
COPY --from=builder --chown=10001:10001 /app/migrations ./migrations

USER 10001:10001
ENV PORT=8080
EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/timu-backend"]
```

### 6.2 Supply Chain Security & Pembersihan Import Cycles

- Jalankan `cargo-audit` (cek RustSec Advisory DB), `cargo-deny` (audit lisensi & duplikasi crate), serta hasilkan **SBOM CycloneDX** (`cargo-cyclonedx`) pada setiap rilis.
- **Refaktor 3 Import Cycles dari `GRAPH_REPORT.md`**:
  - Pecah siklus `ws/hub.rs ↔ presentation/state.rs` dengan mendefinisikan trait `WsAuthVerifier` di `infrastructure/ws/hub.rs` dan mengimplementasikannya pada `AppState` di `presentation/state.rs`.
  - Pecah siklus `payment/mod.rs ↔ midtrans.rs / sandbox.rs` dengan memindahkan trait `PaymentProvider` dan struct DTO pembayaran ke `payment/types.rs`.

### 6.3 Konfigurasi Produksi Render & Jalur Migrasi ke AWS

- **Tahap 1 — Render (Go-Live Awal)**:
  - Set `Health Check Path = /readyz` (Render akan menahan *traffic switch* hingga DB terkoneksi dan otomatis *draining* saat `SIGTERM` mengubah `/readyz` menjadi `503`).
  - Simpan seluruh secret (`DATABASE_URL`, `PII_ENCRYPTION_KEY_B64`, `JWT_SECRET`, `MIDTRANS_SERVER_KEY`) di **Render Environment Groups** (jangan pernah di `render.yaml` atau Git).
  - Untuk `rate_limit.rs` di belakang Render reverse proxy, ambil IP klien dari **elemen terakhir sebelum proxy tepercaya** pada `X-Forwarded-For` (atau header `CF-Connecting-IP` / `True-Client-IP` jika lewat Cloudflare) agar tidak bisa di-spoof.
- **Tahap 2 — Skala Lanjut AWS (EC2/ECS + RDS + S3 + Observability)**:
  - Migrasikan `IpRateLimiter` in-memory ke **Redis** (ElastiCache / Upstash) menggunakan *sliding window* Lua script.
  - Instrumentasikan `tracing` dengan **OpenTelemetry (`tracing-opentelemetry` + OTLP)** untuk meneruskan `traceparent` ke AWS X-Ray / Grafana Tempo.
  - Terapkan **Multi-Window, Multi-Burn-Rate Alerting** (SLO 99,9% / 30 hari): *Page* kritis pada burn rate **14,4x** (jendela 1 jam & 5 menit) dan degradasi pada **6x** (6 jam & 30 menit), dipadukan metrik **RED** (API latency p95/p99, error 5xx) dan **USE** (DB pool saturation, CPU throttling).

---

## 7. Rencana Pengujian Keamanan & Beban (Pre-Production Gate)

Sebelum rilis publik dengan uang riil, seluruh gerbang uji berikut **wajib lulus 100%**:

1. **Concurrency Stress Test (10–50 Parallel Requests)**:
   - Uji 20 request paralel `POST /api/employer/unlock-talent` pada akun dengan saldo `1 Token` → tepat **1** `200 OK`, **19** `402 Payment Required`, saldo akhir `0`.
   - Uji 20 request paralel `POST /api/wallet/withdraw` pada saldo `Rp100.000` (nominal tarik `Rp100.000`) → tepat **1** berhasil, **19** ditolak, saldo akhir `0`.
   - Uji paralel `handle_auto_release` vs `POST /api/contracts/:id/dispute` → hanya satu transisi state yang menang, tidak ada *double-payout*.
2. **BOLA Negative Test Matrix (OWASP API1)**:
   - User A mencoba `POST /api/uploads/presign` dengan `folder: "disputes"`, `referenceId: "<contract_milik_B>"` → wajib `403 Forbidden`.
   - User A mencoba `GET /api/uploads/presign?s3Key=kyc/<user_B>/ktp.jpg` → wajib `403 Forbidden`.
   - User A mencoba `room:join` via `/ws` ke `conversationId` milik B & C → wajib ditolak (tidak menerima `room:joined`).
3. **Webhook Replay & Tamper Test**:
   - Kirim webhook Midtrans dengan `gross_amount` diubah 1 rupiah → wajib `401 Unauthorized` (signature mismatch).
   - Kirim webhook `settlement` valid 3 kali berturut-turut → request ke-1 memproses transaksi (`idempotentDuplicate: false`), request ke-2 & ke-3 mengembalikan `200 OK` (`idempotentDuplicate: true`) tanpa mutasi ganda.
4. **k6 Load Test Script Outline**:
   - Skenario 5–10 menit: 50 VU membaca `/api/blind-talents` & `/api/workspace`, 10 VU melakukan transaksi chat & escrow. Ambang gerbang: `http_req_failed < 0.01`, `p(95) < 400ms`, `0` koneksi DB *exhausted*.
5. **GitHub Actions Security CI (`.github/workflows/security-ci.yml`)**:

```yaml
name: TiMu Backend Security & Quality Gate
on:
  push:
    branches: [main, backend]
  pull_request:
    paths: ["backend/**"]

jobs:
  rust-security-gate:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
        with:
          components: clippy, rustfmt
      - name: Check formatting & Clippy lints
        run: |
          cargo fmt --check
          cargo clippy --all-targets -- -D warnings
      - name: Run Unit Tests
        run: cargo test --locked
      - name: Audit Dependencies (RustSec)
        uses: rustsec/audit-check@v2
        with:
          token: ${{ secrets.GITHUB_TOKEN }}
          cargo-lock-path: backend/Cargo.lock
```

---

## 8. Prioritized Action Roadmap

### P0 — Wajib Sebelum Go-Live Publik (Blocker Rilis)

| ID | Item Hardening | File Terdampak | Risiko jika Diabaikan | Estimasi Effort | Kriteria Selesai (*Definition of Done*) |
| :- | :--- | :--- | :--- | :--- | :--- |
| **P0-1** | Fail-closed `ALLOW_DEMO_SESSION` (default `false` + panic jika aktif di `production`) | `backend/src/config.rs`, `backend/src/main.rs` | Bypass autentikasi total di produksi | 2 jam | Startup abort terverifikasi via unit test saat `APP_ENV=production` & `ALLOW_DEMO_SESSION=true` |
| **P0-2** | Tutup BOLA pada `POST /api/uploads/presign` & sign `Content-Length` pada Presigned PUT | `backend/src/presentation/routes/uploads.rs`, `backend/src/infrastructure/storage/s3_storage.rs` | Upload ilegal ke folder KYC/dispute korban & abuse storage >10 MB | 4 jam | Negative BOLA test mengembalikan `403`; upload dengan ukuran beda ditolak S3 (`403`) |
| **P0-3** | Perbaiki *fail-open* WS `is_conversation_participant` (`.unwrap_or(false)`) | `backend/src/infrastructure/ws/hub.rs` | Kebocoran pesan chat privat saat DB mengalami gangguan | 1 jam | DB error pada `room:join` menolak akses dan tidak mengirim `room:joined` |
| **P0-4** | Implementasi verifikasi Google OIDC ID Token via JWKS | `backend/src/presentation/routes/auth.rs`, `backend/src/presentation/state.rs` | Account takeover via pemalsuan payload `google_auth` | 1 hari | Token palsu/expired/unverified ditolak `401`/`403`; token valid Google lulus |
| **P0-5** | Pessimistic lock `FOR UPDATE` pada `wallet/withdraw` & `handle_auto_release` vs `file_dispute` | `backend/src/presentation/routes/talent.rs`, `contracts.rs`, `scheduler/worker.rs` | Double-withdrawal saldo & double-payout saat sengketa | 1 hari | Concurrency test 20 paralel lulus tanpa saldo negatif atau *double-payout* |
| **P0-6** | Hardening `backend/Dockerfile` (non-root user `10001` & `--locked`) | `backend/Dockerfile` | Container breakout berdampak *root privilege* | 2 jam | `docker run ... id` menampilkan `uid=10001(timu)`; image berjalan normal di Render |
| **P0-7** | Paksa `MIDTRANS_FLOW_MODE=async_snap` & validasi key saat `MIDTRANS_IS_PRODUCTION=true` | `backend/src/config.rs`, `backend/src/infrastructure/payment/midtrans.rs` | Proyek tayang gratis tanpa pembayaran riil jika Midtrans error | 2 jam | Startup gagal jika `MIDTRANS_IS_PRODUCTION=true` dengan mode sandbox atau key `SB-` |

### P1 — Pasca-Demo / Fase Beta Tertutup

| ID | Item Hardening | File Terdampak | Risiko jika Diabaikan | Estimasi Effort | Kriteria Selesai (*Definition of Done*) |
| :- | :--- | :--- | :--- | :--- | :--- |
| **P1-1** | Short-lived JWT (15m) + Rotating Refresh Token & Revocation | `backend/migrations/0003_refresh_tokens.sql`, `routes/auth.rs`, `state.rs` | Token curian tetap aktif 7 hari tanpa bisa dicabut | 2 hari | Refresh rotation + reuse detection aktif; logout mencabut sesi |
| **P1-2** | Tambah HTTP Security Headers (`HSTS`, `CSP`, `X-Content-Type-Options`, `Referrer-Policy`) | `backend/src/presentation/routes/mod.rs` | Rentan clickjacking, MIME sniffing, & downgrade HTTP | 2 jam | Seluruh response header terverifikasi via `curl -I` |
| **P1-3** | Perbaiki ekstraksi IP `rate_limit.rs` (anti-spoof `X-Forwarded-For`) & perluas ke `/uploads`, `/withdraw`, `/ws` | `backend/src/presentation/middleware/rate_limit.rs`, `routes/mod.rs` | Bypass rate limit dengan header palsu & abuse presign S3 | 4 jam | Spoofed `X-Forwarded-For` tidak me-reset kuota; endpoint sensitif terproteksi |
| **P1-4** | Tambah `statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout` & pruning `idempotency_keys` | `backend/src/infrastructure/db/mod.rs`, `scheduler/worker.rs` | Query lambat menyumbat pool Neon & *table bloat* `idempotency_keys` | 4 jam | Timeout aktif di koneksi pool; baris kedaluwarsa terhapus otomatis tiap jam |
| **P1-5** | Penanganan `partial_refund` / `chargeback` & rekonsiliasi expiry 24 jam Midtrans | `backend/src/presentation/routes/webhooks.rs`, `scheduler/worker.rs` | Selisih ledger finansial saat partial refund atau webhook hilang | 1 hari | Status `pending` >24 jam tereksonsiliasi otomatis; `partial_refund` tercatat akurat |
| **P1-6** | Aktifkan GitHub Actions Security CI (`cargo-audit`, `clippy -D warnings`, `cargo test`) | `.github/workflows/security-ci.yml` | Kerentanan CVE crate masuk ke produksi tanpa terdeteksi | 2 jam | PR diblokir otomatis jika `cargo-audit` atau test gagal |
| **P1-7** | Refaktor 3 *import cycles* dari `GRAPH_REPORT.md` | `ws/hub.rs`, `presentation/state.rs`, `payment/{mod,midtrans,sandbox}.rs` | Coupling ketat menyulitkan pengujian unit & pemeliharaan | 4 jam | `GRAPH_REPORT.md` ulang melaporkan **0 import cycles** |

### P2 — Skala Produksi & Kepatuhan Lanjutan (AWS Migration)

| ID | Item Hardening | File Terdampak | Risiko jika Diabaikan | Estimasi Effort | Kriteria Selesai (*Definition of Done*) |
| :- | :--- | :--- | :--- | :--- | :--- |
| **P2-1** | Key Rotation AES-256-GCM (`key_version`) & AWS KMS Envelope Encryption | `backend/src/infrastructure/crypto/pii_cipher.rs`, `config.rs` | Sulit rotasi kunci jika `PII_ENCRYPTION_KEY_B64` bocor | 2 hari | Dekripsi multi-versi & job re-enkripsi berjalan tanpa downtime |
| **P2-2** | Distributed Rate Limiter & WS Pub/Sub berbasis Redis | `rate_limit.rs`, `ws/hub.rs` | Rate limit & broadcast WS tidak sinkron saat >1 instans | 2–3 hari | 2+ replika backend berbagi kuota rate limit & room chat |
| **P2-3** | Ekspor `audit_logs` ke S3 Object Lock (WORM), Verifier Hash-Chain, & Alur Erasure UU PDP | `scheduler/worker.rs`, `db/audit_repo.rs`, `routes/auth.rs` | Gagal audit ISO 27001 / ketidakpatuhan UU PDP No. 27/2022 | 3 hari | Ekspor harian ke WORM S3 aktif; *erasure* menghapus PII tanpa merusak *hash-chain* |
| **P2-4** | OpenTelemetry (OTLP) + Multi-Window Burn-Rate Alerting & Uji PITR Kuartalan | `backend/src/main.rs`, Terraform/AWS CloudWatch | Deteksi insiden lambat & tidak ada bukti RTO/RPO nyata | 3 hari | Dashboard RED/USE & burn-rate 14,4x/6x aktif; dokumen hasil *restore drill* tersedia |