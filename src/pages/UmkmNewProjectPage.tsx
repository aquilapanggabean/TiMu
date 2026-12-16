import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Coins, ShieldCheck } from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  CAREER_FIELD_OPTIONS,
  formatMoney,
  getOpportunityPostTokenCost,
  parseMajorToMinor,
  POST_PROJECT_TOKEN_COST,
  POST_TEAM_OR_HIRE_TOKEN_COST,
} from '../lib/domain';
import type { OpportunityType, WorkMode } from '../types/timu';
import { EscrowBreakdownBox } from '../components/EscrowBreakdownBox';

const BRIEF_TEMPLATES = [
  {
    id: 'menu_fb',
    label: 'Desain Menu & Foto Produk F&B',
    title: 'Desain Menu Cetak & QR Table Tent Kedai Kopi',
    field: 'Art, Desain & Kreatif',
    description:
      'Membuat ulang tata letak daftar menu minuman dan makanan agar mudah dibaca pelanggan di meja maupun lewat QR code.',
    deliverable: 'File PDF siap cetak + 2 varian gambar JPEG resolusi tinggi untuk QR menu.',
    budgetMajor: '350000',
    workMode: 'hybrid' as WorkMode,
  },
  {
    id: 'sosmed',
    label: 'Konten IG & TikTok 1 Bulan',
    title: 'Produksi 12 Konten Feed IG & Video Reels Promosi UMKM',
    field: 'Marketing & Media Sosial',
    description:
      'Merancang kalender konten, caption promosi harian, dan editing video singkat produk UMKM lokal.',
    deliverable: '8 desain feed Canva + 4 video Reels siap unggah + jadwal posting.',
    budgetMajor: '600000',
    workMode: 'remote' as WorkMode,
  },
  {
    id: 'landing',
    label: 'Landing Page & Katalog WhatsApp',
    title: 'Pembuatan Halaman Katalog Produk Terhubung WhatsApp',
    field: 'IT, Web & Digital',
    description:
      'Membangun halaman profil usaha yang cepat diakses di HP pelanggan dengan tombol pemesanan langsung ke WhatsApp.',
    deliverable: 'Tautan website aktif + panduan edit foto & harga produk.',
    budgetMajor: '900000',
    workMode: 'remote' as WorkMode,
  },
  {
    id: 'event',
    label: 'Kru Event / Barista Akhir Pekan',
    title: 'Kru Pop-Up Booth & Barista Bazar Akhir Pekan (2 Hari)',
    field: 'Hospitality, F&B & Event',
    description:
      'Membantu penyajian minuman, pencatatan transaksi kasir POS, dan penataan booth saat bazar akhir pekan.',
    deliverable: 'Kehadiran shift penuh 2 hari + rekap stok akhir hari.',
    budgetMajor: '450000',
    workMode: 'onsite' as WorkMode,
  },
] as const;

