# Verifikasi CI & Checklist QA — Escrow Consent, Billing & Chat-Link Hardening

**Tanggal verifikasi:** 2026-12-19
**Branch:** `backend`
**Worktree:** `C:\Users\user\AppData\Local\Temp\opencode\timu-backend-wt`
**Plan acuan:** `docs/superpowers/plans/2026-12-18-escrow-consent-billing-hardening.md`
**Spec:** `docs/superpowers/specs/2026-12-18-escrow-consent-billing-hardening.md`

> **Status commit: TIDAK ADA commit dan TIDAK ADA push.** Semua perubahan masih di working tree (20 file termodifikasi + 4 grup file baru). Dokumen ini adalah laporan verifikasi, bukan tanda persetujuan untuk merge.

---

## 1. Ringkasan status

| Area | Status | Bukti |
|---|---|---|
| Frontend typecheck (`tsc --noEmit`) | **LULUS** (dijalankan ulang hari ini) | exit code `0` |
| Hygiene diff (`git diff --check`) | **LULUS** | exit code `0` |
| Backend compile (`cargo clippy`) | **LULUS** (Rust 1.100.1 di WSL) | `cargo clippy --all-targets -- -D warnings` exit `0` |
| Format Rust (`cargo fmt --check`) | **LULUS** | `cargo fmt` diterapkan lalu `--check` exit `0` |
| Unit test Rust (`cargo test --lib`) | **LULUS** | 51 test lulus, 0 gagal |
| Migration `0012` + `0013` terhadap Postgres nyata | **LULUS** (lokal, PostgreSQL 16.16 di WSL) | Semua migration `0001`..`0013` diterapkan; assertion constraint/index OK; negative test `0012` menolak duplikat |
| Frontend production build (`npm run build`) | **LULUS** | exit code `0` (Vite build) |
| Audit dependency (RustSec) | **BELUM** | — |
| QA runtime end-to-end (alur offer → accept → pay, expiry, multi-kuota, gerbang kontak, tautan chat→kontrak, cancel+refund, dispute & mediasi) | **LULUS** (49/49 + 38/38 cek) | Backend `cargo build` di WSL + PostgreSQL 16.16 hidup, skrip `qa_runtime.py` dan `qa_dispute_refund.py` via HTTP API + inspeksi DB. Rincian di §3.1 |

**Kesimpulan:** semua gate otomatis yang bisa dijalankan lokal **hijau** (fmt, clippy, 51 unit test, typecheck, production build, migration `0001`..`0013` + negative test, serta QA runtime 49/49 alur uang dan 38/38 refund/cancel + dispute/mediasi). Yang belum: audit RustSec (butuh akses jaringan ke advisory DB).

---

## 2. Ruang lingkup perubahan yang diverifikasi

### Backend
- `backend/src/domain/state_machine.rs` — status `awaiting_acceptance` & `cancelled`, helper `is_active_escrow_status`, `can_talent_respond_to_offer`, `total_escrow_required_minor`, plus 4 unit test baru.
- `backend/src/presentation/routes/contracts.rs` — guard F1 (funding wajib `hired`), cap alokasi, direct hire jadi offer, `accept_contract`/`decline_contract`/`pay_contract`, gerbang relink chat.
- `backend/src/presentation/routes/employer.rs` — `confirm_opportunity_escrow` transaksional, penagihan `budget × quota`, reuse intent `pending`.
- `backend/src/infrastructure/db/repositories.rs` — `settle_payment_intent_tx` (tolak status selain `pending_funding`, izinkan replay `funded`), `schedule_job_tx`, `cancel_pending_jobs_tx`.
- `backend/src/infrastructure/scheduler/worker.rs` — handler expiry per fase (`awaiting_acceptance` vs `pending_funding`), pesan sistem chat, expiry intent.
- `backend/src/presentation/routes/chat.rs` — gerbang kontak berbasis status aktif.
- `backend/src/presentation/routes/mod.rs` — route `accept`/`decline`/`pay` di router idempotensi.

**Konteks pasca-pull:** upstream (`d770f3f`) menambahkan endpoint board (`GET/PUT /api/contracts/:id/board`), auto-open percakapan saat pelamar di-`shortlisted`/`hired`, pelonggaran gerbang kontak, dan migration `0010_auth_otp...` + `0011_workspace_task_boards`. Karena itu migration escrow kita **dinomori ulang** menjadi `0012`/`0013`. Tidak ada konflik teks saat `stash pop`; guard `closed→hired`/`hired→hired`, gate status kontak, dan logika relink percakapan tetap utuh.

