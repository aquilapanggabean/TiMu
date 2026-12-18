# TiMu Compliance & Infrastructure Runbook (Indonesia Release 1.0)

Dokumen ini merangkum langkah operasional di sisi infrastruktur AWS, OSS/Kemkomdigi, dan parameter produksi SSM agar operasional TiMu patuh terhadap **PBI 10/2025**, **PMK 168/2023**, **PMK 131/2024**, **PMK 37/2025**, **Peraturan BPS No. 7 Tahun 2025 (KBLI 2025)**, serta **UU No. 27 Tahun 2022 & PP No. 33 Tahun 2026** (berlaku penuh **16 Januari 2027**).

---

## 1. Status Konfigurasi & Feature Flag Produksi (SSM `/timu/prod/*`)

| Parameter SSM | Nilai Default MVP | Kapan Diubah / Diisi |
| :--- | :--- | :--- |
| `DIRECT_PAYOUT_MODE` | `true` | Wajib `true` agar pencairan 90% tidak mengendap di wallet dan disalurkan via `DirectPayoutProvider`. |
| `ALLOW_MANUAL_ADMIN_WITHDRAWAL` | `false` | Tetap `false` di produksi agar Admin tidak mengeksekusi transfer manual (PBI 10/2025). |
| `XENDIT_SECRET_KEY` | *(kosong = sandbox direct payout)* | Isi dengan live API key Xendit (`xnd_production_...`) setelah kontrak merchant & KYC badan usaha PT disetujui Xendit. |
| `XENDIT_WEBHOOK_TOKEN` | *(opsional di MVP)* | Isi token verifikasi callback Xendit bersamaan dengan aktivasi `XENDIT_SECRET_KEY`. |
| `XENDIT_PLATFORM_ACCOUNT_ID` | *(opsional)* | Isi `for-user-id` sub-account platform Xendit XenPlatform bila memakai arsitektur split sub-account. |
| `IS_PKP_PPN_ENABLED` | `false` | Ubah ke `true` setelah omzet murni (fee 10% + pemakaian token + langganan) > Rp4,8 M/tahun dan dikukuhkan PKP (PPN efektif 11% = 12% × 11/12 DPP Nilai Lain, PMK 131/2024). |
| `ENABLE_PMK37_PPH22` | `false` | Ubah ke `true` setelah memenuhi ambang batas PER-15/PJ/2025 dan menerima **SK Penunjukan DJP** (memungut PPh 22 0,5% kecuali WP OP ≤ Rp500 juta ber-Surat Pernyataan / SKB). |

---

## 2. Checklist Legalitas Badan Usaha, KBLI 2025, & PSE Kemkomdigi

1. **KBLI 2025 (Peraturan BPS No. 7 Tahun 2025 — Menggantikan KBLI 63122 sejak 16 Juni 2026)**:
   - Cantumkan kombinasi kode berikut dalam Akta Pendirian/Perubahan PT dan NIB OSS:
     - **KBLI 82400** / **KBLI 96400**: Intermediasi proyek mikro/gig dan jasa profesional lepas.
     - **KBLI 63900**: Portal pencarian web / direktori Blind Discovery & papan lowongan pasif.
     - **KBLI 58290** / **KBLI 62010**: Komponen SaaS, kuota Token UMKM, dan Verifiable Certificate.
   - Pastikan kategori `part_time` & `full_time` tetap berupa *job board* pasif (tanpa Escrow & penempatan aktif) agar terhindar dari kewajiban **SIU LPTKS** (`Permenaker 39/2016`).
2. **TD-PSE Lingkup Privat Kemkomdigi**:
   - Setelah NIB OSS terbit, daftarkan sistem `https://timu.live` di portal PSE Lingkup Privat Kemkomdigi (`PP 71/2019` & `Permenkominfo 5/2020`).

---

## 3. Tata Kelola Data Pribadi (`PP No. 33 Tahun 2026`) & Migrasi ke Region Jakarta (`ap-southeast-3`)

Selama server masih berjalan sementara di **`ap-southeast-1` (Singapura)** sebelum cutover final:
1. Tandatangani **AWS Data Processing Addendum (DPA)** + mekanisme **Standard Contractual Clauses (SCC)** di AWS Artifact sesuai **Pasal 162–164 PP No. 33 Tahun 2026**.
2. Tandatangani **DPA** bersama mitra PJP (Xendit / Midtrans).
3. Susun **Record of Processing Activities (RoPA)** merujuk retensi wajib 10 tahun (`financial_retention_vault`) dan SLA **3×24 jam** (`data_subject_requests`).

### Langkah Cutover Infrastruktur ke AWS Jakarta (`ap-southeast-3`) Sebelum 16 Januari 2027
1. **Aurora PostgreSQL**:
   - Buat snapshot terenkripsi KMS dari cluster `timu-prod-aurora` di `ap-southeast-1`.
   - Salin (*Copy Snapshot*) lintas region ke `ap-southeast-3`, lalu *Restore* cluster Aurora PostgreSQL baru di `ap-southeast-3` dengan IAM Database Auth (`timu_app`).
2. **S3 Private & S3 Audit WORM**:
   - Buat bucket baru di `ap-southeast-3` (`timu-private-id-...` dan `timu-audit-worm-id-...` dengan **Object Lock COMPLIANCE 365 hari** & Block Public Access 4/4).
   - Aktifkan *Cross-Region Replication (CRR)* atau salin objek historis + verifikasi *audit checkpoint*.
3. **ECR, SSM, & EC2 Runtime**:
   - Buat repository ECR dan salin seluruh parameter `/timu/prod/*` ke `ap-southeast-3` (`AWS_REGION=ap-southeast-3`).
   - Provision EC2 + Elastic IP baru di `ap-southeast-3` dengan IAM Role `timu-ec2-backend-role` yang sama, tarik image backend & aset SPA, verifikasi `/livez` dan `/readyz`, lalu arahkan DNS `timu.live` ke Elastic IP Jakarta sebelum menonaktifkan instance Singapura.
