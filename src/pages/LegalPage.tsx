import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from '@phosphor-icons/react';

interface LegalPageProps {
  section: 'terms' | 'privacy' | 'escrow';
}

const CONTENT = {
  terms: {
    title: 'Syarat & Ketentuan Platform TiMu',
    updated: 'Diperbarui Desember 2026 · Mengacu UU ITE 1/2024, PP 71/2019, KUHPerdata Ps. 1601b & Permenaker 39/2016',
    paragraphs: [
      '1. Kedudukan Platform & Pemisahan Jenis Pekerjaan: PT TiMu Teknologi Nusantara mengoperasikan platform digital yang mempertemukan pelaku UMKM dan Talenta independen. Proyek berbasis Escrow (escrow_gig) tunduk pada Perjanjian Pemborongan Pekerjaan / Jasa Lepas menurut Pasal 1601b KUHPerdata berdasarkan hasil kerja terukur (deliverables), tanpa hubungan kerja atasan-bawahan (tanpa kontrol jam kerja atau absensi). Sebaliknya, kategori Paruh Waktu (part_time) dan Penuh Waktu (full_time) diselenggarakan semata-mata sebagai Papan Lowongan Pasif (job board) di luar sistem Escrow agar tidak masuk dalam penempatan tenaga kerja swasta (Permenaker 39/2016); negosiasi PKWT/PKWTT dilakukan langsung di luar platform.',
      '2. Token UMKM sebagai Kuota Hak Akses SaaS Prabayar: Pembelian paket Token UMKM (1 Token Rp10.000, 5 Token Rp50.000, atau 15 Token Rp150.000) adalah pembayaran kuota layanan perangkat lunak prabayar (utility service credits) untuk membuka profil kandidat terkurasi atau menayangkan proyek/lowongan. Token tidak bersifat uang elektronik, tidak dapat diuangkan kembali, dan tidak dapat dipindahtangankan antar-pengguna.',
      '3. Keabsahan Kontrak Elektronik & Pengingat Review: Persetujuan kontrak melalui kotak centang aktif (clickwrap) beserta ringkasan biaya dan lingkup kerja bersifat mengikat secara hukum sesuai Pasal 18 ayat (1) UU ITE jo. UU No. 1 Tahun 2024 dan PP No. 71 Tahun 2019 dengan pilihan hukum Republik Indonesia. Untuk proyek Escrow, UMKM mendapat jendela pemeriksaan 3x24 jam sejak deliverable diunggah (dengan maksimal 2x permintaan revisi). TiMu mengirim pengingat aktif pada jam ke-24 dan jam ke-60 sebelum auto-release 72 jam, serta tidak menutup hak pengaduan atas cacat tersembunyi sesuai Pasal 18 UU No. 8 Tahun 1999 (UUPK).',
      '4. Pelindungan Anak & Konten Terlarang (UU No. 1 Tahun 2024): Layanan transaksi finansial TiMu hanya diperuntukkan bagi pengguna cakap hukum berusia minimal 18 tahun (atau sesuai ketentuan hukum yang berlaku dengan persetujuan wali). Pengguna dilarang mengunggah konten penipuan, pelanggaran HKI, ujaran kebencian, atau transaksi di luar hukum RI.',
    ],
  },
  privacy: {
    title: 'Kebijakan Privasi, Retensi Pajak & Hak Subjek Data',
    updated: 'Diperbarui Desember 2026 · Mengacu UU PDP No. 27 Tahun 2022 & PP No. 33 Tahun 2026',
    paragraphs: [
      '1. Seleksi Tanpa Bias (Blind Discovery) & Persetujuan Timbal Balik: TiMu menyembunyikan nama lengkap, foto wajah, email, koordinat presisi, dan tautan identitas Talenta pada katalog penemuan sampai UMKM membuka profil melalui platform. Nomor WhatsApp atau telepon pribadi hanya dipertukarkan jika kedua pihak memberi persetujuan timbal balik (Mutual Opt-In).',
      '2. Kategori Data, Enkripsi & Crypto-Shredding Per-Pengguna: Data umum dan data keuangan spesifik (NIK/NPWP 16 digit, alamat pajak, nomor rekening Direct Payout) diisolasi dalam brankas terenkripsi AES-256-GCM menggunakan kunci enkripsi unik per pengguna (DEK) yang terpisah dari log audit WORM berantai hash (yang hanya menyimpan pengenal non-PII).',
      '3. Hak Subjek Data, SLA 3x24 Jam & Retensi Wajib 10 Tahun: Anda berhak mengunduh salinan data terstruktur (/api/compliance/data-export), memperbarui data, mengajukan keberatan atas keputusan otomatis, atau menghapus akun dalam SLA <= 3x24 jam (Pasal 76-88 PP No. 33 Tahun 2026). Saat hapus akun, DEK brankas PII dihancurkan secara permanen (crypto-shredding) sehingga profil dan log lampau teranonimkan, sedangkan ringkasan transaksi keuangan/pajak tanpa PII dikunci pada ruang arsip terbatas selama 10 tahun sesuai pengecualian kewajiban hukum (Pasal 44 UU PDP & Pasal 75 PP No. 33 Tahun 2026).',
      '4. Prosesor Cloud & Peta Jalan Migrasi Server Indonesia: Pemrosesan infrastruktur mengikat penyedia cloud AWS dan mitra PJP melalui Data Processing Agreement (DPA). Selama masa transisi infrastruktur menuju wilayah server Jakarta (ap-southeast-3), mekanisme pengamanan kontraktual (SCC) diterapkan sesuai Pasal 162-164 PP No. 33 Tahun 2026.',
    ],
  },
  escrow: {
    title: 'Aturan Direct Settlement, Escrow PJP & Perpajakan Indonesia',
    updated: 'Diperbarui Desember 2026 · Mengacu PBI 10/2025, PADG 32/2025, PSAK 115, PMK 168/2023, PMK 131/2024 & PMK 37/2025',
    paragraphs: [
      '1. Kepatuhan Sistem Pembayaran BI (Direct Settlement PJP): TiMu tidak menatausahakan saldo uang elektronik mengendap maupun melakukan transfer manual dari rekening pribadi/operasional operator untuk dana proyek. Penampungan dana Escrow proyek dan penyaluran langsung (Direct Settlement 90% ke rekening Talenta dan 10% biaya layanan ke PT TiMu pada saat rilis) difasilitasi melalui Penyedia Jasa Pembayaran (PJP) berizin Bank Indonesia sesuai Pasal 34 PBI No. 10 Tahun 2025 (atau adapter Sandbox saat mode simulasi uji).',
      '2. Mediasi Sengketa Elektronik (ODR — Pasal 72 ayat 2 PP No. 80 Tahun 2019): Apabila terjadi sengketa dua arah atas deliverables, status kontrak dibekukan untuk peninjauan bukti objektif oleh Mediator TiMu (rilis ke Talenta, pengembalian ke UMKM, atau split settlement). Keputusan ODR platform tidak menutup hak para pihak untuk menempuh BPSK, arbitrase, atau pengadilan negeri jika mediasi tidak tercapai.',
      '3. Akuntansi Agen (PSAK 115) & Pemisahan Dokumen Pajak: Dalam transaksi proyek, TiMu bertindak sebagai Agen dan hanya mengakui biaya layanan 10% serta pemakaian kuota Token sebagai pendapatan platform. Sistem menerbitkan dokumen terpisah: (a) Invoice Jasa Proyek atas nama Talenta kepada UMKM, dan (b) Kuitansi Biaya Platform 10% atas nama PT TiMu (dengan DPP Nilai Lain 11/12 & PPN efektif 11% sesuai PMK No. 131 Tahun 2024 bila berstatus PKP).',
      '4. Kewajiban PPh (PMK 168/2023 & PMK 37/2025): Pada tahap pra-penunjukan DJP, apabila UMKM merupakan badan usaha pemotong pajak (PT/CV), UMKM memotong PPh Pasal 21 Bukan Pegawai (PMK 168/2023) atau PPh Pasal 23 sebesar 2% melalui e-Bupot Coretax. Setelah TiMu memenuhi kriteria dan ditunjuk DJP berdasarkan PMK No. 37 Tahun 2025 & PER-15/PJ/2025, TiMu memungut PPh Pasal 22 sebesar 0,5% atas penghasilan Talenta (dikecualikan bagi Talenta Orang Pribadi beromzet <= Rp500 juta/tahun yang mengunggah Surat Pernyataan atau pemilik SKB).',
    ],
  },
};