### Migration (baru, tidak mengubah yang lama)
- `backend/migrations/0012_escrow_contract_active_uniqueness.sql` — unique index kontrak aktif per `(opportunity_id, talent_id)`, menolak jalan bila sudah ada duplikat.
- `backend/migrations/0013_escrow_offer_consent.sql` — CHECK `escrow_status` 9 nilai (constraint lama di-drop via `pg_constraint`), recreate unique index yang mengecualikan `refunded`/`cancelled`.

### Frontend
- `src/types/timu.ts`, `src/lib/domain.ts` — union status baru + helper.
- `src/context/WorkspaceContext.tsx` — `acceptContract`/`declineContract`/`payContract`, idempotency key, refresh setelah checkout async.
- `src/pages/EmployerProjectsPage.tsx` — tombol Bayar Escrow, total `budget × quota`, filter aktif sadar `cancelled`.
- `src/pages/WorkspaceProjectPage.tsx`, `src/pages/TalentMyProjectsPage.tsx`, `src/pages/ChatPage.tsx` — UI offer Terima/Tolak/Bayar + copy status.
- `src/components/StatusBadge.tsx`, `src/components/EscrowVaultCard.tsx`, `src/pages/*DashboardPage.tsx`, `src/components/AppShell.tsx` — label & filter status.
- `src/lib/localWorkspaceEngine.ts` — guard demo (hired, kontrak aktif ganda, cap alokasi, `budget × quota`).

---

## 3. Hasil verifikasi lokal yang benar-benar dijalankan

Dijalankan pada 2026-12-19/20 di worktree ini, **setelah** `git pull origin backend`.

| # | Perintah | Exit | Catatan |
|---|---|---|---|
| 1 | `git pull origin backend` | `0` | Fast-forward `d0ed62e` → `d770f3f` (3 commit upstream). Perubahan kita di-stash lalu di-pop tanpa konflik teks. |
| 2 | `git diff --check` | `0` | Tidak ada whitespace error / marker konflik. |
| 3 | `npx tsc --noEmit` | `0` | Dijalankan ulang setelah merge frontend upstream. `node_modules` dipinjam lewat junction ke `C:\Users\user\OneDrive\Desktop\TIMU\TiMu\node_modules`, lalu junction dihapus (`rmdir`). |
| 4 | Parse YAML `.github/workflows/security-ci.yml` | `0` | `yaml.safe_load` OK; job terdeteksi: `rust-security-gate`, `migrations-gate`, `web-quality-gate`. |
| 5 | Sinkronisasi `package-lock.json` vs `package.json` | OK | `lockfileVersion: 3`; tidak ada dependency yang hilang dari lock root (prasyarat `npm ci`). |
| 6 | Cek versi migration duplikat (manual) | OK | Prefix versi unik: `0001`..`0013`. |
| 7 | Cek fungsi ganda hasil merge (`contracts.rs`, `employer.rs`) | OK | Tidak ada nama fungsi duplikat; import `fetch_contract_by_id` ada. |
| 8 | Apply `0001`..`0013` via `psql -v ON_ERROR_STOP=1` (PostgreSQL 16.16, WSL) | `0` | Semua migration sukses; `DO $$` assertion lolos: tepat 1 CHECK `escrow_status` (9 nilai) dan index `uq_escrow_contracts_active_project_talent` memuat `direct_hire` + `cancelled`. |
| 9 | Negative test `0012` pada DB `timu_neg` (seed 2 kontrak aktif duplikat) | PASS | `0012` gagal dengan "Ditemukan 1 pasangan kontrak Escrow aktif duplikat..."; index tidak terpasang. |

Lingkungan lokal yang dipakai: Rust `1.100.1` (rustup, WSL) dan PostgreSQL `16.16` (portable, port `55432`, WSL).

### Yang **tidak** bisa dijalankan di sini
- Audit RustSec (`cargo audit`) — butuh unduh advisory DB dari jaringan.

### 3.1 QA runtime end-to-end (dijalankan)

