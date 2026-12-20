import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowSquareOut as ExternalLink,
  Briefcase,
  Certificate as Award,
  ChatCircle as MessageCircle,
  CheckCircle as CheckCircle2,
  Clock,
  FileText,
  MagnifyingGlass as Search,
  ShieldWarning as ShieldAlert,
  UploadSimple as Upload,
  Users,
  Warning as AlertTriangle,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { ApplicationStatus, EscrowContract } from '../types/timu';
import {
  canFileDispute,
  canTalentSubmitDeliverable,
  formatMoney,
  formatQuotaLabel,
  isSafeExternalUrl,
} from '../lib/domain';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { EscrowStatusBadge, WorkTypeBadge } from '../components/StatusBadge';
import { DisputeReportModal } from '../components/DisputeReportModal';
import { ChatPage } from './ChatPage';

type MyProjectTab = 'active' | 'applications' | 'completed' | 'chat';

interface TalentMyProjectsPageProps {
  initialTab?: MyProjectTab;
}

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

const APPLICATION_STATUS_STYLE: Record<
  ApplicationStatus,
  { label: string; badgeClass: string }
> = {
  applied: {
    label: 'Lamaran Terkirim',
    badgeClass: 'bg-brand-soft text-brand border-brand/25',
  },
  shortlisted: {
    label: 'Masuk Shortlist',
    badgeClass: 'bg-status-warning-bg text-status-warning-text border-status-warning-text/25',
  },
  hired: {
    label: 'Diterima',
    badgeClass: 'bg-status-success-bg text-status-success-text border-status-success-text/25',
  },
  closed: {
    label: 'Ditutup',
    badgeClass: 'bg-subtle text-muted border-line',
  },
};

