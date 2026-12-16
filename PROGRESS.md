# TiMu (Titik Temu) — Laporan Progress & Peta Arsitektur Codebase

**Tanggal Pembaruan:** 16 Desember 2026 (14.12 WIB)  
**Branch Aktif:** `backend`  
**Target Demo & Kesiapan HAKI (DJKI):** Kamis, 17 Desember 2026  
**Peta Knowledge Graph:** [GRAPH_REPORT.md](graphify-out/GRAPH_REPORT.md) · [graph.html](graphify-out/graph.html) · [graph.json](graphify-out/graph.json)

---

## 1. Ringkasan Eksekutif & Status Keseluruhan

TiMu adalah platform marketplace peer-to-peer berbasis **Escrow** untuk talenta dan UMKM dengan fitur *Blind Skill-First Discovery*, *First Quest* gamifikasi, ekonomi token UMKM, chat real-time, serta sertifikat kerja terverifikasi (`TIMU-YYYY-XXXXXX`).

Pada branch `backend`, sistem telah berevolusi dari prototipe in-memory (`server.ts` / Vercel router) menjadi **Modular Monolith Rust (`Axum` + `Tokio` + `SQLx`)** yang terhubung ke **Neon PostgreSQL 16 (`timu-prod`)** dan **Neon Object Storage (`timu-private`)**, sambil mempertahankan kompatibilitas penuh (`camelCase` DTO, 24+ endpoint REST, dan protokol WebSocket `/ws`) dengan frontend React/Vite eksisting.

---

## 2. Peta Arsitektur Codebase (Berdasarkan Knowledge Graph `graphify-out/`)

Hasil pemetaan `graphify` terhadap repositori:
- **Korpus Terdeteksi:** **136 file** (~154.354 kata): **106 file kode** (`1.192` node AST, `3.697` edge AST), **10 dokumen** (`.md`/`.html`), dan **20 aset visual/ikon/mockup UI** (`skipped_sensitive: []`).
- **Graf Terpadu:** **1.457 node** · **3.714 edge** · **106 komunitas** (94% `EXTRACTED`, 6% `INFERRED` dengan rata-rata confidence `0.86`).

### 2.1 Komunitas Utama dalam Codebase