Backend asli di-build (`cargo build --locked`, dev profile) dan dijalankan di WSL dengan PostgreSQL 16.16 lokal, `APP_ENV=development`, `SEED_DEMO_DATA=true`, `SCHEDULER_INTERVAL_SECS=5`, tanpa key Midtrans (provider jatuh ke **Sandbox Payment Simulator**, checkout langsung settled). Skrip `qa_runtime.py` memakai HTTP API (register dengan PoW sungguhan, login, buat proyek, lamar, hire, fund, offer, accept, pay, decline) lalu memeriksa state langsung di DB.

Hasil: **49 PASS / 0 FAIL**.

| Kelompok | Cek | Bukti kunci |
|---|---|---|
| F1 `hired` | F1-1, F1-2, F1-4, F1-5 | fund sebelum hired → `403 "Lamaran talenta harus berstatus hired..."` dan 0 kontrak dibuat; setelah hired → `201` dan `escrow_status=funded`; fund kedua pasangan sama → `409`, tetap 1 kontrak aktif; non-pelamar → `403` |
| Multi-kuota | MQ-2..MQ-5 | `escrow_funded_minor = 300000 = 100000 x 3` sementara `budget_minor` tetap `100000`; `quota_filled` naik 1→2→3; fund talenta ke-4 (kuota penuh) → `409 "Proyek harus berstatus terbuka atau masih memiliki sisa kuota..."` |
| Direct hire | DH-1, DH-3, DH-4/5, DH-6, DH-7, DH-8 | offer → `awaiting_acceptance`; accept → `pending_funding` + job `expire_contract_payment` dijadwalkan ~7 hari; pay → `funded` (sandbox auto-capture) dengan tepat 1 payment intent; decline → `cancelled` dan job pending dibatalkan; offer baru setelah cancelled diizinkan; pay/decline pada state salah → `409` |
| Anti double-charge | DC-2 | pay ulang setelah funded → `409` |
| Expiry | EX-1 | `scheduled_jobs.run_at` dimundurkan → scheduler membatalkan kontrak (`cancelled`), job `completed`, audit `EXPIRE_CONTRACT_OFFER` tercatat |
| Gerbang kontak | CG-1, CG-2, CG-2b | percakapan tanpa kontrak/unlock/hired → `403`; saat `pending_funding` dan `funded` → `200` |
| Tautan chat→kontrak | CL-0..CL-3 | percakapan tertaut kontrak `awaiting_acceptance` → `403`, `pending_funding` → `403`, baru `funded` → `200` (gerbang memeriksa status kontrak, bukan sekadar `contract_id` ada) |
| Relasi direct hire | DG-1 | direct hire tanpa buka profil/percakapan → `403` |

QA area refund/cancel dan dispute (skrip terpisah `qa_dispute_refund.py`, basis yang sama): **38 PASS / 0 FAIL**.

| Kelompok | Cek | Bukti kunci |
|---|---|---|
| Cancel + refund | RC-1, RC-1b, RC-2, RC-3 | proyek terbayar tanpa talenta → `200`, refund = `escrow_funded_minor` (`50000`), status `closed`, audit `CANCEL_WITH_REFUND`; cancel ulang → `409`; proyek belum dibayar → refund `0`; dengan talenta aktif → `409` |
| Pengajuan sengketa | DS-1..DS-6 | sengketa oleh talenta → `201`, kontrak `disputed`, laporan `under_review`; sengketa ganda → `409`; pada kontrak disputed → `409`; kronologi pendek → `400`; kontrak tak dikenal → `404`; pengguna lain → `403` |
| Resolusi mediasi | MD-0..MD-5 | `refund_to_employer` → kontrak `refunded`, tanpa payout; `release_to_talent` → `released`, release `72000` + fee `8000` = gross `80000`, payout ledger `disbursed`, pesan sistem di chat; `split_settlement` 60/40 → tercatat `60000\|40000`, wallet release `60000`; split tanpa nominal / nominal ≥ gross → `400`; resolve ulang sengketa selesai → `409`; outcome tak dikenal & catatan pendek → `400`; non-admin ke konsol admin → `403` |

QA penutupan diskusi "Tidak Sepakat" (soft close, migration `0014_conversation_soft_close.sql`, kolom `conversations.closed_at`), skrip `qa_no_deal_close.py`: **27 PASS / 0 FAIL**.

