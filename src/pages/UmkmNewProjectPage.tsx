import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Coins, ShieldCheck } from '@phosphor-icons/react';
import { toast } from 'sonner';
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
import { EscrowDummyModal, type DummyPaymentChannel } from '../components/EscrowDummyModal';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { Input, Textarea } from '../components/ui/input';
import { Progress } from '../components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';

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
    easyMode,
    employerProfile,
    publishOpportunity,
    confirmOpportunityEscrow,
  } = useWorkspace();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [opportunityType, setOpportunityType] = useState<OpportunityType>('escrow_gig');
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
  const [paymentChannel, setPaymentChannel] = useState<DummyPaymentChannel>('QRIS');
  const [confirmChecked, setConfirmChecked] = useState(false);

  const [dummyEscrowOpen, setDummyEscrowOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [insufficientTokens, setInsufficientTokens] = useState(false);

  const effectiveQuota = projectTier === 'solo' ? 1 : Math.max(2, quotaTotal);
  const tokenCost = getOpportunityPostTokenCost({
    opportunityType,
    quotaTotal: effectiveQuota,
  });
  const grossMinor = useMemo(() => parseMajorToMinor(budgetMajor, 'IDR'), [budgetMajor]);
  const tokenBalance = employerProfile?.tokenBalance ?? 0;

  const applyTemplate = (tplId: string) => {
    const found = BRIEF_TEMPLATES.find((t) => t.id === tplId);
    if (!found) return;
    setOpportunityType('escrow_gig');
    setTitle(found.title);
    setCareerField(found.field);
    setDescription(found.description);
    setDeliverableScope(found.deliverable);
    setWorkMode(found.workMode);
    setBudgetMajor(found.budgetMajor);
    setErrorMsg(null);
  };

  const handleNextStep1 = () => {
    if (
      title.trim().length < 4 ||
      description.trim().length < 8 ||
      deliverableScope.trim().length < 5
    ) {
      setErrorMsg('Lengkapi judul, deskripsi pekerjaan, dan hasil kerja yang diharapkan.');
      return;
    }
    setErrorMsg(null);
    setStep(2);
  };

  const handleNextStep2 = () => {
    if (grossMinor <= 0) {
      setErrorMsg('Masukkan anggaran proyek yang valid (minimal Rp10.000).');
      return;
    }
    setErrorMsg(null);
    setStep(3);
  };

  const handleOpenDummyCheckout = () => {
    if (!confirmChecked) {
      setErrorMsg('Centang konfirmasi pembayaran Rekening Bersama sebelum melanjutkan.');
      return;
    }
    setErrorMsg(null);
    setInsufficientTokens(false);
    setDummyEscrowOpen(true);
  };

  const handleConfirmDummyPayment = async (): Promise<{ ok: boolean; error?: string }> => {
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
      currency: 'IDR',
      deadline,
      quotaTotal: effectiveQuota,
    });

    if (!created.ok || !created.opportunity) {
      const msg = created.error || 'Gagal menyimpan draf proyek.';
      setErrorMsg(msg);
      return { ok: false, error: msg };
    }

    const confirmed = await confirmOpportunityEscrow(created.opportunity.id);
    if (!confirmed.ok) {
      if (confirmed.insufficientTokens) {
        setInsufficientTokens(true);
      }
      const msg = confirmed.error || 'Gagal mengunci dana Escrow pra-tayang.';
      setErrorMsg(msg);
      return { ok: false, error: msg };
    }

    toast.success('Proyek resmi ditayangkan dengan Escrow terkunci.');
    navigate('/employer/projects');
    return { ok: true };
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/umkm/dashboard"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" weight="bold" aria-hidden="true" />
          Kembali ke Dasbor
        </Link>
        <Badge variant="gold" className="font-mono-num">
          Saldo Token: {tokenBalance}
        </Badge>
      </div>

      <Card className="shadow-card">
        <CardHeader className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="brand">Rekening Bersama PJP Berizin Bank Indonesia</Badge>
            <span className="font-mono-num text-xs font-semibold text-muted">
              Langkah {step} / 3
            </span>
          </div>
          <div>
            <CardTitle className="type-h1">
              {easyMode ? 'Buat Pekerjaan Baru (3 Langkah)' : 'Wizard Proyek Escrow (3 Langkah)'}
            </CardTitle>
            <CardDescription className="mt-1">
              Dana dikunci pra-tayang di dalam aplikasi agar talenta siap bekerja dengan tenang.
            </CardDescription>
          </div>
          <Progress value={(step / 3) * 100} className="h-2 bg-subtle [&>*]:bg-brand" />
          <ol className="grid grid-cols-3 gap-2 text-xs font-bold">
            {[
              { num: 1, title: '1. Brief & Tipe' },
              { num: 2, title: '2. Token & Anggaran' },
              { num: 3, title: '3. Invoice Escrow' },
            ].map((s) => (
              <li
                key={s.num}
                className={`rounded-xl border px-3 py-2.5 text-center transition-colors ${
                  step === s.num
                    ? 'border-brand bg-brand-soft text-brand'
                    : step > s.num
                    ? 'border-emerald-accent/40 bg-emerald-soft text-emerald-ink'
                    : 'border-line bg-canvas text-muted'
                }`}
              >
                {s.title}
              </li>
            ))}
          </ol>
        </CardHeader>

        <CardContent className="space-y-6">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-status-error-text/30 bg-status-error-bg p-4 text-sm font-semibold text-status-error-text space-y-2"
            >
              <p>{errorMsg}</p>
              {insufficientTokens && (
                <Button asChild variant="brand" size="sm">
                  <Link to="/umkm/billing">Isi Saldo Token Sekarang</Link>
                </Button>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-bold text-ink">Tipe Pekerjaan</p>
                <ToggleGroup
                  type="single"
                  value={opportunityType}
                  onValueChange={(v) => {
                    if (v) setOpportunityType(v as OpportunityType);
                  }}
                  variant="outline"
                  spacing={2}
                  className="flex flex-wrap"
                >
                  <ToggleGroupItem value="escrow_gig" className="min-h-[40px] px-4 text-xs font-bold">
                    Proyek Escrow
                  </ToggleGroupItem>
                  <ToggleGroupItem value="part_time" className="min-h-[40px] px-4 text-xs font-bold">
                    Part-Time
                  </ToggleGroupItem>
                  <ToggleGroupItem value="full_time" className="min-h-[40px] px-4 text-xs font-bold">
                    Full-Time
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-ink">Template Brief 1-Klik (Opsional)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {BRIEF_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl.id)}
                      className="min-h-[46px] rounded-xl border border-line bg-canvas px-3.5 py-2 text-left text-xs font-bold text-ink hover:border-brand hover:bg-brand-soft transition-colors"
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
                  <Input
                    id="proj-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Desain Menu Kedai Kopi"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="proj-field" className="block text-sm font-semibold text-ink mb-1">
                      Bidang Keahlian
                    </label>
                    <Select value={careerField} onValueChange={setCareerField}>
                      <SelectTrigger id="proj-field" className="w-full min-h-[44px] bg-canvas">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CAREER_FIELD_OPTIONS.map((f) => (
                          <SelectItem key={f} value={f}>
                            {f}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label htmlFor="proj-mode" className="block text-sm font-semibold text-ink mb-1">
                      Cara Kerja
                    </label>
                    <Select value={workMode} onValueChange={(v) => setWorkMode(v as WorkMode)}>
                      <SelectTrigger id="proj-mode" className="w-full min-h-[44px] bg-canvas">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="remote">Remote (Jarak Jauh)</SelectItem>
                        <SelectItem value="onsite">Di Lokasi Usaha (On-site)</SelectItem>
                        <SelectItem value="hybrid">Campuran (Hybrid)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <label htmlFor="proj-desc" className="block text-sm font-semibold text-ink mb-1">
                    Deskripsi Singkat Kebutuhan
                  </label>
                  <Textarea
                    id="proj-desc"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Jelaskan kebutuhan usaha Anda dengan bahasa sederhana"
                  />
                </div>

                <div>
                  <label htmlFor="proj-scope" className="block text-sm font-semibold text-ink mb-1">
                    Hasil Kerja yang Harus Dikirim (Deliverable)
                  </label>
                  <Input
                    id="proj-scope"
                    type="text"
                    value={deliverableScope}
                    onChange={(e) => setDeliverableScope(e.target.value)}
                    placeholder="Contoh: File PDF siap cetak & versi digital"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="proj-city" className="block text-sm font-semibold text-ink mb-1">
                      Kota Lokasi UMKM
                    </label>
                    <Input
                      id="proj-city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="proj-deadline" className="block text-sm font-semibold text-ink mb-1">
                      Batas Waktu Selesai
                    </label>
                    <Input
                      id="proj-deadline"
                      type="date"
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      className="font-mono-num"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="button" variant="brand" size="lg" onClick={handleNextStep1}>
                  Lanjut ke Anggaran &amp; Token
                </Button>
              </div>
            </div>
          )}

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
                      ? 'border-brand bg-brand-soft'
                      : 'border-line bg-canvas hover:bg-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base font-extrabold text-ink">
                      Proyek Individu
                    </span>
                    <Badge variant="gold" className="font-mono-num">
                      {opportunityType === 'escrow_gig'
                        ? `${POST_PROJECT_TOKEN_COST} Token`
                        : `${POST_TEAM_OR_HIRE_TOKEN_COST} Token`}
                    </Badge>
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
                      ? 'border-brand bg-brand-soft'
                      : 'border-line bg-canvas hover:bg-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base font-extrabold text-ink">
                      Proyek Tim
                    </span>
                    <Badge variant="gold" className="font-mono-num">
                      {POST_TEAM_OR_HIRE_TOKEN_COST} Token
                    </Badge>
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
                  <Input
                    id="proj-quota"
                    type="number"
                    min={2}
                    max={20}
                    value={quotaTotal}
                    onChange={(e) => setQuotaTotal(Math.max(2, Number(e.target.value) || 2))}
                    className="w-32 font-mono-num"
                  />
                </div>
              )}

              <div>
                <label htmlFor="proj-budget" className="block text-sm font-semibold text-ink mb-1">
                  Nilai Upah / Anggaran Proyek (IDR)
                </label>
                <Input
                  id="proj-budget"
                  type="number"
                  min={50000}
                  step={25000}
                  value={budgetMajor}
                  onChange={(e) => setBudgetMajor(e.target.value)}
                  className="font-mono-num text-base font-bold"
                />
              </div>

              <EscrowBreakdownBox
                grossAmountMinor={grossMinor}
                currency="IDR"
                providerLabel="Rekening Bersama PJP Berizin Bank Indonesia"
              />

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  Kembali
                </Button>
                <Button type="button" variant="brand" size="lg" onClick={handleNextStep2}>
                  Lanjut ke Invoice Escrow
                </Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-[var(--bg-navy)] p-5 text-white space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#34D399]">
                    Invoice Escrow Pra-Tayang
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#34D399]">
                    <ShieldCheck className="h-4 w-4" weight="fill" aria-hidden="true" />
                    100% Dilindungi
                  </span>
                </div>

                <h2 className="font-display text-lg font-extrabold text-white">{title}</h2>

                <div className="space-y-2 border-t border-white/15 pt-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-white/75">Biaya Token Tayang</span>
                    <span className="font-mono-num font-bold text-white">{tokenCost} Token</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/75">Dana Escrow Dikunci (100%)</span>
                    <span className="font-mono-num font-bold text-white">
                      {formatMoney(grossMinor, 'IDR', 'id')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-ink">Metode Setor Dana Rekening Bersama</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'QRIS', label: 'QRIS Instan' },
                      { id: 'VA_BCA', label: 'VA BCA' },
                      { id: 'EWALLET', label: 'E-Wallet' },
                    ] as const
                  ).map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setPaymentChannel(ch.id)}
                      className={`min-h-[46px] rounded-xl border px-3 text-xs sm:text-sm font-bold transition-colors ${
                        paymentChannel === ch.id
                          ? 'border-brand bg-brand-soft text-brand'
                          : 'border-line bg-canvas text-ink hover:bg-subtle'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-line bg-canvas p-3.5 text-xs sm:text-sm text-ink cursor-pointer">
                <Checkbox
                  checked={confirmChecked}
                  onCheckedChange={(checked) => setConfirmChecked(checked === true)}
                  className="mt-0.5"
                />
                <span>
                  Saya menyetujui pemotongan <strong className="font-mono-num">{tokenCost} Token</strong>{' '}
                  dan penguncian dana Escrow{' '}
                  <strong className="font-mono-num">{formatMoney(grossMinor, 'IDR', 'id')}</strong>{' '}
                  melalui sistem Escrow TiMu. Dana kembali 100% jika proyek batal sebelum dikerjakan.
                </span>
              </label>

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  Kembali
                </Button>
                <Button
                  type="button"
                  variant="brand"
                  size="lg"
                  data-testid="submit-create-project-btn"
                  onClick={handleOpenDummyCheckout}
                >
                  <Coins className="h-4 w-4" weight="bold" aria-hidden="true" />
                  Kunci Dana &amp; Tayangkan Proyek
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <EscrowDummyModal
        open={dummyEscrowOpen}
        onClose={() => setDummyEscrowOpen(false)}
        title={`Setoran Escrow · ${title || 'Proyek Baru'}`}
        subtitle={`Potong ${tokenCost} Token & kunci 100% dana di Rekening Bersama TiMu`}
        amountMinor={grossMinor}
        defaultChannel={paymentChannel}
        onConfirm={handleConfirmDummyPayment}
      />
    </div>
  );
};
