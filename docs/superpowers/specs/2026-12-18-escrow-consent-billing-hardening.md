# Design: Hardening Escrow — Consent Direct Hire, Penagihan Multi-Kuota, Tautan Chat

Tanggal: 2026-12-18
Branch: `backend` (belum di-commit)
Status: menunggu persetujuan

## 1. Konteks

Audit business-logic menemukan F1: `POST /api/contracts/fund` bisa membuat kontrak untuk
talenta yang tidak pernah melamar. F1 sudah diperbaiki (guard lamaran `hired` + unique index
`0012`). Saat review, ditemukan tiga masalah lain dan satu ketidaksesuaian demo:

1. **Direct hire tanpa persetujuan talenta.** Employer bisa membuka profil (1 Token) lalu
   langsung membuat kontrak `funded` atas nama talenta yang tidak pernah setuju.
2. **Escrow multi-kuota hanya dibayar sekali.** `confirm_opportunity_escrow` menagih
   `budget_minor`, tetapi setiap hire mem-fund kontrak sebesar `budget_minor`; `quota_total`
   bisa sampai 20. Sudah dimitigasi dengan cap alokasi, tetapi fitur proyek tim jadi tidak
   bisa hire lebih dari satu.
3. **`conversations.contract_id` ditimpa.** Percakapan unik per (employer, talenta), sehingga
   kontrak kedua menimpa tautan kontrak pertama; gerbang tukar kontak memakai
   `contract_id IS NOT NULL` sehingga kontrak yang sudah `refunded` tetap membuka akses.
4. **Demo engine tidak menegakkan guard** yang sekarang ada di backend.

## 2. Tujuan

- Direct hire punya persetujuan eksplisit dari talenta sebelum ada uang atau kewajiban.
- Proyek multi-kuota menagih dana yang cukup untuk seluruh kuota, tanpa memungkinkan
  kontrak ter-fund melebihi uang yang masuk.
- Tautan chat→kontrak tidak menyesatkan dan tidak membuka akses kontak tanpa dasar.
- Demo lokal tidak lagi mengizinkan alur yang ditolak backend (guard saja; alur offer
  tidak dimodelkan di demo).

## 3. Non-goals

- Tidak membangun jalur refund uang ke provider. `refund_transaction` ada di trait tetapi
  tidak pernah dipanggil; itu pekerjaan terpisah.
- Tidak mengubah alur refund pembatalan proyek yang sudah ada (tetap DB-only).
- Tidak mengubah harga Token.
- Tidak mengubah alur dispute/release/sertifikat.
- Tidak mengubah model direct hire lain di luar consent (mis. fee, limit).
- Tidak commit/push.

## 4. Keputusan

| # | Keputusan | Alasan |
|---|---|---|
| 1 | **Offer dulu, uang belakangan**: kontrak direct hire dibuat `awaiting_acceptance` tanpa checkout. Talenta `accept` → `pending_funding`; employer lalu `pay` → checkout. Talenta `decline` / lewat 7 hari → `cancelled`. | Tidak ada uang berpindah sebelum persetujuan, jadi tidak butuh jalur refund provider yang belum ada. |
| 2 | **Tagih `budget_minor × quota_total` di awal** (checkout + `payment_intents` + `escrow_funded_minor`). | Paling kecil, refund yang ada tetap benar (hanya bisa batal saat 0 hire), dan cap alokasi otomatis mengizinkan hingga `quota` hire. |
| 3 | **Gerbang kontak berbasis status escrow** dan **tidak menimpa tautan kontrak aktif**. | Menutup kebocoran akses tanpa migrasi kolom. |
| 4 | **Demo engine: guard saja**, tidak memodelkan alur offer. | Menjaga demo tidak lolos pada alur yang ditolak backend tanpa melipatgandakan kerja frontend; keterbatasannya dicatat eksplisit. |
| 5 | **ChatPage ikut dilengkapi** (buat offer + tombol Terima/Tolak/Bayar di kartu escrow). | Direct hire memang dibuat dari chat; tanpa ini employer tidak bisa menyelesaikan alur. |
| 6 | **Data lama forward-only**, tanpa remediasi otomatis. | Belum ada alur top-up; remediasi uang tidak bisa dilakukan tanpa memindahkan dana. |