| Kelompok | Cek | Bukti kunci |
|---|---|---|
| Chat gratis (ACC) | ND-A1..A8 | setelah Tidak Sepakat `closed_at` terisi dan respons memuat `closedAt`; kirim pesan oleh UMKM maupun talenta → `409` dan pesan tidak tersimpan; `GET messages` tetap `200` dengan riwayat utuh; tukar kontak → `409`; Tidak Sepakat ulang → `404`; ACC lamaran baru mengosongkan `closed_at` dan kedua pihak bisa kirim lagi |
| Unlock Token | ND-B1..B5 | refund berhasil dan `closed_at` terisi; UMKM tidak bisa chat gratis setelah refund → `409`; unlock ulang memotong 1 Token (`10 → 9`) dan membuka percakapan lagi |

Penutupan juga memblokir unggah lampiran baru ke chat (unduhan riwayat tetap diizinkan). Pembukaan lagi terjadi lewat `unlock_talent`, `open_applicant_chat`, ACC (shortlisted/hired), dan penawaran/pendanaan kontrak baru di `fund_contract`.

Skrip `qa_runtime.py`, `qa_dispute_refund.py`, dan `qa_no_deal_close.py` ada di `backend/qa/` (cara pakai di `backend/qa/README.md`). Keduanya menolak berjalan kecuali nama database berakhiran `_ci`, `_qa`, atau `_test`.

Catatan lingkungan QA: registrasi dibatasi 2/15 menit per IP (limiter persisten di `auth_rate_limits`), sehingga skrip QA yang berjalan di DB disposable mereset bucket limiter tersebut sebelum tiap register/login. Ini hanya untuk QA, bukan perubahan perilaku aplikasi.

---

## 4. Rencana verifikasi CI

Workflow `.github/workflows/security-ci.yml` sekarang berisi tiga job:

| Job | Isi |
|---|---|
| `rust-security-gate` | `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test --locked`, RustSec audit |
| `migrations-gate` (baru) | Postgres 16 service; tolak prefix versi duplikat; terapkan semua migration berurutan dengan `psql -v ON_ERROR_STOP=1`; assert constraint `escrow_status` (tepat 1 CHECK, memuat `awaiting_acceptance`/`cancelled`) dan index `uq_escrow_contracts_active_project_talent` (memuat `direct_hire` + `cancelled`) |
| `web-quality-gate` (baru) | Node 22 + cache npm; `npm ci`, `npm run lint` (`tsc --noEmit`), `npm run build` |

Trigger `pull_request.paths` diperluas ke file frontend (`src/**`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, dll) agar kedua gate benar-benar jalan.

Di bawah ini perintah ekuivalen untuk dijalankan manual/duplikasi lokal.

### 4.1 Backend — gate Rust (wajib, sudah ada)

```bash
cd backend
cargo fmt --check
cargo clippy --all-targets -- -D warnings   # sama persis dengan workflow
cargo test --locked                          # seluruh target (integration test ber-ignore)
cargo test --locked --lib                    # unit test termasuk state_machine
cargo test --locked --lib escrow             # filter fokus helper escrow
```

**Harapan:**
- `cargo test --locked --lib` menjalankan test unit di `state_machine.rs`, termasuk 4 test baru:
  `test_new_escrow_statuses_roundtrip`, `test_active_escrow_status_excludes_closed_and_pending`,
  `test_talent_only_responds_to_pending_offer`, `test_total_escrow_required_minor`.
- `tests/concurrency_financial.rs` ber-`#[ignore]`, jadi `cargo test --locked` **tidak** membutuhkan DB. Test itu hanya dijalankan manual ke staging (`-- --ignored`).

**Gagal jika:** ada warning clippy (karena `-D warnings`), atau `unwrap()` baru di jalur produksi.

### 4.2 Migration — Postgres disposable (wajib, paling berisiko)

Butuh Postgres 16. Contoh pakai container:

```bash
docker run --rm -d --name timu-mig -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=timu -p 55432:5432 postgres:16
docker exec timu-mig pg_isready -U postgres -d timu -t 30
```

Jalankan migrasi dengan `sqlx-cli` (memvalidasi checksum migration lama, lalu menerapkan semua migration termasuk `0012`/`0013`):

