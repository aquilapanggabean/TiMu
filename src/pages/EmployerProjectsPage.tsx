import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowCounterClockwise as RefreshCcw,
  ArrowSquareOut as ExternalLink,
  ArrowUUpLeft as Undo2,
  ChatCircle as MessageCircle,
  CheckCircle as CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  MapPin,
  Plus,
  SealCheck as BadgeCheck,
  ShieldCheck,
  ShieldWarning as ShieldAlert,
  Trash,
  Users,
  Warning as AlertTriangle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useWorkspace } from '../context/WorkspaceContext';
import type {
  Application,
  EscrowContract,
  Opportunity,
  OpportunityType,
} from '../types/timu';
import {
  calculateEscrowBreakdown,
  canCancelOpportunityWithRefund,
  canCancelShortlist,
  canFileDispute,
  formatMoney,
  formatQuotaLabel,
  getOpportunityPostTierLabel,
  getOpportunityPostTokenCost,
  getTokenPackPriceMinor,
  isSafeExternalUrl,
  TOKEN_PACKS,
} from '../lib/domain';
import { EscrowDummyModal } from '../components/EscrowDummyModal';
import { DesignVaultPreview } from '../components/DesignVaultPreview';
import { preloadMidtransSnapScript } from '../lib/midtransSnap';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import {
  EscrowStatusBadge,
  OpportunityStatusBadge,
  WorkTypeBadge,
} from '../components/StatusBadge';
import { DisputeReportModal } from '../components/DisputeReportModal';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';

