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
  MapPin,
  Plus,
  SealCheck as BadgeCheck,
  ShieldCheck,
  ShieldWarning as ShieldAlert,
  Users,
  Warning as AlertTriangle,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import type {
  Application,
  CurrencyCode,
  EscrowContract,
  Opportunity,
  OpportunityType,
  WorkMode,
} from '../types/timu';
import {
  calculateEscrowBreakdown,
  canCancelOpportunityWithRefund,
  canCancelShortlist,
  canFileDispute,
  CAREER_FIELD_OPTIONS,
  formatMoney,
  formatQuotaLabel,
  getOpportunityPostTierLabel,
  getOpportunityPostTokenCost,
  getTokenPackPriceMinor,
  parseMajorToMinor,
  POST_PROJECT_TOKEN_COST,
  POST_TEAM_OR_HIRE_TOKEN_COST,
  TOKEN_PACKS,
} from '../lib/domain';
import { EscrowBreakdownBox } from '../components/EscrowBreakdownBox';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import {
  EscrowStatusBadge,
  OpportunityStatusBadge,
  WorkTypeBadge,
} from '../components/StatusBadge';
import { DisputeReportModal } from '../components/DisputeReportModal';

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
    opportunities,
    applications,
    contracts,
    blindTalents,
    conversations,
    messagesByConversation,
    publishOpportunity,
    confirmOpportunityEscrow,
    cancelOpportunityWithRefund,
    openApplicantChat,
    updateApplicationStatus,
    fundContract,
    requestRevision,
    reportDispute,
    releaseContract,
    buyTokenPack,
  } = useWorkspace();

  const isId = locale === 'id';
  const [activeTab, setActiveTab] = useState<'projects' | 'approvals' | 'contracts'>('projects');
  const [typeFilter, setTypeFilter] = useState<'all' | OpportunityType>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedOppId, setSelectedOppId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Project Form
  const [oppType, setOppType] = useState<OpportunityType>('escrow_gig');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deliverableScope, setDeliverableScope] = useState('');
  const [careerField, setCareerField] = useState<string>(CAREER_FIELD_OPTIONS[1]);
  const [workMode, setWorkMode] = useState<WorkMode>('onsite');
  const [city, setCity] = useState(employerProfile?.city || 'Bandung');
  const [budgetMajor, setBudgetMajor] = useState(currency === 'IDR' ? '300000' : '45');
  const [budgetCurrency, setBudgetCurrency] = useState<CurrencyCode>(currency);
  const [deadline, setDeadline] = useState('2026-12-28');
  const [quotaTotal, setQuotaTotal] = useState<number>(1);

  // Modals for Pre-Publish Escrow, Cancel & Refund, Shortlist Cancel, Hire Escrow Double-Confirm, Shopee Release, Revision, Dispute
  const [pendingEscrowOpp, setPendingEscrowOpp] = useState<Opportunity | null>(null);
  const [prePublishChecked, setPrePublishChecked] = useState(false);

  const [cancelRefundOpp, setCancelRefundOpp] = useState<Opportunity | null>(null);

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

  // Support Easy Mode shortcut /employer/projects?create=1
  useEffect(() => {
    if (searchParams.get('create') === '1') {
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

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

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const budgetMinor = parseMajorToMinor(budgetMajor, budgetCurrency);
    if (!title.trim() || !description.trim() || budgetMinor <= 0) {
      setFeedback({
        type: 'error',
        text: 'Lengkapi judul, deskripsi, dan nominal anggaran dengan benar.',
      });
      return;
    }

    setBusy(true);
    const res = await publishOpportunity({
      opportunityType: oppType,
      title: title.trim(),
      description: description.trim(),
      deliverableScope: deliverableScope.trim() || description.trim(),
      careerField,
      workMode,
      city: city.trim() || 'Bandung',
      timezone: employerProfile?.timezone || 'UTC+7',
      budgetMinor,
      currency: budgetCurrency,
      deadline,
      quotaTotal: Math.max(1, Math.min(20, quotaTotal)),
    });
    setBusy(false);

    if (!res.ok || !res.opportunity) {
      setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan draf proyek.' });
      return;
    }

    setTitle('');
    setDescription('');
    setDeliverableScope('');
    setQuotaTotal(1);
    setCreateOpen(false);
    // Pre-Publish Mandatory Escrow Lock: immediately open Escrow payment modal!
    setPrePublishChecked(false);
    setPendingEscrowOpp(res.opportunity);
  };

  const [modalTokenError, setModalTokenError] = useState<string | null>(null);
  const [quickTopUpBusy, setQuickTopUpBusy] = useState(false);

  const handleConfirmPrePublishEscrow = async () => {
    if (!pendingEscrowOpp || !prePublishChecked) return;
    const requiredTokens = getOpportunityPostTokenCost(pendingEscrowOpp);
    setBusy(true);
    setFeedback(null);
    setModalTokenError(null);
    const res = await confirmOpportunityEscrow(pendingEscrowOpp.id);
    setBusy(false);
    if (!res.ok) {
      if (res.insufficientTokens) {
        setModalTokenError(
          res.error || `Saldo Token tidak mencukupi (butuh ${requiredTokens} Token).`
        );
      } else {
        setFeedback({ type: 'error', text: res.error || 'Gagal mengonfirmasi pembayaran Escrow.' });
      }
      return;
    }
    setPendingEscrowOpp(null);
    setPrePublishChecked(false);
    setModalTokenError(null);
    setFeedback({
      type: 'success',
      text: easyMode
        ? `Dana sudah aman di Rekening Bersama dan ${requiredTokens} Token tayang terpotong! Pekerjaan Anda sekarang tayang dan bisa dilamar pekerja.`
        : `Pembayaran Escrow & pemotongan ${requiredTokens} Token berhasil! Status berubah menjadi Terbuka dan semua pelamar langsung terlihat.`,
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

  const handleConfirmHireWithEscrow = async () => {
    if (!hireConfirmTarget || !hireEscrowChecked) return;
    const { app, opp } = hireConfirmTarget;
    setBusy(true);
    setFeedback(null);

    // No extra token deduction: applicants on 5-Token posted jobs are already open
    const existingConv = conversations.find(
      (c) => c.employerId === profile?.id && c.talentId === app.talentId
    );

    await updateApplicationStatus(app.id, 'hired');
    const fundRes = await fundContract({
      conversationId: existingConv?.id,
      opportunityId: opp.id,
      talentId: app.talentId,
      title: opp.title,
      scopeSummary: opp.deliverableScope,
      grossAmountMinor: opp.budgetMinor,
      currency: opp.currency,
    });
    setBusy(false);

    if (!fundRes.ok) {
      setFeedback({ type: 'error', text: fundRes.error || 'Gagal mengunci dana Escrow.' });
      return;
    }

    setHireConfirmTarget(null);
    setHireEscrowChecked(false);
    setSelectedOppId(null);
    setFeedback({
      type: 'success',
      text: easyMode
        ? `${getApplicantName(app)} resmi dipilih dan dana ditahan di Rekening Bersama Aman. Pekerjaan kini berstatus Aktif.`
        : `${getApplicantName(app)} resmi di-hire dan dana ditahan di Escrow (tanpa potongan token tambahan). Status proyek kini Aktif.`,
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

        {/* 3 Clear Tabs: Proyek Saya | Menunggu Persetujuan | Kontrak & Talenta */}
        <div role="tablist" className="inline-flex flex-wrap rounded-xl bg-subtle p-1 gap-1">
          <button
            type="button"
            role="tab"
            data-testid="tab-employer-projects"
            aria-selected={activeTab === 'projects'}
            onClick={() => setActiveTab('projects')}
            className={`min-h-[42px] rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'projects'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            {projectWord} ({totalMyOppCount})
          </button>
          <button
            type="button"
            role="tab"
            data-testid="tab-employer-approvals"
            aria-selected={activeTab === 'approvals'}
            onClick={() => setActiveTab('approvals')}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'approvals'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            <span>{easyMode ? 'Periksa Hasil Kerja' : 'Menunggu Persetujuan'}</span>
            {awaitingApprovalContracts.length > 0 && (
              <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-indigo-600 px-1.5 py-0.5 text-[11px] font-extrabold text-white tabular-nums">
                {awaitingApprovalContracts.length}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            data-testid="tab-employer-contracts"
            aria-selected={activeTab === 'contracts'}
            onClick={() => setActiveTab('contracts')}
            className={`min-h-[42px] rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'contracts'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            {easyMode
              ? `Kontrak & Pekerja (${employerContracts.length})`
              : `Kontrak & Talenta (${employerContracts.length + unlockedTalents.length})`}
          </button>
        </div>
      </div>

      {/* Urgent Banner if any deliverable is waiting for Shopee-style approval */}
      {awaitingApprovalContracts.length > 0 && activeTab !== 'approvals' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-500/50 bg-indigo-50 px-5 py-4 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100">
          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden="true" />
            <p className="text-sm font-bold">
              Ada {awaitingApprovalContracts.length} hasil kerja menunggu persetujuan Anda (batas pemeriksaan 3x24 jam).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('approvals')}
            className="min-h-[40px] rounded-xl bg-indigo-600 px-4 text-xs font-extrabold text-white hover:bg-indigo-700"
          >
            Periksa Sekarang →
          </button>
        </div>
      )}

      {/* Primary Create Project Trigger */}
      <button
        type="button"
        data-testid="open-create-project-btn"
        onClick={() => setCreateOpen(true)}
        className="flex w-full min-h-[68px] items-center justify-between gap-4 rounded-[20px] border-2 border-dashed border-line-strong bg-surface px-5 py-4 text-left transition-colors hover:border-brand hover:bg-subtle/60"
      >
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold text-gold-fg">
            <Plus className="h-6 w-6 stroke-[2.25]" aria-hidden="true" />
          </span>
          <div>
            <span className="block text-sm font-extrabold text-ink">
              {easyMode ? 'Buat Pekerjaan Baru' : 'Buat Proyek / Lowongan Baru'}
            </span>
            <span className="text-xs text-muted">
              {easyMode
                ? 'Dana disetor ke Rekening Bersama Aman sebelum pekerjaan ditayangkan.'
                : 'Mendukung Proyek, Part-Time, & Full-Time · Kuota Individu/Tim · Escrow Wajib Pra-Tayang.'}
            </span>
          </div>
        </div>
        <span className="hidden sm:inline-flex shrink-0 rounded-full bg-gold-soft px-3 py-1 text-xs font-bold text-gold-soft-fg">
          {escrowLabel}
        </span>
      </button>

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl px-4 py-3 text-sm font-semibold ${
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
          {/* Unified Work Type Filter */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'Semua Tipe' },
                { id: 'escrow_gig', label: 'Proyek' },
                { id: 'part_time', label: 'Part-Time' },
                { id: 'full_time', label: 'Full-Time' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTypeFilter(chip.id)}
                className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                  typeFilter === chip.id
                    ? 'border-brand bg-brand text-brand-fg'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {myOpportunities.length === 0 ? (
              <div className="col-span-full rounded-[20px] border border-line bg-surface p-10 text-center space-y-3">
                <h2 className="type-h2 text-ink">Belum ada {projectWord.toLowerCase()} di kategori ini</h2>
                <p className="text-sm text-muted">
                  Buat {projectWord.toLowerCase()} pertama Anda dan amankan dana di {escrowLabel} agar tampil ke talenta.
                </p>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="min-h-[46px] rounded-xl bg-gold px-5 text-sm font-extrabold text-gold-fg"
                >
                  Buat {projectWord} Baru
                </button>
              </div>
            ) : (
              myOpportunities.map((opp) => {
                const oppApps = applications.filter((a) => a.opportunityId === opp.id);
                const appCount = oppApps.length;
                const canRefund = canCancelOpportunityWithRefund(opp);
                return (
                  <div
                    key={opp.id}
                    className="flex flex-col justify-between rounded-[20px] border border-line bg-surface p-5 sm:p-6 transition-all hover:border-line-strong hover:shadow-card"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <OpportunityStatusBadge status={opp.status} easyMode={easyMode} />
                          <WorkTypeBadge type={opp.opportunityType} easyMode={easyMode} />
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
                          className="mt-3.5 rounded-xl border border-brand/25 bg-subtle/80 p-3 space-y-2"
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
                          className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gold px-4 text-xs font-extrabold text-gold-fg hover:bg-gold-hover"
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
                        <div className="flex items-center gap-2">
                          {canRefund && (
                            <button
                              type="button"
                              onClick={() => setCancelRefundOpp(opp)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-200"
                            >
                              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {opp.status === 'open' ? 'Batalkan & Refund' : 'Batalkan'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid={`manage-opp-${opp.id}`}
                            onClick={() => setSelectedOppId(opp.id)}
                            className="inline-flex min-h-[38px] items-center rounded-xl bg-subtle px-3.5 text-xs font-bold text-ink hover:bg-line"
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
            <div className="rounded-[20px] border border-line bg-surface p-10 text-center space-y-2">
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
                className="rounded-[22px] border-2 border-indigo-500/40 bg-surface p-5 sm:p-6 space-y-5 shadow-card"
              >
                {/* Shopee-style Top Status Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-500/35 bg-indigo-50 px-4 py-3 text-xs font-bold text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100">
                  <span className="inline-flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden="true" />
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
                <div className="rounded-2xl border border-line bg-canvas p-4 space-y-2.5">
                  <p className="text-xs font-bold text-ink">Catatan & Tautan Hasil Kerja dari Pekerja:</p>
                  <p className="text-sm text-ink leading-relaxed">
                    {ctr.deliverableNote || 'Pekerja telah menyerahkan hasil akhir.'}
                  </p>
                  {ctr.deliverableUrl && (
                    <a
                      href={ctr.deliverableUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-brand/30 bg-surface px-4 text-xs font-extrabold text-brand hover:bg-subtle"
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
                    className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-extrabold text-white hover:bg-emerald-800 transition-colors"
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
                    className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 border-rose-600 bg-rose-50 px-5 text-sm font-extrabold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-200 transition-colors"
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
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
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
            <div className="rounded-[20px] border border-line bg-surface p-10 text-center space-y-3">
              <h2 className="type-h2 text-ink">Belum ada kontrak atau pekerja terpilih</h2>
              <p className="text-sm text-muted">
                Pilih pekerja di menu Cari Pekerja untuk mulai berdiskusi dan mengunci dana di {escrowLabel}.
              </p>
              <button
                type="button"
                onClick={() => navigate('/employer/discover')}
                className="min-h-[46px] rounded-xl bg-gold px-5 text-sm font-extrabold text-gold-fg"
              >
                Cari Pekerja Sekarang
              </button>
            </div>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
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
                    <div className="rounded-xl border border-rose-500/40 bg-rose-50 p-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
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
                    {ctr.escrowStatus === 'deliverable_submitted' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setReleaseConfirmContract(ctr)}
                          className="min-h-[42px] rounded-xl bg-emerald-700 px-4 text-xs font-extrabold text-white hover:bg-emerald-800"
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
                          className="min-h-[42px] rounded-xl border border-line-strong bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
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
                        className="min-h-[42px] rounded-xl border border-rose-500/50 bg-rose-50 px-3.5 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-200"
                      >
                        {easyMode ? 'Laporkan Masalah' : 'Ajukan Pengembalian / Report'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('/employer/chat')}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-3.5 text-xs font-bold text-ink hover:bg-subtle"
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
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-4 text-xs font-bold text-ink hover:bg-subtle"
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

      {/* DRAWER: CREATE PROJECT (with Quota & Work Type -> triggers Pre-Publish Mandatory Escrow) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        variant="drawer"
        title={easyMode ? 'Buat Pekerjaan Baru' : 'Buat Proyek / Lowongan Baru'}
        description={
          easyMode
            ? 'Setelah formulir disimpan, Anda akan diminta menyetor dana ke Rekening Bersama Aman sebelum pekerjaan tayang.'
            : 'Proyek tersimpan sebagai Menunggu Pembayaran hingga dana Escrow dikonfirmasi, agar pelamar dijamin aman.'
        }
      >
        <form onSubmit={handleCreateDraft} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="opp-type" className="block text-xs font-bold text-ink mb-1.5">
                Tipe Pekerjaan
              </label>
              <select
                id="opp-type"
                value={oppType}
                onChange={(e) => setOppType(e.target.value as OpportunityType)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink"
              >
                <option value="escrow_gig">Proyek</option>
                <option value="part_time">Part-Time</option>
                <option value="full_time">Full-Time</option>
              </select>
            </div>

            <div>
              <label htmlFor="opp-quota" className="block text-xs font-bold text-ink mb-1.5">
                Kuota Talenta (Orang)
              </label>
              <input
                id="opp-quota"
                type="number"
                min={1}
                max={20}
                value={quotaTotal}
                onChange={(e) => setQuotaTotal(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink tabular-nums"
              />
              <p className="mt-1 text-[11px] font-semibold text-muted">
                {quotaTotal === 1 ? 'Individu (1 Orang)' : `Tim (${quotaTotal} Orang)`}
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="opp-title" className="block text-xs font-bold text-ink mb-1.5">
              Judul {projectWord}
            </label>
            <input
              id="opp-title"
              type="text"
              required
              placeholder="Contoh: Desain stiker kemasan kopi & banner promo"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="opp-field" className="block text-xs font-bold text-ink mb-1.5">
                Bidang Keahlian
              </label>
              <select
                id="opp-field"
                value={careerField}
                onChange={(e) => setCareerField(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink"
              >
                {CAREER_FIELD_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="opp-mode" className="block text-xs font-bold text-ink mb-1.5">
                Mode Kerja
              </label>
              <select
                id="opp-mode"
                value={workMode}
                onChange={(e) => setWorkMode(e.target.value as WorkMode)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink"
              >
                <option value="onsite">On-site (Di Lokasi)</option>
                <option value="hybrid">Hybrid</option>
                <option value="remote">Remote (Jarak Jauh)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="opp-budget" className="block text-xs font-bold text-ink mb-1.5">
                Nominal Anggaran / Gaji
              </label>
              <input
                id="opp-budget"
                type="number"
                min={1}
                required
                value={budgetMajor}
                onChange={(e) => setBudgetMajor(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="opp-curr" className="block text-xs font-bold text-ink mb-1.5">
                Mata Uang
              </label>
              <select
                id="opp-curr"
                value={budgetCurrency}
                onChange={(e) => setBudgetCurrency(e.target.value as CurrencyCode)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-2.5 text-sm text-ink"
              >
                <option value="IDR">IDR</option>
                <option value="USD">USD</option>
                <option value="SGD">SGD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="opp-city" className="block text-xs font-bold text-ink mb-1.5">
                Kota
              </label>
              <input
                id="opp-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink"
              />
            </div>
            <div>
              <label htmlFor="opp-deadline" className="block text-xs font-bold text-ink mb-1.5">
                Batas Waktu
              </label>
              <input
                id="opp-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink"
              />
            </div>
          </div>

          <div>
            <label htmlFor="opp-desc" className="block text-xs font-bold text-ink mb-1.5">
              Deskripsi & Hasil Kerja yang Diharapkan
            </label>
            <textarea
              id="opp-desc"
              rows={3}
              required
              placeholder="Jelaskan detail pekerjaan, format file akhir, dan target waktu..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </div>

          <EscrowBreakdownBox
            grossAmountMinor={parseMajorToMinor(budgetMajor, budgetCurrency)}
            currency={budgetCurrency}
          />

          {(() => {
            const draftTokenCost = getOpportunityPostTokenCost({ opportunityType: oppType, quotaTotal });
            const draftTierLabel = getOpportunityPostTierLabel({ opportunityType: oppType, quotaTotal }, isId);
            return (
              <>
                <div
                  data-testid="create-project-token-summary"
                  className="rounded-xl border border-gold/50 bg-gold-soft px-3.5 py-2.5 text-xs text-gold-soft-fg space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 font-extrabold">
                    <span>Biaya Tayang · {draftTierLabel}</span>
                    <span className="tabular-nums">{draftTokenCost} Token</span>
                  </div>
                  <p className="opacity-90 leading-relaxed">
                    <strong>{POST_PROJECT_TOKEN_COST} Token</strong> untuk Proyek Satuan (1 orang) ·{' '}
                    <strong>{POST_TEAM_OR_HIRE_TOKEN_COST} Token</strong> untuk Part-Time, Full-Time, atau Proyek Tim (&gt;1 orang).
                    Sudah termasuk <strong>akses terbuka ke semua profil &amp; chat pelamar</strong> (saldo saat ini:{' '}
                    <strong>{employerProfile?.tokenBalance ?? 0} Token</strong>).
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  data-testid="submit-create-project-btn"
                  className="w-full min-h-[50px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
                >
                  {busy
                    ? 'Menyimpan...'
                    : `Lanjut ke Pembayaran ${escrowLabel} (${draftTokenCost} Token) →`}
                </button>
              </>
            );
          })()}
        </form>
      </Modal>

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
          const bd = calculateEscrowBreakdown(pendingEscrowOpp.budgetMinor);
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
              <div className="rounded-2xl border border-line bg-subtle p-4 space-y-2 text-sm">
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
              <div className="rounded-2xl border border-line bg-canvas p-4 space-y-2 text-sm">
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
                  <span className="text-muted">Dana {escrowLabel} Proyek</span>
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
              <div className="rounded-xl bg-subtle px-3.5 py-2.5 text-xs text-muted leading-relaxed">
                <strong className="text-ink">Transparansi Pembatalan:</strong> Jika proyek dibatalkan sebelum ada pekerja,{' '}
                <strong className="text-ink">100% Dana {escrowLabel} dikembalikan</strong>. Biaya tayang{' '}
                <strong className="text-ink">{requiredTokens} Token bersifat non-refundable</strong> (sudah termasuk akses terbuka semua pelamar; tidak hangus jika masih draf).
              </div>

              {/* Insufficient Token Quick Top-Up Box */}
              {(!hasEnoughTokens || modalTokenError) && (
                <div
                  role="alert"
                  data-testid="insufficient-tokens-box"
                  className="rounded-2xl border border-rose-500/40 bg-rose-50 p-4 space-y-3 text-rose-900 dark:bg-rose-950/60 dark:text-rose-100"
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
                    className="w-full min-h-[44px] rounded-xl bg-gold px-4 text-xs font-extrabold text-gold-fg hover:bg-gold-hover shadow-xs"
                  >
                    {quickTopUpBusy
                      ? 'Memproses Pembelian Token...'
                      : `Beli Paket ${recommendedPack.tokens} Token (${formatMoney(recommendedPackPrice, currency, locale)})`}
                  </button>
                </div>
              )}

              <label className="flex items-start gap-3 rounded-xl border border-brand/40 bg-subtle p-3.5 text-xs font-semibold text-ink cursor-pointer">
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
                  className="flex-1 min-h-[46px] rounded-xl border border-line bg-surface text-xs font-bold text-muted hover:text-ink"
                >
                  Bayar Nanti (Tetap Draf)
                </button>
                <button
                  type="button"
                  data-testid="confirm-prepublish-escrow-btn"
                  disabled={!prePublishChecked || busy || !hasEnoughTokens}
                  onClick={handleConfirmPrePublishEscrow}
                  className="flex-1 min-h-[46px] rounded-xl bg-gold text-xs font-extrabold text-gold-fg hover:bg-gold-hover"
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
            <div className="rounded-2xl border border-rose-500/40 bg-rose-50 p-4 text-sm text-rose-900 dark:bg-rose-950/50 dark:text-rose-200 space-y-1.5">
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
                className="flex-1 min-h-[44px] rounded-xl border border-line bg-surface text-sm font-bold text-ink"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmCancelRefund}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-700 text-sm font-extrabold text-white hover:bg-rose-800"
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
              <div className="rounded-2xl border border-amber-500/50 bg-amber-50 p-4 text-xs text-amber-950 dark:bg-amber-950/60 dark:text-amber-100 space-y-2.5">
                <p className="font-bold">
                  Proyek masih berstatus Menunggu Pembayaran dan belum terlihat oleh talenta.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPrePublishChecked(false);
                    setPendingEscrowOpp(selectedOpp);
                  }}
                  className="min-h-[40px] rounded-xl bg-gold px-4 text-xs font-extrabold text-gold-fg"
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
                  <div key={ctr.id} className="rounded-2xl border border-line bg-subtle p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-ink">{ctr.talentName}</span>
                      <EscrowStatusBadge status={ctr.escrowStatus} easyMode={easyMode} />
                    </div>
                    {ctr.deliverableUrl && (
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
                          className="flex-1 min-h-[42px] rounded-xl bg-emerald-700 text-xs font-extrabold text-white hover:bg-emerald-800"
                        >
                          {easyMode ? 'Pekerjaan Selesai' : 'Proyek Selesai'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDisputeContract(ctr)}
                          className="min-h-[42px] rounded-xl border border-rose-500/50 bg-rose-50 px-3 text-xs font-bold text-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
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
                <span className="rounded-full bg-status-success-bg px-2.5 py-0.5 text-[11px] font-bold text-status-success-text">
                  Identitas Terbuka Penuh (Termasuk {getOpportunityPostTokenCost(selectedOpp)} Token)
                </span>
              </div>

              <div className="rounded-xl border border-brand/25 bg-subtle px-3.5 py-2.5 text-xs text-muted leading-relaxed">
                Karena {getOpportunityPostTierLabel(selectedOpp, isId).toLowerCase()} ini ditayangkan dengan{' '}
                <strong className="text-ink">{getOpportunityPostTokenCost(selectedOpp)} Token</strong>, nama lengkap, portofolio, dan ruang chat seluruh pelamar langsung terbuka tanpa biaya token tambahan.
              </div>

              {selectedApps.length === 0 ? (
                <p className="rounded-xl bg-subtle p-4 text-center text-sm text-muted">
                  Belum ada pelamar untuk proyek ini.
                </p>
              ) : (
                selectedApps.map((app) => {
                  const applicantName = getApplicantName(app);
                  const hasActiveContract = employerContracts.some(
                    (c) =>
                      c.opportunityId === app.opportunityId &&
                      c.talentId === app.talentId &&
                      c.escrowStatus !== 'refunded'
                  );
                  const canCancelThisShortlist = canCancelShortlist(app.status, hasActiveContract);
                  return (
                    <div
                      key={app.id}
                      data-testid={`applicant-card-${app.id}`}
                      className="rounded-2xl border border-line bg-surface p-4 space-y-3"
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
                                  className="inline-flex items-center gap-0.5 rounded-full bg-status-success-bg px-1.5 py-0.5 text-[10px] font-bold text-status-success-text"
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

                        <span className="shrink-0 rounded-full bg-subtle px-2.5 py-0.5 text-xs font-bold text-ink">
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
                      <p className="rounded-xl bg-canvas px-3 py-2.5 text-xs leading-relaxed text-ink/90">
                        “{app.pitch}”
                      </p>

                      {/* Direct Portfolio & Free Chat Bar */}
                      <div className="flex flex-wrap items-center gap-2">
                        {app.portfolioLink && (
                          <a
                            href={app.portfolioLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 text-xs font-bold text-brand hover:bg-subtle"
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
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-brand/35 bg-surface px-3 text-xs font-bold text-brand hover:bg-subtle"
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{easyMode ? 'Kirim Pesan (Gratis)' : 'Chat Pelamar (Gratis)'}</span>
                        </button>
                      </div>

                      {/* Shortlist & Hire Action Row */}
                      <div className="flex flex-wrap gap-2 border-t border-line pt-2.5">
                        {app.status === 'applied' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => updateApplicationStatus(app.id, 'shortlisted')}
                            className="flex-1 min-h-[42px] rounded-xl border border-line-strong text-xs font-bold text-ink hover:bg-subtle"
                          >
                            {easyMode ? 'Simpan Calon Pilihan' : 'Shortlist'}
                          </button>
                        )}
                        {canCancelThisShortlist && (
                          <button
                            type="button"
                            data-testid={`cancel-shortlist-${app.id}`}
                            disabled={busy}
                            onClick={() => setCancelShortlistApp(app)}
                            className="flex-1 min-h-[42px] rounded-xl border border-rose-500/40 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-200"
                          >
                            {easyMode ? 'Batal Calon Pilihan' : 'Batal Shortlist'}
                          </button>
                        )}
                        {app.status !== 'hired' ? (
                          <button
                            type="button"
                            data-testid={`hire-applicant-${app.id}`}
                            disabled={busy || selectedOpp.status === 'pending_payment'}
                            onClick={() => {
                              setHireEscrowChecked(false);
                              setHireConfirmTarget({ app, opp: selectedOpp });
                            }}
                            className="flex-1 min-h-[42px] rounded-xl bg-gold px-3 text-xs font-extrabold text-gold-fg hover:bg-gold-hover"
                          >
                            {easyMode ? 'Pilih & Kunci Dana' : 'Hire & Buka Escrow'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleOpenApplicantChat(app)}
                            className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1 rounded-xl bg-brand text-xs font-bold text-brand-fg"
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
                className="flex-1 min-h-[44px] rounded-xl border border-line bg-surface text-sm font-bold text-ink"
              >
                Tidak
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmCancelShortlist}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-700 text-sm font-extrabold text-white hover:bg-rose-800"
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
              <div className="rounded-2xl border border-line bg-subtle p-4 space-y-2 text-sm">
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

              <label className="flex items-start gap-3 rounded-xl border border-brand/40 bg-canvas p-3.5 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={hireEscrowChecked}
                  onChange={(e) => setHireEscrowChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand"
                />
                <span>
                  {easyMode
                    ? 'Saya yakin membuka Rekening Bersama Aman untuk pekerjaan ini.'
                    : 'Saya yakin membuka Escrow untuk proyek ini.'}
                </span>
              </label>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setHireConfirmTarget(null)}
                  className="flex-1 min-h-[46px] rounded-xl border border-line bg-surface text-sm font-bold text-ink"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!hireEscrowChecked || busy}
                  onClick={handleConfirmHireWithEscrow}
                  className="flex-1 min-h-[46px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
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
            <div className="flex items-start gap-3 rounded-2xl border border-amber-500/50 bg-amber-50 p-4 text-sm text-amber-950 dark:bg-amber-950/60 dark:text-amber-100">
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
            <div className="rounded-xl border border-line bg-subtle p-3.5 text-xs space-y-1">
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
                className="flex-1 min-h-[48px] rounded-xl border border-line bg-surface text-sm font-bold text-ink"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                data-testid="confirm-release-final-btn"
                disabled={busy}
                onClick={handleConfirmRelease}
                className="flex-1 min-h-[48px] rounded-xl bg-emerald-700 text-sm font-extrabold text-white hover:bg-emerald-800"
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
                className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setRevisionContract(null)}
                className="flex-1 min-h-[46px] rounded-xl border border-line bg-surface text-sm font-bold text-ink"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy || revisionNote.trim().length < 5}
                className="flex-1 min-h-[46px] rounded-xl bg-brand text-sm font-extrabold text-brand-fg hover:bg-brand-hover"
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
    </div>
  );
};