> **Catatan penomoran:** setelah `git pull origin backend`, upstream sudah memakai `0010_auth_otp_and_persistent_ratelimit.sql` dan `0011_workspace_task_boards.sql`. Migration escrow kita karena itu **dinomori ulang** menjadi `0012_escrow_contract_active_uniqueness.sql` dan `0013_escrow_offer_consent.sql` agar tidak bentrok versi dengan `sqlx::migrate!`.

```bash
cargo install sqlx-cli --no-default-features --features postgres,rustls --locked
export DATABASE_URL='postgres://postgres:postgres@127.0.0.1:55432/timu'
sqlx database create
sqlx migrate run --source backend/migrations
```

**Langkah 4.2b — buktikan `0012` menolak data duplikat (negative test).**
Uji ini harus dijalankan di DB **terpisah** dari 4.2, karena sengaja merusak data:

```bash
# 1) Terapkan 0001..0011 saja dulu (termasuk 0010/0011 milik upstream;
#    pindahkan sementara 0012/0013 keluar folder migrations).
# 2) Duplikat satu kontrak aktif yang sudah ada (supaya kolom NOT NULL ikut terisi):
psql "$DATABASE_URL" -c "
INSERT INTO escrow_contracts
SELECT * FROM escrow_contracts
WHERE opportunity_id <> 'direct_hire' AND escrow_status <> 'refunded'
LIMIT 1;"
# Jika INSERT ... SELECT * gagal karena PK/kolom generated, ganti hanya kolom id:
#   INSERT INTO escrow_contracts (id, opportunity_id, talent_id, escrow_status, ...)
#   SELECT 'ctr_dup_' || substr(md5(random()::text),1,8), opportunity_id, talent_id, escrow_status, ...
#   FROM escrow_contracts WHERE opportunity_id <> 'direct_hire' AND escrow_status <> 'refunded' LIMIT 1;
# 3) Jalankan 0012 → HARUS gagal dengan pesan
#    'Ditemukan % pasangan kontrak Escrow aktif duplikat...'
sqlx migrate run --source backend/migrations
```

**Harapan:**
- `0012` sukses pada DB bersih, gagal pada DB dengan duplikat (pesan Indonesia).
- `0013` sukses; cek constraint & index:

```bash
psql "$DATABASE_URL" -c "\d escrow_contracts" | grep -A6 escrow_status
psql "$DATABASE_URL" -c "
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid='escrow_contracts'::regclass AND contype='c';"
# Harus ada TEPAT satu CHECK escrow_status bernama escrow_contracts_escrow_status_check
# dengan 9 nilai, termasuk awaiting_acceptance dan cancelled.

psql "$DATABASE_URL" -c "
SELECT indexdef FROM pg_indexes
WHERE tablename='escrow_contracts'
  AND indexname='uq_escrow_contracts_active_project_talent';"
# WHERE harus memuat: opportunity_id <> 'direct_hire'
#   AND escrow_status NOT IN ('refunded','cancelled')
```

**Gagal jika:** ada >1 CHECK `escrow_status`, index masih mengecualikan `refunded` saja, atau `0012` lolos pada data duplikat.

### 4.3 Frontend — gate TypeScript & build

```bash
npm ci
npm run lint        # tsc --noEmit
npm run build       # vite build
```

**Harapan:** keduanya exit `0`; build menghasilkan `dist/` tanpa error PWA/manifest.

### 4.4 Hygiene

```bash
git diff --check
git status --porcelain   # tidak boleh ada artefak build/DB tertinggal
```

---

## 5. Checklist QA manual

Prasyarat: backend + Postgres berjalan, migrasi `0012`/`0013` sudah diterapkan, frontend dev server hidup, dan `SCHEDULER_INTERVAL_SECS=5` untuk skenario expiry (default 60 detik, minimum 5).

Aktor uji memakai data F1 asli:

- Employer: `usr_46e8337aeb7e`
- Opportunity: `opp_14f773fe` (quota 1)
- Talenta: `usr_244ea8a331d5`
- Kontrak lama (regresi F1): `ctr_8c491025`

### 5.1 F1 — Funding wajib `hired`