export const UmkmNewProjectPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    locale,
    currency,
    easyMode,
    employerProfile,
    publishOpportunity,
    confirmOpportunityEscrow,
  } = useWorkspace();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [title, setTitle] = useState('');
  const [careerField, setCareerField] = useState<string>(CAREER_FIELD_OPTIONS[1]);
  const [description, setDescription] = useState('');
  const [deliverableScope, setDeliverableScope] = useState('');
  const [workMode, setWorkMode] = useState<WorkMode>('hybrid');
  const [city, setCity] = useState(employerProfile?.city || 'Bandung');
  const [deadline, setDeadline] = useState('2026-12-28');

  const [projectTier, setProjectTier] = useState<'solo' | 'team'>('solo');
  const [quotaTotal, setQuotaTotal] = useState<number>(1);
  const [budgetMajor, setBudgetMajor] = useState('350000');
  const [paymentChannel, setPaymentChannel] = useState<'QRIS' | 'VA_BCA'>('QRIS');
  const [confirmChecked, setConfirmChecked] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [insufficientTokens, setInsufficientTokens] = useState(false);

  const opportunityType: OpportunityType = 'escrow_gig';
  const effectiveQuota = projectTier === 'solo' ? 1 : Math.max(2, quotaTotal);
  const tokenCost = getOpportunityPostTokenCost({
    opportunityType,
    quotaTotal: effectiveQuota,
  });
  const grossMinor = useMemo(
    () => parseMajorToMinor(budgetMajor, currency),
    [budgetMajor, currency]
  );
  const tokenBalance = employerProfile?.tokenBalance ?? 0;

  const applyTemplate = (tplId: string) => {
    const found = BRIEF_TEMPLATES.find((t) => t.id === tplId);
    if (!found) return;
    setTitle(found.title);
    setCareerField(found.field);
    setDescription(found.description);
    setDeliverableScope(found.deliverable);
    setWorkMode(found.workMode);
    setBudgetMajor(found.budgetMajor);
    setErrorMsg(null);
  };

  const handleNextStep1 = () => {
    if (title.trim().length < 4 || description.trim().length < 8 || deliverableScope.trim().length < 5) {
      setErrorMsg('Lengkapi judul, deskripsi pekerjaan, dan hasil kerja yang diharapkan.');
      return;
    }
    setErrorMsg(null);
    setStep(2);
  };

  const handleNextStep2 = () => {
    if (grossMinor <= 0) {
      setErrorMsg('Masukkan anggaran proyek yang valid.');
      return;
    }
    setErrorMsg(null);
    setStep(3);
  };

  const handlePublishAndPay = async () => {
    if (!confirmChecked) {
      setErrorMsg('Centang konfirmasi pembayaran Rekening Bersama sebelum melanjutkan.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setInsufficientTokens(false);

    const created = await publishOpportunity({
      opportunityType,
      title: title.trim(),
      description: description.trim(),
      deliverableScope: deliverableScope.trim(),
      careerField,
      workMode,
      city: city.trim() || 'Bandung',
      timezone: employerProfile?.timezone || 'UTC+7',
      budgetMinor: grossMinor,
      currency,
      deadline,
      quotaTotal: effectiveQuota,
    });

    if (!created.ok || !created.opportunity) {
      setSubmitting(false);
      setErrorMsg(created.error || 'Gagal menyimpan draf proyek.');
      return;
    }

    const confirmed = await confirmOpportunityEscrow(created.opportunity.id);
    setSubmitting(false);

    if (!confirmed.ok) {
      if (confirmed.insufficientTokens) {
        setInsufficientTokens(true);
      }
      setErrorMsg(confirmed.error || 'Gagal mengunci dana Escrow pra-tayang.');
      return;
    }

    navigate('/employer/projects');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/umkm/dashboard"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Kembali ke Dasbor
        </Link>
        <span className="font-mono-num rounded-lg bg-gold-soft px-3 py-1.5 text-xs font-bold text-gold-soft-fg">
          Saldo Token: {tokenBalance}
        </span>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-5 sm:p-8 shadow-card space-y-6">
        <div>
          <h1 className="type-h1 text-ink">
            {easyMode ? 'Buat Pekerjaan Baru (3 Langkah)' : 'Wizard Proyek Escrow (3 Langkah)'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Dana dikunci pra-tayang melalui PJP berizin Bank Indonesia agar talenta siap bekerja
            dengan tenang.
          </p>
        </div>

        {/* 3-Step Indicator */}
        <ol className="grid grid-cols-3 gap-2 text-xs font-bold">
          {[
            { num: 1, title: '1. Brief & Template' },
            { num: 2, title: '2. Token & Anggaran' },
            { num: 3, title: '3. Invoice Escrow' },
          ].map((s) => (
            <li
              key={s.num}
              className={`rounded-xl border px-3 py-2.5 text-center ${
                step === s.num
                  ? 'border-brand bg-primary-soft text-brand'
                  : step > s.num
                  ? 'border-[#86EFAC] bg-emerald-soft text-emerald-accent'
                  : 'border-line bg-canvas text-muted'
              }`}
            >
              {s.title}
            </li>
          ))}
        </ol>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-status-error-text/30 bg-status-error-bg p-4 text-sm font-semibold text-status-error-text space-y-2"
          >
            <p>{errorMsg}</p>
            {insufficientTokens && (
              <Link
                to="/umkm/billing"
                className="inline-flex min-h-[40px] items-center rounded-xl bg-brand px-4 text-xs font-bold text-brand-fg"
              >
                Isi Saldo Token Sekarang
              </Link>
            )}
          </div>
        )}

        {/* Step 1: Brief & 1-Click Templates */}
        {step === 1 && (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-bold text-ink">Template Brief 1-Klik (Opsional)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {BRIEF_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl.id)}
                    className="min-h-[46px] rounded-xl border border-line bg-canvas px-3.5 py-2 text-left text-xs font-bold text-ink hover:border-brand hover:bg-primary-soft transition-colors"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="proj-title" className="block text-sm font-semibold text-ink mb-1">
                  Judul Pekerjaan
                </label>
                <input
                  id="proj-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Desain Menu Kedai Kopi"
                  className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="proj-field" className="block text-sm font-semibold text-ink mb-1">
                    Bidang Keahlian
                  </label>
                  <select
                    id="proj-field"
                    value={careerField}
                    onChange={(e) => setCareerField(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3 text-sm text-ink"
                  >
                    {CAREER_FIELD_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="proj-mode" className="block text-sm font-semibold text-ink mb-1">
                    Cara Kerja
                  </label>
                  <select
                    id="proj-mode"
                    value={workMode}
                    onChange={(e) => setWorkMode(e.target.value as WorkMode)}
                    className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3 text-sm text-ink"
                  >
                    <option value="remote">Remote (Jarak Jauh)</option>
                    <option value="onsite">Di Lokasi Usaha (On-site)</option>
                    <option value="hybrid">Campuran (Hybrid)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="proj-desc" className="block text-sm font-semibold text-ink mb-1">
                  Deskripsi Singkat Kebutuhan
                </label>
                <textarea
                  id="proj-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan kebutuhan usaha Anda dengan bahasa sederhana"
                  className="w-full rounded-xl border border-line-strong bg-canvas p-3.5 text-sm text-ink"
                />
              </div>

              <div>
                <label htmlFor="proj-scope" className="block text-sm font-semibold text-ink mb-1">
                  Hasil Kerja yang Harus Dikirim (Deliverable)
                </label>
                <input
                  id="proj-scope"
                  type="text"
                  value={deliverableScope}
                  onChange={(e) => setDeliverableScope(e.target.value)}
                  placeholder="Contoh: File PDF siap cetak & versi digital"
                  className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="proj-city" className="block text-sm font-semibold text-ink mb-1">
                    Kota Lokasi UMKM
                  </label>
                  <input
                    id="proj-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="proj-deadline"
                    className="block text-sm font-semibold text-ink mb-1"
                  >
                    Batas Waktu Selesai
                  </label>
                  <input
                    id="proj-deadline"
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 font-mono-num text-sm text-ink"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleNextStep1}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-brand px-6 text-sm font-bold text-brand-fg hover:bg-brand-hover"
              >
                Lanjut ke Anggaran &amp; Token
              </button>
            </div>
          </div>
        )}

        {/* Step 2: 5 Token vs 10 Token + Escrow Breakdown */}
        {step === 2 && (
          <div className="space-y-5">
            <div
              role="radiogroup"
              aria-label="Pilih skema proyek dan biaya Token"
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <button
                type="button"
                role="radio"
                aria-checked={projectTier === 'solo'}
                onClick={() => setProjectTier('solo')}
                className={`rounded-2xl border p-4 text-left transition-colors ${
                  projectTier === 'solo'
                    ? 'border-brand bg-primary-soft'
                    : 'border-line bg-canvas hover:bg-subtle'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-base font-extrabold text-ink">
                    Proyek Individu
                  </span>
                  <span className="font-mono-num rounded-lg bg-gold-soft px-2.5 py-0.5 text-xs font-bold text-gold-soft-fg">
                    {POST_PROJECT_TOKEN_COST} Token
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Untuk 1 talenta terpilih. Token kembali 100% jika tanpa pelamar dalam 7 hari kerja.
                </p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={projectTier === 'team'}
                onClick={() => {
                  setProjectTier('team');
                  if (quotaTotal < 2) setQuotaTotal(2);
                }}
                className={`rounded-2xl border p-4 text-left transition-colors ${
                  projectTier === 'team'
                    ? 'border-brand bg-primary-soft'
                    : 'border-line bg-canvas hover:bg-subtle'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-base font-extrabold text-ink">
                    Proyek Tim
                  </span>
                  <span className="font-mono-num rounded-lg bg-gold-soft px-2.5 py-0.5 text-xs font-bold text-gold-soft-fg">
                    {POST_TEAM_OR_HIRE_TOKEN_COST} Token
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Untuk merekrut 2 atau lebih talenta sekaligus dalam satu proyek.
                </p>
              </button>
            </div>

            {projectTier === 'team' && (
              <div>
                <label htmlFor="proj-quota" className="block text-sm font-semibold text-ink mb-1">
                  Jumlah Kebutuhan Talenta
                </label>
                <input
                  id="proj-quota"
                  type="number"
                  min={2}
                  max={20}
                  value={quotaTotal}
                  onChange={(e) => setQuotaTotal(Math.max(2, Number(e.target.value) || 2))}
                  className="w-32 min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 font-mono-num text-sm text-ink"
                />
              </div>
            )}

            <div>
              <label htmlFor="proj-budget" className="block text-sm font-semibold text-ink mb-1">
                Nilai Upah / Anggaran Proyek ({currency})
              </label>
              <input
                id="proj-budget"
                type="number"
                min={50000}
                step={25000}
                value={budgetMajor}
                onChange={(e) => setBudgetMajor(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 font-mono-num text-base font-bold text-ink"
              />
            </div>

            <EscrowBreakdownBox
              grossAmountMinor={grossMinor}
              currency={currency}
              providerLabel="Rekening Bersama PJP Berizin Bank Indonesia"
            />

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[46px] rounded-xl border border-line-strong bg-surface px-5 text-sm font-bold text-ink hover:bg-subtle"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={handleNextStep2}
                className="min-h-[48px] rounded-xl bg-brand px-6 text-sm font-bold text-brand-fg hover:bg-brand-hover"
              >
                Lanjut ke Invoice Escrow
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Invoice Escrow Pra-Tayang */}
        {step === 3 && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-line bg-canvas p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-brand">
                  Invoice Escrow Pra-Tayang
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-accent">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  100% Dilindungi
                </span>
              </div>

              <h2 className="font-display text-lg font-extrabold text-ink">{title}</h2>

              <div className="space-y-2 border-t border-line-subtle pt-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted">Biaya Token Tayang</span>
                  <span className="font-mono-num font-bold text-ink">{tokenCost} Token</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Dana Escrow Dikunci (100%)</span>
                  <span className="font-mono-num font-bold text-ink">
                    {formatMoney(grossMinor, currency, locale)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Metode Setor Dana Rekening Bersama</p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'QRIS' as const, label: 'QRIS Instan (PJP BI)' },
                  { id: 'VA_BCA' as const, label: 'Virtual Account Bank' },
                ].map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setPaymentChannel(ch.id)}
                    className={`min-h-[48px] rounded-xl border px-3 text-xs sm:text-sm font-bold transition-colors ${
                      paymentChannel === ch.id
                        ? 'border-brand bg-primary-soft text-brand'
                        : 'border-line bg-canvas text-ink'
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-line bg-canvas p-3.5 text-xs sm:text-sm text-ink">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-[#4338CA]"
              />
              <span>
                Saya menyetujui pemotongan <strong className="font-mono-num">{tokenCost} Token</strong>{' '}
                dan penguncian dana Escrow{' '}
                <strong className="font-mono-num">
                  {formatMoney(grossMinor, currency, locale)}
                </strong>{' '}
                melalui {paymentChannel}. Dana kembali 100% jika proyek batal sebelum dikerjakan.
              </span>
            </label>

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep(2)}
                className="min-h-[46px] rounded-xl border border-line-strong bg-surface px-5 text-sm font-bold text-ink hover:bg-subtle"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handlePublishAndPay()}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-brand px-6 text-sm font-bold text-brand-fg hover:bg-brand-hover"
              >
                <Coins className="h-4 w-4" aria-hidden="true" />
                {submitting ? 'Memproses...' : 'Kunci Dana & Tayangkan Proyek'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
