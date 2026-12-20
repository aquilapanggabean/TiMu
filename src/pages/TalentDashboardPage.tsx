import React, { useEffect, useMemo, useState } from 'react';
import { useEntrance, useBarSweep } from '../lib/motion';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowSquareOut,
  Briefcase,
  Certificate,
  ChatCircleText,
  Check,
  Circle,
  Crown,
  DownloadSimple,
  FolderOpen,
  MagnifyingGlass,
  MapPin,
  Receipt,
  ShieldWarning,
  UploadSimple,
  Users,
  Wallet,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Opportunity } from '../types/timu';
import {
  calculateDistanceKm,
  canFileDispute,
  canTalentSubmitDeliverable,
  formatMoney,
  formatQuotaLabel,
  getTierFromExp,
  isActiveEscrowStatus,
  isOpportunityVisibleToTalent,
  parseMajorToMinor,
  PROFILE_COMPLETION_EXP_REWARD,
} from '../lib/domain';
import { EscrowVaultCard } from '../components/EscrowVaultCard';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { WorkTypeBadge } from '../components/StatusBadge';
import { DisputeReportModal } from '../components/DisputeReportModal';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';
import { InputField, Textarea } from '../components/ui/input';
import { Progress } from '../components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Switch } from '../components/ui/switch';

/**
 * P8 · Dasbor Talenta & Dompet (/talent/dashboard) — Figma node 13:541
 * - Header: Talent Name · Anonymous Code TM-XXXX · Tier + Mode switch / Withdraw CTAs
 * - 3 KPI Cards: Saldo Dompet Siap Tarik, Escrow Dalam Peninjauan, Progres EXP & First Quest
 * - Public Verified Certificate Banner (TIMU-YYYY-XXXXXX)
 * - Active Contract EscrowVaultCard + First Quest / Profile Boosters + Open Escrow Projects
 */