### Yang saya putuskan sendiri (perlu dicek saat review)

- Masa berlaku offer direct hire: **7 hari**, konsisten dengan jendela lain di repo.
- Status escrow yang dianggap "aktif" untuk gerbang kontak:
  `funded`, `deliverable_submitted`, `revision_requested`, `disputed`.
  `released` sengaja tidak termasuk agar kontrak selesai tidak membuka kontak baru.
- Nama endpoint baru: `accept`, `decline`, `pay` (lihat 5.1).
- Pesan sistem chat dibuat minimal (satu pesan per transisi offer).
- **`pay` memakai ulang payment intent yang masih pending** untuk kontrak itu
  (cari `payment_intents` dengan `purpose='escrow_contract'`, `reference_id=contract_id`,
  `status='pending'`). Checkout baru hanya dibuat bila tidak ada. Ini mencegah dua
  checkout hidup untuk satu kontrak, termasuk kontrak `pending_funding` lama yang dibuat
  sebelum perubahan ini.
- **Job expiry berlaku untuk dua status**: `awaiting_acceptance` (offer tak dijawab) dan
  `pending_funding` (sudah diterima tetapi tidak dibayar / pembayaran gagal). Keduanya
  menjadi `cancelled` setelah 7 hari. Ini mencegah status menggantung permanen karena
  `settle_payment_intent_tx` adalah satu-satunya jalan keluar dari `pending_funding`.
- **Audit log ditulis untuk `accept`, `decline`, dan `pay`** (`OFFER_ACCEPTED`,
  `OFFER_DECLINED`, `CONTRACT_PAYMENT_INITIATED`), mengikuti pola transisi escrow lain.
  Tidak ada kolom timestamp consent baru; bukti consent = audit log + pesan sistem.
- **Data lama bersifat forward-only.** Proyek multi-kuota yang sudah terbit sebelum
  perubahan ini punya `escrow_funded_minor = budget_minor`, sehingga hanya bisa hire satu
  orang. Tidak ada jalur top-up (belum ada alur pembayaran tambahan), jadi remediasinya
  adalah employer membatalkan lalu menerbitkan ulang. Bagian ops menyertakan query
  diagnostik.

## 5. Rincian

### 5.1 Direct hire: offer → accept → pay (item #1)

**Status baru** di `EscrowStatus` (`backend/src/domain/state_machine.rs`):
`AwaitingAcceptance` (`awaiting_acceptance`), `Cancelled` (`cancelled`).

**Perubahan `fund_contract` (`contracts.rs`)**

- Cabang `opp_id == "direct_hire"` **tidak lagi** memanggil `create_checkout`.
  Kontrak dibuat dengan `escrow_status = 'awaiting_acceptance'`,
  `provider_payment_intent_id = ''`, `escrow_provider = provider.kind().as_str()`.
- Respons `FundContractResponse.payment` diisi placeholder:
  `provider`, `provider_name`, `is_sandbox`, `status = "awaiting_acceptance"`,
  `provider_intent_id = ""`, `snap_token`/`redirect_url` = `None`.
- Pesan sistem chat: "Menunggu persetujuan talenta sebelum dana Escrow dikunci."
- Jadwalkan job `expire_contract_offer` 7 hari.

**Endpoint baru**

| Method | Path | Aktor | Efek |
|---|---|---|---|
| POST | `/api/contracts/:id/accept` | talenta pemilik kontrak | `awaiting_acceptance` → `pending_funding`; batalkan job expiry; pesan sistem |
| POST | `/api/contracts/:id/decline` | talenta pemilik kontrak | `awaiting_acceptance` → `cancelled`; batalkan job expiry; pesan sistem |
| POST | `/api/contracts/:id/pay` | employer pemilik kontrak | `pending_funding` → buat checkout + `payment_intents` (`escrow_contract`); sinkron → `funded` |

