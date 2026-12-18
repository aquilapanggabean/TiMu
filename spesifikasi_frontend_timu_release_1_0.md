# Frontend Engineering Specification: TiMu (Titik Temu) Release 1.0

Dokumen ini menjadi panduan teknis utama bagi tim Frontend untuk membangun **Landing Page Publik** (berdasarkan mockup visual final) dan **Aplikasi Web & PWA Terautentikasi** (berdasarkan *PRD TiMu Release 1.0*).

* **Nama Produk:** Aplikasi TiMu (Titik Temu) Release 1.0
* **Misi / Slogan Resmi:** `#UMKMNaikTalentaBangkit`
* **Format Distribusi:** Web Desktop & Progressive Web App (PWA) Mobile
* **Arsitektur Akses:** *Login-First Gateway* (Halaman `/` bersifat publik; halaman `/verify/:code` bersifat publik tanpa login; seluruh direktori dan ruang kerja berada di balik autentikasi `/login`).

---

## 1. Design Tokens & Sistem Visual

Seluruh styling wajib menggunakan CSS Custom Properties (atau konfigurasi tema Tailwind) agar mendukung **Light Mode**, **Dark Mode**, dan **Mode Sederhana (Easy Mode)** secara dinamis.

### 1.1 Palet Warna Inti (WCAG 2.1 AA / AAA)

```css
:root {
  /* Brand & Aksen */
  --color-primary-main: #4338CA;      /* CTA utama, tab aktif, badge Escrow */
  --color-primary-hover: #312E81;     /* Hover CTA utama */
  --color-primary-soft: #EEF2FF;      /* Latar kartu ringan & chip aktif */
  --color-on-primary: #FFFFFF;

  --color-secondary-main: #B45309;    /* Saldo Token, aksen koin UMKM */
  --color-secondary-dark: #92400E;    /* Hover tombol token */
  --color-secondary-soft: #FEF3C7;    /* Badge bonus token & chip saldo */

  --color-accent-main: #047857;       /* Progres EXP, pertumbuhan, hak bersih */
  --color-accent-dark: #065F46;
  --color-accent-soft: #ECFDF5;
  --color-lime-brand: #BEF264;        /* Bilah proporsi 90% Talenta & aksen visual */
  --color-lime-surge: #A3E635;        /* Gradien logo & progres bar */

  /* Permukaan & Kanvas */
  --color-bg-canvas: #F8FAFC;         /* Latar seksi 2 & kanvas dashboard */
  --color-bg-muted: #F5F7FA;          /* Latar seksi 4 (Biaya & Token) */
  --color-surface-card: #FFFFFF;      /* Kartu konten & seksi 3 */
  --color-border-subtle: #E2E8F0;     /* Garis pemisah tipis */
  --color-border-input: #94A3B8;      /* Border input standar */

  /* Teks */
  --color-text-primary: #0F172A;      /* Judul & teks utama */
  --color-text-secondary: #475569;    /* Paragraf & sub-label (WCAG AAA/AA) */
  --color-text-muted: #64748B;        /* Placeholder, cap waktu, copyright */

  /* Status Semantik */
  --color-success-base: #15803D;
  --color-success-soft: #F0FDF4;
  --color-success-border: #86EFAC;
  --color-success-text: #166534;

  --color-warning-base: #D97706;
  --color-warning-soft: #FFFBEB;
  --color-warning-border: #FCD34D;
  --color-warning-text: #92400E;

  --color-danger-base: #DC2626;
  --color-danger-soft: #FEF2F2;
  --color-danger-border: #FCA5A5;
  --color-danger-text: #991B1B;

  --color-info-base: #0284C7;
  --color-info-soft: #F0F9FF;
  --color-info-border: #7DD3FC;
  --color-info-text: #075985;
}

[data-theme="dark"] {
  --color-primary-main: #818CF8;
  --color-primary-hover: #A5B4FC;
  --color-primary-soft: #1E1B4B;
  --color-on-primary: #0F172A;

  --color-secondary-main: #FBBF24;
  --color-secondary-dark: #F59E0B;
  --color-secondary-soft: #451A03;

  --color-accent-main: #A3E635;
  --color-accent-dark: #84CC16;
  --color-accent-soft: #1A2E05;

  --color-bg-canvas: #090D16;
  --color-surface-card: #131B2E;
  --color-border-subtle: #27344E;
  --color-border-input: #64748B;

  --color-text-primary: #F8FAFC;
  --color-text-secondary: #CBD5E1;
  --color-text-muted: #94A3B8;
}
```