export const TalentDashboardPage: React.FC = () => {
  useEntrance('section[aria-label="Ringkasan Dompet dan Progres Talenta"] > *', [], { staggerMs: 90 });
  useBarSweep('[role="progressbar"] > *');
  const navigate = useNavigate();
  const {
    locale,
    easyMode,
    loading,
    error,
    retryLoad,
    profile,
    talentProfile,
    opportunities,
    applications,
    contracts,
    certificates,
    skillBadges,
    conversations,
    messagesByConversation,
    walletTransactions,
    applyToOpportunity,
    submitDeliverable,
    uploadContractDeliverable,
    reportDispute,
    withdrawWallet,
    sandboxTopUpWallet,
    setOpenToWork,
    switchMode,
  } = useWorkspace();
  const [openToWorkBusy, setOpenToWorkBusy] = useState(false);
  const isOpenToWork = talentProfile?.openToWork !== false;

  const handleToggleOpenToWork = async (next: boolean) => {
    setOpenToWorkBusy(true);
    const res = await setOpenToWork(next);
    setOpenToWorkBusy(false);
    if (res.ok) {
      toast.success(
        next
          ? 'Open to Work aktif. UMKM bisa mengajak Anda bekerja sama.'
          : 'Open to Work nonaktif. Profil disembunyikan dari undangan baru UMKM.'
      );
    } else {
      toast.error(res.error || 'Gagal memperbarui status Open to Work.');
    }
  };
  const isTestingTopUpAccount =
    (profile?.email || '').trim().toLowerCase() === 'alwansuryadi25@gmail.com';

  const [fieldFilter, setFieldFilter] = useState<'mine' | 'all' | 'remote'>('all');

  // Deliverable modal
  const [deliverableOpen, setDeliverableOpen] = useState(false);
  const [deliverableUrl, setDeliverableUrl] = useState('');
  const [deliverableNote, setDeliverableNote] = useState('');
  const [deliverableFile, setDeliverableFile] = useState<File | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Two-way Dispute modal
  const [disputeOpen, setDisputeOpen] = useState(false);

  // Apply modal
  const [applyOpp, setApplyOpp] = useState<Opportunity | null>(null);
  const [pitch, setPitch] = useState('');
  const [portfolioLink, setPortfolioLink] = useState(talentProfile?.portfolioUrl || '');

  // Wallet modals (honest empty initial inputs)
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [withdrawMajor, setWithdrawMajor] = useState('');
  const [payoutDest, setPayoutDest] = useState('');
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (talentProfile?.portfolioUrl) {
      setPortfolioLink(talentProfile.portfolioUrl);
    }
  }, [talentProfile?.portfolioUrl]);

  const availableWalletMinor = useMemo(() => {
    return walletTransactions.reduce((sum, tx) => {
      if (tx.type === 'escrow_release') return sum + tx.amountMinor;
      if (tx.type === 'withdrawal' && tx.status !== 'failed') return sum - tx.amountMinor;
      return sum;
    }, 0);
  }, [walletTransactions]);

  const activeContract = useMemo(
    () =>
      contracts.find(
        (c) => c.talentId === profile?.id && isActiveEscrowStatus(c.escrowStatus)
      ),
    [contracts, profile?.id]
  );

  const pendingEscrowMinor = useMemo(() => {
    return contracts
      .filter((c) => c.talentId === profile?.id && isActiveEscrowStatus(c.escrowStatus))
      .reduce((sum, c) => sum + c.netTalentMinor, 0);
  }, [contracts, profile?.id]);

  const boosterItems = useMemo(
    () => [
      {
        id: 'bio',
        label: 'Lengkapi ringkasan pengalaman atau bio',
        done: Boolean(
          talentProfile?.experienceSummary && talentProfile.experienceSummary.trim().length >= 10
        ),
      },
      {
        id: 'portfolio',
        label: 'Tautkan portofolio proyek nyata',
        done: Boolean(talentProfile?.portfolioUrl && talentProfile.portfolioUrl.trim().length > 8),
      },
      {
        id: 'skills',
        label: 'Pilih minimal 3 keahlian utama',
        done: Boolean(talentProfile?.topSkills && talentProfile.topSkills.length >= 3),
      },
      {
        id: 'linkedin',
        label: 'Hubungkan LinkedIn atau riwayat pelatihan',
        done: Boolean(
          (talentProfile?.linkedinUrl && talentProfile.linkedinUrl.trim().length > 8) ||
            (talentProfile?.bootcampHistory && talentProfile.bootcampHistory.trim().length > 3)
        ),
      },
    ],
    [talentProfile]
  );
  const completedBoosterCount = boosterItems.filter((b) => b.done).length;

  const expPoints = talentProfile?.expPoints ?? 100;
  const tier = getTierFromExp(expPoints);
  const nextExpTarget = tier.nextTierExp ?? 1000;
  const expPct = Math.min(100, Math.max(10, Math.round((expPoints / nextExpTarget) * 100)));

  const myCareerField = talentProfile?.careerField || 'Art, Desain & Kreatif';
  const recommendedProjects = useMemo(() => {
    return opportunities
      .filter((o) => isOpportunityVisibleToTalent(o.status))
      .filter((o) => {
        if (fieldFilter === 'mine') return o.careerField === myCareerField;
        if (fieldFilter === 'remote') return o.workMode === 'remote';
        return true;
      })
      .sort((a, b) => Number(b.isPriority) - Number(a.isPriority))
      .slice(0, 4);
  }, [opportunities, fieldFilter, myCareerField]);

  const appliedOppIds = useMemo(
    () =>
      new Set(applications.filter((a) => a.talentId === profile?.id).map((a) => a.opportunityId)),
    [applications, profile?.id]
  );

  const handleSwitchToEmployer = async () => {
    const ok = await switchMode('employer');
    if (ok) {
      navigate('/umkm/dashboard');
    } else {
      navigate('/talent/profile');
    }
  };

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContract) return;
    if (!deliverableFile && !deliverableUrl.trim()) {
      setFeedback({
        type: 'error',
        text: 'Unggah file desain ke Design Vault atau masukkan tautan hasil kerja.',
      });
      return;
    }
    if (deliverableNote.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Isi catatan hasil kerja minimal 5 karakter.' });
      return;
    }
    setActionBusy(true);
    let uploadedS3Key: string | undefined;
    if (deliverableFile) {
      const up = await uploadContractDeliverable(activeContract.id, deliverableFile);
      if (!up.ok || !up.s3Key) {
        setActionBusy(false);
        setFeedback({ type: 'error', text: up.error || 'Gagal mengunggah berkas ke Design Vault.' });
        return;
      }
      uploadedS3Key = up.s3Key;
    }
    const res = await submitDeliverable(
      activeContract.id,
      deliverableUrl.trim(),
      deliverableNote.trim(),
      uploadedS3Key
    );
    setActionBusy(false);
    if (res.ok) {
      setDeliverableOpen(false);
      setDeliverableNote('');
      setDeliverableFile(null);
      setFeedback({
        type: 'success',
        text: uploadedS3Key
          ? 'Hasil kerja tersimpan di Design Vault (pratinjau ber-watermark aktif, file master terkunci hingga dana cair).'
          : 'Hasil kerja berhasil dikirim. UMKM memiliki waktu 3×24 jam untuk meninjau.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim hasil kerja.' });
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyOpp || !pitch.trim()) return;
    setActionBusy(true);
    const res = await applyToOpportunity(applyOpp.id, pitch.trim(), portfolioLink.trim());
    setActionBusy(false);
    if (res.ok) {
      setApplyOpp(null);
      setPitch('');
      setFeedback({
        type: 'success',
        text: `Lamaran terkirim ke ${applyOpp.businessName}.`,
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim lamaran.' });
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawError(null);
    const amountMinor = parseMajorToMinor(withdrawMajor, 'IDR');
    if (amountMinor < 50000) {
      const msg = 'Minimal penarikan dana adalah Rp50.000.';
      setWithdrawError(msg);
      toast.error(msg);
      return;
    }
    if (amountMinor > availableWalletMinor) {
      const msg = 'Nominal penarikan melebihi saldo dompet siap tarik.';
      setWithdrawError(msg);
      toast.error(msg);
      return;
    }
    if (payoutDest.trim().length < 4) {
      const msg = 'Masukkan nama bank / e-wallet & nomor rekening tujuan.';
      setWithdrawError(msg);
      toast.error(msg);
      return;
    }
    setActionBusy(true);
    const res = await withdrawWallet(amountMinor, 'IDR', payoutDest.trim());
    setActionBusy(false);
    if (res.ok) {
      setWithdrawOpen(false);
      setWithdrawMajor('');
      setPayoutDest('');
      setWithdrawError(null);
      toast.success(`Penarikan ${formatMoney(amountMinor, 'IDR', locale)} berhasil diajukan.`);
      navigate('/talent/wallet');
    } else {
      const msg = res.error || 'Gagal memproses penarikan.';
      setWithdrawError(msg);
      toast.error(msg);
    }
  };

  if (loading && !profile) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const latestRevision = activeContract?.revisionNotes?.[activeContract.revisionNotes.length - 1];
  const canSubmitNow = activeContract
    ? canTalentSubmitDeliverable(activeContract.escrowStatus)
    : false;
  const latestCertificate = certificates[0];
  const firstQuestDone = Boolean(talentProfile?.firstQuestCompleted);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`rounded-[var(--radius-md)] px-4 py-3 type-body-sm font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-soft text-emerald-ink'
              : 'bg-status-error-bg text-status-error-text'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* MODE SEDERHANA: Total Transformation for Talent Dashboard (No Dark Hero / No EXP / No Clutter) */}
      {easyMode ? (
        <div className="space-y-6 animate-fade-slide" data-testid="talent-easy-dashboard">
          {/* Bright Friendly Greeting & Wallet Card */}
          <Card className="p-6 sm:p-8 border-2 border-brand/30 bg-surface shadow-card space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <Badge variant="emerald">Mode Sederhana Aktif · Tampilan Ringkas</Badge>
                <h1 className="type-h1 text-ink">
                  Halo, {profile?.fullName || 'Talenta TiMu'}!
                </h1>
                <p className="text-base text-muted">
                  Pilih salah satu menu besar di bawah untuk bekerja, balas pesan UMKM, atau tarik uang.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[var(--radius-lg)] border-2 border-emerald-accent/35 bg-emerald-soft/60 p-5">
              <div>
                <p className="text-sm font-bold text-emerald-ink">Uang Anda Siap Ditarik</p>
                <p className="tabular-nums text-3xl font-extrabold text-ink mt-1">
                  {formatMoney(Math.max(0, availableWalletMinor), 'IDR', locale)}
                </p>
                {pendingEscrowMinor > 0 && (
                  <p className="text-xs font-bold text-emerald-ink/80 mt-1">
                    + {formatMoney(pendingEscrowMinor, 'IDR', locale)} sedang aman ditahan untuk proyek aktif
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="emerald"
                size="lg"
                className="font-extrabold text-base shrink-0"
                onClick={() => {
                  setWithdrawError(null);
                  setWithdrawOpen(true);
                }}
              >
                <DownloadSimple className="h-5 w-5" weight="bold" aria-hidden="true" />
                <span>Tarik Uang ke Rekening</span>
              </Button>
            </div>
          </Card>

          {/* Active Project Spotlight (if any) */}
          {activeContract && (
            <Card className="p-6 border-2 border-brand bg-brand-soft/45 shadow-card space-y-4 animate-pop-in">
              <div className="space-y-1">
                <p className="text-xs font-extrabold tracking-normal text-brand">
                  Pekerjaan Anda Yang Sedang Berjalan
                </p>
                <h2 className="type-h2 text-ink">{activeContract.title}</h2>
                <p className="text-sm font-semibold text-muted">
                  Dari UMKM: <strong className="text-ink">{activeContract.businessName}</strong> ·
                  Bayaran bersih Anda:{' '}
                  <strong className="tabular-nums text-emerald-ink">
                    {formatMoney(activeContract.netTalentMinor, activeContract.currency, locale)}
                  </strong>
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button asChild variant="brand" size="lg" className="flex-1 font-extrabold">
                  <Link to={`/workspace/${activeContract.id}`}>
                    <FolderOpen className="h-5 w-5" weight="bold" />
                    <span>Buka Ruang Kerja &amp; Ceklis</span>
                    <ArrowRight className="h-5 w-5" weight="bold" />
                  </Link>
                </Button>
                {canSubmitNow && (
                  <Button
                    type="button"
                    variant="emerald"
                    size="lg"
                    className="flex-1 font-extrabold"
                    onClick={() => {
                      setDeliverableUrl(activeContract.deliverableUrl || '');
                      setDeliverableNote(activeContract.deliverableNote || '');
                      setDeliverableOpen(true);
                    }}
                  >
                    <UploadSimple className="h-5 w-5" weight="bold" />
                    <span>Kirim Hasil Kerja</span>
                  </Button>
                )}
              </div>
            </Card>
          )}

          {/* 4 Giant Menu Cards */}
          <section
            aria-label="Menu Utama Talenta Mode Sederhana"
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            <Link
              to="/talent/opportunities"
              className="timu-card-interactive flex min-h-[112px] items-center gap-4 rounded-[var(--radius-lg)] border-2 border-line-strong bg-surface p-6 shadow-card hover:border-brand"
            >
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-brand-soft text-brand">
                <MagnifyingGlass className="h-7 w-7" weight="duotone" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 className="type-h2 text-ink">Cari Kerja Baru</h2>
                <p className="text-sm text-muted">
                  Lihat daftar pekerjaan UMKM yang sudah aman &amp; langsung lamar.
                </p>
              </div>
            </Link>

            <Link
              to={activeContract ? `/workspace/${activeContract.id}` : '/workspace'}
              className="timu-card-interactive flex min-h-[112px] items-center gap-4 rounded-[var(--radius-lg)] border-2 border-line-strong bg-surface p-6 shadow-card hover:border-brand"
            >
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-emerald-soft text-emerald-accent">
                <Briefcase className="h-7 w-7" weight="duotone" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 className="type-h2 text-ink">Ruang Kerja Saya</h2>
                <p className="text-sm text-muted">
                  {activeContract
                    ? `1 proyek aktif: ${activeContract.title}`
                    : 'Pantau ceklis tugas dan kirim hasil kerja Anda.'}
                </p>
              </div>
            </Link>

            <Link
              to="/talent/chat"
              className="timu-card-interactive flex min-h-[112px] items-center gap-4 rounded-[var(--radius-lg)] border-2 border-line-strong bg-surface p-6 shadow-card hover:border-brand"
            >
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-brand-soft text-brand">
                <ChatCircleText className="h-7 w-7" weight="duotone" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 className="type-h2 text-ink">Pesan dengan UMKM</h2>
                <p className="text-sm text-muted">
                  Balas chat pemilik usaha dengan tombol balas cepat 1-klik.
                </p>
              </div>
            </Link>

            <Link
              to="/talent/wallet"
              className="timu-card-interactive flex min-h-[112px] items-center gap-4 rounded-[var(--radius-lg)] border-2 border-line-strong bg-surface p-6 shadow-card hover:border-brand"
            >
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-gold-soft text-gold">
                <Wallet className="h-7 w-7" weight="duotone" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 className="type-h2 text-ink">Dompet &amp; Riwayat Uang</h2>
                <p className="text-sm text-muted">
                  Cek uang masuk dan riwayat penarikan ke rekening Anda.
                </p>
              </div>
            </Link>
          </section>
        </div>
      ) : (
      <>
      {/* Clean Editorial Dompet & Progres Header */}
      <section
        aria-label="Ringkasan Dompet dan Progres Talenta"
        className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-6 sm:p-7"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1 max-w-xl">
            <p className="text-xs font-medium text-muted">
              {profile?.fullName || 'Talenta TiMu'} · {talentProfile?.candidateCode || 'TM-1024'} · {tier.labelId}
            </p>
            <h1 className="type-h1 text-ink tracking-tight">Dasbor Talenta</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border border-line-subtle bg-canvas px-3 text-xs font-semibold text-ink">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  isOpenToWork ? 'bg-emerald-accent' : 'bg-line-strong'
                }`}
              />
              <span>{isOpenToWork ? 'Open to Work' : 'Tidak Tersedia'}</span>
              <Switch
                checked={isOpenToWork}
                disabled={openToWorkBusy}
                onCheckedChange={(checked) => void handleToggleOpenToWork(checked)}
                aria-label="Toggle Open to Work"
                data-testid="dashboard-open-to-work-toggle"
              />
            </label>
            <Button
              type="button"
              variant="brand"
              size="sm"
              onClick={() => {
                setWithdrawError(null);
                setWithdrawOpen(true);
              }}
            >
              <span>Tarik Dana</span>
            </Button>
            {isTestingTopUpAccount && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={actionBusy}
                onClick={() => {
                  void (async () => {
                    setActionBusy(true);
                    const res = await sandboxTopUpWallet({ amountMinor: 1_000_000 });
                    setActionBusy(false);
                    if (res.ok) {
                      toast.success('Saldo testing +Rp1.000.000 ditambahkan ke Dompet.');
                    } else {
                      toast.error(res.error || 'Gagal menambah saldo testing.');
                    }
                  })();
                }}
              >
                <span>+ Rp1 Jt (Testing)</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLedgerOpen(true)}
            >
              <span>Mutasi</span>
            </Button>
            {profile?.hasEmployerProfile && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleSwitchToEmployer()}
              >
                Mode UMKM
              </Button>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-3 border-t border-line-subtle pt-5 sm:divide-x sm:divide-line-subtle">
          <div className="space-y-1">
            <span className="text-xs font-medium text-muted">Saldo Dompet Siap Tarik</span>
            <p className="text-2xl font-bold tabular-nums text-ink">
              {formatMoney(Math.max(0, availableWalletMinor), 'IDR', locale)}
            </p>
            <span className="text-xs text-caption">
              Hak bersih 90% · Min. tarik Rp50.000
            </span>
          </div>

          <div className="space-y-1 sm:pl-5">
            <span className="text-xs font-medium text-muted">Escrow Dalam Peninjauan</span>
            <p className="text-2xl font-bold tabular-nums text-ink">
              {formatMoney(pendingEscrowMinor, 'IDR', locale)}
            </p>
            <span className="text-xs text-caption truncate block">
              {activeContract
                ? `#${activeContract.id} · ${activeContract.businessName}`
                : 'Belum ada kontrak tertahan'}
            </span>
          </div>

          <div className="space-y-2 sm:pl-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted">Progres EXP &amp; Tier</span>
              <span className="text-xs font-semibold tabular-nums text-ink">
                {expPoints} / {nextExpTarget} EXP
              </span>
            </div>
            <Progress
              value={firstQuestDone ? expPct : Math.min(100, expPct)}
              className="h-1.5 bg-subtle [&>*]:bg-ink"
            />
            <span className="block text-xs text-caption">
              {firstQuestDone ? 'First Quest selesai (+100 EXP)' : 'Selesaikan First Quest (+100 EXP)'}
            </span>
          </div>
        </div>
      </section>

      {/* Public Verified Certificate Banner TIMU-YYYY-XXXXXX (Figma P8 node 13:593) */}
      {latestCertificate ? (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-emerald-accent bg-emerald-soft px-6 py-5">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-surface text-emerald-accent">
              <Certificate className="h-5 w-5" weight="duotone" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <h2 className="type-h3 text-emerald-ink">
                Sertifikat Terverifikasi Publik ·{' '}
                <span className="tabular-nums">{latestCertificate.verificationCode}</span>
              </h2>
              <p className="type-body-sm text-muted">
                {latestCertificate.projectTitle} · Diterbitkan otomatis bersama{' '}
                {latestCertificate.businessName}.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button asChild variant="emerald">
              <Link to={`/verify/${encodeURIComponent(latestCertificate.verificationCode)}`}>
                <span>Lihat Sertifikat &amp; QR</span>
                <ArrowSquareOut className="h-4 w-4" weight="bold" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </section>
      ) : (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-6 py-5">
          <div className="flex items-start sm:items-center gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-emerald-soft text-emerald-accent">
              <Certificate className="h-5 w-5" weight="duotone" aria-hidden="true" />
            </span>
            <div>
              <h2 className="type-h3 text-ink">
                Sertifikat Penyelesaian QR Publik (<span className="tabular-nums">TIMU-YYYY-XXXXXX</span>)
              </h2>
              <p className="type-body-sm text-muted">
                Terbit otomatis ke portofolio Anda setiap kali kontrak Escrow selesai dan dana 90%
                dicairkan.
              </p>
            </div>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link to="/talent/opportunities">Cari Proyek Ber-Escrow</Link>
          </Button>
        </section>
      )}

      {/* Main Two-Column Grid: Left Active Contract & Open Projects, Right First Quest & Boosters */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Active Escrow Contract Showcase */}
          {activeContract ? (
            <div className="space-y-4">
              <EscrowVaultCard
                projectCode={`#${activeContract.id}`}
                title={activeContract.title}
                grossFormatted={formatMoney(
                  activeContract.grossAmountMinor,
                  activeContract.currency,
                  locale
                )}
                netTalentFormatted={formatMoney(
                  activeContract.netTalentMinor,
                  activeContract.currency,
                  locale
                )}
                reviewStatusText={
                  activeContract.escrowStatus === 'deliverable_submitted'
                    ? 'Menunggu pemeriksaan UMKM (3×24 jam)'
                    : activeContract.escrowStatus === 'revision_requested'
                    ? 'Perlu revisi sesuai catatan UMKM'
                    : `${activeContract.businessName}`
                }
                escrowStatus={activeContract.escrowStatus}
              />

              <div className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5 space-y-3.5">
                {activeContract.escrowStatus === 'revision_requested' && latestRevision && (
                  <div className="rounded-[var(--radius-md)] bg-gold-soft p-3.5 type-body-sm text-gold-ink space-y-1">
                    <p className="font-bold">Catatan revisi dari {activeContract.businessName}:</p>
                    <p>{latestRevision.note}</p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild variant="brand" size="sm">
                    <Link to={`/workspace/${activeContract.id}`}>Buka Ruang Kerja</Link>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigate('/talent/my-projects?tab=chat')}
                  >
                    <span>Chat UMKM</span>
                  </Button>

                  {canSubmitNow && (
                    <Button
                      type="button"
                      variant="dark"
                      size="sm"
                      data-testid="talent-submit-deliverable-btn"
                      onClick={() => setDeliverableOpen(true)}
                    >
                      <span>
                        {activeContract.escrowStatus === 'revision_requested'
                          ? 'Kirim Ulang Revisi'
                          : 'Kirim Hasil Kerja'}
                      </span>
                    </Button>
                  )}

                  {canFileDispute(activeContract.escrowStatus) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-status-error-text hover:bg-status-error-bg"
                      data-testid="talent-report-dispute-btn"
                      onClick={() => setDisputeOpen(true)}
                    >
                      <span>Laporkan Masalah</span>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-6 text-center space-y-3">
              <h2 className="type-h3 text-ink">Belum ada kontrak Escrow yang sedang berjalan</h2>
              <p className="type-body-sm text-muted max-w-md mx-auto">
                Lamar proyek terbuka di bawah ini untuk bekerja dengan jaminan dana terkunci
                pra-tayang dan sertifikat penyelesaian QR publik.
              </p>
              <Button asChild variant="brand">
                <Link to="/talent/opportunities">Jelajahi Proyek Terbuka</Link>
              </Button>
            </div>
          )}

          {/* Open Pre-Funded Escrow Opportunities */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="type-h2 text-ink">Proyek Ber-Escrow Terbuka</h2>

              <Tabs
                value={fieldFilter}
                onValueChange={(v) => setFieldFilter(v as typeof fieldFilter)}
              >
                <TabsList aria-label="Filter rekomendasi proyek">
                  <TabsTrigger value="all">Semua</TabsTrigger>
                  <TabsTrigger value="mine">Bidang Saya</TabsTrigger>
                  <TabsTrigger value="remote">Remote</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {recommendedProjects.length === 0 ? (
              <div className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-6 text-center space-y-1.5">
                <p className="type-label-ui text-ink">Belum ada lowongan sesuai filter ini</p>
                <p className="type-body-sm text-caption">
                  Pilih tab Semua untuk meninjau proyek ber-Escrow di bidang lainnya.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-stretch">
                {recommendedProjects.map((opp) => {
                  const dist = profile
                    ? calculateDistanceKm(profile.lat, profile.lng, opp.lat, opp.lng)
                    : 1.0;
                  const alreadyApplied = appliedOppIds.has(opp.id);
                  const netShare = Math.round(opp.budgetMinor * 0.9);
                  return (
                    <article
                      key={opp.id}
                      className={`flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] border bg-surface p-5 hover:border-brand transition-colors ${
                        opp.isPriority ? 'border-brand/40 ring-1 ring-brand/10' : 'border-line-subtle'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <WorkTypeBadge type={opp.opportunityType} easyMode={easyMode} />
                            {opp.isPriority && (
                              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line-strong bg-subtle px-2 py-0.5 text-[11px] font-bold text-ink">
                                <Crown className="h-3 w-3" weight="fill" aria-hidden="true" />
                                Prioritas
                              </span>
                            )}
                          </div>
                          <span className="type-mono-num text-ink">
                            {formatMoney(opp.budgetMinor, opp.currency, locale)}
                          </span>
                        </div>

                        <div>
                          <h3 className="type-h3 text-ink">{opp.title}</h3>
                          <p className="mt-1 inline-flex flex-wrap items-center gap-1.5 type-body-sm text-caption">
                            <span>{opp.businessName}</span>
                            <span aria-hidden="true">·</span>
                            <MapPin className="h-3.5 w-3.5" weight="duotone" aria-hidden="true" />
                            <span className="tabular-nums">
                              {opp.workMode === 'remote'
                                ? `Remote · ${opp.timezone}`
                                : `${dist} km`}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center justify-between rounded-[var(--radius-sm)] bg-canvas px-3 py-2">
                          <span className="type-body-sm text-caption">Hak Bersih (90%)</span>
                          <span className="type-mono-num text-emerald-ink">
                            {formatMoney(netShare, opp.currency, locale)}
                          </span>
                        </div>

                        <p className="inline-flex items-center gap-1.5 type-body-sm font-medium text-muted">
                          <Users
                            className="h-4 w-4 text-brand"
                            weight="duotone"
                            aria-hidden="true"
                          />
                          {formatQuotaLabel(opp.quotaTotal || 1, opp.quotaFilled || 0)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-line-subtle">
                        <span className="truncate type-body-sm text-caption">
                          {opp.careerField}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant={alreadyApplied ? 'secondary' : 'brand'}
                          disabled={alreadyApplied}
                          onClick={() => setApplyOpp(opp)}
                        >
                          {alreadyApplied ? 'Sudah Dilamar' : 'Lamar'}
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column (4/12): First Quest Progress, Profile Boosters, & Certificate Archive */}
        <div className="lg:col-span-4 space-y-5">
          {/* First Quest 5 Langkah Progress Card */}
          <Card className="p-5 space-y-4 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <h2 className="type-h3 text-ink">First Quest 5 Langkah</h2>
              <Badge variant="emerald" className="tabular-nums">
                {firstQuestDone ? '5 / 5 Selesai' : '+100 EXP'}
              </Badge>
            </div>

            <Progress
              value={firstQuestDone ? 100 : expPct}
              aria-label="Progres EXP Level"
              className="h-2.5 bg-subtle [&>*]:bg-emerald-accent"
            />

            <p className="type-body-sm text-muted">
              {firstQuestDone ? (
                <>
                  Profil Anonim <span className="tabular-nums font-semibold text-ink">{talentProfile?.candidateCode || 'TM-1024'}</span>{' '}
                  aktif dalam kuota tampil adil <span className="tabular-nums font-semibold text-ink">30%</span>{' '}
                  Rotasi Pemula.
                </>
              ) : (
                'Lengkapi 5 langkah First Quest untuk mengaktifkan kartu profil anonim TM-XXXX di pencarian UMKM.'
              )}
            </p>

            {!firstQuestDone && (
              <Button asChild variant="brand" className="w-full">
                <Link to="/talent/first-quest">Lanjutkan First Quest</Link>
              </Button>
            )}
          </Card>

          {/* Profile Boosters Checklist (flat surface contrast, no box-in-box) */}
          <section className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5 space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2 className="type-h3 text-ink">Penguat Profil</h2>
                <p className="type-body-sm text-caption">
                  Bonus <span className="tabular-nums font-semibold">+{PROFILE_COMPLETION_EXP_REWARD} EXP</span>
                </p>
              </div>
              <Badge variant="brand" className="tabular-nums">
                {completedBoosterCount}/{boosterItems.length}
              </Badge>
            </div>

            <div className="space-y-2">
              {boosterItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate('/talent/profile')}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 text-left type-body-sm transition-colors ${
                    item.done
                      ? 'bg-subtle text-caption'
                      : 'bg-canvas text-ink hover:bg-subtle'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] ${
                      item.done
                        ? 'bg-emerald-soft text-emerald-ink'
                        : 'bg-brand-soft text-brand'
                    }`}
                  >
                    {item.done ? (
                      <Check className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                    ) : (
                      <Circle className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                    )}
                  </span>
                  <span className={item.done ? 'line-through' : 'font-medium'}>{item.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Skill Badges & Certificates List */}
          {(skillBadges.length > 0 || certificates.length > 1) && (
            <section className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="type-h3 text-ink">Arsip Sertifikat &amp; Lencana</h2>
                <Link
                  to="/talent/profile"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-end type-label-ui text-brand hover:underline"
                >
                  Semua
                </Link>
              </div>

              {skillBadges.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {skillBadges.map((b) => (
                    <Badge key={b.id} variant="neutral">
                      {b.badgeName}
                    </Badge>
                  ))}
                </div>
              )}

              {certificates.slice(0, 3).map((cert) => (
                <Link
                  key={cert.id}
                  to={`/verify/${encodeURIComponent(cert.verificationCode)}`}
                  className="flex min-h-[48px] items-center justify-between gap-2 rounded-[var(--radius-md)] bg-canvas px-3.5 py-2.5 hover:bg-subtle transition-colors"
                >
                  <div className="min-w-0">
                    <p className="truncate type-label-ui text-ink">{cert.projectTitle}</p>
                    <p className="tabular-nums text-[11px] text-caption">
                      {cert.verificationCode}
                    </p>
                  </div>
                  <ArrowSquareOut
                    className="h-4 w-4 shrink-0 text-brand"
                    weight="bold"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </section>
          )}
        </div>
      </div>
      </>
      )}

      {/* Submit Deliverable Modal */}
      <Modal
        open={deliverableOpen}
        onClose={() => setDeliverableOpen(false)}
        badge={<Badge variant="emerald">Serah Terima Deliverable</Badge>}
        title="Kirim Hasil Kerja"
        description="Bagikan tautan hasil kerja agar UMKM dapat meninjau dalam 3×24 jam dan mencairkan dana Escrow."
      >
        <form onSubmit={handleSubmitDeliverable} className="space-y-4">
          <div className="space-y-1.5 rounded-[var(--radius-md)] border border-line-subtle bg-canvas p-3.5">
            <label htmlFor="dash-deliv-file" className="block text-xs font-semibold text-ink">
              Unggah File Desain ke Design Vault (JPG / PNG / WEBP / PDF, maks 10 MB)
            </label>
            <input
              id="dash-deliv-file"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setDeliverableFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-muted file:mr-3 file:rounded-[var(--radius-sm)] file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink hover:file:bg-subtle"
            />
            <p className="text-[11px] text-muted">
              Gambar otomatis diberi watermark pratinjau oleh server. File master HD hanya terbuka untuk UMKM setelah dana Escrow cair.
            </p>
          </div>
          <InputField
            id="dash-deliv-url"
            label={
              deliverableFile
                ? 'Tautan Tambahan (Opsional)'
                : 'Atau Tautan Hasil Kerja (Google Drive / Figma / GitHub)'
            }
            type="url"
            required={!deliverableFile}
            value={deliverableUrl}
            onChange={(e) => setDeliverableUrl(e.target.value)}
            placeholder="https://..."
          />
          <div className="space-y-1.5">
            <label htmlFor="dash-deliv-note" className="block type-label-ui text-ink">
              Catatan Ringkas (Min. 5 Karakter)
            </label>
            <Textarea
              id="dash-deliv-note"
              rows={3}
              required
              minLength={5}
              value={deliverableNote}
              onChange={(e) => setDeliverableNote(e.target.value)}
              placeholder="Ringkasan berkas yang diserahkan sesuai brief proyek..."
            />
          </div>
          <Button type="submit" variant="brand" disabled={actionBusy} className="w-full">
            {actionBusy ? 'Mengirim...' : 'Kirim Hasil Kerja'}
          </Button>
        </form>
      </Modal>

      {/* Apply to Project Modal */}
      <Modal
        open={Boolean(applyOpp)}
        onClose={() => setApplyOpp(null)}
        badge={<Badge variant="brand">Lamaran Proyek Ber-Escrow</Badge>}
        title={applyOpp ? `Lamar Proyek: ${applyOpp.title}` : ''}
        description={
          applyOpp
            ? `${applyOpp.businessName} · ${formatMoney(
                applyOpp.budgetMinor,
                applyOpp.currency,
                locale
              )}`
            : undefined
        }
      >
        <form onSubmit={handleApply} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="dash-pitch" className="block type-label-ui text-ink">
              Pesan Singkat untuk UMKM (Min. 10 Karakter)
            </label>
            <Textarea
              id="dash-pitch"
              rows={3}
              required
              minLength={10}
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              placeholder="Jelaskan pengalaman relevan dan estimasi penyelesaian..."
            />
          </div>
          <InputField
            id="dash-port"
            label="Tautan Portofolio"
            type="url"
            value={portfolioLink}
            onChange={(e) => setPortfolioLink(e.target.value)}
            placeholder="https://..."
          />
          <Button type="submit" variant="brand" disabled={actionBusy} className="w-full">
            {actionBusy ? 'Mengirim...' : 'Kirim Lamaran'}
          </Button>
        </form>
      </Modal>

      {/* Withdraw Funds Modal */}
      <Modal
        open={withdrawOpen}
        onClose={() => {
          setWithdrawError(null);
          setWithdrawOpen(false);
        }}
        badge={<Badge variant="emerald">Penarikan Hak Bersih 90%</Badge>}
        title="Tarik Dana Dompet"
        description={`Saldo siap tarik: ${formatMoney(
          Math.max(0, availableWalletMinor),
          'IDR',
          locale
        )}`}
      >
        <form onSubmit={handleWithdraw} className="space-y-4">
          {withdrawError && (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-status-error-text/30 bg-status-error-bg px-3.5 py-2.5 text-xs font-semibold text-status-error-text"
            >
              {withdrawError}
            </div>
          )}
          <InputField
            id="wd-amount"
            label="Nominal Penarikan (IDR, min. Rp50.000)"
            type="number"
            min={50000}
            max={Math.max(50000, availableWalletMinor)}
            required
            value={withdrawMajor}
            onChange={(e) => {
              setWithdrawError(null);
              setWithdrawMajor(e.target.value);
            }}
            placeholder="50000"
            className="tabular-nums"
          />
          <InputField
            id="wd-dest"
            label="Rekening Bank atau E-Wallet Tujuan"
            type="text"
            required
            value={payoutDest}
            onChange={(e) => {
              setWithdrawError(null);
              setPayoutDest(e.target.value);
            }}
            placeholder="Nama Bank / E-Wallet & Nomor Rekening"
          />
          <Button
            type="submit"
            variant="emerald"
            disabled={actionBusy || availableWalletMinor < 50000}
            className="w-full"
          >
            {actionBusy ? 'Memproses...' : 'Konfirmasi Penarikan Dana'}
          </Button>
        </form>
      </Modal>

      {/* Wallet Ledger Modal */}
      <Modal
        open={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        title="Riwayat Mutasi Dompet & Hak Bersih 90%"
      >
        {walletTransactions.length === 0 ? (
          <p className="py-4 type-body-sm text-caption text-center">
            Belum ada mutasi pencairan atau penarikan dana pada akun ini.
          </p>
        ) : (
          <div className="divide-y divide-line-subtle">
            {walletTransactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="type-label-ui text-ink">{tx.description}</p>
                  <p className="type-body-sm text-caption">{tx.status}</p>
                </div>
                <span
                  className={`shrink-0 type-mono-num ${
                    tx.type === 'escrow_release' ? 'text-emerald-ink' : 'text-ink'
                  }`}
                >
                  {tx.type === 'escrow_release' ? '+' : '-'}
                  {formatMoney(tx.amountMinor, tx.currency, locale)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {disputeOpen && activeContract && (
        <DisputeReportModal
          contract={activeContract}
          role="talent"
          easyMode={easyMode}
          conversationId={conversations.find((c) => c.contractId === activeContract.id)?.id}
          chatMessageCount={
            (
              messagesByConversation[
                conversations.find((c) => c.contractId === activeContract.id)?.id || ''
              ] || []
            ).length
          }
          onClose={() => setDisputeOpen(false)}
          onSubmit={async (payload) => {
            const res = await reportDispute(activeContract.id, payload);
            if (res.ok) {
              setFeedback({
                type: 'success',
                text: 'Laporan sengketa diterima. Status kontrak berubah menjadi Dalam Peninjauan dan dana Escrow dibekukan hingga mediasi selesai.',
              });
            }
            return res;
          }}
        />
      )}
    </div>
  );
};