- Semua endpoint mengunci baris kontrak `FOR UPDATE` dan memvalidasi kepemilikan + status.
- `accept`/`decline` menolak bila status bukan `awaiting_acceptance` (409).
- `pay` menolak bila status bukan `pending_funding` (409).
- `pay` mencari payment intent `escrow_contract` yang masih `pending` untuk kontrak itu
  lebih dulu; bila ada, checkout lama dipakai ulang, bila tidak ada baru dibuat. Ini
  menghindari dua checkout aktif (dan potensi dua settlement) untuk satu kontrak.
- `pay` memakai `provider.kind().as_str()` untuk `escrow_provider` (hindari bug `"midtrans"`).
- `accept`/`decline`/`pay` menulis audit log.
- Respons `accept`/`decline`: `ContractMutationResponse`.
  Respons `pay`: `FundContractResponse`.

**Worker** (`infrastructure/scheduler/worker.rs`)

- Job baru `expire_contract_offer`: lock kontrak; bila status `awaiting_acceptance` atau
  `pending_funding`, set `cancelled`, audit `EXPIRE_CONTRACT_OFFER`, pesan sistem.
  `pending_funding` ikut di-expire agar kontrak yang pembayarannya gagal/kedaluwarsa tidak
  menggantung selamanya.
- `cancel_pending_jobs_tx` dipanggil saat accept/decline (dan saat `pay` berhasil).

**Frontend**

- `EmployerProjectsPage`: kartu kontrak `pending_funding` untuk direct hire menampilkan
  tombol **"Bayar Escrow"** → `payContract`; `awaiting_acceptance` menampilkan
  "Menunggu persetujuan talenta".
- `TalentMyProjectsPage`: kartu offer `awaiting_acceptance` dengan tombol
  **Terima** / **Tolak**.