### 1.2 Tipografi & Font Stack
* **Heading:** `Plus Jakarta Sans` (600 SemiBold, 700 Bold, 800 ExtraBold). Logotype `TiMu` memakai ExtraBold tracking `-0.03em`; sub-label `TITIK TEMU` memakai SemiBold all-caps tracking `+0.18em`.
* **Body & UI:** `Inter` (400 Regular, 500 Medium, 600 SemiBold).
* **Monospace Kritis:** `JetBrains Mono` (500 Medium, 700 Bold) dengan `font-variant-numeric: tabular-nums` wajib untuk:
  * ID Talenta Anonim (`TM-5190`)
  * Kode Sertifikat (`TIMU-2026-X892J1`)
  * Nominal Rupiah (`Rp250.000`, `Rp225.000`, `Rp1.500.000`)
  * Satuan Token (`1 Token`, `5 Token`, `10 Token`) & hitung mundur `3x24 Jam`.

### 1.3 Mode Sederhana (Easy Mode)
Diaktifkan melalui atribut `data-easy-mode="true"` pada `<html>` (otomatis aktif jika usia pengguna UMKM >= 45 tahun saat registrasi).
* **Skala Tipografi (+20%):** H1 `29px/38px`, H2 `24px/32px`, H3 `19px/26px`, Body `17px/26px`, Caption `14.5px/20px`.
* **Target Sentuh & Input:** Tinggi tombol CTA minimum `52px-56px`, border input dipertebal menjadi `2px solid #475569` dengan radius `12px` dan focus ring `3px solid #4338CA`.
* **Pemetaan Bahasa Sehari-hari (i18n / Dictionary):**
  * `Dompet Escrow (Pra-Tayang)` -> `Rekening Bersama Aman TiMu`
  * `Cari Talenta` -> `Cari Pekerja`
  * `Buat Proyek Baru` -> `Buat Pekerjaan Baru`
  * `Proyek Berjalan` -> `Pekerjaan Sedang Dikerjakan`
  * `Chat Proyek` -> `Kirim Pesan Pekerja`
  * `Menunggu Persetujuan (3x24 Jam)` -> `Periksa Hasil Kerja (Batas 3 Hari)`
  * `Two-Way Dispute` -> `Laporkan Masalah / Minta Bantuan Admin`

---

## 2. Spesifikasi Landing Page Publik (`/`)

Struktur halaman depan mengikuti desain final 4 seksi yang ringkas, fungsional, dan selaras dengan urutan menu navbar.

### 2.1 Floating Glassmorphism Navbar
* **Gaya:** Melayang (*floating*) di atas dengan `backdrop-filter: blur(12px)`, latar semi-transparan putih (`rgba(255, 255, 255, 0.85)`), border `1px solid #E2E8F0`, radius pill/rounded besar. *(Glassmorphism dibatasi hanya pada elemen navbar ini).*
* **Kiri:** Primary Horizontal Logo `TiMu` + sub-label `TITIK TEMU` (SVG bersih, tinggi min. `28px`, tautan ke `#top`).
* **Tengah (Urutan 1:1 dengan Seksi):**
  1. `UMKM & Talenta` -> smooth scroll ke `#dua-peran`
  2. `Cara Kerja` -> smooth scroll ke `#alur-kerja`
  3. `Biaya & Token` -> smooth scroll ke `#biaya-token`
* **Kanan:** Tautan teks `Masuk` (`/login`) + tombol CTA solid gelap (`#0F172A`) `Coba Akun Demo` (`/login?mode=demo`).

### 2.2 Seksi 1: Hero Modular (`#top`)
* **Layout:** 2 kolom asimetris (kiri narasi & metrik, kanan bento visual).
* **Kolom Kiri:**
  * Slogan `#UMKMNaikTalentaBangkit` (teks polos `#4338CA`, tanpa kapsul/border).
  * H1: `Hubungkan UMKM dan talenta muda dengan dana aman di awal.`
  * Paragraf penjelas nilai platform (Escrow pra-tayang, bebas penipuan, tanpa ghosting, adil bagi pemula).
  * 2 Kartu Metrik sejajar: `100%` (*Dana Terkunci*) dan `3x24 Jam` (*Batas Review*).
  * 2 Tombol Aksi: `Coba Akun Demo` (solid `#0F172A`) dan `Pelajari Cara Kerja` (outline, scroll ke `#alur-kerja`).
