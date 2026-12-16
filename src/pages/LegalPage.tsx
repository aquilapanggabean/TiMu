import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from '@phosphor-icons/react';

interface LegalPageProps {
  section: 'terms' | 'privacy' | 'escrow';
}

const CONTENT = {
  terms: {
    title: 'Syarat & Ketentuan TiMu',
    updated: 'Berlaku Desember 2026',
    paragraphs: [
      'TiMu (Titik Temu) mengoperasikan platform dual-mode yang menghubungkan UMKM dan talenta muda untuk proyek ber-Escrow serta lowongan paruh waktu maupun penuh waktu.',
      'Satu akun terautentikasi dapat mengaktifkan Mode Talenta dan Mode UMKM secara terpisah dengan profil, saldo, dan izin akses masing-masing.',
      'Akun UMKM menggunakan 1 Token untuk membuka kontak talenta terverifikasi, 5 Token untuk menayangkan proyek individu, atau 10 Token untuk proyek tim/rekrutmen. Token dikembalikan otomatis 100% jika kandidat tidak merespons dalam 2x24 jam atau proyek tanpa pelamar dalam 7 hari kerja.',
      'Setiap hasil kerja dalam kontrak Escrow memiliki batas review 3x24 jam dengan maksimal 2 kali permintaan revisi. Sengketa dua arah membekukan dana sementara hingga mediasi selesai.',
    ],
  },
  privacy: {
    title: 'Kebijakan Privasi & Seleksi Tanpa Bias',
    updated: 'Berlaku Desember 2026',
    paragraphs: [
      'TiMu menerapkan Blind Discovery di sisi server. Nama lengkap, foto wajah, email, dan nomor telepon pribadi talenta disembunyikan sampai UMKM membuka kandidat tersebut menggunakan 1 Token.',
      'Nomor WhatsApp maupun telepon pribadi tidak pernah dibagikan secara otomatis saat buka kontak. Kedua pihak harus memberikan persetujuan timbal balik (Mutual Opt-In) di ruang chat proyek.',
      'Sertifikat penyelesaian publik (/verify/:code) hanya menampilkan nama penerima, judul proyek, nama UMKM penerbit, lencana keahlian tervalidasi, tanggal terbit, dan kode verifikasi.',
    ],
  },
  escrow: {
    title: 'Aturan Rekening Bersama Escrow & Biaya',
    updated: 'Berlaku Desember 2026',
    paragraphs: [
      'TiMu tidak pernah menyimpan dana proyek di rekening pribadi operator. Seluruh dana Escrow dikunci melalui Penyedia Jasa Pembayaran (PJP) berizin Bank Indonesia (QRIS dan Virtual Account) atau Sandbox Simulator pada mode uji.',
      'UMKM menyetor 100% anggaran proyek pra-tayang. Saat hasil kerja disetujui (atau otomatis setelah batas pemeriksaan 3x24 jam), 90% dana cair ke dompet talenta dan 10% tercatat sebagai biaya platform serta perlindungan asuransi sengketa.',
      'Jika UMKM membatalkan proyek terbuka sebelum talenta memulai kontrak, dana Escrow dikembalikan 100% dalam maksimal 1x24 jam kerja.',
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
              Aturan Escrow
            </Link>
            <Link
              to="/legal/privacy"
              className={section === 'privacy' ? 'text-brand underline' : 'hover:text-ink'}
            >
              Privasi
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
        <article className="rounded-2xl border border-line bg-surface p-6 sm:p-8 space-y-5 shadow-card">
          <div>
            <p className="font-mono-num text-xs font-semibold text-muted">{docContent.updated}</p>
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