export const TalentMyProjectsPage: React.FC<TalentMyProjectsPageProps> = ({
  initialTab = 'active',
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    locale,
    easyMode,
    loading,
    error,
    retryLoad,
    profile,
    opportunities,
    applications,
    contracts,
    certificates,
    conversations,
    messagesByConversation,
    submitDeliverable,
    reportDispute,
    acceptContract,
    declineContract,
  } = useWorkspace();

  const isId = locale === 'id';
  const queryTab = searchParams.get('tab') as MyProjectTab | null;
  const queryConv = searchParams.get('conv');

  const [tab, setTab] = useState<MyProjectTab>(
    queryTab && ['active', 'applications', 'completed', 'chat'].includes(queryTab)
      ? queryTab
      : initialTab
  );
  const [focusedConvId, setFocusedConvId] = useState<string | null>(queryConv);

  // Deliverable submission modal state
  const [deliverableContract, setDeliverableContract] = useState<EscrowContract | null>(null);
  const [deliverableUrl, setDeliverableUrl] = useState('');
  const [deliverableNote, setDeliverableNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Two-way dispute modal state
  const [disputeContract, setDisputeContract] = useState<EscrowContract | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (queryTab && ['active', 'applications', 'completed', 'chat'].includes(queryTab)) {
      setTab(queryTab);
    } else if (initialTab === 'chat') {
      setTab('chat');
    }
    if (queryConv) {
      setFocusedConvId(queryConv);
    }
  }, [queryTab, queryConv, initialTab]);

  const myContracts = useMemo(
    () => contracts.filter((c) => c.talentId === profile?.id),
    [contracts, profile?.id]
  );

  const activeContracts = useMemo(
    () =>
      myContracts.filter(
        (c) =>
          c.escrowStatus !== 'released' &&
          c.escrowStatus !== 'refunded' &&
          c.escrowStatus !== 'cancelled'
      ),
    [myContracts]
  );

  const completedContracts = useMemo(
    () =>
      myContracts.filter(
        (c) =>
          c.escrowStatus === 'released' ||
          c.escrowStatus === 'refunded' ||
          c.escrowStatus === 'cancelled'
      ),
    [myContracts]
  );

  const myApplications = useMemo(
    () => applications.filter((a) => a.talentId === profile?.id),
    [applications, profile?.id]
  );

  const myConversations = useMemo(
    () => conversations.filter((c) => c.talentId === profile?.id),
    [conversations, profile?.id]
  );

  const handleTabChange = (nextTab: MyProjectTab, convId?: string | null) => {
    setTab(nextTab);
    if (convId) {
      setFocusedConvId(convId);
      setSearchParams({ tab: nextTab, conv: convId }, { replace: true });
    } else {
      setSearchParams(nextTab === 'active' ? {} : { tab: nextTab }, { replace: true });
    }
  };

  const openProjectChat = (contract?: EscrowContract, employerId?: string) => {
    let targetConvId: string | null = null;
    if (contract) {
      const byContract = myConversations.find((c) => c.contractId === contract.id);
      const byEmployer = myConversations.find((c) => c.employerId === contract.employerId);
      targetConvId = byContract?.id || byEmployer?.id || myConversations[0]?.id || null;
    } else if (employerId) {
      const byEmployer = myConversations.find((c) => c.employerId === employerId);
      targetConvId = byEmployer?.id || myConversations[0]?.id || null;
    }
    handleTabChange('chat', targetConvId);
  };

  const handleOfferResponse = async (contract: EscrowContract, accept: boolean) => {
    setActionBusy(true);
    setFeedback(null);
    const res = accept
      ? await acceptContract(contract.id)
      : await declineContract(contract.id);
    setActionBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Offer tidak dapat diproses.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: accept
        ? 'Offer diterima. Menunggu UMKM membayar dana ke Rekening Bersama.'
        : 'Offer ditolak. Tidak ada dana yang ditarik.',
    });
  };

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverableContract || !deliverableUrl.trim()) return;
    if (deliverableNote.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Mohon isi catatan hasil kerja minimal 5 karakter.' });
      return;
    }
    setActionBusy(true);
    const res = await submitDeliverable(
      deliverableContract.id,
      deliverableUrl.trim(),
      deliverableNote.trim()
    );
    setActionBusy(false);
    if (res.ok) {
      setDeliverableContract(null);
      setDeliverableNote('');
      setFeedback({
        type: 'success',
        text: 'Hasil kerja terkirim! UMKM memiliki batas 3x24 jam untuk memeriksa dan mencairkan dana Escrow.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim hasil kerja.' });
    }
  };

  if (loading && !profile) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const escrowWord = easyMode ? 'Rekening Bersama Aman' : 'Escrow';

  const disputeConv = disputeContract
    ? myConversations.find(
        (c) => c.contractId === disputeContract.id || c.employerId === disputeContract.employerId
      )
    : undefined;
  const disputeMsgCount = disputeConv ? (messagesByConversation[disputeConv.id]?.length ?? 0) : 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="type-h1 text-ink">
            {easyMode ? 'Pekerjaan Saya' : isId ? 'Proyek Saya' : 'My Projects'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {easyMode
              ? 'Pantau pekerjaan berjalan, lamaran, dan pesan dengan UMKM di satu tempat.'
              : isId
                ? 'Pantau kontrak Escrow berjalan, status lamaran, riwayat selesai, dan Chat TiMu langsung di satu tempat.'
                : 'Track active Escrow contracts, applications, completed work, and direct TiMu Chat in one place.'}
          </p>
        </div>

        <Link
          to="/talent/opportunities"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] border border-line bg-surface px-4 text-sm font-bold text-ink hover:bg-subtle transition-colors"
        >
          <Search className="h-4 w-4 text-brand" aria-hidden="true" />
          {easyMode ? 'Cari Pekerjaan Baru' : isId ? 'Cari Proyek Baru' : 'Find New Projects'}
        </Link>
      </div>

      {/* Feedback Banner */}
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

      {/* Segmented Navigation Tabs (includes embedded Chat tab!) */}
      <div
        role="tablist"
        aria-label={isId ? 'Menu Proyek Saya' : 'My Projects Navigation'}
        className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-lg)] bg-subtle p-1.5 w-fit max-w-full"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'active'}
          data-testid="my-projects-tab-active"
          onClick={() => handleTabChange('active')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-md)] px-4 text-sm font-bold transition-colors ${
            tab === 'active'
              ? 'bg-surface text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <Briefcase className="h-4 w-4" aria-hidden="true" />
          {easyMode ? 'Berjalan' : isId ? 'Proyek Berjalan' : 'Active'}
          <span className="rounded-[var(--radius-sm)] bg-brand/15 px-2 py-0.5 text-[11px] font-extrabold text-brand tabular-nums">
            {activeContracts.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'applications'}
          data-testid="my-projects-tab-applications"
          onClick={() => handleTabChange('applications')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-md)] px-4 text-sm font-bold transition-colors ${
            tab === 'applications'
              ? 'bg-surface text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          {isId ? 'Lamaran Saya' : 'Applications'}
          <span className="rounded-[var(--radius-sm)] bg-line/60 px-2 py-0.5 text-[11px] font-extrabold text-ink tabular-nums">
            {myApplications.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'completed'}
          data-testid="my-projects-tab-completed"
          onClick={() => handleTabChange('completed')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-md)] px-4 text-sm font-bold transition-colors ${
            tab === 'completed'
              ? 'bg-surface text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {isId ? 'Selesai' : 'Completed'}
          <span className="rounded-[var(--radius-sm)] bg-line/60 px-2 py-0.5 text-[11px] font-extrabold text-ink tabular-nums">
            {completedContracts.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'chat'}
          data-testid="my-projects-tab-chat"
          onClick={() => handleTabChange('chat')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[var(--radius-md)] px-4 text-sm font-bold transition-colors ${
            tab === 'chat'
              ? 'bg-brand text-brand-fg shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          {easyMode ? 'Pesan UMKM' : 'Chat Proyek'}
          {myConversations.length > 0 && (
            <span
              className={`rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                tab === 'chat'
                  ? 'bg-white/20 text-white'
                  : 'bg-gold text-gold-fg'
              }`}
            >
              {myConversations.length}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: ACTIVE PROJECTS */}
      {tab === 'active' && (
        <div className="space-y-4">
          {activeContracts.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-line bg-surface p-10 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-subtle text-brand">
                <Briefcase className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="text-base font-extrabold text-ink">
                Belum ada proyek berjalan saat ini
              </h2>
              <p className="mx-auto max-w-md text-sm text-muted">
                Lamar proyek ber-Escrow di halaman Cari Proyek, atau cek pesan UMKM melalui tab Chat Proyek di atas.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link
                  to="/talent/opportunities"
                  className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] bg-gold px-5 text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
                >
                  Cari Proyek Terbuka
                </Link>
                {myConversations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleTabChange('chat')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] border border-line bg-surface px-4 text-sm font-bold text-ink hover:bg-subtle"
                  >
                    <MessageCircle className="h-4 w-4 text-brand" aria-hidden="true" />
                    Buka Chat Proyek ({myConversations.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            activeContracts.map((contract) => {
              const canSubmit = canTalentSubmitDeliverable(contract.escrowStatus);
              const latestRevision =
                contract.revisionNotes?.[contract.revisionNotes.length - 1];

              return (
                <article
                  key={contract.id}
                  className="rounded-[var(--radius-lg)] border border-line bg-surface p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <EscrowStatusBadge
                          status={contract.escrowStatus}
                          easyMode={easyMode}
                        />
                        <span className="text-xs font-semibold text-muted">
                          UMKM: <strong className="text-ink">{contract.businessName}</strong>
                        </span>
                      </div>
                      <h2 className="mt-2 font-display text-xl font-extrabold text-ink">
                        {contract.title}
                      </h2>
                      <p className="mt-1 text-sm text-muted">{contract.scopeSummary}</p>
                    </div>

                    <div className="text-right">
                      <p className="text-xs text-muted">Dana Bersih Anda (90%)</p>
                      <p className="font-display text-xl font-extrabold text-brand tabular-nums">
                        {formatMoney(contract.netTalentMinor, contract.currency, locale)}
                      </p>
                      <p className="text-[11px] text-muted tabular-nums">
                        Total {escrowWord}: {formatMoney(contract.grossAmountMinor, contract.currency, locale)}
                      </p>
                    </div>
                  </div>

                  {/* Offer Decision */}
                  {contract.escrowStatus === 'awaiting_acceptance' && (
                    <div className="rounded-xl border border-brand/25 bg-brand-soft p-3.5 text-xs font-semibold text-brand space-y-2">
                      <p>
                        UMKM mengirim offer proyek ini. Setujui untuk membuka pembayaran Escrow, atau tolak jika tidak berminat.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleOfferResponse(contract, true)}
                          className="inline-flex min-h-[40px] items-center rounded-xl bg-brand px-4 text-xs font-extrabold text-brand-fg hover:bg-brand-hover disabled:opacity-50"
                        >
                          Terima Offer
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleOfferResponse(contract, false)}
                          className="inline-flex min-h-[40px] items-center rounded-xl border border-line-strong bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle disabled:opacity-50"
                        >
                          Tolak
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Pre-Funded Lock Alert */}
                  {contract.escrowStatus === 'pending_funding' && (
                    <div className="rounded-[var(--radius-md)] border border-status-warning-text/25 bg-status-warning-bg p-3.5 text-xs font-semibold text-status-warning-text">
                      Menunggu UMKM menyetor dana ke {escrowWord}. Jangan mulai bekerja atau mengirim file sebelum dana berstatus Ditahan di {escrowWord}.
                    </div>
                  )}

                  {/* Revision Request Note */}
                  {contract.escrowStatus === 'revision_requested' && latestRevision && (
                    <div className="rounded-[var(--radius-md)] border border-status-warning-text/25 bg-status-warning-bg p-4 text-xs text-status-warning-text space-y-1">
                      <p className="font-extrabold flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        Permintaan Revisi dari {contract.businessName}:
                      </p>
                      <p className="leading-relaxed">"{latestRevision.note}"</p>
                    </div>
                  )}

                  {/* Deliverable Submitted 3x24h Review Window */}
                  {contract.escrowStatus === 'deliverable_submitted' && (
                    <div className="rounded-[var(--radius-md)] border border-brand/25 bg-brand-soft p-3.5 text-xs text-brand flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold">
                        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                        Hasil kerja dikirim pada {formatDateId(contract.deliverableSubmittedAt)}. Menunggu pemeriksaan UMKM sebelum{' '}
                        <strong>{formatDateId(contract.reviewDeadlineAt)}</strong> (batas 3×24 jam).
                      </span>
                      {contract.deliverableUrl && isSafeExternalUrl(contract.deliverableUrl) && (
                        <a
                          href={contract.deliverableUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold underline"
                        >
                          Lihat Tautan
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}

                  {/* Disputed Notice */}
                  {contract.escrowStatus === 'disputed' && (
                    <div className="rounded-[var(--radius-md)] border border-status-error-text/25 bg-status-error-bg p-3.5 text-xs font-semibold text-status-error-text">
                      Proyek sedang Dalam Peninjauan tim mediasi TiMu. Dana {escrowWord} dibekukan sementara hingga keputusan selesai.
                    </div>
                  )}

                  {/* Action Buttons: Harmonized Primary Deliverable + Calm Secondary Chat & Dispute */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {canSubmit && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeliverableContract(contract);
                            setDeliverableUrl(contract.deliverableUrl || '');
                          }}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] bg-brand px-4 text-sm font-extrabold text-brand-fg hover:bg-brand-hover transition-colors"
                        >
                          <Upload className="h-4 w-4" aria-hidden="true" />
                          {contract.escrowStatus === 'revision_requested'
                            ? 'Kirim Hasil Revisi'
                            : 'Kirim Hasil Kerja'}
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid={`open-project-chat-${contract.id}`}
                        onClick={() => openProjectChat(contract)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] border border-line bg-surface px-4 text-sm font-bold text-ink hover:bg-subtle transition-colors"
                      >
                        <MessageCircle className="h-4 w-4 text-brand" aria-hidden="true" />
                        {easyMode ? 'Buka Pesan UMKM' : 'Buka Chat Proyek'}
                      </button>
                    </div>

                    {canFileDispute(contract.escrowStatus) && (
                      <button
                        type="button"
                        onClick={() => setDisputeContract(contract)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line bg-surface px-3.5 text-xs font-semibold text-status-error-text hover:bg-status-error-bg hover:border-status-error-text/30 transition-colors"
                      >
                        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                        Laporkan Masalah
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: MY APPLICATIONS */}
      {tab === 'applications' && (
        <div className="space-y-4">
          {myApplications.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-line bg-surface p-10 text-center space-y-3">
              <h2 className="text-base font-extrabold text-ink">Belum ada lamaran dikirim</h2>
              <p className="text-sm text-muted">
                Temukan proyek UMKM yang sudah terjamin Escrow di halaman Cari Proyek.
              </p>
              <Link
                to="/talent/opportunities"
                className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] bg-gold px-5 text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
              >
                Jelajahi Proyek
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {myApplications.map((app) => {
                const opp = opportunities.find((o) => o.id === app.opportunityId);
                const statusInfo =
                  APPLICATION_STATUS_STYLE[app.status] ?? APPLICATION_STATUS_STYLE.applied;
                const matchingConv = opp
                  ? myConversations.find((c) => c.employerId === opp.employerId)
                  : undefined;

                return (
                  <article
                    key={app.id}
                    className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-line bg-surface p-5 space-y-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-[var(--radius-sm)] border px-2.5 py-0.5 text-xs font-bold ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>
                        {opp && <WorkTypeBadge type={opp.opportunityType} />}
                      </div>

                      <div>
                        <p className="text-xs font-semibold text-muted">
                          {opp?.businessName || 'UMKM Mitra TiMu'}
                        </p>
                        <h3 className="mt-0.5 text-base font-extrabold text-ink">
                          {opp?.title || 'Proyek UMKM'}
                        </h3>
                      </div>

                      {opp && (
                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                          <span className="font-bold text-ink tabular-nums">
                            {formatMoney(opp.budgetMinor, opp.currency, locale)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatQuotaLabel(opp.quotaTotal, opp.quotaFilled)}
                          </span>
                        </div>
                      )}

                      <div className="rounded-[var(--radius-md)] bg-subtle/70 p-3 text-xs text-ink">
                        <p className="font-semibold text-muted mb-1">Pesan lamaran Anda:</p>
                        <p className="line-clamp-3 leading-relaxed">{app.pitch}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                      <span className="text-[11px] text-muted">
                        Dikirim {formatDateId(app.createdAt)}
                      </span>
                      {matchingConv && (
                        <button
                          type="button"
                          onClick={() => openProjectChat(undefined, opp?.employerId)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-md)] bg-brand px-3 text-xs font-extrabold text-brand-fg hover:bg-brand-hover"
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Buka Chat
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COMPLETED PROJECTS & CERTIFICATES */}
      {tab === 'completed' && (
        <div className="space-y-4">
          {completedContracts.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-line bg-surface p-10 text-center space-y-2">
              <h2 className="text-base font-extrabold text-ink">Belum ada proyek selesai</h2>
              <p className="text-sm text-muted">
                Setelah UMKM menyetujui hasil kerja, proyek selesai dan sertifikat terverifikasi akan tampil di sini.
              </p>
            </div>
          ) : (
            completedContracts.map((contract) => {
              const cert = certificates.find((c) => c.contractId === contract.id);
              return (
                <article
                  key={contract.id}
                  className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <EscrowStatusBadge
                        status={contract.escrowStatus}
                        easyMode={easyMode}
                      />
                      <span className="text-xs font-semibold text-muted">
                        {contract.businessName}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-ink">{contract.title}</h3>
                    {contract.escrowStatus === 'cancelled' ? (
                      <p className="text-xs text-muted">
                        Offer dibatalkan · tidak ada dana yang diterima
                      </p>
                    ) : contract.escrowStatus === 'refunded' ? (
                      <p className="text-xs text-muted">
                        Dana dikembalikan ke UMKM · tidak ada dana yang diterima
                      </p>
                    ) : (
                      <p className="text-xs text-muted">
                        Dana diterima:{' '}
                        <strong className="text-brand tabular-nums">
                          {formatMoney(contract.netTalentMinor, contract.currency, locale)}
                        </strong>{' '}
                        · +75 EXP
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {cert && (
                      <Link
                        to={`/verify/${cert.verificationCode}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] bg-subtle px-3.5 text-xs font-extrabold text-brand hover:bg-line/40"
                      >
                        <Award className="h-4 w-4" aria-hidden="true" />
                        Sertifikat ({cert.verificationCode})
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => openProjectChat(contract)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line px-3.5 text-xs font-bold text-ink hover:bg-subtle"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Lihat Riwayat Chat
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: EMBEDDED TIMU PROJECT CHAT */}
      {tab === 'chat' && (
        <div data-testid="embedded-project-chat">
          <ChatPage role="talent" embedded initialConversationId={focusedConvId} />
        </div>
      )}

      {/* Deliverable Upload Modal */}
      <Modal
        open={Boolean(deliverableContract)}
        onClose={() => setDeliverableContract(null)}
        title={
          deliverableContract?.escrowStatus === 'revision_requested'
            ? 'Kirim Hasil Revisi'
            : 'Kirim Hasil Kerja'
        }
        description={
          deliverableContract
            ? `${deliverableContract.title} · ${deliverableContract.businessName}`
            : ''
        }
      >
        <form onSubmit={handleSubmitDeliverable} className="space-y-4">
          <div className="rounded-[var(--radius-md)] bg-subtle p-3.5 text-xs text-ink">
            Setelah Anda mengirim hasil kerja, UMKM memiliki batas waktu <strong>3×24 jam</strong> untuk memeriksa dan menyetujui pencairan dana {escrowWord}.
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-ink">Tautan Hasil Kerja (Google Drive / Figma / Canva)</span>
            <input
              type="url"
              required
              value={deliverableUrl}
              onChange={(e) => setDeliverableUrl(e.target.value)}
              className="w-full min-h-[46px] rounded-[var(--radius-md)] border border-line bg-surface px-3.5 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-ink">Catatan Pengiriman *</span>
            <textarea
              required
              rows={3}
              value={deliverableNote}
              onChange={(e) => setDeliverableNote(e.target.value)}
              placeholder="Jelaskan file yang diunggah atau revisi yang sudah diselesaikan..."
              className="w-full rounded-[var(--radius-md)] border border-line bg-surface p-3.5 text-sm text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={actionBusy}
            className="w-full min-h-[48px] rounded-[var(--radius-md)] bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover disabled:opacity-50"
          >
            {actionBusy ? 'Mengirim...' : 'Kirim Hasil Kerja ke UMKM'}
          </button>
        </form>
      </Modal>

      {/* Two-Way Dispute Modal */}
      {disputeContract && (
        <DisputeReportModal
          contract={disputeContract}
          role="talent"
          conversationId={disputeConv?.id}
          chatMessageCount={disputeMsgCount}
          easyMode={easyMode}
          onClose={() => setDisputeContract(null)}
          onSubmit={async (payload) => {
            const res = await reportDispute(disputeContract.id, payload);
            if (res.ok) {
              setFeedback({
                type: 'success',
                text: 'Laporan masalah berhasil dikirim. Dana Escrow dibekukan sementara selama peninjauan admin TiMu.',
              });
            }
            return res;
          }}
        />
      )}
    </div>
  );
};