* **Kolom Kanan (Modular Bento):**
  * Foto kolaborasi UMKM & talenta dengan 2 badge status bersih (`Rekening Bersama Aman · Dana Dikunci` dan `Seleksi Tanpa Bias · Rookie Rotation`).
  * Kartu Pratinjau Talenta Anonim (`Kandidat TM-5190`, badge `Rotasi Pemula`, `Desain Menu & Foto Produk F&B`, 3 tag keahlian, tombol `Buka Kontak (1 Token)`).
  * Pratinjau Layar Ponsel Escrow (`Rp 1.500.000`, timer `Sisa 71 jam 12 mnt (3x24 Jam)`, `90% Talenta · 10% Platform · Proyek #1042`, stepper 4 tahap). *Wajib dibangun sebagai komponen HTML/CSS/SVG murni, bukan gambar statis.*

### 2.3 Seksi 2: Satu Platform, Dua Cara Kerja (`#dua-peran`)
* **Latar:** `#F8FAFC`, padding vertikal lega (`80px-96px`).
* **Layout:** 2 kolom sejajar.
* **Kolom Kiri:**
  * Judul H2: `Satu Platform, Dua Cara Kerja.`
  * Komponen Tab Interaktif (`role="tablist"`): `Untuk UMKM` (aktif `#4338CA`) dan `Untuk Talenta`.
  * Konten dinamis sesuai tab aktif:
    * **Saat `Untuk UMKM` aktif:** Penjelasan *Mode Sederhana (Easy Mode)* + fitur *Dual-Role*.
    * **Saat `Untuk Talenta` aktif:** Penjelasan *First Quest 5 Langkah (+100 EXP)*, *Profil Anonim (`TM-XXXX`)*, dan *Rookie Rotation (kuota 30% pemula)*.
  * Garis pemisah horizontal tipis (`1px solid #E2E8F0`) dengan ruang napas seimbang.
  * 2 Poin Jaminan Keamanan (ikon centang hijau `#15803D`):
    1. `Escrow PJP Berizin Bank Indonesia`
    2. `Sengketa Dua Arah: Dana Dibekukan & Mediasi 3x24 Jam`
* **Kolom Kanan:**
  * **Saat `Untuk UMKM` aktif:** 4 kartu aksi besar *Easy Mode* tersusun vertikal (`Cari Pekerja` biru lembut, `Buat Pekerjaan Baru` hijau lembut, `Pekerjaan Berjalan` kuning lembut, `Isi Token Usaha` putih dengan sisa `3 Token`).
  * **Saat `Untuk Talenta` aktif:** Pratinjau progres *First Quest* (`+100 EXP`) dan 1 kartu proyek ber-Escrow lengkap dengan simulasi penerimaan bersih `90%`.

### 2.4 Seksi 3: Alur Kerja Rekening Bersama (`#alur-kerja`)
* **Latar:** `#FFFFFF`, padding vertikal lega.
* **Header Asimetris:** Label kecil `ALUR KERJA` di kiri atas; judul H2 `Alur kerja Rekening Bersama yang aman dan transparan.` dan paragraf penjelas di separuh kanan.
* **Grid 4 Kartu Bertingkat (Rata Bawah / `align-items: end`):**
  * **Kartu 01 (Tinggi):** `01. Setor Dana Pra-Tayang` (ilustrasi kartu TiMu bersih tanpa sisa watermark).
  * **Kartu 02 (Tinggi):** `02. Sistem Token Transparan` (ilustrasi koin token TiMu).
  * **Kartu 03 (Lebih Pendek / Staggered):** `03. Verifikasi 3x24 Jam` (ilustrasi notifikasi ponsel `TiMu: Hasil kerja dikirim` berlatar lime).
  * **Kartu 04 (Tinggi):** `04. Cair & Sertifikat Publik` (ilustrasi kartu `TiMu` dengan 3 tag atas `90% Talenta`, `10% Platform`, `Terverifikasi`).
  * *Responsif Mobile:* Pada viewport `< 768px`, kartu menumpuk vertikal dengan tinggi seragam yang rapi.