export const LegalPage: React.FC<LegalPageProps> = ({ section }) => {
  const docContent = CONTENT[section];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-surface safe-top">
        <div className="mx-auto flex h-16 max-w-[820px] items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Kembali ke TiMu
          </Link>
          <nav aria-label="Dokumen Legal" className="flex items-center gap-4 text-xs font-semibold text-muted">
            <Link
              to="/legal/escrow-policy"
              className={section === 'escrow' ? 'text-brand underline' : 'hover:text-ink'}
            >
              Aturan Escrow &amp; Pajak
            </Link>
            <Link
              to="/legal/privacy"
              className={section === 'privacy' ? 'text-brand underline' : 'hover:text-ink'}
            >
              Privasi UU PDP
            </Link>
            <Link
              to="/legal/terms"
              className={section === 'terms' ? 'text-brand underline' : 'hover:text-ink'}
            >
              Syarat &amp; Ketentuan
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[820px] px-4 py-10 sm:px-6">
        <article className="rounded-[var(--radius-lg)] border border-line bg-surface p-6 sm:p-8 space-y-5 shadow-card">
          <div>
            <p className="tabular-nums text-xs font-semibold text-muted">{docContent.updated}</p>
            <h1 className="mt-1 type-h1 text-ink">{docContent.title}</h1>
          </div>
          <div className="space-y-4 text-sm sm:text-base text-muted leading-relaxed">
            {docContent.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </article>
      </main>
    </div>
  );
};