| # | Langkah | Ekspektasi |
|---|---|---|
| F1-1 | Sebagai **employer**, `POST /api/contracts/fund` (header `Idempotency-Key`) dengan `opportunity_id = opp_14f773fe`, `talent_id = usr_244ea8a331d5`, sementara aplikasi talenta masih `applied`/`shortlisted` | `403` "Lamaran talenta harus berstatus hired sebelum dana Escrow dikunci."; **tidak** ada baris `escrow_contracts` baru; tidak ada checkout Midtrans |
| F1-2 | Employer menekan **Hire & Buka Escrow** pada pelamar | `updateApplicationStatus('hired')` sukses, lalu `fund_contract` dengan `opportunity_id` membuat kontrak berstatus **`funded`** (dana proyek sudah ditahan saat publish) — **bukan** `awaiting_acceptance` |
| F1-3 | Employer mengulang `fund` saat aplikasi sudah `hired` dan belum ada kontrak aktif | Lolos guard F1, kontrak `funded` dibuat |
| F1-4 | `fund` saat sudah ada kontrak aktif (non-`cancelled`) untuk opportunity + talenta sama | Ditolak (cek kontrak aktif 409), tidak ada kontrak kedua |
| F1-5 | `fund` untuk talenta yang bukan pelamar opportunity itu | Ditolak (`forbidden`) |

### 5.2 Direct hire — offer → accept → pay (tanpa `opportunity_id`)

Berlaku untuk direct hire dari chat/profil (kontrak `opportunity_id = 'direct_hire'`). Hire lewat daftar pelamar proyek **tidak** memakai siklus offer ini — lihat 5.1 F1-2.

| # | Langkah | Ekspektasi |
|---|---|---|
| DH-1 | Employer kirim offer dari halaman proyek/chat | Kontrak `awaiting_acceptance`; pesan sistem chat muncul; audit `CONTRACT_OFFER_CREATED` tercatat |
| DH-2 | Talenta buka **Talent My Projects** / workspace / chat | Kartu offer tampil dengan **Terima Offer** dan **Tolak** |
| DH-3 | Talenta klik **Terima Offer** | `escrow_status = pending_funding`; employer melihat tombol **Bayar Escrow**; audit `OFFER_ACCEPTED`; job `expire_contract_payment` dijadwalkan `now + 7 hari` |
| DH-4 | Employer klik **Bayar Escrow** | Order id unik dibuat, checkout Midtrans kembali, status tetap `pending_funding` sampai settle; audit `CONTRACT_PAYMENT_INITIATED` |
| DH-5 | Setelah webhook/`settle` sukses | `escrow_status = funded` (atau tetap `funded` bila replay), job `expire_contract_payment` dibatalkan, audit `PAYMENT_SETTLED` |
| DH-6 | Talenta klik **Tolak** pada offer `awaiting_acceptance` | `escrow_status = cancelled`; tidak ada dana ditarik; job `expire_contract_offer` + `expire_contract_payment` dibatalkan; audit `OFFER_DECLINED` |
| DH-7 | Setelah offer direct hire ditolak/expired, employer mengirim offer baru ke talenta yang sama | Offer baru **boleh** dibuat (`opportunity_id = 'direct_hire'` dikecualikan dari unique index) |
| DH-7b | Kontrak proyek berstatus `cancelled` (mis. expired) untuk talenta+proyek tertentu, lalu employer mem-`fund` talenta itu lagi | Kontrak baru **boleh** dibuat; unique index mengecualikan `cancelled` |
| DH-8 | `decline` pada kontrak `pending_funding`/`funded` | Ditolak (hanya dari `awaiting_acceptance`) |

### 5.3 Anti double-charge

| # | Langkah | Ekspektasi |
|---|---|---|
| DC-1 | Klik **Bayar Escrow** dua kali cepat (atau dua tab) dengan `Idempotency-Key` sama | Hanya satu checkout; respons kedua memutar ulang hasil pertama |
| DC-2 | Klik **Bayar Escrow** dua kali dengan `Idempotency-Key` berbeda | Tetap hanya satu checkout hidup per kontrak (intent `pending` dipakai ulang); tidak ada order ganda |
| DC-3 | Panggil `/api/payments/:orderId/status` berulang setelah sukses | Idempoten: `funded` tidak berubah, tidak memicu penarikan lagi |
| DC-4 | Kirim ulang webhook Midtrans `settlement` untuk order yang sama | Replay ditolak/diabaikan dengan aman, status tetap `funded` |
| DC-5 | `escrow_contracts` untuk kontrak tsb | `gross_amount_minor` tidak bertambah; hanya satu baris |

