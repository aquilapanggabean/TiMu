import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CircleNotch, Coins, Crown, Plus, ShieldCheck } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  calculateEscrowBreakdown,
  CAREER_FIELD_OPTIONS,
  formatMoney,
  getOpportunityPostTokenCost,
  parseMajorToMinor,
  POST_PROJECT_TOKEN_COST,
  POST_TEAM_OR_HIRE_TOKEN_COST,
} from '../lib/domain';
import { preloadMidtransSnapScript } from '../lib/midtransSnap';
import type { OpportunityType, WorkMode } from '../types/timu';
import { EscrowBreakdownBox } from '../components/EscrowBreakdownBox';
import { EscrowDummyModal, type DummyPaymentChannel } from '../components/EscrowDummyModal';
import { QuickTokenTopUpModal } from '../components/QuickTokenTopUpModal';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { Input, Textarea } from '../components/ui/input';
import { Progress } from '../components/ui/progress';
import { Switch } from '../components/ui/switch';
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
    paymentProviders,
    isDemoWorkspace,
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
  const [isPriority, setIsPriority] = useState<boolean>(false);
  const [budgetMajor, setBudgetMajor] = useState('350000');
  const [paymentChannel, setPaymentChannel] = useState<DummyPaymentChannel>('QRIS');
  const [confirmChecked, setConfirmChecked] = useState(false);

  const [dummyEscrowOpen, setDummyEscrowOpen] = useState(false);
  const [quickTopUpOpen, setQuickTopUpOpen] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [checkoutStage, setCheckoutStage] = useState<string | null>(null);
  const [draftOpportunityId, setDraftOpportunityId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [insufficientTokens, setInsufficientTokens] = useState(false);

  const useMidtransSnap =
    Boolean(paymentProviders?.midtransClientKey && paymentProviders?.asyncSnap) && !isDemoWorkspace;

  // Warm up Midtrans Snap JS as soon as the wizard opens so checkout feels instant
  useEffect(() => {
    if (useMidtransSnap && paymentProviders?.midtransClientKey) {
      preloadMidtransSnapScript(paymentProviders.midtransClientKey, paymentProviders.isSandbox);
    }
  }, [useMidtransSnap, paymentProviders?.midtransClientKey, paymentProviders?.isSandbox]);

  const effectiveQuota =
    opportunityType !== 'escrow_gig' || projectTier === 'solo' ? 1 : Math.max(2, quotaTotal);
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

  const handleNextStep2 = async () => {
    if (grossMinor <= 0) {
      setErrorMsg('Masukkan anggaran / kompensasi yang valid (minimal Rp10.000).');
      return;
    }
    if (opportunityType !== 'escrow_gig') {
      if (!confirmChecked) {
        setErrorMsg('Centang persetujuan penayangan Papan Lowongan Pasif sebelum melanjutkan.');
        return;
      }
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
        currency: 'IDR',
        deadline,
        quotaTotal: effectiveQuota,
        isPriority,
      });
      if (!created.ok) {
        if ((created.error || '').toLowerCase().includes('token')) {
          setInsufficientTokens(true);
        }
        setErrorMsg(created.error || 'Gagal menayangkan lowongan pasif.');
        return;
      }
      toast.success('Lowongan pasif berhasil ditayangkan tanpa sistem Escrow (Permenaker 39/2016).');
      navigate('/employer/projects');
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
    if (useMidtransSnap) {
      void (async () => {
        setSubmittingPayment(true);
        try {
          await handleConfirmDummyPayment();
        } finally {
          setSubmittingPayment(false);
        }
      })();
      return;
    }
    setDummyEscrowOpen(true);
  };

  const handleConfirmDummyPayment = async (): Promise<{ ok: boolean; error?: string }> => {
    let targetOppId = draftOpportunityId;

    if (!targetOppId) {
      setCheckoutStage('1/2 Menyimpan draf proyek ke server TiMu...');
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
        isPriority,
      });

      if (!created.ok || !created.opportunity) {
        setCheckoutStage(null);
        const msg = created.error || 'Gagal menyimpan draf proyek.';
        setErrorMsg(msg);
        return { ok: false, error: msg };
      }
      targetOppId = created.opportunity.id;
      setDraftOpportunityId(targetOppId);
    }

    setCheckoutStage(
      useMidtransSnap
        ? '2/2 Menghubungi Midtrans Snap & membuka jendela pembayaran...'
        : '2/2 Mengunci dana Escrow pra-tayang...'
    );
    const confirmed = await confirmOpportunityEscrow(targetOppId);
    setCheckoutStage(null);

    if (!confirmed.ok) {
      if (confirmed.insufficientTokens) {
        setInsufficientTokens(true);
      }
      const msg = confirmed.error || 'Gagal mengunci dana Escrow pra-tayang.';
      setErrorMsg(msg);
      return { ok: false, error: msg };
    }

    setDraftOpportunityId(null);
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
        <div className="flex items-center gap-2">
          <Badge variant="gold" className="font-mono-num">
            Saldo: {tokenBalance} Token
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setQuickTopUpOpen(true)}
            className="border-gold/50 bg-gold-soft/60 text-gold-ink hover:bg-gold-soft"
          >
            <Plus className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            <span>Beli Token</span>
          </Button>
        </div>
      </div>

      <Card className="shadow-card">
        <CardHeader className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="brand">
              {opportunityType === 'escrow_gig'
                ? 'Rekening Bersama PJP Berizin Bank Indonesia'
                : 'Papan Lowongan Pasif (Permenaker 39/2016)'}
            </Badge>
            <span className="font-mono-num text-xs font-semibold text-muted">
              Langkah {step} / {opportunityType === 'escrow_gig' ? 3 : 2}
            </span>
          </div>
          <div>
            <CardTitle className="type-h1">
              {opportunityType !== 'escrow_gig'
                ? 'Buat Lowongan Kerja (2 Langkah)'
                : easyMode
                  ? 'Buat Pekerjaan Baru (3 Langkah)'
                  : 'Wizard Proyek Escrow (3 Langkah)'}
            </CardTitle>
            <CardDescription className="mt-1">
              {opportunityType === 'escrow_gig'
                ? 'Dana dikunci pra-tayang di dalam aplikasi agar talenta siap bekerja dengan tenang.'
                : 'Lowongan ditayangkan langsung tanpa mengunci dana Escrow di platform.'}
            </CardDescription>
          </div>
          <Progress
            value={(step / (opportunityType === 'escrow_gig' ? 3 : 2)) * 100}
            className="h-2 bg-subtle [&>*]:bg-brand"
          />
          <ol className="grid grid-cols-3 gap-2 text-xs font-bold">
            {[
              { num: 1, title: '1. Brief & Tipe' },
              {
                num: 2,
                title:
                  opportunityType === 'escrow_gig'
                    ? '2. Token & Anggaran'
                    : '2. Tayang Lowongan Pasif',
              },
              {
                num: 3,
                title:
                  opportunityType === 'escrow_gig'
                    ? '3. Invoice & Clickwrap'
                    : '3. Rekrut Langsung (Non-Escrow)',
              },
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
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="brand"
                    size="sm"
                    onClick={() => setQuickTopUpOpen(true)}
                  >
                    <Coins className="h-4 w-4" weight="bold" aria-hidden="true" />
                    Beli Token Cepat Sekarang
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link to="/umkm/billing">Buka Halaman Billing</Link>
                  </Button>
                </div>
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
                    if (!v) return;
                    const nextType = v as OpportunityType;
                    setOpportunityType(nextType);
                    if (nextType !== 'escrow_gig') {
                      setProjectTier('solo');
                      setQuotaTotal(1);
                    }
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
                {opportunityType !== 'escrow_gig' && (
                  <div className="rounded-xl border border-brand/30 bg-brand-soft/60 p-3 text-xs text-ink">
                    <p className="font-bold text-brand">
                      Papan Lowongan Pasif (Tanpa Escrow — Permenaker No. 39 Tahun 2016)
                    </p>
                    <p className="mt-1 text-muted">
                      Kategori Part-Time &amp; Full-Time ditayangkan sebagai papan informasi lowongan
                      pasif tanpa mengunci dana Escrow. Negosiasi kontrak kerja (PKWT/PKWTT) dilakukan
                      langsung di luar platform.
                    </p>
                  </div>
                )}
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
              {opportunityType === 'escrow_gig' ? (
                <>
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
                          {POST_PROJECT_TOKEN_COST} Token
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
                </>
              ) : (
                <div className="rounded-2xl border border-brand/30 bg-brand-soft/60 p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-display text-base font-extrabold text-ink">
                      Lowongan {opportunityType === 'part_time' ? 'Part-Time' : 'Full-Time'} (Individu)
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Lowongan kerja rutin berfokus pada rekrutmen individu tanpa mekanisme proyek tim atau Escrow.
                    </p>
                  </div>
                  <Badge variant="gold" className="font-mono-num shrink-0">
                    {POST_TEAM_OR_HIRE_TOKEN_COST} Token
                  </Badge>
                </div>
              )}

              <label
                htmlFor="proj-priority-switch"
                className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-canvas p-4 cursor-pointer"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                    <Crown className="h-4 w-4" weight="fill" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">Jadikan Proyek Prioritas</p>
                    <p className="text-xs text-muted">
                      Tampil paling atas di menu Cari Proyek Talenta dengan lencana Prioritas.
                    </p>
                  </div>
                </div>
                <Switch
                  id="proj-priority-switch"
                  checked={isPriority}
                  onCheckedChange={setIsPriority}
                />
              </label>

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

              {opportunityType === 'escrow_gig' ? (
                <EscrowBreakdownBox
                  grossAmountMinor={grossMinor}
                  currency="IDR"
                  tokenCost={tokenCost}
                  providerLabel="Direct Settlement PJP Berizin Bank Indonesia"
                />
              ) : (
                <label className="flex items-start gap-3 rounded-xl border border-line bg-canvas p-3.5 text-xs sm:text-sm text-ink cursor-pointer">
                  <Checkbox
                    checked={confirmChecked}
                    onCheckedChange={(checked) => setConfirmChecked(checked === true)}
                    className="mt-0.5"
                  />
                  <span>
                    Saya menyetujui pemotongan <strong className="font-mono-num">{tokenCost} Token</strong>{' '}
                    sebagai kuota akses fitur SaaS untuk menayangkan Papan Lowongan Pasif{' '}
                    <strong>{opportunityType === 'part_time' ? 'Part-Time' : 'Full-Time'}</strong> tanpa
                    mekanisme Escrow (Permenaker 39/2016).
                  </span>
                </label>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  Kembali
                </Button>
                <Button type="button" variant="brand" size="lg" onClick={() => void handleNextStep2()}>
                  {opportunityType === 'escrow_gig'
                    ? 'Lanjut ke Invoice Escrow'
                    : `Potong ${tokenCost} Token & Tayangkan Lowongan`}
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
                    <span className="text-white/75">Dana Escrow Dikunci UMKM (100%)</span>
                    <span className="font-mono-num font-bold text-white">
                      {formatMoney(grossMinor, 'IDR', 'id')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/75">Biaya Layanan Escrow untuk UMKM</span>
                    <span className="font-mono-num font-bold text-[#34D399]">Rp0 (Gratis)</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/65">
                      Potongan Admin Platform 10% (saat cair ke Talenta)
                    </span>
                    <span className="font-mono-num text-white/80">
                      {formatMoney(calculateEscrowBreakdown(grossMinor).platformFeeMinor, 'IDR', 'id')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/65">Hak Bersih Talenta (90%)</span>
                    <span className="font-mono-num font-semibold text-[#34D399]">
                      {formatMoney(calculateEscrowBreakdown(grossMinor).netTalentMinor, 'IDR', 'id')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-white/15 pt-2">
                    <span className="text-white/75">Biaya Tayang Proyek (Token)</span>
                    <span className="font-mono-num font-bold text-amber-300">
                      {tokenCost} Token (Saldo: {tokenBalance})
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-ink">Metode Setor Dana Rekening Bersama</p>
                {useMidtransSnap ? (
                  <div className="rounded-xl border border-brand/30 bg-brand-soft/60 px-4 py-3 text-xs sm:text-sm text-ink">
                    Pembayaran diproses langsung di dalam aplikasi melalui{' '}
                    <strong>{paymentProviders.regionalProvider || 'Sistem Escrow Dummy TiMu'}</strong>{' '}
                    (tanpa redirect ke website luar).
                  </div>
                ) : (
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
                )}
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-line bg-canvas p-3.5 text-xs sm:text-sm text-ink cursor-pointer">
                <Checkbox
                  checked={confirmChecked}
                  onCheckedChange={(checked) => setConfirmChecked(checked === true)}
                  className="mt-0.5"
                />
                <span>
                  <strong>Persetujuan Kontrak Elektronik (PP 71/2019 &amp; Pasal 1601b KUHPerdata):</strong>{' '}
                  Saya menyetujui pemotongan <strong className="font-mono-num">{tokenCost} Token</strong>{' '}
                  (kuota SaaS prabayar) dan penguncian dana{' '}
                  <strong className="font-mono-num">{formatMoney(grossMinor, 'IDR', 'id')}</strong>{' '}
                  untuk pemborongan jasa independen berbasis deliverables (90% Direct Payout ke Talenta,
                  10% biaya platform), dengan pengingat review 24 jam &amp; 60 jam sebelum rilis 72 jam
                  serta mediasi ODR (PP 80/2019).
                </span>
              </label>

              {checkoutStage && (
                <div
                  role="status"
                  className="flex items-center gap-3 rounded-xl border border-brand/35 bg-brand-soft/70 px-4 py-3 text-xs sm:text-sm font-semibold text-brand"
                >
                  <CircleNotch className="h-4 w-4 shrink-0 animate-spin" weight="bold" aria-hidden="true" />
                  <span>{checkoutStage}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button type="button" variant="outline" disabled={submittingPayment} onClick={() => setStep(2)}>
                  Kembali
                </Button>
                <Button
                  type="button"
                  variant="brand"
                  size="lg"
                  disabled={submittingPayment}
                  data-testid="submit-create-project-btn"
                  onClick={handleOpenDummyCheckout}
                >
                  {submittingPayment ? (
                    <CircleNotch className="h-4 w-4 animate-spin" weight="bold" aria-hidden="true" />
                  ) : (
                    <Coins className="h-4 w-4" weight="bold" aria-hidden="true" />
                  )}
                  {submittingPayment
                    ? 'Memproses Pembayaran...'
                    : 'Kunci Dana & Tayangkan Proyek'}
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

      <QuickTokenTopUpModal
        open={quickTopUpOpen}
        onClose={() => {
          setQuickTopUpOpen(false);
          setInsufficientTokens(false);
        }}
        neededTokens={tokenCost}
      />
    </div>
  );
};