function formatDateId(iso?: string): string {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function getApplicantName(app: Application): string {
  return app.talentName?.trim() || app.candidateCode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const EmployerProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    locale,
    currency,
    easyMode,
    loading,
    error,
    retryLoad,
    profile,
    employerProfile,
    paymentProviders,
    isDemoWorkspace,
    opportunities,
    applications,
    contracts,
    blindTalents,
    conversations,
    messagesByConversation,
    confirmOpportunityEscrow,
    cancelOpportunityWithRefund,
    toggleOpportunityPriority,
    deleteOpportunity,
    openApplicantChat,
    updateApplicationStatus,
    fundContract,
    payContract,
    requestRevision,
    reportDispute,
    releaseContract,
    buyTokenPack,
  } = useWorkspace();

  const isId = locale === 'id';
  const [activeTab, setActiveTab] = useState<'projects' | 'approvals' | 'contracts'>('projects');
  const [typeFilter, setTypeFilter] = useState<'all' | OpportunityType>('all');
  const [selectedOppId, setSelectedOppId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals for Pre-Publish Escrow, Cancel & Refund, Shortlist Cancel, Hire Escrow Double-Confirm, Shopee Release, Revision, Dispute
  const [pendingEscrowOpp, setPendingEscrowOpp] = useState<Opportunity | null>(null);
  const [prePublishChecked, setPrePublishChecked] = useState(false);

  const [cancelRefundOpp, setCancelRefundOpp] = useState<Opportunity | null>(null);
  const [deleteOppTarget, setDeleteOppTarget] = useState<Opportunity | null>(null);

  const [cancelShortlistApp, setCancelShortlistApp] = useState<Application | null>(null);

  const [hireConfirmTarget, setHireConfirmTarget] = useState<{
    app: Application;
    opp: Opportunity;
  } | null>(null);
  const [hireEscrowChecked, setHireEscrowChecked] = useState(false);

  const [releaseConfirmContract, setReleaseConfirmContract] = useState<EscrowContract | null>(null);

  const [revisionContract, setRevisionContract] = useState<EscrowContract | null>(null);
  const [revisionNote, setRevisionNote] = useState('');

  const [disputeContract, setDisputeContract] = useState<EscrowContract | null>(null);
  const [dummyEscrowAction, setDummyEscrowAction] = useState<{
    title: string;
    subtitle: string;
    amountMinor: number;
    run: () => Promise<{ ok: boolean; error?: string }>;
  } | null>(null);

  // Unified create-project flow: redirect /employer/projects?create=1 to /umkm/projects/new
  useEffect(() => {
    if (searchParams.get('create') === '1') {
      navigate('/umkm/projects/new', { replace: true });
    }
  }, [searchParams, navigate, setSearchParams]);

  const myOpportunities = useMemo(
    () =>
      opportunities
        .filter((o) => o.employerId === profile?.id)
        .filter((o) => (typeFilter === 'all' ? true : o.opportunityType === typeFilter)),
    [opportunities, profile?.id, typeFilter]
  );

  const totalMyOppCount = useMemo(
    () => opportunities.filter((o) => o.employerId === profile?.id).length,
    [opportunities, profile?.id]
  );

  const unlockedTalents = useMemo(
    () => blindTalents.filter((c) => c.isUnlocked),
    [blindTalents]
  );

  // Bug Fix: strictly filter employer contracts by employerId (not businessName!)
  const employerContracts = useMemo(
    () => contracts.filter((c) => c.employerId === profile?.id),
    [contracts, profile?.id]
  );

  const awaitingApprovalContracts = useMemo(
    () => employerContracts.filter((c) => c.escrowStatus === 'deliverable_submitted'),
    [employerContracts]
  );

  const selectedOpp: Opportunity | undefined = opportunities.find((o) => o.id === selectedOppId);
  const selectedApps = useMemo(
    () => applications.filter((a) => a.opportunityId === selectedOppId),
    [applications, selectedOppId]
  );
  const selectedContracts = useMemo(
    () => employerContracts.filter((c) => c.opportunityId === selectedOppId),
    [employerContracts, selectedOppId]
  );
  const hasActiveContractForTalent = (talentId: string) =>
    selectedContracts.some(
      (c) =>
        c.talentId === talentId &&
        c.escrowStatus !== 'released' &&
        c.escrowStatus !== 'refunded' &&
        c.escrowStatus !== 'cancelled'
    );

  const [modalTokenError, setModalTokenError] = useState<string | null>(null);
  const [quickTopUpBusy, setQuickTopUpBusy] = useState(false);

  const useMidtransSnap =
    Boolean(paymentProviders?.midtransClientKey && paymentProviders?.asyncSnap) &&
    !isDemoWorkspace &&
    currency === 'IDR';

  useEffect(() => {
    if (useMidtransSnap && paymentProviders?.midtransClientKey) {
      preloadMidtransSnapScript(paymentProviders.midtransClientKey, paymentProviders.isSandbox);
    }
  }, [useMidtransSnap, paymentProviders?.midtransClientKey, paymentProviders?.isSandbox]);

  const handleConfirmPrePublishEscrow = () => {
    if (!pendingEscrowOpp || !prePublishChecked) return;
    const targetOpp = pendingEscrowOpp;
    const requiredTokens = getOpportunityPostTokenCost(targetOpp);
    setFeedback(null);
    setModalTokenError(null);
    setPendingEscrowOpp(null);

    const runConfirm = async () => {
      setBusy(true);
      try {
        const res = await confirmOpportunityEscrow(targetOpp.id);
        if (!res.ok) {
          const msg = res.insufficientTokens
            ? res.error || `Saldo Token tidak mencukupi (butuh ${requiredTokens} Token).`
            : res.error || 'Gagal mengonfirmasi pembayaran Escrow.';
          setFeedback({ type: 'error', text: msg });
          return { ok: false, error: msg };
        }
        setPrePublishChecked(false);
        setModalTokenError(null);
        setFeedback({
          type: 'success',
          text: easyMode
            ? `Dana sudah aman di Rekening Bersama dan ${requiredTokens} Token tayang terpotong! Pekerjaan Anda sekarang tayang dan bisa dilamar pekerja.`
            : `Pembayaran Escrow & pemotongan ${requiredTokens} Token berhasil! Status berubah menjadi Terbuka dan semua pelamar langsung terlihat.`,
        });
        return { ok: true };
      } finally {
        setBusy(false);
      }
    };

    if (useMidtransSnap) {
      void runConfirm();
      return;
    }

    setDummyEscrowAction({
      title: `Setoran Escrow · ${targetOpp.title}`,
      subtitle: `Potong ${requiredTokens} Token & kunci dana di Rekening Bersama TiMu`,
      amountMinor: targetOpp.budgetMinor * Math.max(1, targetOpp.quotaTotal || 1),
      run: runConfirm,
    });
  };

  const handleQuickBuyTokens = async (packId: 'pack_5' | 'pack_15') => {
    setQuickTopUpBusy(true);
    setModalTokenError(null);
    const res = await buyTokenPack(packId, currency);
    setQuickTopUpBusy(false);
    if (!res.ok) {
      setModalTokenError(res.error || 'Gagal membeli paket Token.');
    }
  };

  const handleConfirmCancelRefund = async () => {
    if (!cancelRefundOpp) return;
    setBusy(true);
    setFeedback(null);
    const res = await cancelOpportunityWithRefund(cancelRefundOpp.id);
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Gagal membatalkan proyek.' });
      setCancelRefundOpp(null);
      return;
    }
    const refunded = res.refundedMinor || 0;
    const refundedCurrency = cancelRefundOpp.currency;
    setCancelRefundOpp(null);
    setSelectedOppId(null);
    setFeedback({
      type: 'success',
      text:
        refunded > 0
          ? `Proyek dibatalkan & dana Escrow ${formatMoney(refunded, refundedCurrency, locale)} dikembalikan ke akun Anda.`
          : 'Draf proyek berhasil dibatalkan.',
    });
  };

  const handleTogglePriority = async (opp: Opportunity) => {
    setBusy(true);
    const nextPriority = !opp.isPriority;
    const res = await toggleOpportunityPriority(opp.id, nextPriority);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error || 'Gagal memperbarui status prioritas.');
      return;
    }
    toast.success(
      nextPriority
        ? `"${opp.title}" ditandai sebagai Proyek Prioritas di menu Talenta.`
        : `Label Prioritas pada "${opp.title}" dinonaktifkan.`
    );
  };

  const handleConfirmDeleteOpportunity = async () => {
    if (!deleteOppTarget) return;
    setBusy(true);
    const res = await deleteOpportunity(deleteOppTarget.id);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error || 'Gagal menghapus proyek.');
      setDeleteOppTarget(null);
      return;
    }
    const deletedTitle = deleteOppTarget.title;
    setDeleteOppTarget(null);
    if (selectedOppId === deleteOppTarget.id) setSelectedOppId(null);
    toast.success(`"${deletedTitle}" berhasil dihapus.`);
  };

  const handleConfirmCancelShortlist = async () => {
    if (!cancelShortlistApp) return;
    setBusy(true);
    setFeedback(null);
    const res = await updateApplicationStatus(cancelShortlistApp.id, 'applied');
    setBusy(false);
    setCancelShortlistApp(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Gagal membatalkan shortlist.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: easyMode
        ? 'Calon pilihan berhasil dibatalkan dan dikembalikan ke daftar pelamar.'
        : 'Shortlist berhasil dibatalkan sebelum kontrak Escrow dimulai.',
    });
  };

  const handleAcceptApplicantAndChat = async (app: Application) => {
    setBusy(true);
    setFeedback(null);
    const res = await updateApplicationStatus(app.id, 'shortlisted');
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Gagal menyetujui pelamar.' });
      return;
    }
    toast.success(
      `${getApplicantName(app)} di-ACC! Ruang chat langsung terbuka GRATIS (0 Token tambahan).`
    );
    if (res.conversationId) {
      setSelectedOppId(null);
      navigate(`/employer/chat?conv=${encodeURIComponent(res.conversationId)}`);
    } else {
      await handleOpenApplicantChat(app);
    }
  };

  const handleOpenApplicantChat = async (app: Application) => {
    setBusy(true);
    setFeedback(null);
    const res = await openApplicantChat(app.id);
    setBusy(false);
    if (!res.ok || !res.conversationId) {
      setFeedback({ type: 'error', text: res.error || 'Gagal membuka ruang chat pelamar.' });
      return;
    }
    navigate(`/employer/chat?conv=${encodeURIComponent(res.conversationId)}`);
  };

  const handleConfirmHireWithEscrow = () => {
    if (!hireConfirmTarget || !hireEscrowChecked) return;
    const { app, opp } = hireConfirmTarget;
    setFeedback(null);
    setHireConfirmTarget(null);

    const runHire = async () => {
      setBusy(true);
      try {
        const existingConv = conversations.find(
          (c) => c.employerId === profile?.id && c.talentId === app.talentId
        );
        const hireRes = await updateApplicationStatus(app.id, 'hired');
        if (!hireRes.ok) {
          const hireMsg = hireRes.error || 'Gagal menandai pelamar sebagai hired.';
          setFeedback({ type: 'error', text: hireMsg });
          return { ok: false, error: hireMsg };
        }
        const fundRes = await fundContract({
          conversationId: existingConv?.id,
          opportunityId: opp.id,
          talentId: app.talentId,
          title: opp.title,
          scopeSummary: opp.deliverableScope,
          grossAmountMinor: opp.budgetMinor,
          currency: opp.currency,
          clickwrapAccepted: true,
        });

        if (!fundRes.ok) {
          const msg = fundRes.error || 'Gagal mengunci dana Escrow.';
          setFeedback({ type: 'error', text: msg });
          return { ok: false, error: msg };
        }

        setHireEscrowChecked(false);
        setSelectedOppId(null);
        setFeedback({
          type: 'success',
          text: easyMode
            ? `${getApplicantName(app)} resmi dipilih dan dana ditahan di Rekening Bersama Aman. Pekerjaan kini berstatus Aktif.`
            : `${getApplicantName(app)} resmi di-hire dan dana ditahan di Escrow (tanpa potongan token tambahan). Status proyek kini Aktif.`,
        });
        return { ok: true };
      } finally {
        setBusy(false);
      }
    };

    if (useMidtransSnap) {
      void runHire();
      return;
    }

    setDummyEscrowAction({
      title: `Kunci Dana Kontrak · ${opp.title}`,
      subtitle: `Menunjuk ${getApplicantName(app)} (${app.candidateCode})`,
      amountMinor: opp.budgetMinor,
      run: runHire,
    });
  };

  const handleConfirmRelease = async () => {
    if (!releaseConfirmContract) return;
    setBusy(true);
    setFeedback(null);
    const res = await releaseContract(releaseConfirmContract.id);
    setBusy(false);
    setReleaseConfirmContract(null);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Gagal mencairkan dana Escrow.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: easyMode
        ? `Pekerjaan selesai! Dana diteruskan ke pekerja dan sertifikat ${res.certificate?.verificationCode ?? ''} otomatis terbit.`
        : `Proyek Selesai! Dana Escrow dicairkan (90% Talenta / 10% Admin), +75 EXP diberikan, dan Sertifikat ${res.certificate?.verificationCode ?? ''} terbit.`,
    });
  };

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionContract) return;
    if (revisionNote.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Isi catatan revisi minimal 5 karakter.' });
      return;
    }
    setBusy(true);
    const res = await requestRevision(revisionContract.id, revisionNote.trim());
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim permintaan revisi.' });
      return;
    }
    setRevisionContract(null);
    setRevisionNote('');
    setFeedback({
      type: 'success',
      text: 'Permintaan revisi terkirim ke talenta. Dana tetap aman ditahan di Escrow.',
    });
  };

  if (loading && opportunities.length === 0) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const escrowLabel = easyMode ? 'Rekening Bersama Aman' : 'Escrow';
  const projectWord = easyMode ? 'Pekerjaan' : 'Proyek';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="type-h1 text-ink">
            {easyMode ? 'Pekerjaan Berjalan & Persetujuan' : isId ? 'Proyek Saya' : 'My Projects'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {easyMode
              ? 'Buat pekerjaan baru, cek hasil kerja pekerja, dan cairkan uang dari Rekening Bersama Aman.'
              : 'Kelola proyek ber-Escrow, lowongan Part-Time/Full-Time, kuota tim, pelamar, dan verifikasi hasil kerja.'}
          </p>
        </div>

        {/* 3 Clear Tabs via shadcn Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'projects' | 'approvals' | 'contracts')}
        >
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="projects" data-testid="tab-employer-projects">
              {projectWord} ({totalMyOppCount})
            </TabsTrigger>
            <TabsTrigger value="approvals" data-testid="tab-employer-approvals" className="gap-2">
              <span>{easyMode ? 'Periksa Hasil Kerja' : 'Menunggu Persetujuan'}</span>
              {awaitingApprovalContracts.length > 0 && (
                <Badge variant="brand" className="tabular-nums px-1.5 py-0 text-[11px]">
                  {awaitingApprovalContracts.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="contracts" data-testid="tab-employer-contracts">
              {easyMode
                ? `Kontrak & Pekerja (${employerContracts.length})`
                : `Kontrak & Talenta (${employerContracts.length + unlockedTalents.length})`}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Urgent Banner if any deliverable is waiting for approval */}
      {awaitingApprovalContracts.length > 0 && activeTab !== 'approvals' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-brand/30 bg-brand-soft px-5 py-4 text-ink">
          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 shrink-0 text-brand" weight="bold" aria-hidden="true" />
            <p className="text-sm font-bold">
              Ada {awaitingApprovalContracts.length} hasil kerja menunggu persetujuan Anda (batas pemeriksaan 3×24 jam).
            </p>
          </div>
          <Button type="button" variant="brand" size="sm" onClick={() => setActiveTab('approvals')}>
            Periksa Sekarang →
          </Button>
        </div>
      )}

      {/* Primary Create Project Trigger -> Unified /umkm/projects/new */}
      <button
        type="button"
        data-testid="open-create-project-btn"
        onClick={() => navigate('/umkm/projects/new')}
        className="flex w-full min-h-[68px] items-center justify-between gap-4 rounded-[var(--radius-lg)] border-2 border-dashed border-line-strong bg-surface px-5 py-4 text-left transition-colors hover:border-brand hover:bg-subtle/60"
      >
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand text-brand-fg">
            <Plus className="h-6 w-6" weight="bold" aria-hidden="true" />
          </span>
          <div>
            <span className="block text-sm font-extrabold text-ink">
              {easyMode ? 'Buat Pekerjaan Baru' : 'Buat Proyek / Lowongan Baru'}
            </span>
            <span className="text-xs text-muted">
              {easyMode
                ? 'Dana disetor ke Rekening Bersama Aman sebelum pekerjaan ditayangkan.'
                : 'Wizard 3 langkah · Mendukung Proyek, Part-Time, & Full-Time · Escrow Wajib Pra-Tayang.'}
            </span>
          </div>
        </div>
        <Badge variant="gold" className="hidden sm:inline-flex shrink-0">
          {escrowLabel}
        </Badge>
      </button>

      {feedback && (
        <div
          role="status"
          className={`rounded-[var(--radius-lg)] px-4 py-3 text-sm font-semibold ${
            feedback.type === 'success'
              ? 'bg-status-success-bg text-status-success-text'
              : 'bg-status-error-bg text-status-error-text'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: PROYEK SAYA (Unified Work Type Filter + Quota + Pre-Publish Escrow + Cancel/Refund) */}
      {activeTab === 'projects' && (
        <div className="space-y-4">
          {/* Unified Work Type Filter via shadcn ToggleGroup */}
          <ToggleGroup
            type="single"
            value={typeFilter}
            onValueChange={(v) => setTypeFilter((v as 'all' | OpportunityType) || 'all')}
            variant="outline"
            spacing={2}
            className="flex flex-wrap"
          >
            {(
              [
                { id: 'all', label: 'Semua Tipe' },
                { id: 'escrow_gig', label: 'Proyek' },
                { id: 'part_time', label: 'Part-Time' },
                { id: 'full_time', label: 'Full-Time' },
              ] as const
            ).map((chip) => (
              <ToggleGroupItem
                key={chip.id}
                value={chip.id}
                className="min-h-[38px] px-3.5 text-xs font-bold data-[state=on]:bg-brand data-[state=on]:text-brand-fg data-[state=on]:border-brand"
              >
                {chip.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {myOpportunities.length === 0 ? (
              <Card className="col-span-full p-10 text-center space-y-3">
                <h2 className="type-h2 text-ink">Belum ada {projectWord.toLowerCase()} di kategori ini</h2>
                <p className="text-sm text-muted">
                  Buat {projectWord.toLowerCase()} pertama Anda dan amankan dana di {escrowLabel} agar tampil ke talenta.
                </p>
                <div className="pt-1">
                  <Button type="button" variant="brand" onClick={() => navigate('/umkm/projects/new')}>
                    Buat {projectWord} Baru
                  </Button>
                </div>
              </Card>
            ) : (
              myOpportunities.map((opp) => {
                const oppApps = applications.filter((a) => a.opportunityId === opp.id);
                const appCount = oppApps.length;
                const canRefund = canCancelOpportunityWithRefund(opp);
                const canDelete = (opp.quotaFilled || 0) === 0 || opp.status === 'pending_payment' || opp.status === 'closed';
                return (
                  <div
                    key={opp.id}
                    className={`flex flex-col justify-between rounded-[var(--radius-lg)] border bg-surface p-5 sm:p-6 transition-colors hover:border-line-strong hover:shadow-card ${
                      opp.isPriority ? 'border-brand/40 ring-1 ring-brand/10' : 'border-line'
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <OpportunityStatusBadge status={opp.status} easyMode={easyMode} />
                          <WorkTypeBadge type={opp.opportunityType} easyMode={easyMode} />
                          {opp.isPriority && (
                            <span className="text-xs font-semibold text-gold-ink">
                              Prioritas
                            </span>
                          )}
                        </div>
                        <span className="font-display text-lg font-extrabold text-brand tabular-nums">
                          {formatMoney(opp.budgetMinor, opp.currency, locale)}
                        </span>
                      </div>

                      <h2 className="mt-3 font-display text-lg font-bold text-ink leading-snug">
                        {opp.title}
                      </h2>
                      <p className="mt-1 text-xs font-semibold text-muted">
                        {opp.careerField} · {opp.workMode} · {opp.city}
                      </p>

                      {/* Quota Indicator */}
                      <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-subtle px-2.5 py-1 text-xs font-bold text-ink">
                        <Users className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                        <span>{formatQuotaLabel(opp.quotaTotal || 1, opp.quotaFilled || 0)}</span>
                      </div>

                      <p className="mt-3 line-clamp-2 text-sm text-muted">{opp.description}</p>

                      {/* Immediate Open Applicant Preview on Card (included in 5-Token job post) */}
                      {appCount > 0 && (
                        <div
                          data-testid={`opp-applicants-preview-${opp.id}`}
                          className="mt-3.5 rounded-[var(--radius-md)] border border-brand/25 bg-subtle/80 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-brand">
                            <span>Pelamar Masuk ({appCount}) · Profil Terbuka</span>
                            <button
                              type="button"
                              onClick={() => setSelectedOppId(opp.id)}
                              className="underline hover:text-brand-hover"
                            >
                              Lihat Semua
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {oppApps.slice(0, 3).map((app) => {
                              const name = getApplicantName(app);
                              return (
                                <button
                                  key={app.id}
                                  type="button"
                                  onClick={() => setSelectedOppId(opp.id)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-bold text-ink hover:border-brand transition-colors"
                                >
                                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[10px] font-extrabold text-brand-fg">
                                    {getInitials(name)}
                                  </span>
                                  <span>{name}</span>
                                  {app.status === 'shortlisted' && (
                                    <span className="text-[10px] font-extrabold text-brand">★</span>
                                  )}
                                </button>
                              );
                            })}
                            {appCount > 3 && (
                              <span className="inline-flex items-center rounded-lg bg-surface px-2 py-1 text-xs font-bold text-muted">
                                +{appCount - 3} lainnya
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 space-y-2.5 border-t border-line pt-4">
                      {opp.status === 'pending_payment' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPrePublishChecked(false);
                            setPendingEscrowOpp(opp);
                          }}
                          className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-md)] bg-brand px-4 text-xs font-extrabold text-brand-fg hover:bg-brand-hover transition-colors"
                        >
                          <CreditCard className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {easyMode
                              ? 'Bayar Rekening Bersama & Tayangkan'
                              : 'Bayar Escrow Wajib & Tayangkan'}
                          </span>
                        </button>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted tabular-nums">
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          {appCount} pelamar
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {opp.status !== 'completed' && opp.status !== 'closed' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTogglePriority(opp)}
                              title={opp.isPriority ? 'Nonaktifkan Prioritas' : 'Jadikan Proyek Prioritas'}
                              className={`inline-flex min-h-[38px] items-center gap-1 rounded-[var(--radius-md)] border px-3 text-xs font-bold transition-colors ${
                                opp.isPriority
                                  ? 'border-line-strong bg-subtle text-ink hover:bg-subtle'
                                  : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
                              }`}
                            >
                              <Crown className="h-3.5 w-3.5" weight={opp.isPriority ? 'fill' : 'regular'} aria-hidden="true" />
                              <span>Prioritas</span>
                            </button>
                          )}
                          {canRefund && (
                            <button
                              type="button"
                              onClick={() => setCancelRefundOpp(opp)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-[var(--radius-md)] border border-line bg-surface px-3 text-xs font-semibold text-muted hover:border-status-error-text/30 hover:bg-status-error-bg hover:text-status-error-text transition-colors"
                            >
                              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {opp.status === 'open' ? 'Batalkan & Refund' : 'Batalkan'}
                              </span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setDeleteOppTarget(opp)}
                              title="Hapus proyek permanen"
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-[var(--radius-md)] border border-line bg-surface px-2.5 text-xs font-semibold text-status-error-text hover:border-status-error-text/30 hover:bg-status-error-bg transition-colors"
                            >
                              <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Hapus</span>
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid={`manage-opp-${opp.id}`}
                            onClick={() => setSelectedOppId(opp.id)}
                            className="inline-flex min-h-[38px] items-center rounded-[var(--radius-md)] bg-subtle px-3.5 text-xs font-bold text-ink hover:bg-line"
                          >
                            {easyMode ? 'Lihat Pelamar →' : 'Kelola →'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SHOPEE-STYLE MENUNGGU PERSETUJUAN DASHBOARD */}
      {activeTab === 'approvals' && (
        <div className="space-y-4">
          {awaitingApprovalContracts.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-10 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-10 w-10 text-brand-fresh" aria-hidden="true" />
              <h2 className="type-h2 text-ink">Semua hasil kerja sudah diperiksa</h2>
              <p className="text-sm text-muted">
                Saat pekerja mengunggah hasil kerja, daftar pemeriksaan 3x24 jam akan muncul di sini.
              </p>
            </div>
          ) : (
            awaitingApprovalContracts.map((ctr) => (
              <div
                key={ctr.id}
                data-testid={`approval-card-${ctr.id}`}
                className="rounded-[var(--radius-lg)] border border-line-strong bg-surface p-5 sm:p-6 space-y-5"
              >
                {/* Shopee-style Top Status Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-brand/25 bg-brand-soft px-4 py-3 text-xs font-bold text-brand">
                  <span className="inline-flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                    <span>
                      Hasil kerja telah diunggah pada{' '}
                      <strong>{formatDateId(ctr.deliverableSubmittedAt || ctr.updatedAt)}</strong>.
                      Periksa sebelum{' '}
                      <strong>{formatDateId(ctr.reviewDeadlineAt)}</strong> (batas 3x24 jam).
                    </span>
                  </span>
                  <EscrowStatusBadge status={ctr.escrowStatus} easyMode={easyMode} />
                </div>

                {/* Project & Talent Details */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-muted">
                      Pekerja: <strong className="text-ink">{ctr.talentName}</strong>
                    </p>
                    <h2 className="mt-1 font-display text-xl font-extrabold text-ink">
                      {ctr.title}
                    </h2>
                    <p className="mt-1 text-xs text-muted">{ctr.scopeSummary}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-muted">Dana Ditahan di {escrowLabel}</p>
                    <p className="font-display text-xl font-extrabold text-brand tabular-nums">
                      {formatMoney(ctr.grossAmountMinor, ctr.currency, locale)}
                    </p>
                  </div>
                </div>

                {/* Deliverable Preview Box */}
                <div className="rounded-[var(--radius-lg)] border border-line bg-canvas p-4 space-y-2.5">
                  <p className="text-xs font-bold text-ink">Catatan & Tautan Hasil Kerja dari Pekerja:</p>
                  <p className="text-sm text-ink leading-relaxed">
                    {ctr.deliverableNote || 'Pekerja telah menyerahkan hasil akhir.'}
                  </p>
                  <DesignVaultPreview contractId={ctr.id} escrowStatus={ctr.escrowStatus} />
                  {ctr.deliverableUrl && isSafeExternalUrl(ctr.deliverableUrl) && (
                    <a
                      href={ctr.deliverableUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-md)] border border-brand/30 bg-surface px-4 text-xs font-extrabold text-brand hover:bg-subtle"
                    >
                      <span>Buka & Periksa Hasil Kerja</span>
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                  )}
                </div>

                {/* Shopee-Style Action Buttons: 2 Main Side-by-Side + Minta Revisi */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
                  <button
                    type="button"
                    data-testid="approve-release-btn"
                    disabled={busy}
                    onClick={() => setReleaseConfirmContract(ctr)}
                    className="flex min-h-[54px] items-center justify-center gap-2 rounded-[var(--radius-md)] bg-emerald-700 px-5 text-sm font-extrabold text-white hover:bg-emerald-800 transition-colors"
                  >
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    <span>
                      {easyMode ? 'Pekerjaan Selesai (Cairkan Dana)' : 'Proyek Selesai'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="report-refund-btn"
                    disabled={busy}
                    onClick={() => setDisputeContract(ctr)}
                    className="flex min-h-[54px] items-center justify-center gap-2 rounded-[var(--radius-md)] border border-status-error-text/30 bg-status-error-bg px-5 text-sm font-extrabold text-status-error-text hover:opacity-90 transition-colors"
                  >
                    <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                    <span>
                      {easyMode
                        ? 'Laporkan Masalah / Minta Dana Kembali'
                        : 'Ajukan Pengembalian / Report'}
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <button
                    type="button"
                    data-testid="request-revision-btn"
                    disabled={busy}
                    onClick={() => {
                      setRevisionContract(ctr);
                      setRevisionNote('');
                    }}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-md)] border border-line-strong bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    <RefreshCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Minta Revisi (Dana Tetap Aman di {escrowLabel})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/employer/chat')}
                    className="inline-flex min-h-[42px] items-center gap-1.5 text-xs font-bold text-brand hover:underline"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Diskusikan di Chat TiMu</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: KONTRAK ESCROW & TALENTA TERBUKA */}
      {activeTab === 'contracts' && (
        <div className="space-y-4">
          {unlockedTalents.length === 0 && employerContracts.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-10 text-center space-y-3">
              <h2 className="type-h2 text-ink">Belum ada kontrak atau pekerja terpilih</h2>
              <p className="text-sm text-muted">
                Pilih pekerja di menu Cari Pekerja untuk mulai berdiskusi dan mengunci dana di {escrowLabel}.
              </p>
              <button
                type="button"
                onClick={() => navigate('/employer/discover')}
                className="min-h-[46px] rounded-[var(--radius-md)] bg-gold px-5 text-sm font-extrabold text-gold-fg"
              >
                Cari Pekerja Sekarang
              </button>
            </div>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface">
              {employerContracts.map((ctr) => (
                <div key={ctr.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <EscrowStatusBadge status={ctr.escrowStatus} easyMode={easyMode} />
                        <span className="text-xs font-semibold text-muted">{ctr.talentName}</span>
                      </div>
                      <h3 className="font-display text-base font-bold text-ink">{ctr.title}</h3>
                    </div>
                    <span className="font-display text-base font-extrabold text-ink tabular-nums">
                      {formatMoney(ctr.grossAmountMinor, ctr.currency, locale)}
                    </span>
                  </div>

                  {ctr.escrowStatus === 'disputed' && ctr.dispute && (
                    <div className="rounded-[var(--radius-md)] border border-status-error-text/25 bg-status-error-bg p-3 text-xs font-semibold text-status-error-text">
                      <p className="font-extrabold">
                        Laporan Dalam Peninjauan · Dana {escrowLabel} Dibekukan
                      </p>
                      <p className="mt-0.5">Alasan: {ctr.dispute.reason}</p>
                      {ctr.dispute.chatTranscriptAttached && (
                        <p className="mt-0.5 opacity-85">Bukti: Riwayat Chat TiMu terlampir.</p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    {ctr.escrowStatus === 'awaiting_acceptance' && (
                      <p className="text-xs font-semibold text-muted">
                        Offer terkirim. Dana Escrow baru bisa dibayar setelah talenta menyetujui.
                      </p>
                    )}
                    {ctr.escrowStatus === 'pending_funding' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setFeedback(null);
                          setBusy(true);
                          const res = await payContract(ctr.id);
                          setBusy(false);
                          setFeedback(
                            res.ok
                              ? { type: 'success', text: 'Pembayaran Escrow diproses.' }
                              : { type: 'error', text: res.error || 'Gagal membayar Escrow.' }
                          );
                        }}
                        className="min-h-[42px] rounded-xl bg-gold px-4 text-xs font-extrabold text-gold-fg hover:bg-gold-hover"
                      >
                        {easyMode ? 'Bayar Rekening Bersama' : 'Bayar Escrow'}
                      </button>
                    )}
                    {ctr.escrowStatus === 'deliverable_submitted' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setReleaseConfirmContract(ctr)}
                          className="min-h-[42px] rounded-[var(--radius-md)] bg-emerald-700 px-4 text-xs font-extrabold text-white hover:bg-emerald-800"
                        >
                          {easyMode ? 'Pekerjaan Selesai (Cairkan Dana)' : 'Proyek Selesai'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRevisionContract(ctr);
                            setRevisionNote('');
                          }}
                          className="min-h-[42px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
                        >
                          Minta Revisi
                        </button>
                      </>
                    )}
                    {canFileDispute(ctr.escrowStatus) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDisputeContract(ctr)}
                        className="min-h-[42px] rounded-[var(--radius-md)] border border-line bg-surface px-3.5 text-xs font-bold text-status-error-text hover:border-status-error-text/30 hover:bg-status-error-bg"
                      >
                        {easyMode ? 'Laporkan Masalah' : 'Ajukan Pengembalian / Report'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('/employer/chat')}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line bg-canvas px-3.5 text-xs font-bold text-ink hover:bg-subtle"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{easyMode ? 'Pesan' : 'Chat'}</span>
                    </button>
                  </div>
                </div>
              ))}

              {unlockedTalents.map((item) => (
                <div
                  key={item.talent.userId}
                  className="flex flex-wrap items-center justify-between gap-4 p-5"
                >
                  <div>
                    <h3 className="font-display text-base font-bold text-ink">
                      {item.revealedIdentity?.fullName || item.talent.candidateCode}
                    </h3>
                    <p className="text-xs text-muted">
                      {item.talent.educationDetail} · {item.talent.careerField}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/employer/chat')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line bg-canvas px-4 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    {easyMode ? 'Buka Pesan' : 'Buka Chat'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: PRE-PUBLISH MANDATORY ESCROW PAYMENT + TIERED TOKEN PUBLISHING FEE (5 OR 10 TOKENS) */}
      <Modal
        open={Boolean(pendingEscrowOpp)}
        onClose={() => {
          setPendingEscrowOpp(null);
          setModalTokenError(null);
        }}
        title={easyMode ? 'Setor Dana ke Rekening Bersama Aman' : 'Pembayaran Escrow Wajib (Pra-Tayang)'}
        description={
          pendingEscrowOpp
            ? `Belum tampil ke talenta sebelum dana Escrow & ${getOpportunityPostTokenCost(pendingEscrowOpp)} Token biaya tayang dikonfirmasi.`
            : 'Proyek belum tampil ke talenta sebelum dana Escrow & Token biaya tayang dikonfirmasi.'
        }
      >
        {pendingEscrowOpp && (() => {
          const quotaSeats = Math.max(1, pendingEscrowOpp.quotaTotal || 1);
          const totalEscrowMinor = pendingEscrowOpp.budgetMinor * quotaSeats;
          const bd = calculateEscrowBreakdown(totalEscrowMinor);
          const requiredTokens = getOpportunityPostTokenCost(pendingEscrowOpp);
          const tierLabel = getOpportunityPostTierLabel(pendingEscrowOpp, isId);
          const currentTokens = employerProfile?.tokenBalance ?? 0;
          const shortfall = Math.max(0, requiredTokens - currentTokens);
          const hasEnoughTokens = currentTokens >= requiredTokens;
          const recommendedPackId: 'pack_5' | 'pack_15' = shortfall <= 5 ? 'pack_5' : 'pack_15';
          const recommendedPack =
            TOKEN_PACKS.find((p) => p.id === recommendedPackId) ?? TOKEN_PACKS[1];
          const recommendedPackPrice = getTokenPackPriceMinor(recommendedPack, currency);

          return (
            <div className="space-y-4">
              <div className="rounded-[var(--radius-lg)] border border-line bg-subtle p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">{pendingEscrowOpp.title}</span>
                  <OpportunityStatusBadge status={pendingEscrowOpp.status} easyMode={easyMode} />
                </div>
                <p className="text-xs text-muted">
                  {tierLabel} ·{' '}
                  {formatQuotaLabel(pendingEscrowOpp.quotaTotal || 1, pendingEscrowOpp.quotaFilled || 0)} ·{' '}
                  {pendingEscrowOpp.careerField}
                </p>
              </div>

              {/* Token Cost + Escrow Cost Breakdown */}
              <div className="rounded-[var(--radius-lg)] border border-line bg-canvas p-4 space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-muted">Biaya Tayang ({tierLabel})</span>
                  <span data-testid="modal-required-tokens" className="font-extrabold text-ink tabular-nums">
                    {requiredTokens} Token
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Saldo Token Saat Ini</span>
                  <span
                    data-testid="modal-token-balance"
                    className={`font-extrabold tabular-nums ${
                      hasEnoughTokens ? 'text-status-success-text' : 'text-status-error-text'
                    }`}
                  >
                    {currentTokens} Token {hasEnoughTokens ? '✓' : `(kurang ${shortfall})`}
                  </span>
                </div>
                <div className="border-t border-line pt-2 flex justify-between">
                  <span className="text-muted">
                    Dana {escrowLabel} Proyek
                    {quotaSeats > 1
                      ? ` (${quotaSeats} orang × ${formatMoney(pendingEscrowOpp.budgetMinor, pendingEscrowOpp.currency, locale)})`
                      : ''}
                  </span>
                  <span className="font-bold text-ink tabular-nums">
                    {formatMoney(bd.grossAmountMinor, pendingEscrowOpp.currency, locale)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted">Biaya Admin Platform (10% · dipotong saat cair)</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatMoney(bd.platformFeeMinor, pendingEscrowOpp.currency, locale)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted">Dana Bersih untuk Talenta (90%)</span>
                  <span className="font-semibold text-status-success-text tabular-nums">
                    {formatMoney(bd.netTalentMinor, pendingEscrowOpp.currency, locale)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 text-base font-extrabold text-ink">
                  <span>Total Konfirmasi</span>
                  <span className="tabular-nums text-brand">
                    {formatMoney(bd.grossAmountMinor, pendingEscrowOpp.currency, locale)} + {requiredTokens} Token
                  </span>
                </div>
              </div>

              {/* Explicit Refund & Non-Refundable Token Policy */}
              <div className="rounded-[var(--radius-md)] bg-subtle px-3.5 py-2.5 text-xs text-muted leading-relaxed">
                <strong className="text-ink">Transparansi Pembatalan:</strong> Jika proyek dibatalkan sebelum ada pekerja,{' '}
                <strong className="text-ink">100% Dana {escrowLabel} dikembalikan</strong>. Biaya tayang{' '}
                <strong className="text-ink">{requiredTokens} Token bersifat non-refundable</strong> (sudah termasuk akses terbuka semua pelamar; tidak hangus jika masih draf).
              </div>

              {/* Insufficient Token Quick Top-Up Box */}
              {(!hasEnoughTokens || modalTokenError) && (
                <div
                  role="alert"
                  data-testid="insufficient-tokens-box"
                  className="rounded-[var(--radius-lg)] border border-status-error-text/25 bg-status-error-bg p-4 space-y-3 text-status-error-text"
                >
                  <p className="text-xs font-bold leading-relaxed">
                    {modalTokenError ||
                      `Saldo Token Anda tidak mencukupi (${currentTokens}/${requiredTokens} Token). Isi paket token di bawah untuk langsung menayangkan ${tierLabel.toLowerCase()}.`}
                  </p>
                  <button
                    type="button"
                    data-testid="quick-buy-tokens-btn"
                    disabled={quickTopUpBusy}
                    onClick={() => void handleQuickBuyTokens(recommendedPackId)}
                    className="w-full min-h-[44px] rounded-[var(--radius-md)] bg-gold px-4 text-xs font-extrabold text-gold-fg hover:bg-gold-hover shadow-xs"
                  >
                    {quickTopUpBusy
                      ? 'Memproses Pembelian Token...'
                      : `Beli Paket ${recommendedPack.tokens} Token (${formatMoney(recommendedPackPrice, currency, locale)})`}
                  </button>
                </div>
              )}

              <label className="flex items-start gap-3 rounded-[var(--radius-md)] border border-brand/40 bg-subtle p-3.5 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="prepublish-escrow-checkbox"
                  checked={prePublishChecked}
                  onChange={(e) => setPrePublishChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand"
                />
                <span>
                  {easyMode
                    ? `Saya setuju memotong ${requiredTokens} Token biaya tayang dan menahan dana di Rekening Bersama sampai pekerjaan selesai dan saya setujui.`
                    : `Saya setuju memotong ${requiredTokens} Token biaya tayang (non-refundable) dan menahan dana di Dompet Escrow hingga proyek disetujui selesai.`}
                </span>
              </label>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPendingEscrowOpp(null);
                    setModalTokenError(null);
                  }}
                  className="flex-1 min-h-[46px] rounded-[var(--radius-md)] border border-line bg-surface text-xs font-bold text-muted hover:text-ink"
                >
                  Bayar Nanti (Tetap Draf)
                </button>
                <button
                  type="button"
                  data-testid="confirm-prepublish-escrow-btn"
                  disabled={!prePublishChecked || busy || !hasEnoughTokens}
                  onClick={handleConfirmPrePublishEscrow}
                  className="flex-1 min-h-[46px] rounded-[var(--radius-md)] bg-gold text-xs font-extrabold text-gold-fg hover:bg-gold-hover"
                >
                  {busy ? 'Memproses...' : `Bayar & Tayangkan (${requiredTokens} Token)`}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* MODAL: CANCEL PROJECT & REFUND */}
      <Modal
        open={Boolean(cancelRefundOpp)}
        onClose={() => setCancelRefundOpp(null)}
        title="Batalkan Proyek & Refund Dana"
      >
        {cancelRefundOpp && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-lg)] border border-status-error-text/25 bg-status-error-bg p-4 text-sm text-status-error-text space-y-1.5">
              <p className="font-bold">Yakin ingin membatalkan "{cancelRefundOpp.title}"?</p>
              <p className="text-xs leading-relaxed">
                {cancelRefundOpp.status === 'open'
                  ? `Belum ada talenta aktif (0/${cancelRefundOpp.quotaTotal || 1}). Dana Escrow sebesar ${formatMoney(
                      cancelRefundOpp.escrowFundedMinor || cancelRefundOpp.budgetMinor,
                      cancelRefundOpp.currency,
                      locale
                    )} akan dikembalikan 100% ke saldo Anda.`
                  : 'Draf yang belum dibayar akan ditutup tanpa memotong Token maupun Dana Escrow.'}
              </p>
              {cancelRefundOpp.status === 'open' && (
                <p className="text-xs font-semibold">
                  Catatan: Biaya tayang {getOpportunityPostTokenCost(cancelRefundOpp)} Token yang telah terpakai bersifat non-refundable.
                </p>
              )}
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setCancelRefundOpp(null)}
                className="flex-1 min-h-[44px] rounded-[var(--radius-md)] border border-line bg-surface text-sm font-bold text-ink"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmCancelRefund}
                className="flex-1 min-h-[44px] rounded-[var(--radius-md)] bg-rose-700 text-sm font-extrabold text-white hover:bg-rose-800"
              >
                {busy ? 'Memproses...' : 'Ya, Batalkan & Refund'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* DRAWER: APPLICANT & SHORTLIST INSPECTOR */}
      <Modal
        open={Boolean(selectedOpp)}
        onClose={() => setSelectedOppId(null)}
        variant="drawer"
        title={selectedOpp?.title || ''}
        description={
          selectedOpp
            ? `${formatMoney(selectedOpp.budgetMinor, selectedOpp.currency, locale)} · ${formatQuotaLabel(
                selectedOpp.quotaTotal || 1,
                selectedOpp.quotaFilled || 0
              )}`
            : undefined
        }
      >
        {selectedOpp && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <OpportunityStatusBadge status={selectedOpp.status} easyMode={easyMode} />
              <WorkTypeBadge type={selectedOpp.opportunityType} easyMode={easyMode} />
            </div>

            <p className="text-sm leading-relaxed text-muted">{selectedOpp.description}</p>

            {selectedOpp.status === 'pending_payment' && (
              <div className="rounded-[var(--radius-lg)] border border-status-warning-text/25 bg-status-warning-bg p-4 text-xs text-status-warning-text space-y-2.5">
                <p className="font-bold">
                  Proyek masih berstatus Menunggu Pembayaran dan belum terlihat oleh talenta.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPrePublishChecked(false);
                    setPendingEscrowOpp(selectedOpp);
                  }}
                  className="min-h-[40px] rounded-[var(--radius-md)] bg-brand px-4 text-xs font-extrabold text-brand-fg hover:bg-brand-hover"
                >
                  Bayar {escrowLabel} & Tayangkan
                </button>
              </div>
            )}

            {selectedContracts.length > 0 && (
              <div className="space-y-3">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                  <ShieldCheck className="h-4 w-4 text-brand-fresh" aria-hidden="true" />
                  Kontrak {escrowLabel} Terkait
                </h3>
                {selectedContracts.map((ctr) => (
                  <div key={ctr.id} className="rounded-[var(--radius-lg)] border border-line bg-subtle p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-ink">{ctr.talentName}</span>
                      <EscrowStatusBadge status={ctr.escrowStatus} easyMode={easyMode} />
                    </div>
                    {ctr.deliverableUrl && isSafeExternalUrl(ctr.deliverableUrl) && (
                      <a
                        href={ctr.deliverableUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                      >
                        Tinjau Hasil Kerja
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                    {ctr.escrowStatus === 'deliverable_submitted' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setReleaseConfirmContract(ctr)}
                          className="flex-1 min-h-[42px] rounded-[var(--radius-md)] bg-emerald-700 text-xs font-extrabold text-white hover:bg-emerald-800"
                        >
                          {easyMode ? 'Pekerjaan Selesai' : 'Proyek Selesai'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDisputeContract(ctr)}
                          className="min-h-[42px] rounded-[var(--radius-md)] border border-line bg-surface px-3 text-xs font-bold text-status-error-text hover:bg-status-error-bg"
                        >
                          Report
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                  <Users className="h-4 w-4 text-brand-fresh" aria-hidden="true" />
                  Pelamar ({selectedApps.length})
                </h3>
                <span className="rounded-[var(--radius-sm)] bg-status-success-bg px-2.5 py-0.5 text-[11px] font-bold text-status-success-text">
                  Identitas Terbuka Penuh (Termasuk {getOpportunityPostTokenCost(selectedOpp)} Token)
                </span>
              </div>

              <div className="rounded-[var(--radius-md)] border border-brand/25 bg-subtle px-3.5 py-2.5 text-xs text-muted leading-relaxed">
                Karena {getOpportunityPostTierLabel(selectedOpp, isId).toLowerCase()} ini ditayangkan dengan{' '}
                <strong className="text-ink">{getOpportunityPostTokenCost(selectedOpp)} Token</strong>, nama lengkap, portofolio, dan ruang chat seluruh pelamar langsung terbuka tanpa biaya token tambahan.
              </div>

              {selectedApps.length === 0 ? (
                <p className="rounded-[var(--radius-md)] bg-subtle p-4 text-center text-sm text-muted">
                  Belum ada pelamar untuk proyek ini.
                </p>
              ) : (
                selectedApps.map((app) => {
                  const applicantName = getApplicantName(app);
                  const hasActiveContract = employerContracts.some(
                    (c) =>
                      c.opportunityId === app.opportunityId &&
                      c.talentId === app.talentId &&
                      c.escrowStatus !== 'released' &&
                      c.escrowStatus !== 'refunded' &&
                      c.escrowStatus !== 'cancelled'
                  );
                  const canCancelThisShortlist = canCancelShortlist(app.status, hasActiveContract);
                  return (
                    <div
                      key={app.id}
                      data-testid={`applicant-card-${app.id}`}
                      className="rounded-[var(--radius-lg)] border border-line bg-surface p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand font-display text-sm font-extrabold text-brand-fg">
                            {getInitials(applicantName)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-extrabold text-ink">{applicantName}</p>
                              {app.talentVerified && (
                                <span
                                  title="Terverifikasi"
                                  className="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] bg-status-success-bg px-1.5 py-0.5 text-[10px] font-bold text-status-success-text"
                                >
                                  <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                                  Terverifikasi
                                </span>
                              )}
                              <span className="rounded-md bg-subtle px-1.5 py-0.5 text-[10px] font-bold text-muted">
                                Lv {app.talentTierLevel} · {app.candidateCode}
                              </span>
                            </div>
                            {app.talentHeadline && (
                              <p className="mt-0.5 text-xs font-semibold text-ink/90">
                                {app.talentHeadline}
                              </p>
                            )}
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                              {app.talentEducation && <span>{app.talentEducation}</span>}
                              {app.talentCity && (
                                <span className="inline-flex items-center gap-0.5">
                                  <MapPin className="h-3 w-3" aria-hidden="true" />
                                  {app.talentCity}
                                </span>
                              )}
                              {typeof app.talentCompletedGigsCount === 'number' && (
                                <span>
                                  · {app.talentCompletedGigsCount} proyek selesai
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <span className="shrink-0 rounded-[var(--radius-sm)] bg-subtle px-2.5 py-0.5 text-xs font-bold text-ink">
                          {app.status === 'shortlisted'
                            ? easyMode
                              ? 'Calon Pilihan'
                              : 'Shortlisted'
                            : app.status === 'hired'
                            ? 'Dipilih'
                            : 'Melamar'}
                        </span>
                      </div>

                      {/* Skill Tags */}
                      <div className="flex flex-wrap gap-1.5">
                        {app.talentSkills.map((sk) => (
                          <span
                            key={sk}
                            className="rounded-lg bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink"
                          >
                            {sk}
                          </span>
                        ))}
                      </div>

                      {/* Applicant Pitch */}
                      <p className="rounded-[var(--radius-md)] bg-canvas px-3 py-2.5 text-xs leading-relaxed text-ink/90">
                        “{app.pitch}”
                      </p>

                      {/* Direct Portfolio & Free Chat Bar */}
                      <div className="flex flex-wrap items-center gap-2">
                        {app.portfolioLink && isSafeExternalUrl(app.portfolioLink) && (
                          <a
                            href={app.portfolioLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line bg-canvas px-3 text-xs font-bold text-brand hover:bg-subtle"
                          >
                            <span>Lihat Portofolio</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                        <button
                          type="button"
                          data-testid={`chat-applicant-${app.id}`}
                          disabled={busy}
                          onClick={() => void handleOpenApplicantChat(app)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-md)] border border-brand/35 bg-surface px-3 text-xs font-bold text-brand hover:bg-subtle"
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {easyMode ? 'Kirim Pesan (Gratis · 0 Token)' : 'Chat Pelamar (Gratis · 0 Token)'}
                          </span>
                        </button>
                      </div>

                      {/* Shortlist & Hire Action Row */}
                      <div className="flex flex-wrap gap-2 border-t border-line pt-2.5">
                        {app.status === 'applied' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAcceptApplicantAndChat(app)}
                            className="flex-1 min-h-[42px] rounded-[var(--radius-md)] border border-brand/40 bg-brand-soft/60 px-3 text-xs font-bold text-brand hover:bg-brand-soft transition-colors"
                          >
                            {easyMode ? 'ACC & Buka Pesan (Gratis)' : 'ACC Pelamar & Buka Chat (0 Token)'}
                          </button>
                        )}
                        {canCancelThisShortlist && (
                          <button
                            type="button"
                            data-testid={`cancel-shortlist-${app.id}`}
                            disabled={busy}
                            onClick={() => setCancelShortlistApp(app)}
                            className="flex-1 min-h-[42px] rounded-[var(--radius-md)] border border-line bg-surface px-3 text-xs font-bold text-status-error-text hover:bg-status-error-bg"
                          >
                            {easyMode ? 'Batal Calon Pilihan' : 'Batal Shortlist'}
                          </button>
                        )}
                        {selectedOpp.opportunityType !== 'escrow_gig' ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenApplicantChat(app)}
                            className="flex-1 min-h-[42px] rounded-[var(--radius-md)] border border-brand/40 bg-brand-soft/60 px-3 text-xs font-bold text-brand hover:bg-brand-soft"
                          >
                            Lowongan Pasif (Non-Escrow) · Lanjut Rekrut di Luar Platform
                          </button>
                        ) : app.status !== 'hired' ||
                          !hasActiveContractForTalent(app.talentId) ? (
                          <button
                            type="button"
                            data-testid={`hire-applicant-${app.id}`}
                            disabled={busy || selectedOpp.status === 'pending_payment'}
                            onClick={() => {
                              setHireEscrowChecked(false);
                              setHireConfirmTarget({ app, opp: selectedOpp });
                            }}
                            className="flex-1 min-h-[42px] rounded-[var(--radius-md)] bg-gold px-3 text-xs font-extrabold text-gold-fg hover:bg-gold-hover"
                          >
                            {app.status === 'hired'
                              ? 'Kunci Dana Escrow'
                              : easyMode
                                ? 'Pilih & Kunci Dana'
                                : 'Hire & Buka Escrow'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleOpenApplicantChat(app)}
                            className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1 rounded-[var(--radius-md)] bg-brand text-xs font-bold text-brand-fg"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Terpilih · Buka Chat</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: SHORTLIST CANCELLATION BRIEF CONFIRMATION */}
      <Modal
        open={Boolean(cancelShortlistApp)}
        onClose={() => setCancelShortlistApp(null)}
        title={easyMode ? 'Batalkan Calon Pilihan?' : 'Konfirmasi Batal Shortlist'}
      >
        {cancelShortlistApp && (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Apakah Anda yakin membatalkan{' '}
              <strong className="text-ink">{getApplicantName(cancelShortlistApp)}</strong> ({cancelShortlistApp.candidateCode}) dari daftar{' '}
              {easyMode ? 'Calon Pilihan' : 'Shortlist'}? Karena kontrak {escrowLabel} belum dimulai,
              status pelamar akan dikembalikan ke daftar pelamar biasa.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setCancelShortlistApp(null)}
                className="flex-1 min-h-[44px] rounded-[var(--radius-md)] border border-line bg-surface text-sm font-bold text-ink"
              >
                Tidak
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmCancelShortlist}
                className="flex-1 min-h-[44px] rounded-[var(--radius-md)] bg-rose-700 text-sm font-extrabold text-white hover:bg-rose-800"
              >
                {busy ? 'Memproses...' : 'Ya, Batalkan'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: DOUBLE CONFIRMATION BEFORE LOCKING ESCROW ON HIRE */}
      <Modal
        open={Boolean(hireConfirmTarget)}
        onClose={() => setHireConfirmTarget(null)}
        title={`Konfirmasi Ulang Buka ${escrowLabel}`}
        description="Periksa kembali ringkasan proyek dan dana agar tidak terjadi kesalahan."
      >
        {hireConfirmTarget && (() => {
          const { app, opp } = hireConfirmTarget;
          const bd = calculateEscrowBreakdown(opp.budgetMinor);
          return (
            <div className="space-y-4">
              <div className="rounded-[var(--radius-lg)] border border-line bg-subtle p-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-muted">Nama Talenta</span>
                  <span className="font-bold text-ink text-right">
                    {getApplicantName(app)} ({app.candidateCode})
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-muted">Judul Proyek</span>
                  <span className="font-bold text-ink text-right">{opp.title}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Nominal Dana</span>
                  <span className="font-bold text-ink tabular-nums">
                    {formatMoney(bd.grossAmountMinor, opp.currency, locale)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Biaya Admin Platform (10%)</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatMoney(bd.platformFeeMinor, opp.currency, locale)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 text-xs font-bold text-status-success-text">
                  <span>Status Dana Setelah Konfirmasi</span>
                  <span>Ditahan di {escrowLabel}</span>
                </div>
              </div>

              <label className="flex items-start gap-3 rounded-[var(--radius-md)] border border-brand/40 bg-canvas p-3.5 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={hireEscrowChecked}
                  onChange={(e) => setHireEscrowChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand"
                />
                <span>
                  <strong>Persetujuan Clickwrap (PP 71/2019 &amp; Pasal 1601b KUHPerdata):</strong>{' '}
                  Saya menyetujui kontrak pemborongan jasa berbasis deliverables ini (90% Direct
                  Payout ke Talenta, 10% biaya platform), termasuk pengingat tinjauan 24 jam &amp; 60 jam
                  sebelum auto-release 72 jam serta mediasi ODR (PP 80/2019).
                </span>
              </label>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setHireConfirmTarget(null)}
                  className="flex-1 min-h-[46px] rounded-[var(--radius-md)] border border-line bg-surface text-sm font-bold text-ink"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!hireEscrowChecked || busy}
                  onClick={handleConfirmHireWithEscrow}
                  className="flex-1 min-h-[46px] rounded-[var(--radius-md)] bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
                >
                  {busy ? 'Mengunci Dana...' : `Konfirmasi & Buka ${escrowLabel}`}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* MODAL: SHOPEE-STYLE DOUBLE VERIFICATION BEFORE RELEASING ESCROW */}
      <Modal
        open={Boolean(releaseConfirmContract)}
        onClose={() => setReleaseConfirmContract(null)}
        title={easyMode ? 'Konfirmasi Pekerjaan Selesai' : 'Verifikasi Akhir Pencairan Escrow'}
      >
        {releaseConfirmContract && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-status-warning-text/25 bg-status-warning-bg p-4 text-sm text-status-warning-text">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="font-semibold leading-relaxed">
                Pastikan hasil kerja sudah sesuai. Dana sebesar{' '}
                <strong>
                  {formatMoney(
                    releaseConfirmContract.netTalentMinor,
                    releaseConfirmContract.currency,
                    locale
                  )}
                </strong>{' '}
                (90% bersih) akan langsung diteruskan ke talenta dan{' '}
                <strong>tidak dapat ditarik kembali</strong>.
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-line bg-subtle p-3.5 text-xs space-y-1">
              <p className="font-bold text-ink">{releaseConfirmContract.title}</p>
              <p className="text-muted">Penerima: {releaseConfirmContract.talentName}</p>
              <p className="text-status-success-text font-semibold">
                Otomatis: +75 EXP untuk talenta & Sertifikat Penyelesaian Resmi diterbitkan.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setReleaseConfirmContract(null)}
                className="flex-1 min-h-[48px] rounded-[var(--radius-md)] border border-line bg-surface text-sm font-bold text-ink"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                data-testid="confirm-release-final-btn"
                disabled={busy}
                onClick={handleConfirmRelease}
                className="flex-1 min-h-[48px] rounded-[var(--radius-md)] bg-emerald-700 text-sm font-extrabold text-white hover:bg-emerald-800"
              >
                {busy ? 'Mencairkan...' : 'Ya, Selesai & Cairkan Dana'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: REQUEST REVISION */}
      <Modal
        open={Boolean(revisionContract)}
        onClose={() => setRevisionContract(null)}
        title="Minta Revisi Hasil Kerja"
        description="Dana tetap aman ditahan di Escrow dan pekerjaan kembali ke status Aktif untuk diperbaiki talenta."
      >
        {revisionContract && (
          <form onSubmit={handleSubmitRevision} className="space-y-4">
            <div>
              <label htmlFor="revision-note-input" className="block text-sm font-bold text-ink mb-1.5">
                Catatan Revisi (Wajib Diisi)
              </label>
              <textarea
                id="revision-note-input"
                rows={4}
                required
                value={revisionNote}
                onChange={(e) => setRevisionNote(e.target.value)}
                placeholder="Contoh: Mohon perbesar ukuran font harga di poster dan ubah warna tombol menjadi hijau olive..."
                className="w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setRevisionContract(null)}
                className="flex-1 min-h-[46px] rounded-[var(--radius-md)] border border-line bg-surface text-sm font-bold text-ink"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy || revisionNote.trim().length < 5}
                className="flex-1 min-h-[46px] rounded-[var(--radius-md)] bg-brand text-sm font-extrabold text-brand-fg hover:bg-brand-hover"
              >
                {busy ? 'Mengirim...' : 'Kirim Permintaan Revisi'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL: TWO-WAY DISPUTE / REPORT (EMPLOYER SIDE) */}
      {disputeContract && (
        <DisputeReportModal
          contract={disputeContract}
          role="employer"
          easyMode={easyMode}
          conversationId={
            conversations.find((c) => c.contractId === disputeContract.id)?.id
          }
          chatMessageCount={
            (
              messagesByConversation[
                conversations.find((c) => c.contractId === disputeContract.id)?.id || ''
              ] || []
            ).length
          }
          onClose={() => setDisputeContract(null)}
          onSubmit={async (payload) => {
            const res = await reportDispute(disputeContract.id, payload);
            if (res.ok) {
              setFeedback({
                type: 'success',
                text: 'Laporan diterima! Status berubah menjadi Dalam Peninjauan dan dana Escrow dibekukan sementara.',
              });
            }
            return res;
          }}
        />
      )}

      <EscrowDummyModal
        open={Boolean(dummyEscrowAction)}
        onClose={() => setDummyEscrowAction(null)}
        title={dummyEscrowAction?.title || 'Setoran Escrow TiMu'}
        subtitle={dummyEscrowAction?.subtitle}
        amountMinor={dummyEscrowAction?.amountMinor || 0}
        onConfirm={async () => {
          if (!dummyEscrowAction) return { ok: false };
          return dummyEscrowAction.run();
        }}
      />

      {/* MODAL: DELETE OPPORTUNITY PERMANENTLY */}
      <Modal
        open={Boolean(deleteOppTarget)}
        onClose={() => setDeleteOppTarget(null)}
        title="Hapus Proyek Secara Permanen"
      >
        {deleteOppTarget && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-lg)] border border-status-error-text/25 bg-status-error-bg p-4 text-sm text-status-error-text space-y-1.5">
              <p className="font-bold">Yakin ingin menghapus &ldquo;{deleteOppTarget.title}&rdquo;?</p>
              <p className="text-xs leading-relaxed">
                Proyek dan daftar pelamar terkait akan dihapus dari daftar UMKM maupun feed Talenta.
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteOppTarget(null)}
                className="flex-1"
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() => void handleConfirmDeleteOpportunity()}
                className="flex-1"
              >
                {busy ? 'Menghapus...' : 'Ya, Hapus Proyek'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