### 5.4 Multi-kuota — tagih `budget × quota`

| # | Langkah | Ekspektasi |
|---|---|---|
| MQ-1 | Buat opportunity `quota_total = 3`, budget `B` | Layar pembayaran pra-tayang menampilkan `3 × B` (mis. "3 orang × Rp B") |
| MQ-2 | Konfirmasi pembayaran escrow | `opportunities.escrow_funded_minor = 3 × B`; `budget_minor` tetap `B` |
| MQ-3 | Hire talenta ke-1 | Kontrak `gross_amount_minor = B`; alokasi terpakai `B` dari `3B` |
| MQ-4 | Hire talenta ke-3, lalu coba hire talenta ke-4 | Setelah hire ke-3 total alokasi `3B` dan `quota_filled = quota_total`; hire ke-4 ditolak (kuota penuh / cap alokasi) |
| MQ-5 | Coba `fund` talenta ke-4 langsung dengan `opportunity_id` yang kuotanya penuh | Ditolak "Kuota talenta untuk proyek ini sudah penuh." |
| MQ-6 | Opportunity lama (dibayar 1×) lalu ada hire ke-2 | Tidak boleh menagih ulang diam-diam; sistem menolak atau meminta top-up sesuai aturan forward-only |

### 5.5 Expiry

| # | Langkah | Ekspektasi |
|---|---|---|
| EX-1 | Offer `awaiting_acceptance`; set `scheduled_jobs.run_at = NOW() - interval '1 min'` untuk `expire_contract_offer`, tunggu 1 tick | Kontrak `cancelled`, job `done`, pesan sistem chat terkirim, audit `EXPIRE_CONTRACT_OFFER` |
| EX-2 | `pending_funding` dengan job `expire_contract_payment`; backdate `run_at` | Kontrak `cancelled`, intent `pending` menjadi `expired`, broadcast terkirim |
| EX-3 | Offer diterima lalu dibayar sebelum deadline | Job offer-expiry dibatalkan; job `expire_contract_payment` dijadwalkan `now + 7 hari` saat accept |
| EX-4 | Checkout baru dibuat (re-pay) | Deadline `expire_contract_payment` di-reschedule `now + 2 hari` (tidak balapan dengan deadline acceptance) |
| EX-5 | Intent `escrow_opportunity` lama dengan nominal tidak cocok | Di-expire, bukan dibayar dengan nominal salah |

### 5.6 Gerbang kontak chat

| # | Langkah | Ekspektasi |
|---|---|---|
| CG-1 | Kontrak `awaiting_acceptance` | Tukar kontak **ditolak** (belum ada dasar) |
| CG-2 | Kontrak `funded`/`deliverable_submitted`/`revision_requested`/`disputed` | Tukar kontak **diizinkan** |
| CG-3 | Kontrak `released` | Tukar kontak **ditolak** |
| CG-4 | Kontrak `refunded` atau `cancelled` | Tukar kontak **ditolak** |
| CG-5 | Percakapan sudah tertaut kontrak aktif, lalu talenta mencoba mulai kontrak baru | Relink **tidak menimpa** tautan kontrak aktif |
| CG-6 | Percakapan tertaut kontrak `cancelled`, lalu offer baru dibuat | Relink **boleh** (tautan lama tidak aktif) |

### 5.7 Demo mode (local engine)

| # | Langkah | Ekspektasi |
|---|---|---|
| DM-1 | Demo: hire pelamar yang belum `hired` | UI/demo menolak, sama seperti backend |
| DM-2 | Demo: buat kontrak aktif kedua untuk talenta+proyek sama | Ditolak |
| DM-3 | Demo: hire melebihi alokasi `budget × quota` | Ditolak dengan pesan cap |
| DM-4 | Demo: opportunity `quota_total = 3` | Beban escrow = `3 × budget` |
| DM-5 | Demo: ubah status aplikasi `hired → hired` | Diizinkan (idempoten), hanya `closed → hired` yang ditolak |

### 5.8 UI & copy status