| Lapisan | Komunitas Utama (`graphify-out`) | File / Modul Kunci | Peran Teknis |
| :--- | :--- | :--- | :--- |
| **Frontend React PWA** | *React Frontend Shell & Pages*, *Workspace Context & Role Switcher*, *Seed Data & UI Components*, *Vite & Tailwind Build Pipeline* | `src/context/WorkspaceContext.tsx`, `src/types/timu.ts`, `src/lib/domain.ts`, `vite.config.ts` | SPA React 19 + Tailwind + Vite PWA, Dual-Mode switcher (`talent`/`employer`), WebSocket client `/ws`, dan proxy dev `/api` + `/ws` ke port `8080`. |
| **Prototipe Legacy** | *Legacy Express Prototype Server*, *Vercel Serverless API Adapter*, *Legacy TS Payment Provider* | `server.ts`, `api/index.ts`, `server/vercelApiRouter.ts`, `server/seedData.ts`, `server/paymentProvider.ts` | Referensi kontrak API awal (in-memory `Map`) yang dijembatani 100% oleh backend Rust. |
| **Rust Domain Layer** *(Pure, Zero I/O)* | *ISO 4217 Money & Escrow Split*, *Escrow & Opportunity State Machine*, *Weighted Ranking & Rookie Rotation*, *First Quest & Tier Domain*, *Blind Card PII Stripper*, *URL & Certificate Code Validators* | `backend/src/domain/{money,state_machine,ranking,first_quest,blind_card,validators}.rs` | Kalkulasi minor unit integer (`IDR=0`, lainnya `2`), split 90/10, guard `ST-01..ST-07` (maks. 2x revisi → otomatis `disputed`), *Rookie Rotation* (slot #2 & kelipatan 4), dan stripping PII saat kartu terkunci. |
| **Rust Infrastructure Layer** | *AES-256-GCM PII Vault Cipher*, *Neon Pooler & S3 Storage Adapter*, *Payment Provider & Midtrans Adapter*, *Append-Only WIB Audit Hash-Chain*, *Tokio Background Job Scheduler*, *WebSocket Hub & Heartbeat* | `backend/src/infrastructure/{crypto/pii_cipher,storage/s3_storage,payment/midtrans,db/repositories,db/audit_repo,db/seed,scheduler/worker,ws/hub}.rs` | Enkripsi PII (`phone_private`, `email`, `ktp_number`) dengan AAD `user_id`, S3 presigned URL ke `timu-private`, Midtrans Snap + verifikasi webhook SHA-512 `subtle` *constant-time*, `audit_logs` hash-chain WIB (`Asia/Jakarta`), dan worker `FOR UPDATE SKIP LOCKED` (72h Auto-Release, 48h & 7h Auto-Refund). |
| **Rust Presentation & Hardening** | *Axum Router, CORS & OpenAPI*, *RFC 9457 Unified Error Handling*, *Idempotency-Key Guard Middleware*, *Per-IP Rate Limit Middleware*, *Request ID & Traceparent Correlation*, *Kubernetes Livez & Readyz Probes*, *S3 Presigned URL & BOLA Guard* | `backend/src/presentation/{state,middleware/*,dto/mod,routes/*}.rs`, `backend/src/error.rs`, `backend/src/main.rs` | Dual-Auth (`Authorization: Bearer <JWT>` + `x-timu-session`), OpenAPI 3.1 (`GET /api/openapi.json`), RFC 9457 Problem Details kompatibel frontend, `Idempotency-Key`, rate limiter, `x-request-id`/`traceparent`, BOLA guard, `/livez`, `/readyz`, dan *graceful shutdown* (`SIGTERM`/`Ctrl+C`). |
| **Database & Kontrak** | *Modern Backend Architecture Checklist*, *Release 1.0 Security & Escrow Spec* | `backend/migrations/0001_init.sql`, `backend/migrations/0002_idempotency_keys.sql`, `PRD_*.md`, `CHECKLIST.md` | 22 tabel PostgreSQL (21 inti + `idempotency_keys`), trigger DB `trg_audit_logs_no_update`, dan dokumentasi spesifikasi HAKI. |

### 2.2 God Nodes (Abstraksi Paling Terhubung)
Berdasarkan analisis sentralitas graf pada [GRAPH_REPORT.md](graphify-out/GRAPH_REPORT.md):
1. `AppError` (111 edge) — pusat pemetaan kesalahan RFC 9457 lintas domain, infrastruktur, dan seluruh route handler.
2. `AppState` (67 edge) — wadah dependensi bersama (`PgPool`, `PiiCipher`, `S3Storage`, `PaymentRegistry`, `WsHub`, `shutting_down`).
3. `useWorkspace()` (40 edge) & `WorkspaceContextValue` (27 edge) — jembatan state frontend React ke seluruh REST API & `/ws`.
4. `AuthContext` (38 edge) — extractor autentikasi ganda JWT & demo session pada seluruh endpoint terlindungi.
5. `append_audit_log()` (29 edge) — simpul pencatatan *append-only* SHA-256 hash-chain (UTC+7/WIB) di setiap mutasi finansial dan status kontrak.

---

## 3. Progress yang Sudah Diselesaikan

1. **Infrastruktur Cloud & Konfigurasi (`backend/`)**
   - Neon PostgreSQL `timu-prod` (`dawn-surf-98758965`, `aws-ap-southeast-1`) dan private bucket Neon Object Storage `timu-private` sudah aktif dan terkonfigurasi di `backend/.env` (gitignored).
   - `backend/Dockerfile` diperbarui ke `FROM rust:1-bookworm AS builder` untuk kompatibilitas MSRV crate terbaru dan siap deploy ke Render.
   - `vite.config.ts` dilengkapi proxy `/api` dan `/ws` (`ws: true`) ke `http://127.0.0.1:8080`.

2. **Migrasi Skema PostgreSQL (Langsung di Neon via `DATABASE_URL_UNPOOLED`)**
   - `0001_init.sql`: 21 tabel inti, indeks, dan trigger `trg_audit_logs_no_update` (*append-only* immutability).
   - `0002_idempotency_keys.sql`: `SET lock_timeout = '5s'` dan tabel `idempotency_keys` ber-lease TTL 5 menit + retensi 24 jam.
   - Neon `-pooler` connection safety (`statement_cache_capacity(0)`) aktif di `backend/src/infrastructure/db/mod.rs`.

3. **Implementasi Backend Rust Lengkap (32 Path OpenAPI 3.1 + `/ws` + `/livez` + `/readyz`)**
   - Seluruh 24+ endpoint eksisting frontend (`workspace`, `blind-talents`, `first-quest`, `opportunities`, `applications`, `contracts`, `wallet`, `billing`, `conversations`, `certificates`) + endpoint Release 1.0 (`auth/register|login|google`, `uploads/presign`, `webhooks/midtrans`, `payments/:orderId/status`, `contracts/:id/review`).
   - Idempotent seeding untuk 3 akun demo (`talenta@timu.demo`, `umkm@timu.demo`, `dual@timu.demo`), 5 kandidat blind discovery (`cand_nadia`..`cand_salsa`), proyek sampel, kontrak, dan sertifikat awal (`TIMU-2026-A84K2P`, `TIMU-2026-B91M7Q`).

4. **Production Hardening dari `CHECKLIST.md`**
   - *Graceful shutdown* (`SIGTERM`/`Ctrl+C`) + probe terpisah `/livez` (tanpa DB) dan `/readyz` (`503` saat draining/DB down).
   - Respons error **RFC 9457 Problem Details** aditif (`type`, `title`, `status`, `detail`, `instance`) tanpa memecah field legacy frontend.
   - Middleware `Idempotency-Key` pada 7 mutasi finansial kritis (`422` jika payload beda, `409` jika lease aktif, `Idempotent-Replayed: true` saat replay).
   - Hardening WebSocket (autentikasi via `Authorization` header atau frame pertama `{ type: "auth" }`, tanpa token di query string + Ping/Pong 30 detik), BOLA guard penuh di `GET /api/uploads/presign`, rate limiting per IP, serta korelasi `x-request-id` & `traceparent`.

---

## 4. Status Terbaru (16 Des 2026): Production Live di AWS + Domain `timu.live`

> Bagian 3 di atas adalah riwayat pembangunan backend. Rencana deploy lama ke Render **sudah digantikan** oleh deploy AWS di bawah ini.

### 4.1 Topologi Production

| Komponen | Detail |
| :--- | :--- |
| **Domain** | `timu.live` dan `www.timu.live` (Name.com). Dua A record ke `18.143.104.14`, TTL 300. `www` redirect `301` ke `https://timu.live`. Sertifikat Let's Encrypt otomatis via Caddy. |
| **AWS** | Akun `097690245792`, region `ap-southeast-1`, paket Free (kredit \$140 s.d. 2027-06-16). |
| **Compute** | EC2 `i-084861a2881fc8858` (`t3.small`, IMDSv2 wajib, EBS terenkripsi). Elastic IP `eipalloc-01a03c5c41b1458e5` = `18.143.104.14`. Security Group `sg-086b50bb8b9fca711` hanya membuka TCP `80` dan `443` (tanpa SSH, port `8080` hanya loopback). |
| **Proses di EC2** | Container `timu-backend` (Rust, `127.0.0.1:8080`) dan `timu-caddy` (`caddy:2-alpine`, HTTPS + serve SPA dari `/srv/timu-web` + reverse proxy `/api/*`, `/ws`, `/livez`, `/readyz`). Dikelola systemd (`timu-backend.service`, `timu-caddy.service`). |
| **Image** | ECR `timu-backend:latest` (`097690245792.dkr.ecr.ap-southeast-1.amazonaws.com/timu-backend`, digest `sha256:ede27e38292dfb0d8ed15e9e4da66c4e2d2338f1c77f69d9c4902efb7f281055`, runtime `gcr.io/distroless/cc-debian12:nonroot`, `22.93 MB`). |
| **Database** | Neon PostgreSQL 16 `timu-prod`: branch `main` (`br-holy-wildflower-bicw2fkv`) khusus production (bersih dari data demo/QA; migrasi `0001`..`0008` aktif), dan branch `dev` (`br-shiny-cake-biua1sl0`) terpisah untuk development/localhost (24 user seed). |
| **Storage (S3)** | `timu-private-097690245792` (upload privat, CORS hanya `https://timu.live`), `timu-audit-worm-097690245792` (Object Lock Compliance 365 hari), `timu-frontend-097690245792` (arsip build SPA). Semua Block Public Access, SSE-S3, tolak non-TLS. |
| **Konfigurasi** | Satu sumber kebenaran: SSM Parameter Store `/timu/prod/*` (secret berupa `SecureString`). Skrip EC2 membaca region dari IMDSv2 dan semua nilai dari SSM. Tidak ada domain, email, bucket, atau region yang di-hardcode di Caddyfile dan skrip start. |
| **Log** | CloudWatch `/timu/prod/backend` (stream `ec2-timu-backend`, `ec2-caddy`). |
| **Pembayaran** | Midtrans **Sandbox** mode `async_snap` (key di SSM). Webhook: `https://timu.live/api/webhooks/midtrans`. |

CloudFront **tidak dipakai**: `CreateDistribution` ditolak AWS ("account must be verified"). Resource yang sudah siap bila nanti dibuka lewat AWS Support: OAC `E1X4769SSF9CAA` dan CloudFront Function `timu-spa-rewrite`.

### 4.2 Pekerjaan yang Selesai pada Sesi Ini

1. **Frontend Release 1.0** dibangun ulang (token desain, PWA, landing, auth, dashboard UMKM, dompet talenta, ruang kerja, sengketa, verifikasi sertifikat). Foto hero 4K gratis dari Pexels.
2. **Pemisahan demo vs production** (`src/lib/env.ts`, `IS_DEMO_MODE`): demo 1-klik, akun preset, hint sandi, dan fallback `localWorkspaceEngine` hanya aktif di `npm run dev`. Pada build production, string demo dan kredensial hilang dari semua chunk runtime `dist/assets/*.js` (diverifikasi dengan pencarian string). Chunk `localWorkspaceEngine-*.js` masih ikut build, tetapi hanya di-import dinamis saat `IS_DEMO_MODE` dan tidak dimuat di production.
3. **Integrasi Midtrans Sandbox**: `enabled_payments` hardcode dihapus (Snap memakai channel aktif di dashboard), ping tes dashboard dikenali setelah signature SHA-512 valid, `midtransClientKey` publik diekspos di `/api/health`, frontend membuka popup Snap (`src/lib/midtransSnap.ts`) dan polling `GET /api/payments/:orderId/status`.
4. **Zero-hardcode**:
   - Backend: 5 email palsu `*@timu.demo` pada checkout/payout diganti identitas user asli (didekripsi dari vault PII), fallback email demo dihapus, `SEED_DEMO_DATA` default `false` di production, startup production menolak CORS kosong/`localhost`/`http://` dan nama bucket placeholder.
   - Frontend: prefill `portfolio.example.com`, nomor WA palsu, dan placeholder palsu dihapus.
5. **Pembersihan infra**: CodeBuild dan role-nya dihapus (kuota CodeBuild Free Plan = 0), policy build sementara selalu dicabut setelah build.

6. **Upgrade UI Library (`shadcn/ui`) & 4 Visual Studio `#alur-kerja` (`16 Des 2026 13.40 WIB`)**:
   - Memasang `@radix-ui/react-{dialog,dropdown-menu,tabs,slot,separator,select}`, `@phosphor-icons/react`, `sonner`, `@tanstack/react-table`, dan `recharts`.
   - Membangun fondasi komponen aksesibel (`src/components/ui/*`), meng-upgrade [Modal.tsx](src/components/Modal.tsx), [AppShell.tsx](src/components/AppShell.tsx), dan [GatewayPage.tsx](src/pages/GatewayPage.tsx) sesuai [spesifikasi_frontend_timu_release_1_0.md](spesifikasi_frontend_timu_release_1_0.md) tanpa mengubah palet atau struktur 4 seksi, serta mengganti kotak wireframe dan SVG `1T`/`5T` di `#alur-kerja` dengan 4 visual studio 3D (`public/assets/alur-01-escrow.jpg`..`alur-04-certificate.jpg`).
7. **Admin Panel & RBAC Operasional (`migration 0008` + `/api/admin/*` + `/admin/*`)**:
   - Migrasi `0008_admin_rbac_and_dispute_resolution.sql` menambah `platform_role` (`user`/`mediator`/`admin`), kolom resolusi mediasi pada `dispute_reports`, dan pencabutan sertifikat (`revoked_at`, `revocation_reason`).
   - Backend Rust menambah extractor `AdminContext`, `ADMIN_BOOTSTRAP_EMAILS` di SSM/config tanpa hardcode akun, serta 9 endpoint `/api/admin/*` (overview + grafik 7 hari WIB, mediasi sengketa `release_to_talent`/`refund_to_employer`/`split_settlement`, antrean pencairan, direktori pengguna non-PII, audit log hash-chain, dan pencabutan sertifikat).
   - Frontend menambah konsol `/admin/*` bergaya `shadcn-admin` yang di-lazy-load terpisah agar bundle Landing Page tetap ringan.
8. **Full Security Hardening, Penghapusan Firebase, Code Cleanliness & UX Polish (`16 Des 2026 14.10 WIB`)**:
   - **Frontend & Supply Chain**: Menghapus penuh integrasi Firebase/Google SSO (`src/lib/firebase.ts`, `firebase-applet-config.json`, `signInWithGoogle`, tombol Google di `AuthPage.tsx`), file legacy Vercel/Firebase (`api/`, `vercel.json`, `server/vercelApiRouter.ts`, `firestore.rules`, `firebase-blueprint.json`, `bun.lock`), memindahkan dev-tools keluar dari `dependencies` (`npm audit --omit=dev` = **0 kerentanan**), mengganti QR `dangerouslySetInnerHTML` di `CertificateCard.tsx` ke `QRCode.toDataURL` (`<img>`), mengekstrak inline theme script ke `/theme-init.js`, memperbaiki query param presign admin (`?s3Key=`), menyingkirkan preload `admin-charts` (`122 KB` gzip) dari Landing Page, menambah `NetworkFirst` navigasi + auto-reload update SW di `main.tsx`, serta merapikan `AuthPage.tsx` (banner `/admin`, menyembunyikan role cards saat `/login`, tombol lihat/sembunyikan kata sandi).
   - **Backend Rust & Container**: Menghapus auto-promote admin pada `POST /api/auth/register` dan membatasi bootstrap `login` hanya di non-production, menambahkan flag `TRUST_CDN_IP_HEADERS` (default `false`) pada rate limiter, memberi izin baca presign `disputes`/`deliverables` untuk `admin`/`mediator`, memisahkan otorisasi `require_full_admin()` dari `mediator` pada pencairan & pencabutan sertifikat, membatasi `/api/openapi.json` khusus admin di production, menambah validasi `Origin` & auth timeout `30s` di `/ws`, serta mengganti runtime Dockerfile ke `gcr.io/distroless/cc-debian12:nonroot` (ukuran image turun dari `46.16 MB` ke `22.93 MB`; `shadow`/`pam`/`util-linux`/`zlib` & shell terhapus; ECR scan masih mencatat package base `libssl3`/`libc6` meski binary memakai `rustls`).
   - **Edge & Cleanup**: Memperbarui Caddyfile (`-Server`, mencabut `'unsafe-inline'` dari `script-src`, strip `-CF-Connecting-IP` & `-True-Client-IP`, `@nocache` pada seluruh rute non-`/assets/*`) serta menghapus `builds/backend-source.zip` dari S3 private.

### 4.3 Verifikasi Terakhir (terobservasi)

| Cek | Hasil |
| :--- | :--- |
| `cargo clippy --all-targets -- -D warnings` | 0 peringatan |
| `cargo test` | 37 lulus, 0 gagal, 1 diabaikan (uji konkurensi butuh DB staging) |
| `npm audit --omit=dev` | 0 kerentanan (`npm run lint` & `npm run build` exit 0; 0 `admin-charts` preload di Landing) |
| `https://timu.live/livez`, `/readyz`, `/api/health` | `200`, database `connected`, `scheduler: running`, `Midtrans Snap (Sandbox)` |
| `https://timu.live/api/openapi.json` & `/api/admin/overview` | Keduanya **`401`** di production tanpa token admin |
| Login akun demo (`umkm@`, `talenta@`, `dual@timu.demo`) | `401` (semua ditolak di production) |
| Header keamanan | HSTS, `X-Content-Type-Options`, `Referrer-Policy`, CSP, `Permissions-Policy` ada |
| `https://www.timu.live/` | `301` ke `https://timu.live/` |
| Webhook Midtrans signature valid / palsu | `200` (`test_acknowledged`) / `401`; Dashboard Midtrans **Tested** hijau |
| `POST /api/billing/tokens` | `201`, `status=pending`, Snap Token asli dan `redirectUrl` `app.sandbox.midtrans.com` |
| Port `8080` dari internet | timeout (terblokir) |
| Running EC2 instances | Hanya `i-084861a2881fc8858` (`t3.small`), tanpa orphan builder |

## 5. Masalah Terbuka

### 5.1 [SELESAI — 13.00 WIB] Pemisahan database & penghapusan akun demo di production

- **Solusi yang dijalankan (Opsi 1)**:
  1. Branch Neon `dev` (`br-shiny-cake-biua1sl0`) dibuat dari `main` dan menyimpan 24 user seed/demo untuk kebutuhan development lokal (`backend/.env` lokal sudah diarahkan ke `dev`).
  2. Seluruh data akun demo, kandidat seed, QA, dan transaksi uji pada branch production `main` (`br-holy-wildflower-bicw2fkv`) dibersihkan (`users=0`, `opportunities=0`, `escrow_contracts=0`, `verifiable_certificates=0`, `payment_intents=0`, `refresh_tokens=0`), sementara `_sqlx_migrations` (`7`) dan `audit_logs` (`15` baris, *append-only*) tetap utuh.
  3. Verifikasi langsung pada `https://timu.live/api/auth/login` untuk `umkm@timu.demo`, `talenta@timu.demo`, dan `dual@timu.demo` semuanya mengembalikan **`401`**.

### 5.2 [SELESAI — 13.07 WIB] "Test notification URL" di dashboard Midtrans

- **Solusi**: Menambahkan dukungan `MIDTRANS_SIGNATURE_SECRET_KEY` di backend Rust (Dashboard Midtrans terbaru memisahkan **Signature Secret Key** untuk webhook dan **Server Key** untuk API Snap), menyimpan key ke SSM `/timu/prod/MIDTRANS_SIGNATURE_SECRET_KEY`, restart `timu-backend`, dan uji dashboard Midtrans menunjukkan hijau **Tested**. *(Catatan keamanan: bila key sebelumnya sempat terlihat saat diskusi, segera klik **Regenerate** di Midtrans Dashboard dan perbarui SSM kapan saja).*

### 5.3 Belum diuji end-to-end

- Pembayaran Sandbox sampai selesai: popup Snap di browser, bayar lewat simulator Midtrans, notifikasi `settlement` masuk, saldo token bertambah. Sejauh ini baru sampai Snap Token (`pending`).
- Alur penuh di domain baru lewat browser (login nyata, buat proyek, escrow, rilis, sertifikat) setelah akun demo dibersihkan. Verifikasi browser terakhir dilakukan di domain `sslip.io` lama.
- Service worker PWA pernah menyajikan bundle lama setelah deploy; pengguna perlu hard reload sekali.

### 5.4 Item kecil

- `ACME_EMAIL=admin@timu.live` belum punya kotak surat. Aktifkan Email Forwarding di Name.com bila ingin menerima notifikasi sertifikat.
- Perpanjangan otomatis domain di Name.com dimatikan pengguna (kedaluwarsa 16 Des 2027).
- Sesi `aws login` kedaluwarsa tiap sekitar 12 jam. Jalankan ulang `aws login` bila muncul `ExpiredToken`.
- Konfigurasi Midtrans masih Sandbox (`MIDTRANS_IS_PRODUCTION=false`). Untuk production nyata wajib `async_snap`, key live (bukan `SB-`), dan startup guard sudah menolak kombinasi yang salah.

## 6. Runbook Singkat untuk Agent Berikutnya

Semua perintah dijalankan dari Windows PowerShell 5.1 di `d:\PRIBADI\projects\HKI cnah\TiMu`. Jangan pernah mencetak nilai `backend/.env` atau SSM `SecureString`.

- **Deploy frontend**: `npm run lint`, `npm run build`, pastikan tidak ada string demo di `dist/assets/*.js`, lalu `aws s3 sync dist/assets s3://timu-frontend-097690245792/assets --delete --cache-control "public, max-age=31536000, immutable"` dan `aws s3 sync dist s3://timu-frontend-097690245792 --exclude "assets/*" --delete --cache-control "no-cache"`. Terakhir `aws s3 sync s3://timu-frontend-097690245792 /srv/timu-web --delete` di EC2 lewat `aws ssm send-command` (dokumen `AWS-RunShellScript`, instance `i-084861a2881fc8858`).
- **Deploy backend**: EC2 `t3.small` terlalu lambat untuk compile Rust (CPU credit 0, mode `unlimited` diblokir Free Plan), maka build memakai builder sementara `m7i-flex.large`:
  1. `cargo clippy --all-targets -- -D warnings` dan `cargo test` di `backend/`.
  2. Zip `backend/` tanpa `target/`, `.env`, `.git` (entry path memakai `/`), unggah ke `s3://timu-private-097690245792/builds/backend-source.zip`.
  3. Pasang policy sementara `timu-ec2-temp-build` pada role `timu-ec2-backend-role`, luncurkan `m7i-flex.large` dengan profile `timu-ec2-backend-profile` dan user-data yang membangun image lalu `docker push` ke ECR.
  4. Tunggu `imagePushedAt` ECR lebih baru dari waktu mulai, terminate builder, hapus policy sementara, lalu `systemctl restart timu-backend` di EC2 dan cek `curl http://127.0.0.1:8080/readyz`.
  - File bantu (`builder-user-data.sh`, `temp-build-policy.json`, `block-device.json`, skrip `refresh-timu-env.sh` / `start-timu-*.sh`) berada di folder scratch percakapan: `C:\Users\HP\.gemini\antigravity\brain\37e6000f-f84e-4820-8a2b-8c71fdb9f1e2\scratch`.
- **Ubah konfigurasi**: edit parameter di SSM `/timu/prod/*`, lalu `systemctl restart timu-backend` (atau `timu-caddy`). Skrip start memuat ulang SSM setiap restart.
- **Kendala PowerShell**: jangan kirim JSON inline ke `aws` CLI (tulis ke file dan pakai `file://`), dan cek `$LASTEXITCODE` setelah setiap perintah `aws`.

## 7. Sisa Pekerjaan Menuju Demo dan HAKI (17 Desember 2026)

1. ~~Putuskan dan kerjakan perbaikan 5.1 (akun demo di production), lalu verifikasi `401`.~~ *(Selesai 16 Des 2026 13.00 WIB)*
2. ~~Selesaikan 5.2: ambil Signature Secret Key Midtrans, simpan ke SSM, restart backend, lalu uji webhook sampai hijau.~~ *(Selesai 16 Des 2026 13.07 WIB)*
3. Set `/timu/prod/ADMIN_BOOTSTRAP_EMAILS` di SSM untuk akun operator/admin nyata pemilik, lalu uji pembayaran Sandbox penuh + alur UMKM/Talenta + mediasi `/admin/*` di `https://timu.live` (5.3).
4. Siapkan berkas HAKI (DJKI): `backend/src/`, `backend/migrations/`, `GET /api/openapi.json`, `PRD_BACKEND_RUST_CLOUD_MIDTRANS.md`, `production_security_hardening_blueprint_timu_release_1_0.md`, `PROGRESS.md`, dan `graphify-out/GRAPH_REPORT.md` / `graph.html`.