### 2.5 Seksi 4: Transparansi Biaya & Ekonomi Token (`#biaya-token`)
* **Latar:** `#F5F7FA` (tema terang).
* **Header:** Judul H2 `Transparansi Biaya & Ekonomi Token.` + subteks di kiri; badge amber `#FEF3C7` bertuliskan `Bonus 3 Token Gratis untuk UMKM Baru` di kanan.
* **Layout:** 2 kartu putih (`#FFFFFF`, radius `16px`, border `1px solid #E2E8F0`) berdampingan.
  * **Kartu Kiri (Skema Rekening Bersama 90% / 10%):**
    * Simulasi Proyek `Rp250.000` (opsional: dapat dibuat interaktif dengan input/preset nominal).
    * Bilah proporsi horizontal: `90% Talenta` (latar `#BEF264`, teks `#0F172A`) dan `10%` (latar `#4338CA`, teks `#FFFFFF`).
    * Rincian baris: `Hak Bersih Talenta (90%)` -> `Rp225.000` (`#047857`), `Biaya Platform & Asuransi (10%)` -> `Rp25.000`.
    * Catatan bawah: `Garansi 100% Pengembalian Dana` (maksimal `1x24 jam kerja`).
  * **Kartu Kanan (Sistem Token Anti-Spam):**
    * 3 baris tarif dengan tag warna lembut: `1 Token` (*Buka Kontak Kandidat*), `5 Token` (*Proyek Individu*), `10 Token` (*Proyek Tim*).
    * Pita harga terintegrasi 3 kolom: `Satuan · 1 Token (Rp10.000)`, `Standar · 5 Token (Rp50.000)`, `Hemat · 15 Token (Rp140.000 · Hemat 7% · QRIS & VA)`.
    * Catatan bawah: `Auto-Refund Token 100%` (kembali otomatis jika kandidat tidak merespons dalam `2x24 jam` atau proyek tanpa pelamar dalam `7 hari kerja`).

### 2.6 Footer Ringkas (Satu Baris)
* **Kiri:** Logo `TiMu TITIK TEMU` + `© 2026 TiMu Indonesia. Hak Cipta Dilindungi.`
* **Tengah:** `#UMKMNaikTalentaBangkit` (`#334155`).
* **Kanan:** 3 tautan fungsional (`Aturan Escrow`, `Kebijakan Privasi`, `Syarat & Ketentuan`).

---

## 3. Arsitektur Routing & Modul Aplikasi (PRD Release 1.0)

| Rute | Akses | Layar PRD | Ringkasan Komponen Utama |
| :--- | :--- | :--- | :--- |
| `/` | Publik | Landing Page | 4 Seksi final (Hero, Dua Peran, Alur Kerja, Biaya & Token) + Footer |
| `/login` | Publik | Layar 1 | Login-First Gateway (Email/Sandi, Google SSO, Akun Demo) + *Role Activation Modal* |
| `/verify/:code` | Publik | Layar 6B | Halaman Verifikasi Sertifikat Publik (`TIMU-2026-X892J1`), QR Code, status Escrow BI |
| `/umkm/dashboard` | Auth (UMKM) | Layar 2 | Toggle *Standard Mode* (4 metrik + daftar pelamar) vs *Easy Mode* (4 Kartu Aksi Raksasa) |
| `/umkm/talents` | Auth (UMKM) | Layar 3 | Filter jarak (km) & keahlian, Kartu Talenta Anonim `TM-XXXX`, Modal Potong 1 Token + Auto-Refund |
| `/umkm/projects/new` | Auth (UMKM) | Layar 7 | Wizard 3 Langkah, Template Brief 1-Klik, pilih `5 Token` vs `10 Token`, Invoice Escrow QRIS/VA |
| `/umkm/billing` | Auth (UMKM) | Layar 8 | Widget Saldo Token, 3 Paket Top-Up (Hemat 7% `Rp140.000`), Log Auto-Refund, Langganan 30 Hari |
| `/talent/dashboard` | Auth (Talenta) | Layar 4 | *First Quest Wizard* 5 langkah (`+100 EXP`), Daftar Proyek Ber-Escrow (rincian bersih 90%) |
| `/talent/wallet` | Auth (Talenta) | Layar 9 | Saldo Bersih 90%, Formulir Tarik Dana (Bank/E-Wallet min. `Rp50.000`), Galeri Tier & Skill Badges |
| `/workspace/:id` | Auth (Both) | Layar 5 | Split-pane: Status, Hitung Mundur `3x24 Jam`, Serah Terima, Chat Terintegrasi, *Double Confirmation Modal* |
| `/workspace/:id/dispute` | Auth (Both) | Layar 6A | Formulir *Two-Way Dispute*, Warning Box Escrow Freeze, lampiran transkrip chat otomatis |