- `ChatPage`: setelah membuat direct hire, pesan sukses tidak lagi menyatakan dana
  terkunci. Kartu escrow di dalam chat menampilkan status offer dan tombol
  **Terima**/**Tolak** (talenta) atau **Bayar Escrow** (employer) sesuai peran dan status.
- `WorkspaceContext`: tambah `acceptContract`, `declineContract`, `payContract`.

**Migrasi `0013_escrow_offer_consent.sql`**

- Perluas CHECK `escrow_status` dengan dua nilai baru. Constraint asli dibuat inline tanpa
  nama, jadi migrasi menghapus **semua** check constraint pada kolom `escrow_status`
  lewat `pg_constraint`, lalu menambah satu constraint bernama.
- Perbarui unique index `0012`: predikat menjadi
  `escrow_status NOT IN ('refunded','cancelled')`
  agar offer yang dibatalkan tidak menghalangi offer berikutnya untuk talenta yang sama.

### 5.2 Penagihan multi-kuota (item #2)

- Helper domain baru di `state_machine.rs` (atau `domain/money.rs`):
  `pub fn total_escrow_required_minor(budget_minor: i64, quota_total: i32) -> Option<i64>`
  memakai `checked_mul` + `checked_add` (quota minimal 1).
- `employer.rs::confirm_opportunity_escrow`:
  - `amount_minor` checkout = helper di atas; error 422 bila `None`.
  - `payment_intents.amount_minor` = nilai yang sama.
- `repositories.rs::settle_payment_intent_tx` cabang `escrow_opportunity`:
  `escrow_funded_minor` = helper di atas (bukan `opp.budget_minor`).
- `contracts.rs` cap alokasi:
  - `SUM(gross_amount_minor)` mengecualikan `refunded` **dan** `cancelled`.
  - `prepaid_escrow_minor` tetap `escrow_funded_minor` (fallback `budget_minor`).
- Frontend modal pre-publish escrow menampilkan total `budget × quota`, bukan `budget`.
- `opportunities.budget_minor` tetap berarti "budget per talenta"; label UI diberi
  keterangan "/ orang" bila `quota_total > 1`.

### 5.3 Tautan chat → kontrak (item #3)

- `chat.rs` (gerbang tukar kontak): ganti `contract_id.is_none()` dengan pengecekan
  kontrak aktif:
  ```sql
  SELECT EXISTS(
    SELECT 1 FROM escrow_contracts
    WHERE id = $1
      AND escrow_status IN ('funded','deliverable_submitted','revision_requested','disputed')
  )
  ```
  Bila `contract_id` NULL atau kontrak tidak aktif → tetap wajib `talent_unlocks` aktif.
- `contracts.rs` (attach percakapan): hanya `UPDATE conversations SET contract_id` bila
  `contract_id IS NULL`, atau kontrak lama berstatus `refunded`/`cancelled`/`released`.
  Bila ada kontrak aktif lain, tautan dibiarkan (kontrak baru tetap dibuat, hanya tidak
  menimpa tautan).
- Tidak ada perubahan skema, tidak ada backfill.

### 5.4 Paritas demo engine (item #4)

**Lingkup: guard saja.** Demo tidak memodelkan `awaiting_acceptance`/`accept`/`decline`/`pay`
dan tidak mengubah cara publish demo menagih. Keterbatasan yang diterima: alur offer direct
hire dan proyek tim multi-hire tidak bisa dipertunjukkan di mode demo; demo tetap
"hire + fund" satu klik untuk proyek biasa.

`src/lib/localWorkspaceEngine.ts`:

- `updateApplicationStatus`: tolak bila lamaran tidak ada; tolak transisi ke `hired` bila
  belum `applied`/`shortlisted` (mengikuti backend).
- `fundContract`:
  - wajib ada lamaran `hired` untuk (opportunityId, talentId) — untuk `direct_hire` dilewati;
  - tolak bila sudah ada kontrak aktif (status bukan `refunded`/`cancelled`);
  - tolak bila `SUM(gross)` + gross baru > `opportunity.escrowFundedMinor ?? budget`.

## 6. Risiko

| Risiko | Mitigasi |
|---|---|
| CHECK constraint lama tidak terhapus karena nama berbeda | Hapus lewat `pg_constraint` berdasarkan definisi kolom, bukan nama tebakan |
| `cancelled` dihitung sebagai kontrak aktif | Semua query "aktif" memakai daftar status eksplisit, bukan `<> 'refunded'` |
| Offer menggantung | Job expiry 7 hari + tombol decline |
| Kontrak `pending_funding` menggantung | Job expiry yang sama mencakup `pending_funding` |
| Dua checkout untuk satu kontrak | `pay` memakai ulang intent `pending` yang ada |
| Proyek multi-kuota lama hanya bisa hire 1 | Forward-only; employer batal + terbitkan ulang. Query diagnostik di bawah |
| Frontend menampilkan status tak dikenal | Label fallback untuk `awaiting_acceptance`/`cancelled` di kedua halaman |
| Perubahan Rust tidak bisa dikompilasi di mesin ini | Review manual + `cargo test --lib` wajib dijalankan di CI/lokal sebelum merge |

Query diagnostik pra-deploy:

```sql
-- Proyek multi-kuota yang sudah dibayar tetapi dananya hanya 1x budget
SELECT id, title, quota_total, quota_filled, budget_minor, escrow_funded_minor
FROM opportunities
WHERE opportunity_type = 'escrow_gig'
  AND quota_total > 1
  AND escrow_funded_minor IS NOT NULL
  AND escrow_funded_minor < budget_minor * quota_total;

-- Kontrak direct hire yang menggantung di pending_funding
SELECT id, employer_id, talent_id, escrow_status, created_at
FROM escrow_contracts
WHERE opportunity_id = 'direct_hire'
  AND escrow_status = 'pending_funding';
```

## 7. Verifikasi yang direncanakan

- `npm run lint` (tsc) — bisa dijalankan di sini.
- Unit test domain baru (`total_escrow_required_minor`, guard offer).
- `cargo test --lib` — **harus** dijalankan di environment ber-Rust.
- SQL migration diperiksa manual; jalankan di DB staging sebelum produksi.

## 8. Rollback

- Migrasi `0013` bersifat aditif (status baru) kecuali penggantian constraint; rollback
  berarti mengembalikan constraint lama — aman selama tidak ada baris berstatus baru.
- Endpoint baru tidak mengubah endpoint lama; `fund_contract` direct hire berubah perilaku,
  jadi rollback kode mengembalikan alur lama.