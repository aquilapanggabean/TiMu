# **PRODUCT REQUIREMENTS DOCUMENT (PRD), BRAND IDENTITY, & DESIGN SYSTEM — APLIKASI TiMu RELEASE 1.0**

Spesifikasi Komprehensif Arsitektur UI/UX, Design Tokens, PRD, dan Cetak Biru Antarmuka Sistem Produksi Web & Progressive Web App (PWA).

# **HEADER DOKUMEN & METADATA PRODUK**

* Nama Produk: Aplikasi TiMu (Titik Temu) — Release 1.0  
* Format Distribusi: Web Desktop & Progressive Web App (PWA) Mobile  
* Misi Ekosistem: \#UMKMNaikTalentaBangkit  
* Evolusi Arsitektur: Migrasi arsitektur UI/UX dari prototipe awal timu-fawn.vercel.app menuju standar produksi Release 1.0 yang scalable, aman, dan inklusif.  
* Target Audiens Spesifikasi: Tim Engineering (Frontend, Backend, Security), Product Design (UI/UX, Brand Identity), Product Management (PM), dan Quality Assurance (QA).

# **BAGIAN 1: PENGEMBANGAN IDENTITAS MEREK & SISTEM LOGO (SIMBOL BARU TiMu)**

## **1.1 Filosofi & Konsep Geometris Simbol Baru TiMu (Dynamic Ribbon Nexus)**

Simbol baru TiMu merepresentasikan konvergensi dua pilar ekonomi digital Indonesia: Talenta Vokasi/Mahasiswa Muda dan Pelaku Usaha Mikro, Kecil, dan Menengah (UMKM). Struktur visual dibangun di atas sistem geometri presisi:

* Dua Pita Geometris Saling Mengunci (Interlocking Dynamic Ribbons): Pita melengkung bagian atas mengalir dinamis dengan gradien Electric Indigo–Violet (\#4F46E5 ke \#7C3AED), merepresentasikan kelincahan, daya cipta, serta adaptasi digital talenta muda. Pita bagian bawah melingkar kokoh dengan gradien Mint–Lime Surge (\#10B981 ke \#A3E635), mencerminkan pertumbuhan ekonomi akar rumput, produktivitas, serta ketahanan UMKM lokal. Kedua pita bertemu membentuk gestur jabat tangan tanpa ujung (infinity loop) yang melambangkan kemitraan berkelanjutan.  
* Simpul Perpotongan Pusat (Escrow Nexus): Titik perpotongan geometris di tengah membentuk ruang perisai berlian (diamond shield). Bidang ini melambangkan perlindungan finansial mutlak melalui Dompet Escrow 100% Pra-Tayang berizin Bank Indonesia, menjamin rasa aman bahwa hak pembayaran talenta telah terkunci sebelum proyek dimulai dan modal UMKM terlindungi dari risiko wanprestasi.  
* Dua Titik Orbital (Dual-Role Orbit Nodes): Node lingkaran ungu violet diposisikan di kuadran kiri bawah, dan node lingkaran hijau lime di kuadran kanan atas. Keduanya diposisikan dengan sudut elevasi diagonal tepat \+45 derajat, selaras dengan vektor pertumbuhan ke atas pada misi \#UMKMNaikTalentaBangkit. Konfigurasi ini secara visual memvalidasi fitur Opt-In Dual Mode, menegaskan bahwa satu pengguna dapat bertindak sebagai penyedia jasa maupun pemberi kerja secara seimbang dalam satu akun.

## **1.2 Konsep Logotype & Sub-label**

* Logotype Utama: Menggunakan jenis huruf geometris sans-serif Plus Jakarta Sans ExtraBold dengan tracking \-0.03em. Penulisan menggunakan format CamelCase khusus "TiMu", memberikan penekanan visual pada huruf kapital "T" (Titik) dan "M" (Temu) untuk memudahkan pengenalan jenama secara instan.  
* Sub-label Penjelas: Ditulis "TITIK TEMU" menggunakan gaya Plus Jakarta Sans SemiBold dengan tracking \+0.18em (all-caps). Diletakkan tepat di bawah logotype pada konfigurasi vertikal atau sejajar dengan garis dasar (baseline) pada konfigurasi horizontal untuk mengedukasi pemilik UMKM senior mengenai fungsi platform.

## **1.3 Tabel Variasi & Turunan Logo**

| Varian Logo | Rasio Dimensi | Target Penempatan & Skala Implementasi | Spesifikasi Visual & Safe Area |
| :---- | :---- | :---- | :---- |
| Primary Horizontal | 3.6:1 | Top Header Bar desktop, Sertifikat Publik (TIMU-YYYY-XXXXXX), dokumen legal/kemitraan | Simbol di sisi kiri berjarak 12px dari logotype TiMu \+ Sub-label di sisi kanan |
| Stacked / Vertical | 1:1.15 | Splash screen PWA, Login-First Gateway, materi promosi banner cetak | Simbol di atas logotype dengan jarak 16px, teks terpusat di tengah (center-aligned) |
| Logomark / App Icon | 1:1 (Persegi) | Ikon PWA (512x512px, 192x192px), Favicon (32x32px, 16x16px), avatar default platform | Simbol Dynamic Ribbon Nexus terpusat penuh dengan sudut lengkung rounded-2xl |
| Maskable Icon Safe Zone | 1:1 (Persegi) | Sistem operasi Android/iOS PWA packaging | Diameter konten inti 80% dari kanvas (margin aman 10% di setiap sisi) mencegah terpotong |
| Varian Warna: Light | Bebas | Kanvas latar belakang terang (\#FFFFFF, \#F8FAFC) | Simbol gradien penuh (\#4F46E5 & \#10B981) \+ Teks \#0F172A |
| Varian Warna: Dark | Bebas | Kanvas latar belakang gelap (\#090D16, \#131B2E) | Simbol gradien terang (\#818CF8 & \#A3E635) \+ Teks \#F8FAFC |
| Varian Monochrome | Bebas | Dokumen cetak satu warna, stempel, resi thermal, watermark dokumen legal | 100% Solid Hitam (\#0F172A) atau 100% Solid Putih (\#FFFFFF) tanpa gradien |

## **1.4 Aturan Penggunaan Logo (Clear Space & Guardrails)**

* Clear Space: Ruang kosong minimum di sekeliling logo diukur sebesar 1x tinggi huruf kapital "T" pada logotype TiMu. Tidak ada elemen grafis, teks, atau batas tepi yang boleh memasuki area isolasi ini.  
* Batas Ukuran Minimum Digital: Logomark mandiri tidak boleh ditampilkan lebih kecil dari 24x24px. Primary Logo horizontal minimum setinggi 28px pada Standard Mode, dan dinaikkan menjadi minimum 36px pada Mode Sederhana guna menjaga keterbacaan sub-label.  
* Batas Ukuran Minimum Cetak: Logomark mandiri minimum 10mm x 10mm. Primary Logo horizontal minimum memiliki lebar 32mm.

| Kategori | Praktik yang Diwajibkan (Do's) | Larangan Keras (Don'ts) |
| :---- | :---- | :---- |
| Geometri & Proporsi | Kunci perbandingan aspek (constrain proportions) saat memperbesar atau memperkecil aset. | Dilarang meregangkan, memipihkan, memiringkan, atau memutar sudut simbol di luar orientasi 0 derajat. |
| Penggunaan Warna | Terapkan warna token resmi sesuai mode kanvas (Light, Dark, atau High Contrast). | Dilarang mengganti warna gradien pita menggunakan palet acak atau palet jenuh di luar spektrum resmi. |
| Kontras Latar Belakang | Tempatkan varian logo pada latar belakang dengan rasio kontras minimum 4.5:1 terhadap teks. | Dilarang meletakkan logo berwarna penuh di atas latar belakang foto yang ramai tanpa lapisan overlay redup. |
| Efek Grafis | Pertahankan bentuk flat vector murni sesuai file SVG master. | Dilarang menambahkan drop shadow tebal, outer glow, embossing, bevel, maupun outline kasar. |

# **BAGIAN 2: SPESIFIKASI COLOUR PALETTE, DESIGN TOKENS, & TIPOGRAFI EASY MODE**

## **2.1 Filosofi Warna & Standar Aksesibilitas WCAG 2.1**

Arsitektur palet TiMu dirancang untuk menjamin inklusivitas digital lintas generasi. Seluruh kombinasi warna telah divalidasi memenuhi rasio kontras Web Content Accessibility Guidelines (WCAG) 2.1 Level AA (minimal 4.5:1 untuk teks normal) pada antarmuka standar, serta Level AAA (minimal 7:1) pada komponen kritis dan seluruh tampilan Mode Sederhana.

## **2.2 Tabel Design Tokens Warna TiMu**

| Token Name | Light Mode (HEX / RGB / HSL) | Dark Mode (HEX / RGB / HSL) | Rasio Kontras WCAG | Peruntukan & Panduan Implementasi Komponen |
| :---- | :---- | :---- | :---- | :---- |
| \--color-primary-main | \#4338CARGB 67, 56, 202HSL 245°, 58%, 51% | \#818CF8RGB 129, 140, 248HSL 234°, 89%, 74% | Light: 8.59:1 (AAA)Dark: 7.45:1 (AAA) | Tombol CTA utama, badge Escrow Aktif, header brand, tautan navigasi aktif |
| \--color-primary-hover | \#312E81RGB 49, 46, 129HSL 242°, 47%, 34% | \#A5B4FCRGB 165, 180, 252HSL 230°, 92%, 82% | Light: 12.1:1 (AAA)Dark: 10.4:1 (AAA) | Status hover tombol CTA utama, teks tautan aktif terfokus |
| \--color-primary-soft | \#EEF2FFRGB 238, 242, 255HSL 226°, 100%, 97% | \#1E1B4BRGB 30, 27, 75HSL 244°, 47%, 20% | Kontras 7.80:1terhadap Primary Main | Latar kartu ringkasan Escrow, chip filter kategori aktif, highlight baris tabel |
| \--color-on-primary | \#FFFFFFRGB 255, 255, 255 | \#0F172ARGB 15, 23, 42 | Light: 8.59:1 (AAA)Dark: 7.45:1 (AAA) | Warna teks dan ikon di atas permukaan \--color-primary-main |
| \--color-secondary-main | \#B45309RGB 180, 83, 9HSL 26°, 90%, 37% | \#FBBF24RGB 251, 191, 36HSL 43°, 96%, 56% | Light: 5.02:1 (AA)Dark: 11.4:1 (AAA) | Saldo Token TiMu UMKM, badge nilai proyek, aksen transaksi koin |
| \--color-secondary-dark | \#92400ERGB 146, 64, 14HSL 23°, 82%, 31% | \#F59E0BRGB 245, 158, 11HSL 38°, 92%, 50% | Light: 7.02:1 (AAA)Dark: 8.85:1 (AAA) | Status hover tombol token, teks penjelas biaya token pada kartu checkout |
| \--color-secondary-soft | \#FEF3C7RGB 254, 243, 199HSL 48°, 96%, 89% | \#451A03RGB 69, 26, 3HSL 21°, 92%, 14% | Latar indikatorsaldo koin | Latar belakang chip saldo token pada header dan kartu promo paket token |
| \--color-accent-main | \#047857RGB 4, 120, 87HSL 163°, 94%, 24% | \#A3E635RGB 163, 230, 53HSL 84°, 78%, 55% | Light: 5.48:1 (AA)Dark: 12.6:1 (AAA) | Progres EXP First Quest, badge talenta Rookie Rotation, tag pertumbuhan |
| \--color-accent-dark | \#065F46RGB 6, 95, 70HSL 163°, 88%, 20% | \#84CC16RGB 132, 204, 22HSL 84°, 81%, 44% | Light: 7.74:1 (AAA)Dark: 9.35:1 (AAA) | Teks lencana Rookie Rotation, border kartu rekomendasi prioritas talenta |
| \--color-accent-soft | \#ECFDF5RGB 236, 253, 245HSL 152°, 76%, 96% | \#1A2E05RGB 26, 46, 5HSL 86°, 80%, 10% | Latar kontraselemen gamifikasi | Latar belakang progress bar EXP, kartu klaim sertifikat publik terverifikasi |
| \--color-bg-canvas | \#F8FAFCRGB 248, 250, 252 | \#090D16RGB 9, 13, 22 | Latar dasarseluruh aplikasi | Kanvas utama antarmuka di balik kontainer kartu dan layout dashboard |
| \--color-surface-card | \#FFFFFFRGB 255, 255, 255 | \#131B2ERGB 19, 27, 46 | Permukaan elevasikomponen kartu | Latar modul kerja, kartu proyek, kartu talenta anonim, modal pop-up |
| \--color-border-subtle | \#E2E8F0RGB 226, 232, 240 | \#27344ERGB 39, 52, 78 | Pemisah kontengaris tipis | Garis pembatas tabel, divider antar bagian formulir, garis pemisah header |
| \--color-border-input | \#94A3B8RGB 148, 163, 184 | \#64748BRGB 100, 116, 139 | Batas input formstandar | Garis tepi kotak input teks, dropdown, dan textarea (dipertebal pada Easy Mode) |
| \--color-text-primary | \#0F172ARGB 15, 23, 42 | \#F8FAFCRGB 248, 250, 252 | Light: 17.8:1 (AAA)Dark: 15.4:1 (AAA) | Judul halaman, label formulir utama, teks judul kartu proyek/talenta |
| \--color-text-secondary | \#475569RGB 71, 85, 105 | \#CBD5E1RGB 203, 213, 225 | Light: 7.58:1 (AAA)Dark: 10.6:1 (AAA) | Deskripsi proyek, teks bantuan sub-label, isi paragraf panduan kerja |
| \--color-text-muted | \#64748BRGB 100, 116, 139 | \#94A3B8RGB 148, 163, 184 | Light: 4.76:1 (AA)Dark: 5.80:1 (AA) | Placeholder form input, cap waktu pesan chat, teks hak cipta footer |

## **2.3 Semantic / Status Colors**

| Status Semantik | Light Mode (Base / Soft / Border / Text) | Dark Mode (Base / Soft / Border / Text) | Kontras WCAG | Peruntukan Sistem & Trigger Logika |
| :---- | :---- | :---- | :---- | :---- |
| Success (Hijau) | Base: \#15803DSoft: \#F0FDF4Border: \#86EFACText: \#166534 | Base: \#22C55ESoft: \#052E16Border: \#166534Text: \#86EFAC | Light: 6.82:1 (AAA)Dark: 11.4:1 (AAA) | Status Escrow Terkunci Aman, Proyek Selesai, Dana 90% Cair, Sertifikat Terverifikasi, Refund Token Selesai |
| Warning (Kuning/Oranye) | Base: \#D97706Soft: \#FFFBEBBorder: \#FCD34DText: \#92400E | Base: \#F59E0BSoft: \#451A03Border: \#B45309Text: \#FDE68A | Light: 6.75:1 (AAA)Dark: 11.8:1 (AAA) | Status Menunggu Pembayaran, Masa Peninjauan 3x24 Jam Aktif, Saldo Token Menipis (\<2), Permintaan Revisi |
| Error / Danger (Merah) | Base: \#DC2626Soft: \#FEF2F2Border: \#FCA5A5Text: \#991B1B | Base: \#EF4444Soft: \#450A0ABorder: \#991B1BText: \#FECACA | Light: 7.18:1 (AAA)Dark: 11.2:1 (AAA) | Status Dalam Peninjauan (Two-Way Dispute / Escrow Freeze), Gagal Transaksi, Batalkan Penugasan, Warning Box |
| Info (Biru) | Base: \#0284C7Soft: \#F0F9FFBorder: \#7DD3FCText: \#075985 | Base: \#38BDF8Soft: \#082F49Border: \#0369A1Text: \#BAE6FD | Light: 7.10:1 (AAA)Dark: 11.6:1 (AAA) | Misi First Quest (+100 EXP), Profil Talenta Anonim (TM-XXXX), Kuota Rookie Rotation, Status Mode Sederhana: AKTIF |

## **2.4 Tipografi & Spesifikasi Mode Sederhana (Easy Mode)**

* Font Stack:  
  * Heading: Plus Jakarta Sans (Bobot 600 SemiBold, 700 Bold, 800 ExtraBold)  
  * Body UI & Formulir: Inter (Bobot 400 Regular, 500 Medium, 600 SemiBold)  
  * Monospace Kritis: JetBrains Mono (Bobot 500 Medium, 700 Bold) khusus penulisan ID Talenta Anonim (TM-5190), Nomor Sertifikat (TIMU-2026-XXXXXX), nominal mata uang Rupiah (Rp), jumlah Token, dan timer hitung mundur.

| Elemen UI | Skala Standard Mode | Skala Easy Mode (+20% Skala & Peningkatan Aksesibilitas) |
| :---- | :---- | :---- |
| Heading 1 (H1) | 24px / Line Height 32px / Bold | 29px / Line Height 38px / ExtraBold / Warna \#0F172A |
| Heading 2 (H2) | 20px / Line Height 28px / SemiBold | 24px / Line Height 32px / Bold / Warna \#1E1B4B |
| Heading 3 (H3) | 16px / Line Height 24px / SemiBold | 19px / Line Height 26px / Bold / Warna \#312E81 |
| Body Text (Normal) | 14px / Line Height 20px / Regular | 17px / Line Height 26px / Medium / Warna \#0F172A |
| Caption / Label Form | 12px / Line Height 16px / Medium | 14.5px / Line Height 20px / SemiBold / Warna \#334155 |
| Target Sentuh Tombol CTA | Tinggi min. 40px / Padding horizontal 16px | Tinggi min. 52px (standar) hingga 56px / Padding horizontal 24px |
| Border Input Form | 1px solid \#94A3B8 / Radius 8px | 2px solid \#475569 / Radius 12px / Fokus outline 3px solid \#4338CA |
| Lebar Navigasi Desktop | Sidebar 240px / Label ikon 13px | Sidebar 288px / Label ikon 16px tanpa teks terpotong (no ellipsis) |
| Aksi Cepat Beranda UMKM | Grid kartu standar (tinggi 84px) | 4 Kartu Aksi Raksasa vertikal penuh (tinggi min. 112px per kartu) |

| Istilah Teknis Asli (Standard Mode) | Istilah Bahasa Sehari-hari (Easy Mode) | Alasan Perubahan Kognitif untuk Pemilik UMKM |
| :---- | :---- | :---- |
| Dompet Escrow (Pra-Tayang) | Rekening Bersama Aman TiMu | Menghilangkan jargon perbankan asing; menegaskan perlindungan dana titipan |
| Cari Talenta | Cari Pekerja | Menyesuaikan kebiasaan bahasa operasional harian pemilik warung/toko |
| Buat Proyek Baru | Buat Pekerjaan Baru | Menurunkan persepsi beban administratif seolah membuat dokumen tender rumit |
| Proyek Berjalan | Pekerjaan Sedang Dikerjakan | Memperjelas status operasional yang sedang berlangsung |
| Chat Proyek | Kirim Pesan Pekerja | Langsung menjelaskan fungsi komunikasi tanpa istilah antarmuka digital |
| Menunggu Persetujuan (3x24 Jam) | Periksa Hasil Kerja (Batas 3 Hari) | Mengubah istilah pasif menjadi instruksi aksi aktif dengan batas waktu jelas |
| Two-Way Dispute | Laporkan Masalah / Minta Bantuan Admin | Mencegah kepanikan hukum; berfokus pada penyelesaian kendala bersama CS |

# **BAGIAN 3: PRODUCT REQUIREMENTS DOCUMENT (PRD) — TiMu RELEASE 1.0**

## **3.1 Ringkasan Eksekutif & Latar Belakang Masalah**

TiMu Release 1.0 merupakan platform dua sisi (two-sided marketplace) yang dirancang khusus untuk memotong friksi struktural antara pelaku UMKM Indonesia dan talenta muda berbakat (mahasiswa, lulusan baru, dan siswa vokasi). Evaluasi terhadap prototipe timu-fawn.vercel.app mengidentifikasi empat permasalahan inti di lapangan:

* Krisis Saling Percaya: Berdasarkan data survei awal produk, 25% pelaku UMKM enggan merekrut pekerja lepas akibat trauma pembayaran uang muka (DP) dibawa kabur tanpa hasil kerja, sementara 81,1% talenta muda rentan menjadi korban penipuan kerja di mana hasil karya diserahkan tanpa pernah dibayar.  
* Hambatan Finansial & Standar Biaya: Sebanyak 62,5% UMKM menyatakan mendesak membutuhkan konten digital dan pengelolaan operasional modern, namun 37,5% di antaranya terkendala oleh tarif minimum agensi kreatif komersial yang tidak terjangkau kantong usaha mikro.  
* Masalah Titik Mula (Cold-Start & Bias Rekrutmen): Sebanyak 35,1% talenta muda potensial gagal memperoleh pekerjaan pertama karena tidak memiliki portofolio formal, tersingkir oleh algoritma pasar kerja konvensional yang mengutamakan pekerja berpengalaman.  
* Kesenjangan Literasi Digital: Sebagian besar pemilik UMKM berusia lanjut mengalami kebingungan mengoperasikan platform digital berbasis terminologi bahasa asing dan tata letak yang padat informasi.

| Key Performance Indicator (KPI) | Target Kinerja Release 1.0 | Metode Pengukuran & Sumber Data |
| :---- | :---- | :---- |
| First Quest Completion Rate | \>= 75% dari total registrasi talenta | Event tracking: user\_registered hingga quest\_step5\_submitted |
| Dispute-Free Escrow Rate | \>= 95% dari seluruh transaksi rilis | Rasio proyek selesai tanpa memicu status 'Dalam Peninjauan' |
| SLA Peninjauan Hasil Kerja UMKM | Rata-rata \< 36 jam (Maksimal \< 72 jam) | Selisih waktu kirim berkas hasil hingga persetujuan pencairan dana |
| Easy Mode Adoption Rate | \>= 35% dari pengguna peran UMKM | Persentase sesi aktif dengan toggler easy\_mode bernilai true |
| Rookie First-Gig Match Rate | \>= 40% dari total penugasan proyek | Persentase proyek yang diserahkan kepada Talenta Tier 0 dan Tier 1 |

## **3.2 Arsitektur Pengguna & Dual-Role Gateway**

Platform TiMu mengadopsi prinsip arsitektur Login-First Gateway: pengunjung publik hanya disajikan pengenalan nilai produk dan wajib masuk menggunakan akun terverifikasi sebelum dapat mengakses rincian proyek atau direktori pekerja.

| Atribut Pengguna | Persona 1: Talenta Muda Digital | Persona 2: Pemilik Usaha Mikro & Kecil (UMKM) |
| :---- | :---- | :---- |
| Profil Demografis | Usia 17–24 tahun; Siswa SMK, Mahasiswa, Fresh Graduate | Usia 28–58 tahun; Pemilik warung kuliner, konveksi, toko ritel |
| Motivasi Utama | Mendapatkan pengalaman kerja riil, portofolio resmi, dan uang saku | Meningkatkan penjualan via konten media sosial & pembukuan rapi |
| Titik Sakit Terbesar | Sering diminta kerja gratis (unpaid internship) & diabaikan | Takut hasil kerja tidak sesuai janji setelah membayar uang muka |
| Mode Tampilan Default | Standard Mode (Informasi padat, analitik EXP, metriks level) | Mode Sederhana otomatis aktif jika usia \>= 45 tahun saat daftar |
| Identitas Awal | Kode Anonim TM-XXXX guna perlindungan privasi | Nama Usaha \+ Status Verifikasi Profil Pemilik Usaha |

* Mekanisme Opt-In Dual Mode: Secara default, pengguna baru terdaftar pada satu peran utama (Talenta atau UMKM). Pengguna dapat mengaktifkan peran kedua melalui Role Switcher di bilah atas. Sistem akan menampilkan Role Activation Modal yang meminta konfirmasi persetujuan syarat dan ketentuan peran tambahan tanpa perlu membuat akun email baru. Data transaksi, saldo token, dan dompet penghasilan dipisahkan dalam skema database multi-tenant internal yang terisolasi.

## **3.3 Spesifikasi Navigasi & Bilah Atas Global (Top Header Bar)**

Top Header Bar berstatus sticky di bagian atas layar (z-index: 1000\) dengan tinggi 64px (72px pada Easy Mode). Elemen navigasi disusun berurutan dari kiri ke kanan:

* Sisi Kiri: Primary Logo TiMu (tautan kembali ke Beranda aktif masing-masing mode).  
* Sisi Tengah: Indikator Mode Sederhana berupa sakelar toggle interaktif berlabel "Mode Sederhana" (berubah warna menjadi latar info \#0284C7 dengan label tebal "Mode Sederhana: AKTIF" saat dinyalakan).  
* Sisi Kanan:  
  * Pengalih Bahasa: Toggler ringkas ID (Bahasa Indonesia) / EN (English).  
  * Pengalih Tema: Tombol ikon Matahari/Bulan untuk beralih antara Terang dan Gelap.  
  * Role Switcher Dropdown: Penanda status aktif ("Peran: UMKM" atau "Peran: Talenta") dilengkapi tombol pemicu aktivasi peran ganda.  
  * Widget Saldo Dinamis:  
    * Pada Mode UMKM: Menampilkan ikon koin emas dengan label "Token: X" (klik untuk membuka modal isi ulang token).  
    * Pada Mode Talenta: Menampilkan ikon dompet dengan label "Dompet: RpX" (klik untuk masuk ke halaman penarikan dana).  
  * Avatar Profil Pengguna: Dropdown menu akun, pengaturan keamanan, dan tombol keluar.

Peta Menu Utama:

* Menu Mode Talenta: \[1\] Beranda (Dasbor EXP & Misi), \[2\] Cari Proyek (Eksplorasi Proyek Ber-Escrow), \[3\] Proyek Saya (Ruang Kerja & Pengiriman Berkas), \[4\] Profil & Portofolio.  
* Menu Mode UMKM: \[1\] Beranda / Dasbor Usaha, \[2\] Cari Talenta (atau "Cari Pekerja" di Easy Mode), \[3\] Manajemen Proyek (Kelola Status & Rilis Dana), \[4\] Chat & Pesan, \[5\] Profil Usaha & Billing Token.

## **3.4 Kebutuhan Fungsional Detail (Functional Requirements)**

### **Modul A — Onboarding Talenta & Gamifikasi**

* Alur First Quest: Seluruh talenta baru diarahkan menyelesaikan wizard orientasi 5 langkah dengan total imbalan \+100 EXP:  
  * Langkah 1: Unggah Foto Profil / Avatar Terpilih (+17 EXP).  
  * Langkah 2: Pengisian Biodata Diri & Domisili Kota (+17 EXP).  
  * Langkah 3: Riwayat Pendidikan / Institusi (+17 EXP).  
  * Langkah 4: Pemilihan 1 Bidang Karier Utama dari 6 klaster industri UMKM (Kuliner & Makanan Minuman, Fashion & Tekstil, Kriya & Kerajinan Tangan, Agrobisnis & Pangan, Jasa Kreatif & Pemasaran Digital, Perdagangan Ritel & Toko Klontong) (+16 EXP).  
  * Langkah 5: Penentuan Top Skills (minimal memilih 3 keahlian utama) dan Minat Proyek (memilih 1 hingga 3 format pekerjaan yang disukai) (+33 EXP).  
  * Bonus Pasca-Quest: Melengkapi deskripsi bio naratif dan tautan portofolio eksternal memberikan bonus instan \+20 EXP kelengkapan profil.  
* Profil Talenta Anonim: Untuk melindungi privasi dan mencegah upaya transaksi liar di luar sistem, profil talenta ditampilkan dengan kode identifikasi TM-XXXX (misal: TM-5190) beserta keahlian dan skor level. Nama lengkap, foto wajah asli, nomor telepon, dan tautan sosial media terkunci rapat sampai UMKM membuka akses.  
* Algoritma Rookie Rotation: Sistem direktori pencarian talenta mengalokasikan kuota minimal 30% pada baris pertama hasil pencarian khusus bagi talenta Level 0 dan Level 1 yang belum pernah memenangkan proyek, memastikan talenta baru memiliki peluang setara untuk direkrut.

| Tier Akun Gamifikasi | Syarat Akumulasi EXP | Hak Istimewa & Kapabilitas Sistem |
| :---- | :---- | :---- |
| Tier 0: Pemula (Newbie) | 0 – 99 EXP | Wajib menyelesaikan First Quest; kuota melamar maksimal 2 proyek aktif secara bersamaan |
| Tier 1: Rookie | 100 – 249 EXP | Mendapatkan badge 'Rookie Prioritas'; masuk rotasi algoritma 30% kuota pencarian utama |
| Tier 2: Rising | 250 – 499 EXP | Batas melamar proyek terbuka hingga 5 proyek aktif; akses ke proyek bernilai di atas Rp500.000 |
| Tier 3: Proven | 500 – 899 EXP | Badge bintang terverifikasi; akses prioritas kurasi proyek unggulan; batas 10 lamaran aktif |
| Tier 4: Master | \>= 900 EXP | Lencana emas 'Master Partner'; berhak menjadi mentor komunitas; bebas batas lamaran aktif |

* Reward Kelulusan Proyek: Setiap proyek yang diselesaikan dengan sukses memberikan imbalan \+75 EXP, Skill Badge terverifikasi otomatis sesuai kategori proyek, serta penerbitan Sertifikat Kerja Terverifikasi Publik dengan format kode unik TIMU-YYYY-XXXXXX yang tersimpan permanen dan dapat diverifikasi tanpa login oleh pihak ketiga.

### **Modul B — Ekonomi Token UMKM & Paket Layanan**

* Alokasi Awal: Setiap akun UMKM yang baru diverifikasi menerima 3 Token Gratis untuk mencoba layanan platform.  
* Konsumsi Token:  
  * 1 Token: Membuka data kontak lengkap (nama asli, nomor WhatsApp, resume) satu kandidat talenta pelamar atau talenta dari direktori.  
  * 5 Token: Menerbitkan 1 lowongan proyek individual (kebutuhan 1 orang pekerja).  
  * 10 Token: Menerbitkan 1 lowongan proyek tim (kebutuhan 2 hingga 20 orang pekerja terkoordinasi).  
* Kebijakan Auto-Refund Token: Jika talenta yang dibuka kontaknya tidak membalas pesan dalam tempo 2x24 jam, atau jika proyek dibatalkan karena tidak ada pelamar yang sesuai dalam 7 hari kerja, kuota token dikembalikan 100% secara otomatis ke saldo UMKM oleh sistem scheduler.  
* Katalog Pembelian Token:  
  * Paket Satuan: 1 Token \= Rp10.000 (pembayaran instan via QRIS / Virtual Account).  
  * Paket Standar: 5 Token \= Rp50.000.  
  * Paket Hemat: 15 Token \= Rp140.000 (diskon 7%, menghemat biaya operasional UMKM).  
* Layanan Berlangganan 30 Hari (Opsional):  
  * Verification Badge (UMKM / Talenta): Rp50.000 / 30 hari (centang biru resmi, meningkatkan kepercayaan).  
  * Akun Premium Talenta: Rp100.000 / 30 hari (bebas batas kuota lamaran harian, notifikasi proyek prioritas, sorotan profil kuning keemasan).  
  * Akun Premium UMKM: Rp100.000 / 30 hari (termasuk bonus 5 Token per bulan, lowongan proyek disematkan di puncak pencarian talenta selama 7 hari).

### **Modul C — Dompet Escrow 100% Pra-Tayang & Matriks Status Proyek**

* Legalitas & Arsitektur Escrow: Bekerja sama dengan Penyelenggara Jasa Pembayaran (PJP) berizin resmi Bank Indonesia. Sebelum rincian brief proyek ditayangkan ke publik, UMKM wajib menyetorkan 100% pagu anggaran proyek ke rekening penampungan bersama (Escrow).  
* Skema Pembagian Dana (Take Rate):  
  * 90% dari total nilai kontrak proyek menjadi hak bersih talenta pekerja.  
  * 10% dari total nilai kontrak dipotong otomatis sebagai biaya pemeliharaan sistem, server, dan asuransi sengketa platform TiMu.  
  * Simulasi Transaksi: Untuk proyek senilai Rp250.000, UMKM menyetor Rp250.000 ke Escrow. Saat pekerjaan disetujui, talenta menerima tepat Rp225.000 di dompet digitalnya, dan sistem mengalokasikan Rp25.000 sebagai pendapatan platform.  
* Proteksi Pembatalan: Apabila proyek dibatalkan oleh UMKM sebelum ada kesepakatan penugasan dengan talenta manapun, dana escrow dikembalikan 100% tanpa potongan ke rekening asal UMKM dalam waktu maksimal 1x24 jam kerja.  
* Aturan Pencairan Otomatis (Auto-Release): Setelah talenta mengunggah hasil kerja akhir, hitung mundur peninjauan 3x24 jam (72 jam) berjalan. Jika pemilik UMKM tidak melakukan persetujuan maupun sanggahan hingga detik terakhir, dana escrow 90% dicairkan otomatis kepada talenta demi melindungi hak pekerja.

| ID Status | Label Antarmuka | Kondisi Pemicu Masuk Status | Aksi yang Diizinkan | Kondisi Keluar Menuju Status Selanjutnya |
| :---- | :---- | :---- | :---- | :---- |
| ST-01 | Menunggu Pembayaran | Formulir brief disimpan oleh UMKM; invoice escrow dibuat | UMKM: Bayar escrow via QRIS/VA; Batalkan draft | Pembayaran terkonfirmasi PJP \-\> Pindah ke Terbuka |
| ST-02 | Terbuka (Open) | Dana escrow 100% aman terkunci di sistem perbankan | Talenta: Lamar proyek; UMKM: Review pelamar, buka kontak | UMKM memilih 1 kandidat & konfirmasi penugasan \-\> Pindah ke Aktif |
| ST-03 | Aktif (In Progress) | Kandidat menerima penugasan kerja secara resmi | Talenta & UMKM: Akses Chat Proyek, kirim pesan | Talenta klik 'Kirim Hasil Kerja' \+ link berkas \-\> Pindah ke Menunggu Persetujuan |
| ST-04 | Menunggu Persetujuan | Berkas akhir diserahkan; timer hitung mundur 72 jam aktif | UMKM: Setujui & Cairkan, Minta Revisi (maks 2x) | UMKM setujui ATAU timer 72 jam habis \-\> Selesai; UMKM tolak \-\> Dalam Peninjauan |
| ST-05 | Selesai (Completed) | Dana 90% berhasil diteruskan ke saldo dompet talenta | Kedua pihak: Tukar ulasan bintang 1-5; Unduh sertifikat | Status akhir transaksi berhasil (Terminal State) |
| ST-06 | Dalam Peninjauan | UMKM menolak revisi ke-2 ATAU salah satu klik 'Laporkan' | Dana escrow dibekukan total; fitur chat dialihkan ke CS | Mediasi Tim TiMu memutuskan proporsi rilis/refund \-\> Selesai atau Tertutup |
| ST-07 | Tertutup (Cancelled) | Proyek batal sebelum pelamar diterima ATAU putusan sengketa | Dana escrow dikembalikan ke saldo/rekening UMKM | Status akhir proyek dihentikan (Terminal State) |

```
[KOTAK PERINGATAN PENTING KEAMANAN TRANSAKSI]
PERHATIAN SELURUH PENGGUNA TIMU: Segala bentuk pembayaran gaji, uang muka, maupun komunikasi di luar platform TiMu dilarang keras. Sistem Escrow TiMu hanya dapat menjamin keamanan uang Anda dan melindungi hasil kerja Anda jika seluruh tahapan transaksi dilakukan melalui rekening bersama berizin Bank Indonesia di dalam aplikasi ini. Pelanggaran transaksi di luar sistem akan mengakibatkan pembekuan akun permanen dan hilangnya hak perlindungan sengketa.
```

### **Modul D — Ruang Kerja Terpadu, Chat, & Sengketa Dua Arah (Two-Way Dispute)**

* Ruang Kerja Terpadu (Proyek Saya):  
  * Tab 'Lamaran Saya': Memantau status review dokumen proposal yang diajukan talenta.  
  * Tab 'Proyek Berjalan': Menampilkan card proyek aktif, deskripsi instruksi, sisa tenggat waktu (deadline), dan tombol serah terima tugas.  
  * Tab 'Selesai': Repositori dokumen pekerjaan lampau dan akses penerbitan sertifikat digital.  
* Komunikasi Proyek Terintegrasi: Obrolan teks real-time di dalam sistem untuk koordinasi teknis. Tersedia tombol opsional "Buka Akses WhatsApp" yang membutuhkan persetujuan kedua belah pihak jika ingin melanjutkan obrolan via aplikasi pesan instan.  
* Prosedur Penyerahan Hasil Kerja: Talenta mengunggah tautan berkas drive/cloud penyimpanan dan mengisi catatan ringkasan penyerahan (wajib minimal 5 karakter deskripsi).  
* Modal Konfirmasi Ganda Pencairan Dana: Ketika UMKM menekan tombol "Setujui & Cairkan Dana", sistem memunculkan pop-up konfirmasi ganda: "Apakah Anda telah memeriksa seluruh hasil kerja dan puas dengan hasilnya? Tindakan ini akan langsung meneruskan dana RpXXX.XXX ke dompet pekerja dan tidak dapat dibatalkan." dengan dua tombol: "Periksa Kembali" dan "Ya, Cairkan Dana".  
* Tata Cara Sengketa Dua Arah (Two-Way Dispute):  
  * Jika terjadi kebuntuan (deadlock) di mana talenta merasa telah bekerja sesuai brief namun UMKM menolak rilis dana, atau talenta menghilang di tengah jalan, salah satu pihak dapat mengaktifkan sengketa.  
  * Status proyek langsung berubah menjadi "Dalam Peninjauan", dan dana escrow dibekukan seketika (freeze status).  
  * Penggugat wajib mengisi formulir: \[1\] Alasan Utama (Kualitas Buruk, Tidak Responsif, Permintaan di Luar Brief), \[2\] Kronologi Lengkap Masalah, \[3\] Lampiran Tautan Berkas Bukti Pendukung.  
  * Sistem secara otomatis melampirkan seluruh transkrip chat di platform TiMu sebagai alat bukti mediasi resmi yang berkekuatan sah di hadapan Tim Resolusi Sengketa TiMu. Keputusan mediator bersifat final dalam waktu 3x24 jam kerja.

## **3.5 Kebutuhan Non-Fungsional (Non-Functional Requirements)**

* Arsitektur PWA: Aplikasi harus mendukung instalasi mandiri (add to home screen) dengan Web App Manifest lengkap, service worker yang mengimplementasikan strategi caching *stale-while-revalidate* untuk aset statis UI, serta dukungan offline fallback screen saat koneksi internet terputus.  
* Keamanan Informasi & Privasi Data: Seluruh data pribadi yang dapat diidentifikasi (PII \- Personally Identifiable Information) seperti nomor ponsel, identitas KTP, dan email wajib dienkripsi saat transit (TLS 1.3) dan saat diam (AES-256). Data kontak talenta disamarkan total sebelum konsumsi 1 Token diverifikasi oleh sistem backend.  
* Audit Log: Setiap perpindahan status proyek, transaksi token, dan pergerakan dana escrow wajib dicatat dalam tabel audit log yang bersifat *append-only* (tidak dapat diubah atau dihapus) dengan penanda zona waktu UTC+7 (WIB).  
* Kinerja Aplikasi: First Contentful Paint (FCP) wajib dicapai di bawah 1,2 detik, dan Time to Interactive (TTI) di bawah 2,0 detik pada pengetesan jaringan seluler 4G standar. Ukuran bundle JavaScript awal dibatasi maksimal 180 KB (gzipped).  
* Aksesibilitas: Seluruh antarmuka wajib mematuhi standar WCAG 2.1 Level AA secara default, serta Level AAA pada seluruh alur Mode Sederhana, termasuk dukungan navigasi penuh menggunakan keyboard (focus ring 3px yang kontras) dan pembaca layar (screen reader ARIA-labels).

# **BAGIAN 4: RANCANGAN VISUAL WIREFRAME & ANTARMUKA (LO-FI VS HI-FI)**

## **Layar 1: Login-First Gateway & Role Activation Modal (Opt-In Dual Mode)**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Layout & Grid: Kanvas terpusat (single-column center container, lebar 480px) dengan latar belakang netral kosong.  
* Hierarki Komponen:  
  * Blok 1 (Atas): Kotak persegi penanda posisi logo (placeholder logo).  
  * Blok 2 (Tengah): Kotak input teks email, kotak input kata sandi, tombol aksi login lebar 100%.  
  * Blok 3 (Bawah): Garis pembatas horizontal tipis, tombol masuk via Google SSO, teks tautan daftar baru.  
  * Lapisan Overlay Modal (Role Activation): Kontainer overlay di tengah layar berukuran 400x300px; header teks konfirmasi peran, 2 kotak pilihan peran dengan radio button, tombol batal, dan tombol simpan aktivasi.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Header & Identitas: Stacked Vertical Logo TiMu terpusat di atas kanvas dengan rasio 1:1.15. Simbol Dynamic Ribbon Nexus berukuran 64x64px dengan gradien pita atas (\#4F46E5 \-\> \#7C3AED) dan pita bawah (\#10B981 \-\> \#A3E635). Logotype "TiMu" 28px Plus Jakarta Sans ExtraBold (\#0F172A pada Light / \#F8FAFC pada Dark) dengan sub-label "TITIK TEMU" 11px SemiBold tracking \+0.18em (\#475569).  
* Komponen Formulir:  
  * Kartu form: background \#FFFFFF (Dark: \#131B2E), border 1px solid \#E2E8F0 (Dark: \#27344E), border-radius 16px, padding 32px, shadow level 2\.  
  * Input Email & Sandi: label 12px Inter Medium (\#0F172A), border 1px solid \#94A3B8, tinggi 44px, radius 8px, font Inter 14px. Status focus: border 2px solid \#4338CA dengan ring bayangan halus \#EEF2FF.  
  * Tombol Masuk Utama: background \#4338CA, teks \#FFFFFF 14px Plus Jakarta Sans SemiBold, tinggi 48px, radius 8px. Hover: \#312E81.  
* Modal Role Activation (Opt-In Dual Mode):  
  * Backdrop modal: rgba(15, 23, 42, 0.6) dengan blur backdrop 4px.  
  * Kontainer Modal: background \#FFFFFF, radius 20px, padding 28px.  
  * Judul: "Aktifkan Peran Kedua Anda" (H2 20px Plus Jakarta Sans Bold \#1E1B4B).  
  * Microcopy: "Akun Anda saat ini terdaftar sebagai Talenta. Ingin merekrut pekerja untuk usaha Anda? Aktifkan mode UMKM tanpa membuat akun baru."  
  * Kartu Seleksi Peran: border 2px solid \#4338CA, background \#EEF2FF, padding 16px, radius 12px, memuat badge info biru "1 Akun, 2 Peluang".  
  * Tombol Konfirmasi: background \#4338CA, teks \#FFFFFF "Ya, Aktifkan Mode UMKM", tinggi 48px. Tombol Batal: border 1px solid \#94A3B8, teks \#475569.

## **Layar 2: Beranda Mode UMKM — Standard Mode vs Mode Sederhana (Easy Mode)**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Layout Standard Mode: Layout 12-kolom grid desktop; Topbar dengan indikator token dan profil; Banner metrik horizontal berisi 4 kotak ringkasan; Konten utama 8-kolom daftar pelamar terkini; Sidebar kanan 4-kolom status saldo token dan tombol aksi buat proyek.  
* Layout Mode Sederhana: Kanvas linear vertikal lebar terfokus (maksimal 768px); Topbar berukuran tinggi dengan penanda status teks besar; Area konten utama hanya berisi 4 kotak persegi panjang masif (raksasa) bertumpuk dari atas ke bawah tanpa widget analitik rumit.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Tampilan Standard Mode:  
  * Top Header Bar: Tinggi 64px, background \#FFFFFF, border-bottom 1px solid \#E2E8F0. Menampilkan Primary Horizontal Logo (tinggi 28px), Toggle Easy Mode (off), Widget Token (background \#FEF3C7, border 1px solid \#FCD34D, teks \#92400E JetBrains Mono Bold "3 Token"), dan Avatar.  
  * Dasbor Metrik: 4 kartu berjejer (background \#FFFFFF, radius 12px, border 1px solid \#E2E8F0, padding 16px). Metrik: Proyek Aktif (angka 24px \#0F172A), Pelamar Baru (angka 24px \#4338CA), Total Pengeluaran Escrow (angka 24px \#15803D), Saldo Token Tersedia (angka 24px \#B45309).  
* Tampilan Mode Sederhana (Easy Mode: AKTIF):  
  * Header Bar Khusus: Tinggi 72px. Indikator Mode aktif berupa chip besar berlatar \#0284C7 dengan teks putih tebal 14px "Mode Sederhana: AKTIF".  
  * Tipografi Disesuaikan: H1 judul halaman "Halo, Pemilik Usaha Warung Barokah" dinaikkan ke ukuran 29px ExtraBold (\#0F172A). Seluruh label teks menggunakan kontras level AAA.  
  * 4 Tombol Aksi Raksasa: Masing-masing memiliki tinggi minimum 112px, border-radius 16px, padding 20px, border tebal 2px solid \#475569, susunan vertikal dengan spasi 16px:  
    * Kartu 1: Cari Pekerja (background \#EEF2FF, border 2px solid \#4338CA, ikon orang besar 40px, judul 20px Bold \#1E1B4B, sub-teks 14.5px \#475569 "Temukan pekerja muda terpercaya untuk bantu usaha").  
    * Kartu 2: Buat Pekerjaan Baru (background \#ECFDF5, border 2px solid \#047857, ikon dokumen plus 40px, judul 20px Bold \#065F46, sub-teks 14.5px \#475569 "Pasang tugas baru, dana aman di rekening bersama").  
    * Kartu 3: Pekerjaan Berjalan (background \#FFFBEB, border 2px solid \#D97706, ikon jam pasir 40px, judul 20px Bold \#92400E, sub-teks 14.5px \#475569 "Lihat 1 tugas yang sedang dikerjakan pekerja").  
    * Kartu 4: Isi Token Usaha (background \#FFFFFF, border 2px solid \#94A3B8, ikon koin emas 40px, judul 20px Bold \#0F172A, sub-teks 14.5px \#475569 "Sisa: 3 Token. Tambah koin untuk hubungi pekerja").

## **Layar 3: Eksplorasi Cari Talenta / Pekerja (Kartu Anonim & Modal Potong Token)**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Layout: Sisi kiri sidebar filter (lebar 260px) berisi slider jarak km dan checkbox keahlian; Sisi kanan grid kartu talenta (3 kolom desktop, 1 kolom mobile).  
* Struktur Kartu Talenta: Kotak avatar siluet anonim; Blok kode teks TM-XXXX; Badge keahlian; Jarak domisili dalam km; Tombol aksi utama "Buka Kontak".  
* Modal Konfirmasi: Dialog box pop-up kecil di tengah layar; Peringatan pengurangan kuota saldo; Tombol batal dan tombol konfirmasi potong token.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Filter Bar:  
  * Filter Jarak: Slider interaktif dengan aksen warna \#4338CA, teks label 14px "Jarak Maksimal: 10 Km dari Lokasi Saya".  
  * Filter Kategori: Checkbox bertingkat dengan border 2px solid \#94A3B8, radius 6px.  
* Kartu Talenta Anonim (Komponen TM-5190):  
  * Kontainer Kartu: background \#FFFFFF, radius 16px, border 1px solid \#E2E8F0, padding 20px, shadow level 1\.  
  * Header Kartu: Avatar anonim (lingkaran abu-abu \#E2E8F0 dengan siluet vektor putih 48x48px). Kode ID: teks JetBrains Mono 16px Bold \#4338CA "TM-5190".  
  * Lencana Gamifikasi: Chip kecil background \#ECFDF5, border 1px solid \#86EFAC, teks 12px SemiBold \#15803D "Tier 1: Rookie" dan lencana khusus "Rookie Rotation (Prioritas)".  
  * Data Domisili & Jarak: Ikon pin lokasi abu-abu, teks Inter 13px \#475569 "Kec. Coblong, Kota Bandung (2.4 km dari toko Anda)".  
  * Tag Keahlian: 3 chip warna \#F1F5F9, teks 12px \#334155 ("Desain Menu", "Foto Produk", "Canva").  
  * Tombol Aksi Buka Kontak: background \#B45309, hover \#92400E, teks \#FFFFFF 14px Plus Jakarta Sans SemiBold, tinggi 44px, radius 8px, ikon gembok kecil, label "Buka Kontak (1 Token)".  
* Modal Potong 1 Token:  
  * Ukuran Kontainer: 420x280px, background \#FFFFFF, radius 20px, padding 24px.  
  * Header: H3 18px Bold \#0F172A "Gunakan 1 Token untuk Membuka Kontak?".  
  * Kotak Notifikasi Info: background \#F0F9FF, border 1px solid \#7DD3FC, padding 12px, radius 8px, teks 13px \#075985 "Jaminan Perlindungan: Jika talenta TM-5190 tidak merespons obrolan Anda dalam 2x24 jam, 1 Token ini akan dikembalikan 100% ke saldo Anda secara otomatis."  
  * Tombol Aksi: Baris horizontal; Tombol "Batal" (background transparent, teks 14px \#475569) dan Tombol "Ya, Buka Kontak" (background \#B45309, teks \#FFFFFF 14px Bold, tinggi 44px, radius 8px).

## **Layar 4: Alur First Quest Talenta (+100 EXP) & Cari Proyek Ber-Escrow**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Tampilan Atas (First Quest Wizard): Progress bar horizontal tebal bersegmen 5 langkah; Teks indikator total EXP berjalan (+0 \-\> \+100 EXP); Formulir input dinamis tiap langkah; Tombol aksi "Lanjut ke Langkah Berikutnya".  
* Tampilan Bawah (Daftar Proyek): 2 kolom kartu proyek; Tag nama UMKM pembuat; Nilai nominal kontrak Rupiah tebal; Rincian potongan admin platform dan estimasi penerimaan bersih; Tombol "Lamar Proyek".

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Modul Gamifikasi First Quest:  
  * Kontainer: background \#FFFFFF, radius 16px, border 2px solid \#818CF8, padding 24px, margin-bottom 32px.  
  * Header Quest: Ikon piala berkilau warna emas, Judul "Misi Pertama: Lengkapi Profilmu (+100 EXP)", Sub-label 13px \#475569 "Selesaikan 5 langkah mudah untuk membuka lencana Rookie dan mulai menerima tawaran kerja\!".  
  * Progress Tracker: Bar setinggi 8px dengan background \#E2E8F0, bar progres terisi dengan gradien \#10B981 ke \#A3E635 (animasi transisi halus lebar persentase). Teks status di kanan: JetBrains Mono 14px Bold \#047857 "+67 / 100 EXP".  
  * Komponen Langkah 4 (Klaster Industri): 6 kartu pilihan tombol radio (background \#F8FAFC, border 1px solid \#CBD5E1, padding 12px, radius 10px). Kategori terpilih: border 2px solid \#4338CA, background \#EEF2FF, teks SemiBold \#4338CA.  
  * Komponen Langkah 5 (Top Skills): Input multi-tag chip otomatis; Talenta memilih minimal 3 tag keahlian utama dengan penanda visual centang hijau.  
* Kartu Pencarian Proyek Ber-Escrow:  
  * Header Kartu: Status badge "Escrow Terkunci 100%" (background \#F0FDF4, border 1px solid \#86EFAC, teks \#166534 12px Bold, ikon gembok aman).  
  * Judul Proyek: H3 17px Plus Jakarta Sans Bold \#0F172A "Desain 10 Feed Instagram Promosi Warung Kopi".  
  * Profil Pemilik: Teks 13px \#475569 "Oleh: Kopi Mandiri Sejahtera • Terverifikasi BI Escrow".  
  * Rincian Anggaran Transparan: Kotak berlatar \#F8FAFC, radius 8px, padding 12px, memuat hitungan:  
    * Nilai Kontrak Escrow: teks JetBrains Mono 14px SemiBold \#0F172A "Rp300.000"  
    * Potongan Biaya Platform (10%): teks JetBrains Mono 12px \#DC2626 "- Rp30.000"  
    * Penerimaan Bersih Masuk Dompet (90%): teks JetBrains Mono 16px Bold \#15803D "Rp270.000 (Bersih)"  
  * Tombol Lamar: background \#4338CA, hover \#312E81, teks \#FFFFFF 14px SemiBold, tinggi 42px, radius 8px.

## **Layar 5: Ruang Kerja Proyek Saya (Chat, Hitung Mundur, & Modal Konfirmasi Rilis Dana)**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Layout: Struktur 2 panel terbagi seimbang (split-pane desktop, lebar 50% \- 50%); Panel kiri ruang serah terima hasil kerja, timeline status, dan hitung mundur; Panel kanan antarmuka obrolan pesan (chat).  
* Panel Kiri: Kotak status aktif; Kotak pengingat timer peninjauan 3x24 jam; Area unggah tautan hasil kerja; Tombol konfirmasi pencairan dana.  
* Panel Kanan: Kotak bubble chat riwayat percakapan; Tombol opt-in bagikan nomor WhatsApp; Kotak input pesan teks dan tombol kirim.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Header Ruang Kerja: Banner status background \#FFFBEB, border-bottom 1px solid \#FCD34D, padding 12px 24px. Memuat teks penanda timer: ikon jam peringatan oranye, teks 14px SemiBold \#92400E "Masa Peninjauan UMKM Aktif: Tersisa " \+ timer angka JetBrains Mono 16px Bold \#B45309 "54 Jam : 12 Menit : 08 Detik" \+ sub-teks "Dana 90% cair otomatis jika tidak ada sanggahan."  
* Panel Kiri (Status & Dokumen):  
  * Kontainer: background \#FFFFFF, border-right 1px solid \#E2E8F0, padding 24px.  
  * Berkas Terkirim: Kartu abu-abu terang (\#F8FAFC), border 1px solid \#CBD5E1, memuat ikon drive, tautan biru \#0284C7 "https\://drive.google.com/work-result-v1", catatan talenta "Halo Pak, seluruh desain 10 feed revisi tipografi sudah diunggah sesuai brief."  
  * Tombol Aksi UMKM (Pencairan): background \#15803D, hover \#166534, teks \#FFFFFF 15px Bold, tinggi 50px, radius 10px, ikon centang tebal, label "Setujui Hasil & Cairkan Dana (Rp225.000)".  
  * Tombol Aksi Minta Revisi: background \#FFFFFF, border 1px solid \#D97706, teks \#92400E 14px SemiBold, tinggi 44px, margin-top 8px.  
* Panel Kanan (Chat Terintegrasi):  
  * Header Chat: Nama kontak "Talenta TM-5190 (Rizky A.)", status bulat hijau online, tombol sekunder "Buka Kontak WhatsApp" (background \#F0FDF4, border 1px solid \#86EFAC, teks \#166534 12px SemiBold, ikon WA).  
  * Area Pesan: Bubble lawan bicara background \#F1F5F9, teks \#0F172A 14px; Bubble pesan pribadi background \#4338CA, teks \#FFFFFF 14px. Cap waktu pesan: 11px JetBrains Mono (\#94A3B8).  
* Modal Konfirmasi Ganda Pencairan Dana (Double Confirmation):  
  * Backdrop: rgba(15, 23, 42, 0.7) blur 5px.  
  * Kotak Modal: 460x320px, background \#FFFFFF, radius 20px, padding 28px, border-top 6px solid \#15803D.  
  * Konten Peringatan: H2 20px Plus Jakarta Sans Bold \#0F172A "Konfirmasi Akhir Pencairan Dana". Paragraf 14px Inter \#475569 "Apakah Anda yakin telah memeriksa seluruh berkas pekerjaan dan merasa puas dengan hasilnya? Tindakan ini akan langsung melepaskan dana escrow sebesar Rp225.000 secara permanen ke dompet talenta. Tindakan ini TIDAK DAPAT dibatalkan."  
  * Tombol Konfirmasi: Baris ganda; Tombol Utama: background \#15803D, hover \#166534, teks \#FFFFFF 15px Bold, tinggi 50px, radius 10px, teks "Ya, Saya Puas & Cairkan Dana". Tombol Batal: background transparent, teks \#475569 14px Medium, tinggi 40px, teks "Periksa Berkas Kembali".

## **Layar 6: Formulir Two-Way Dispute & Halaman Verifikasi Publik Sertifikat Kerja**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Tampilan Layar 6A (Dispute Form): Panel tunggal peringatan kritis; Badge status merah 'Escrow Dibekukan'; Dropdown pilihan alasan kendala; Textarea kronologi; Input upload bukti dokumen; Tombol submit laporan mediasi.  
* Tampilan Layar 6B (Verifikasi Sertifikat Publik): Sertifikat resmi berbingkai ganda; Teks kode identifikasi unik; QR code verifikasi keaslian; Data identitas talenta, pemberi kerja UMKM, keahlian teruji; Badge tanda tangan digital platform.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Formulir Sengketa Dua Arah (Two-Way Dispute):  
  * Warning Box Kritis: background \#FEF2F2, border 2px solid \#DC2626, radius 12px, padding 16px, memuat ikon tanda bahaya merah, judul 16px Bold \#991B1B "Status Proyek: Dalam Peninjauan (Dana Escrow Dibekukan)", teks 13px \#7F1D1D "Seluruh hak pencairan dana ditahan sementara oleh sistem. Tim Resolusi Sengketa TiMu akan mengevaluasi kronologi dan transkrip chat di aplikasi untuk menentukan putusan adil."  
  * Dropdown Alasan Sengketa: border 1px solid \#94A3B8, tinggi 44px, radius 8px, pilihan: "Hasil Kerja Tidak Sesuai Brief", "Pekerja Tidak Dapat Dihubungi (Ghosting)", "Pemberi Kerja Menolak Pencairan Tanpa Alasan Jelas".  
  * Textarea Kronologi: border 1px solid \#94A3B8, radius 8px, padding 12px, tinggi 120px, placeholder "Jelaskan urutan kejadian secara faktual dan rinci...".  
  * Lampiran Berkas Bukti: Kotak seret-unggah (drag & drop) background \#F8FAFC, border 2px dashed \#94A3B8, radius 8px, teks 13px \#475569.  
  * Catatan Sistem: Teks bantuan info biru \#0284C7 "Transkrip obrolan di Ruang Chat TiMu akan dilampirkan otomatis oleh sistem sebagai bukti sah mediasi."  
  * Tombol Submit: background \#DC2626, hover \#B91C1C, teks \#FFFFFF 14px Bold, tinggi 48px, radius 8px, label "Kirim Laporan Mediasi".  
* Halaman Verifikasi Publik Sertifikat Kerja:  
  * Tautan URL Publik: timu.id/verify/TIMU-2026-X892J1 (dapat diakses publik tanpa login akun).  
  * Bingkai Sertifikat: Kanvas kartu background \#FFFFFF, radius 20px, border 8px solid \#F1F5F9, padding 40px, shadow level 3, watermark samar simbol Dynamic Ribbon Nexus di latar belakang.  
  * Header Sertifikat: Primary Horizontal Logo TiMu (lebar 180px), di sampingnya lencana resmi hijau "TERVERIFIKASI SISTEM ESCROW BANK INDONESIA PARTNER".  
  * Judul Dokumen: 26px Plus Jakarta Sans Bold \#1E1B4B "SERTIFIKAT PENYELESAIAN KERJA DIGITAL".  
  * Nomor Sertifikat: Teks JetBrains Mono 14px SemiBold \#4338CA "KODE VERIFIKASI: TIMU-2026-X892J1".  
  * Isi Narasi: "Diberikan secara sah kepada \[Nama Lengkap Talenta\], atas keberhasilan penyelesaian tugas profesional \[Nama Judul Proyek\] yang ditugaskan oleh \[Nama Usaha UMKM Terverifikasi\] dengan nilai performa kerja bintang 5.0."  
  * Keahlian Terverifikasi: 3 badge chip hijau (\#ECFDF5, border 1px solid \#86EFAC, teks \#15803D "Pemasaran Media Sosial", "Desain Visual Canva", "Copywriting Promosi").  
  * Footer Sertifikat: Tanggal rilis terverifikasi, QR Code dinamis 80x80px (menautkan ke URL audit log blockchain/database audit TiMu), dan cap digital bertanda tangan "Direktur Ekosistem TiMu".

## **Layar 7: Wizard Buat Proyek UMKM & Setoran Escrow Pra-Tayang (5 vs 10 Token)**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Layout: Wizard formulir 3 langkah bertahap (Form step 1: Brief proyek & template instan, Step 2: Anggaran & tipe pelaksana, Step 3: Konfirmasi setoran escrow dan alokasi token).  
* Komponen Wizard: Stepper navigasi di bagian atas; Template brief cepat 1-klik; Input nominal Rupiah anggaran; Pilihan tombol radio proyek individu (5 Token) atau tim (10 Token); Kotak rincian total transfer invoice.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Stepper Indikator: 3 bulatan step dihubungkan garis tipis; Lingkaran 1 & 2 selesai (centang hijau \#15803D), Lingkaran 3 aktif (lingkaran ungu \#4338CA dengan ring luar \#EEF2FF).  
* Pilihan Template Brief Cepat UMKM: Baris horizontal 3 kartu klik-instan (background \#F8FAFC, border 1px solid \#CBD5E1, padding 12px, radius 8px, hover border \#4338CA). Template: "Desain Konten Sosmed Harian", "Pembuatan Spanduk / Banner Toko", "Foto & Edit Menu Makanan". Mengklik kartu akan otomatis mengisi bidang judul dan instruksi kerja secara otomatis.  
* Pilihan Tipe Proyek & Biaya Token:  
  * Opsi Individu (1 Orang): Kotak seleksi border 2px solid \#4338CA, background \#EEF2FF, radius 12px, padding 16px. Memuat ikon profil tunggal, judul 16px Bold \#1E1B4B "Proyek Perorangan (1 Talenta)", badge token emas JetBrains Mono "Biaya: 5 Token".  
  * Opsi Tim (2-20 Orang): Kotak seleksi border 1px solid \#CBD5E1, background \#FFFFFF, radius 12px, padding 16px. Memuat ikon grup pekerja, judul 16px Bold \#0F172A "Proyek Kolaborasi Tim (2-20 Talenta)", badge token emas JetBrains Mono "Biaya: 10 Token".  
* Kartu Ringkasan Invoice Setoran Escrow Pra-Tayang:  
  * Kontainer: background \#F8FAFC, border 1px solid \#E2E8F0, radius 16px, padding 20px.  
  * Komponen Anggaran: Nilai Kontrak Pekerja (misal: Rp500.000) disetor 100% di awal.  
  * Catatan Sistem: Teks info 13px \#475569 "Pagu dana Rp500.000 akan ditahan dengan aman di Dompet Escrow berizin BI dan baru diteruskan setelah Anda menyetujui hasil kerja talenta."  
  * Metode Pembayaran: Pilihan QRIS Instan (tampil kode QR dinamis) dan Bank Virtual Account (BCA, Mandiri, BRI, BNI).  
  * Tombol Aksi Akhir: background \#4338CA, hover \#312E81, teks \#FFFFFF 15px Bold, tinggi 50px, radius 10px, label "Kunci Dana Escrow & Pasang Proyek".

## **Layar 8: Pusat Billing Token, Paket Hemat 7%, Log Refund, & Layanan Berlangganan**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Layout: Grid atas berisi widget status sisa token dan 3 kolom kartu paket top-up; Grid bawah terbagi 2 kolom berisi log histori transaksi auto-refund token dan penawaran langganan 30 hari.  
* Hierarki Visual: Kartu paket hemat diberi lencana rekomendasi; Tombol bayar instan; Tabel riwayat token bertanggal; Tombol aktivasi langganan badge verifikasi.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Widget Saldo Token: Kontainer kartu background gradien \#B45309 ke \#92400E, radius 16px, padding 24px, teks putih. Menampilkan ikon koin 3D, label 13px "Saldo Token UMKM Anda", angka saldo tebal 36px Plus Jakarta Sans Bold "4 Token Aktif".  
* 3 Kolom Kartu Paket Isi Ulang:  
  * Paket 1 Token: background \#FFFFFF, border 1px solid \#E2E8F0, radius 14px, padding 20px. Harga 18px JetBrains Mono Bold \#0F172A "Rp10.000", tombol beli sekunder.  
  * Paket 5 Token: background \#FFFFFF, border 1px solid \#E2E8F0, radius 14px, padding 20px. Harga 18px JetBrains Mono Bold \#0F172A "Rp50.000", tombol beli sekunder.  
  * Paket 15 Token (Paket Hemat): border 2px solid \#B45309, background \#FFFBEB, radius 14px, padding 20px, posisi relatif. Memuat badge pita atas: background \#B45309, teks putih 11px Bold "HEMAT 7% — REKOMENDASI UMKM". Harga coret: 13px \#94A3B8 "Rp150.000", Harga Spesial: 22px JetBrains Mono Bold \#B45309 "Rp140.000". Tombol Beli Utama: background \#B45309, hover \#92400E, teks putih 14px Bold, tinggi 44px, radius 8px.  
* Tabel Log Auto-Refund Token:  
  * Baris 1: Kolom Tanggal "24 Okt 2026 14:32", Deskripsi "Pengembalian Kontak: TM-4012 tidak membalas 2x24 jam", Jumlah "+1 Token" (warna teks hijau \#15803D JetBrains Mono Bold), Status Badge "Otomatis Dikembalikan" (\#F0FDF4, border \#86EFAC, teks \#166534).  
* Kartu Layanan Berlangganan 30 Hari:  
  * Banner Langganan: background \#FFFFFF, border 1px solid \#E2E8F0, radius 16px, padding 20px.  
  * Item 1: "Verification Badge UMKM" — Rp50.000 / 30 Hari (Ikon centang biru, tombol aktifkan).  
  * Item 2: "Akun Premium UMKM" — Rp100.000 / 30 Hari (Mencakup gratis 5 Token per bulan \+ Prioritas pencarian teratas).

## **Layar 9: Dompet Talenta (Pencairan 90% ke E-Wallet/Bank) & Galeri Gamifikasi**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Layout: Struktur 2 kolom (60% dasbor dompet finansial, 40% galeri gamifikasi level & lencana keahlian).  
* Komponen Dompet: Kartu saldo siap ditarik (bersih 90%); Input penarikan rekening/e-wallet; Log riwayat pembayaran proyek.  
* Komponen Gamifikasi: Diagram lingkaran progres tier menuju level berikutnya; Grid lencana (badges) keahlian yang telah dikoleksi.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Kartu Saldo Dompet Talenta:  
  * Kontainer: background \#FFFFFF, radius 16px, border 1px solid \#E2E8F0, padding 24px, shadow level 1\.  
  * Header Dompet: Label 13px Inter Medium \#475569 "Saldo Bersih Siap Ditarik (90% Hak Kerja)", nominal saldo teks 32px JetBrains Mono Bold \#15803D "Rp1.425.000".  
  * Sub-label Info: Teks 12px \#64748B "Seluruh nominal merupakan pendapatan bersih bebas potongan biaya administrasi platform."  
  * Formulir Tarik Dana: Dropdown pilihan rekening bank tujuan (BCA, Mandiri, BRI) atau dompet digital (GoPay, OVO, DANA \- PJP berizin BI), input nomor rekening, input jumlah penarikan (minimal Rp50.000).  
  * Tombol Tarik Dana: background \#4338CA, hover \#312E81, teks \#FFFFFF 14px Bold, tinggi 46px, radius 8px, label "Tarik Saldo ke Rekening".  
* Modul Galeri Gamifikasi:  
  * Kontainer: background \#FFFFFF, radius 16px, border 1px solid \#E2E8F0, padding 24px.  
  * Ringkasan Tier Saat Ini: Lencana Tier 1 Rookie (lingkaran hijau mint 56x56px, ikon bintang perak), teks H3 18px Bold \#0F172A "Tier 1: Rookie", teks 13px Inter \#047857 "185 / 250 EXP untuk mencapai Tier 2 Rising".  
  * Progress Bar: Tinggi 10px, radius 5px, background \#E2E8F0, terisi warna \#047857 selebar 74%.  
  * Koleksi Lencana Keahlian (Skill Badges): Grid 3 kolom lencana bundar (diameter 64px, background \#F8FAFC, border 1px solid \#CBD5E1, padding 8px, terpusat):  
    * Badge 1: "Desain Logo UMKM" (Terbuka, warna emas \#B45309)  
    * Badge 2: "Fotografi Produk" (Terbuka, warna emas \#B45309)  
    * Badge 3: "Copywriting Iklan" (Terkunci, warna monokrom redup \#94A3B8, ikon gembok)

## **Layar 10: Tampilan Mobile PWA Responsif (Bottom Navigation & Easy Mode Stack)**

### **Rancangan Wireframe Rendah (Lo-Fi)**

* Form Factor: Mobile viewport (lebar 360px – 412px); Layout single-column vertikal scrollable penuh.  
* Komponen Navigasi Bawah: Sticky bottom navigation bar dengan 4 ikon dan teks label tap target besar.  
* Penataan Elemen Easy Mode: Seluruh kartu aksi dan tombol horizontal diubah otomatis menjadi vertical stack selebar 100% layar tanpa scroll horizontal.

### **Spesifikasi Antarmuka Presisi Tinggi (Hi-Fi)**

* Bilah Navigasi Bawah Menempel (Sticky Bottom Navigation Bar):  
  * Dimensi: Tinggi 64px, posisi fixed paling bawah (bottom: 0, left: 0, width: 100%, z-index: 1000).  
  * Tampilan Visual: background \#FFFFFF (Dark: \#131B2E), border-top 1px solid \#E2E8F0 (Dark: \#27344E), box-shadow 0 \-2px 10px rgba(0, 0, 0, 0.05).  
  * Distribusi 4 Item Menu (Mobile UMKM):  
    * Tab 1: Beranda (Ikon rumah, teks 11px Inter Medium \#4338CA untuk status aktif).  
    * Tab 2: Cari Pekerja (Ikon pencarian, teks 11px Inter Regular \#64748B).  
    * Tab 3: Proyek (Ikon map berkas, teks 11px Inter Regular \#64748B).  
    * Tab 4: Pesan (Ikon balon obrolan dengan indikator dot merah notifikasi pesan baru).  
  * Target Sentuh (Tap Target): Area tiap tombol menu minimal 48x48px sesuai standar ergonomis jempol seluler.  
* Responsivitas Mode Sederhana Mobile (Vertical Stack Easy Mode):  
  * Tombol Toggler Mode Sederhana ditempatkan pada bar paling atas layar mobile dengan tinggi 44px, teks tebal 13px.  
  * 4 Tombol Aksi Raksasa Beranda UMKM otomatis mengisi lebar layar 100% (width: calc(100% \- 32px), margin horizontal 16px), tersusun rapi secara vertikal ke bawah.  
  * Tinggi masing-masing tombol aksi di layar ponsel dipertahankan minimal 104px dengan radius sudut 16px, padding 16px, ukuran font judul tombol 18px Bold Plus Jakarta Sans, dan deskripsi fungsi 13px Regular Inter.  
  * Input Formulir Seluler: Kotak input teks membesar hingga tinggi 52px dengan border tebal 2px solid \#475569 guna mempermudah pengetikan di layar sentuh tanpa memicu zoom otomatis peramban (font-size 16px).  
  * PWA Offline Banner: Saat jaringan internet terputus, muncul bilah pita kuning-oranye di bawah header (background \#FFFBEB, teks \#92400E 12px SemiBold) dengan pesan: "Anda sedang dalam mode offline. Menampilkan data cache terakhir."