| # | Langkah | Ekspektasi |
|---|---|---|
| UI-1 | `EscrowVaultCard` pada `awaiting_acceptance` | Stage 1, badge "Menunggu Persetujuan" |
| UI-2 | `EscrowVaultCard` pada `cancelled` | Badge "Dibatalkan", tanpa CTA bayar |
| UI-3 | `EscrowStatusBadge` untuk 9 status escrow | Semua punya label & warna; tidak ada fallback "unknown" |
| UI-4 | Dashboard employer/talenta | Kontrak `released`/`refunded`/`cancelled` **tidak** dihitung sebagai aktif |
| UI-5 | `TalentMyProjectsPage` kartu selesai | Copy benar untuk `cancelled` ("tidak ada dana diterima") dan `refunded` ("dana dikembalikan") |
| UI-6 | `ChatPage` setelah offer terkirim | Pesan sukses memakai `escrowStatus` dari respons, bukan asumsi lokal |
| UI-7 | Checkout Midtrans async selesai | Halaman me-refresh state (`loadWorkspace`) sehingga status `funded` tampil tanpa reload manual |

---

## 6. Risiko residual & batasan

1. **Migration belum diuji pada data nyata.** `0012` sengaja gagal bila ada kontrak aktif duplikat. Bila data produksi punya duplikat, deploy akan berhenti. Query pra-cek di bawah memakai syarat yang sama persis dengan `0012` (hanya mengecualikan `refunded`), bukan syarat `0013`:
   ```sql
   SELECT opportunity_id, talent_id, COUNT(*)
   FROM escrow_contracts
   WHERE opportunity_id <> 'direct_hire' AND escrow_status <> 'refunded'
   GROUP BY 1,2 HAVING COUNT(*) > 1;
   ```
2. **`0013` menghapus semua CHECK yang menyebut `escrow_status`.** Aman selama hanya ada satu, tetapi bila ada CHECK tambahan buatan manual, ikut terhapus. `ADD CONSTRAINT` juga memvalidasi baris lama, jadi migration gagal bila ada nilai status di luar 9 nilai (termasuk NULL). Verifikasi pasca-migrasi wajib (bagian 4.2).
3. **Tidak ada jalur refund provider.** `refund_transaction` tidak pernah dipanggil; `cancel_opportunity_refund` hanya mengubah status DB. Karena itu alur consent dirancang offer-first agar dana tidak pernah masuk sebelum persetujuan. Bila kelak ada refund, perlu implementasi provider terpisah.
4. **Observability sebagian sudah diverifikasi runtime.** QA runtime mengonfirmasi audit `EXPIRE_CONTRACT_OFFER` tercatat. Audit lain (`CONTRACT_OFFER_CREATED`/`OFFER_ACCEPTED`/`OFFER_DECLINED`/`CONTRACT_PAYMENT_INITIATED`/`PAYMENT_SETTLED`) baru dicek lewat review kode dan tetap perlu dikonfirmasi.
5. **Data multi-kuota lama bersifat forward-only.** Opportunity yang dulu dibayar 1× tidak otomatis ditagih ulang; hire tambahan akan ditolak cap. Ini keputusan sadar, bukan bug.
6. **Idempotensi bergantung pada header.** `accept`/`decline`/`pay` berada di router idempotensi. Klien yang tidak mengirim `Idempotency-Key` kehilangan proteksi double-submit; UI sudah mengirim, tetapi integrasi pihak ketiga harus diuji.
7. **Demo engine hanya guard, bukan model penuh.** Demo tidak memodelkan siklus offer; ia hanya mencegah aksi yang ditolak backend. Perbedaan perilaku demo vs backend pada offer harus diterima sebagai batasan.

---

## 7. State git (penting)

```
Branch : backend
Commit : TIDAK ADA commit baru
Push   : TIDAK ADA push
Base   : d770f3f (setelah `git pull origin backend`)
Untracked: .superpowers/, docs/superpowers/,
           backend/migrations/0012_escrow_contract_active_uniqueness.sql,
           backend/migrations/0013_escrow_offer_consent.sql
```

`git diff --stat` dihitung ulang setelah pull (lihat bagian 3).

---

## 8. Urutan eksekusi yang disarankan

1. Jalankan gate Rust (4.1) — harus hijau sebelum apa pun.
2. Jalankan migration pada Postgres disposable (4.2) termasuk negative test `0012`.
3. Jalankan gate frontend (4.3).
4. Baru lakukan QA manual (bagian 5), mulai dari F1 → direct hire → multi-kuota → expiry → contact gate.
5. Jika semua hijau, baru pertimbangkan commit. **Sampai saat itu, jangan commit/push.**