---

## 4. App Shell Terautentikasi & Responsivitas PWA

* **Top Header Bar (Desktop, Sticky `z-index: 1000`):**
  * Tinggi `64px` (*Standard Mode*) / `72px` (*Easy Mode*).
  * Kiri: Logo `TiMu`. Tengah: Sakelar `Mode Sederhana` (berubah biru `#0284C7` `Mode Sederhana: AKTIF`). Kanan: Pengalih Bahasa (`ID`/`EN`), Pengalih Tema (Terang/Gelap), `Role Switcher Dropdown` (*Opt-In Dual Mode*), Widget Saldo Dinamis (`Token: X` untuk UMKM / `Dompet: RpX` untuk Talenta), Avatar Profil.
* **Sticky Bottom Navigation Bar (Mobile PWA `< 768px`, Layar 10):**
  * Tinggi `64px`, `position: fixed; bottom: 0; width: 100%`.
  * 4 tab utama dengan tap target minimal `48x48px` (UMKM: `Beranda`, `Cari Pekerja`, `Proyek`, `Pesan`).
  * Pada *Easy Mode* mobile, 4 Kartu Aksi Raksasa menumpuk vertikal penuh (`min-height: 104px`, `font-size` input `16px` untuk mencegah auto-zoom browser).
* **PWA & Offline Support:**
  * Web App Manifest lengkap (ikon `192x192`, `512x512`, dan maskable icon dengan safe zone 80%).
  * Service Worker dengan strategi *stale-while-revalidate* untuk aset UI statis.
  * **Offline Banner:** Muncul di bawah header (`#FFFBEB`, teks `#92400E`) saat `navigator.onLine === false`: *"Anda sedang dalam mode offline. Menampilkan data cache terakhir."*

---

## 5. Aturan State, Keamanan Frontend, & Performa

1. **Matriks Status Proyek (ST-01 s.d. ST-07):** UI ruang kerja wajib merender aksi secara ketat berdasarkan status backend (`Menunggu Pembayaran`, `Terbuka`, `Aktif`, `Menunggu Persetujuan`, `Selesai`, `Dalam Peninjauan`, `Tertutup`).
2. **Proteksi Data Anonim (PII Masking):** Frontend tidak boleh menyimpan atau merender nama asli, foto wajah, maupun nomor WhatsApp talenta sebelum status konsumsi `1 Token` terkonfirmasi dari API.
3. **Konfirmasi Ganda (Double Confirmation):** Aksi pencairan dana Escrow (`Setujui Hasil & Cairkan Dana`) wajib melewati modal konfirmasi permanen yang menampilkan nominal pasti sebelum memicu request API.
4. **Target Performa (NFR):**
   * *First Contentful Paint (FCP):* `< 1.2s` pada jaringan 4G standar.
   * *Time to Interactive (TTI):* `< 2.0s`.
   * *Initial JS Bundle:* `<= 180 KB` (gzipped). Gunakan *code-splitting* per rute (pisahkan bundle Landing Page dari bundle Dashboard & Workspace).
5. **Aksesibilitas & Navigasi Keyboard:** Seluruh kontrol interaktif (tab `Untuk UMKM`/`Untuk Talenta`, modal, dropdown, form) wajib dapat diakses penuh via keyboard (`Tab`, `Enter`, `Escape`) dengan focus ring `3px` kontras tinggi dan atribut ARIA (`aria-selected`, `aria-controls`, `role="dialog"`, `aria-modal="true"`).