import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Check,
  Circle,
  Clock,
  Download,
  ExternalLink,
  MapPin,
  MessageCircle,
  Receipt,
  ShieldAlert,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Opportunity } from '../types/timu';
import {
  calculateDistanceKm,
  canFileDispute,
  canTalentSubmitDeliverable,
  formatMoney,
  formatQuotaLabel,
  getTierFromExp,
  isOpportunityVisibleToTalent,
  parseMajorToMinor,
  PROFILE_COMPLETION_EXP_REWARD,
} from '../lib/domain';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { EscrowStatusBadge, WorkTypeBadge } from '../components/StatusBadge';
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

export const TalentDashboardPage: React.FC = () => {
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
    reportDispute,
    withdrawWallet,
  } = useWorkspace();

  const isId = locale === 'id';
  const [fieldFilter, setFieldFilter] = useState<'mine' | 'all' | 'remote'>('all');

  // Deliverable modal
  const [deliverableOpen, setDeliverableOpen] = useState(false);
  const [deliverableUrl, setDeliverableUrl] = useState('https://portfolio.example.com/deliverables/menu-v1');
  const [deliverableNote, setDeliverableNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Two-way Dispute modal
  const [disputeOpen, setDisputeOpen] = useState(false);

  // Apply modal
  const [applyOpp, setApplyOpp] = useState<Opportunity | null>(null);
  const [pitch, setPitch] = useState('');
  const [portfolioLink, setPortfolioLink] = useState(
    talentProfile?.portfolioUrl || 'https://portfolio.example.com/tm-1024'
  );

  // Wallet modals
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [withdrawMajor, setWithdrawMajor] = useState('150000');
  const [payoutDest, setPayoutDest] = useState('BCA / GoPay 0812-1024-8899');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (talentProfile?.portfolioUrl) {
      setPortfolioLink(talentProfile.portfolioUrl);
    }
  }, [talentProfile?.portfolioUrl]);

  const availableWalletMinor = useMemo(() => {
    return walletTransactions.reduce((sum, tx) => {
      if (tx.type === 'escrow_release') return sum + tx.amountMinor;
      if (tx.type === 'withdrawal') return sum - tx.amountMinor;
      return sum;
    }, 0);
  }, [walletTransactions]);

  const activeContract = useMemo(
    () =>
      contracts.find(
        (c) =>
          c.talentId === profile?.id &&
          c.escrowStatus !== 'released' &&
          c.escrowStatus !== 'refunded'
      ),
    [contracts, profile?.id]
  );

  const pendingEscrowMinor = useMemo(() => {
    return contracts
      .filter(
        (c) =>
          c.talentId === profile?.id &&
          c.escrowStatus !== 'released' &&
          c.escrowStatus !== 'refunded'
      )
      .reduce((sum, c) => sum + c.netTalentMinor, 0);
  }, [contracts, profile?.id]);

  // Bug Fix: Real Profile Boosters computed from actual talentProfile data
  const boosterItems = useMemo(
    () => [
      {
        id: 'bio',
        label: 'Lengkapi Ringkasan Pengalaman / Bio',
        done: Boolean(talentProfile?.experienceSummary && talentProfile.experienceSummary.trim().length >= 10),
      },
      {
        id: 'portfolio',
        label: 'Tautkan Portofolio Proyek',
        done: Boolean(talentProfile?.portfolioUrl && talentProfile.portfolioUrl.trim().length > 8),
      },
      {
        id: 'skills',
        label: 'Pilih Minimal 3 Keahlian Utama (Custom / Preset)',
        done: Boolean(talentProfile?.topSkills && talentProfile.topSkills.length >= 3),
      },
      {
        id: 'linkedin',
        label: 'Hubungkan LinkedIn / Riwayat Pelatihan',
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
  const expPct = Math.min(100, Math.max(8, Math.round((expPoints / nextExpTarget) * 100)));
  const firstName = (profile?.fullName || 'Aldi').split(' ')[0];

  const myCareerField = talentProfile?.careerField || 'Art, Desain & Kreatif';
  const recommendedProjects = useMemo(() => {
    return opportunities
      .filter((o) => isOpportunityVisibleToTalent(o.status))
      .filter((o) => {
        if (fieldFilter === 'mine') return o.careerField === myCareerField;
        if (fieldFilter === 'remote') return o.workMode === 'remote';
        return true;
      })
      .slice(0, 4);
  }, [opportunities, fieldFilter, myCareerField]);

  const appliedOppIds = useMemo(
    () => new Set(applications.filter((a) => a.talentId === profile?.id).map((a) => a.opportunityId)),
    [applications, profile?.id]
  );

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContract || !deliverableUrl.trim()) return;
    if (deliverableNote.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Isi catatan hasil kerja minimal 5 karakter.' });
      return;
    }
    setActionBusy(true);
    const res = await submitDeliverable(activeContract.id, deliverableUrl.trim(), deliverableNote.trim());
    setActionBusy(false);
    if (res.ok) {
      setDeliverableOpen(false);
      setDeliverableNote('');
      setFeedback({
        type: 'success',
        text: 'Hasil kerja berhasil dikirim! UMKM memiliki batas waktu 3x24 jam untuk memeriksa dan menyetujui pencairan Escrow.',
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
    const amountMinor = parseMajorToMinor(withdrawMajor, 'IDR');
    if (amountMinor <= 0 || !payoutDest.trim()) return;
    setActionBusy(true);
    const res = await withdrawWallet(amountMinor, 'IDR', payoutDest.trim());
    setActionBusy(false);
    if (res.ok) {
      setWithdrawOpen(false);
      setFeedback({
        type: 'success',
        text: `Penarikan ${formatMoney(amountMinor, 'IDR', locale)} berhasil diajukan.`,
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal memproses penarikan.' });
    }
  };

  if (loading && !profile) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const latestRevision = activeContract?.revisionNotes?.[activeContract.revisionNotes.length - 1];
  const canSubmitNow = activeContract ? canTalentSubmitDeliverable(activeContract.escrowStatus) : false;

  return (
    <div className="space-y-6">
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

      {/* Desktop 2-Column Workspace Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Main Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* Deep Forest-Olive Hero Header */}
          <section className="rounded-[24px] border border-line/20 bg-wallet p-6 text-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Halo, {firstName}
                </h1>
                <p className="mt-1 text-sm text-wallet-muted">
                  {talentProfile?.category || 'Talenta'} · {talentProfile?.careerField} · {profile?.city || 'Bandung'}
                </p>
              </div>
              {!talentProfile?.firstQuestCompleted && (
                <Link
                  to="/talent/first-quest"
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-gold px-4 text-xs font-extrabold text-gold-fg hover:bg-gold-hover whitespace-nowrap"
                >
                  Lanjutkan First Quest (+100 EXP)
                </Link>
              )}
            </div>

            <div className="mt-6 flex items-center justify-between gap-3">
              <span className="inline-flex items-center rounded-full bg-gold px-3.5 py-1 text-xs font-extrabold text-gold-fg">
                {tier.labelId}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums">
                {expPoints} / {nextExpTarget} EXP
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={expPoints}
              aria-valuemin={0}
              aria-valuemax={nextExpTarget}
              aria-label="Progres EXP Level"
              className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/15"
            >
              <div
                className="h-full rounded-full bg-gold transition-all duration-300"
                style={{ width: `${expPct}%` }}
              />
            </div>
          </section>

          {/* Active Project & Escrow Status Card (Bug Fixed: no fake fallback title when empty!) */}
          <section className="rounded-[20px] border border-line bg-surface p-5 sm:p-6 space-y-4">
            {activeContract ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-muted">
                      {easyMode ? 'Pekerjaan Berjalan & Rekening Bersama' : 'Proyek Aktif & Status Escrow'}
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-ink">
                      {activeContract.title}
                    </h2>
                    <p className="mt-0.5 text-sm text-muted">
                      {activeContract.businessName} · Total {talentProfile?.completedGigsCount ?? 0}× proyek selesai
                    </p>
                  </div>
                  <EscrowStatusBadge status={activeContract.escrowStatus} easyMode={easyMode} />
                </div>

                {/* Pre-Funded Lock Warning if pending_funding */}
                {activeContract.escrowStatus === 'pending_funding' && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/50 bg-amber-50 p-3.5 text-xs font-semibold text-amber-950 dark:bg-amber-950/60 dark:text-amber-100">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>
                      Dana Escrow belum masuk. Anda belum dapat memulai atau mengirim hasil kerja sampai UMKM mengonfirmasi dana ke Rekening Bersama.
                    </p>
                  </div>
                )}

                {/* Revision Requested Notice */}
                {activeContract.escrowStatus === 'revision_requested' && latestRevision && (
                  <div className="rounded-xl border border-amber-600/50 bg-amber-50 p-3.5 text-xs text-amber-950 dark:bg-amber-950/60 dark:text-amber-100 space-y-1">
                    <p className="font-extrabold">Catatan Revisi dari {activeContract.businessName}:</p>
                    <p className="leading-relaxed">{latestRevision.note}</p>
                  </div>
                )}

                {/* Deliverable Submitted 3x24h Notice */}
                {activeContract.escrowStatus === 'deliverable_submitted' && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-indigo-500/40 bg-indigo-50 p-3.5 text-xs font-semibold text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100">
                    <Clock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>
                      Hasil kerja telah diunggah pada{' '}
                      <strong>{formatDateId(activeContract.deliverableSubmittedAt || activeContract.updatedAt)}</strong>.
                      Menunggu pemeriksaan UMKM hingga{' '}
                      <strong>{formatDateId(activeContract.reviewDeadlineAt)}</strong>.
                    </p>
                  </div>
                )}

                {/* Disputed Freeze Banner */}
                {activeContract.escrowStatus === 'disputed' && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-50 p-3.5 text-xs font-semibold text-rose-900 dark:bg-rose-950/50 dark:text-rose-200 space-y-1">
                    <p className="font-extrabold">Status: Dalam Peninjauan — Dana Escrow Dibekukan</p>
                    {activeContract.dispute && <p>Alasan laporan: {activeContract.dispute.reason}</p>}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-subtle px-4 py-3 text-xs">
                  <span className="text-muted">Penerimaan bersih Anda (90% setelah biaya admin 10%)</span>
                  <span className="font-bold text-ink tabular-nums">
                    {formatMoney(activeContract.netTalentMinor, activeContract.currency, locale)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate('/talent/my-projects?tab=chat')}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-canvas px-4 text-sm font-bold text-ink hover:bg-subtle whitespace-nowrap"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Chat UMKM
                  </button>

                  {canSubmitNow && (
                    <button
                      type="button"
                      data-testid="talent-submit-deliverable-btn"
                      onClick={() => setDeliverableOpen(true)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-gold px-4 text-sm font-extrabold text-gold-fg hover:bg-gold-hover whitespace-nowrap"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      {activeContract.escrowStatus === 'revision_requested'
                        ? 'Kirim Ulang Hasil Revisi'
                        : 'Kirim Hasil Kerja'}
                    </button>
                  )}

                  {canFileDispute(activeContract.escrowStatus) && (
                    <button
                      type="button"
                      data-testid="talent-report-dispute-btn"
                      onClick={() => setDisputeOpen(true)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-50 px-4 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-200 whitespace-nowrap"
                    >
                      <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                      Laporkan Masalah
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="text-center py-4 space-y-3">
                <p className="font-display text-lg font-bold text-ink">
                  Belum ada proyek ber-Escrow yang sedang berjalan
                </p>
                <p className="text-sm text-muted">
                  Lamar proyek terbuka dari UMKM di bawah ini untuk mulai menghasilkan dan mengumpulkan +75 EXP.
                </p>
                <Link
                  to="/talent/opportunities"
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-gold px-5 text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
                >
                  Cari Proyek Terbuka
                </Link>
              </div>
            )}
          </section>

          {/* Recommended Projects */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="type-h2 text-ink">Rekomendasi Proyek</h2>
                <p className="text-xs text-muted">
                  Proyek, Part-Time, & Full-Time terbuka dengan jaminan Escrow
                </p>
              </div>
              <div className="inline-flex rounded-xl bg-subtle p-1">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'mine', label: 'Bidang saya' },
                    { id: 'remote', label: 'Remote' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFieldFilter(tab.id)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      fieldFilter === tab.id ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {recommendedProjects.map((opp) => {
                const dist = profile
                  ? calculateDistanceKm(profile.lat, profile.lng, opp.lat, opp.lng)
                  : 1.0;
                const alreadyApplied = appliedOppIds.has(opp.id);
                return (
                  <article
                    key={opp.id}
                    className="flex flex-col justify-between rounded-[20px] border border-line bg-surface p-5 transition-all hover:border-line-strong hover:shadow-card"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <WorkTypeBadge type={opp.opportunityType} easyMode={easyMode} />
                        <span className="shrink-0 font-display text-base font-extrabold text-brand tabular-nums">
                          {formatMoney(opp.budgetMinor, opp.currency, locale)}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-ink leading-snug">
                        {opp.title}
                      </h3>
                      <p className="inline-flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        <span>{opp.businessName}</span>
                        <span aria-hidden="true">·</span>
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="tabular-nums">
                          {opp.workMode === 'remote' ? `Remote · ${opp.timezone}` : `${dist} km`}
                        </span>
                      </p>
                      <p className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
                        <Users className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                        {formatQuotaLabel(opp.quotaTotal || 1, opp.quotaFilled || 0)}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-4">
                      <span className="truncate rounded-lg bg-subtle px-2.5 py-1 text-xs font-semibold text-ink">
                        {opp.careerField}
                      </span>
                      <button
                        type="button"
                        disabled={alreadyApplied}
                        onClick={() => setApplyOpp(opp)}
                        className={`min-h-[40px] rounded-xl px-4 text-xs font-extrabold transition-colors whitespace-nowrap ${
                          alreadyApplied
                            ? 'bg-subtle text-muted'
                            : 'bg-gold text-gold-fg hover:bg-gold-hover'
                        }`}
                      >
                        {alreadyApplied ? 'Sudah Dilamar' : 'Lamar'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column: Escrow Wallet + Real Profile Boosters + Certificates */}
        <div className="lg:col-span-4 space-y-6">
          <section className="rounded-[24px] border border-line/20 bg-wallet p-6 text-white shadow-card space-y-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-wallet-muted">
                <Wallet className="h-4 w-4 text-brand-fresh" aria-hidden="true" />
                {easyMode ? 'Dompet Rekening Bersama' : 'Dompet Escrow'}
              </span>
              <button
                type="button"
                onClick={() => setLedgerOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-wallet-muted hover:text-white"
              >
                <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                Rincian 10%
              </button>
            </div>

            <div>
              <p className="text-xs text-wallet-muted">Saldo Siap Tarik</p>
              <p className="mt-1 font-display text-3xl font-extrabold tracking-tight text-white tabular-nums">
                {formatMoney(Math.max(0, availableWalletMinor), 'IDR', locale)}
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-white/15 pt-4 text-xs">
              <span className="text-wallet-muted">Dana Ditahan di Escrow</span>
              <span className="font-bold text-white tabular-nums">
                {formatMoney(pendingEscrowMinor, 'IDR', locale)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setWithdrawOpen(true)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gold text-sm font-extrabold text-gold-fg transition-colors hover:bg-gold-hover"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Tarik Dana
            </button>
          </section>

          {/* Real Profile Boosters Checklist (Connected to real profile data + +20 EXP reward) */}
          <section className="rounded-[20px] border border-line bg-surface p-5 space-y-3.5">
            <div className="flex items-baseline justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-ink">Penguat Profil</h2>
                <p className="text-[11px] text-muted">
                  Lengkapi semua untuk bonus +{PROFILE_COMPLETION_EXP_REWARD} EXP otomatis
                </p>
              </div>
              <span className="text-xs font-bold text-brand tabular-nums">
                {completedBoosterCount}/{boosterItems.length}
              </span>
            </div>
            <div className="space-y-2">
              {boosterItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate('/talent/profile')}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                    item.done
                      ? 'border-line bg-subtle text-muted'
                      : 'border-line bg-canvas text-ink hover:border-brand'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                      item.done ? 'bg-brand text-brand-fg' : 'bg-gold-soft text-gold-soft-fg'
                    }`}
                  >
                    {item.done ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : <Circle className="h-3.5 w-3.5" />}
                  </span>
                  <span className={item.done ? 'line-through' : 'font-semibold'}>{item.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Certificates & Skill Badges */}
          <section className="rounded-[20px] border border-line bg-surface p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 font-display text-base font-bold text-ink">
                <Award className="h-4 w-4 text-brand-fresh" aria-hidden="true" />
                Sertifikat & Lencana
              </h2>
              <Link to="/talent/profile" className="text-xs font-bold text-brand hover:underline">
                Semua
              </Link>
            </div>

            {skillBadges.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {skillBadges.map((b) => (
                  <span
                    key={b.id}
                    className="rounded-full bg-subtle px-3 py-1 text-xs font-semibold text-ink"
                  >
                    {b.badgeName}
                  </span>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {certificates.slice(0, 2).map((cert) => (
                <Link
                  key={cert.id}
                  to={`/verify/${cert.verificationCode}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-canvas p-3 hover:border-line-strong"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ink">{cert.projectTitle}</p>
                    <p className="text-[11px] text-muted tabular-nums">
                      {cert.businessName} · {cert.verificationCode}
                    </p>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Submit Deliverable Modal */}
      <Modal
        open={deliverableOpen}
        onClose={() => setDeliverableOpen(false)}
        title="Kirim Hasil Kerja"
        description="Bagikan tautan hasil kerja agar UMKM dapat meninjau dalam 3x24 jam dan mencairkan dana Escrow."
      >
        <form onSubmit={handleSubmitDeliverable} className="space-y-4">
          <div>
            <label htmlFor="dash-deliv-url" className="block text-xs font-bold text-ink mb-1.5">
              Tautan Hasil Kerja (Google Drive / Figma / GitHub)
            </label>
            <input
              id="dash-deliv-url"
              type="url"
              required
              value={deliverableUrl}
              onChange={(e) => setDeliverableUrl(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="dash-deliv-note" className="block text-xs font-bold text-ink mb-1.5">
              Catatan Ringkas (Min. 5 Karakter)
            </label>
            <textarea
              id="dash-deliv-note"
              rows={3}
              required
              minLength={5}
              value={deliverableNote}
              onChange={(e) => setDeliverableNote(e.target.value)}
              placeholder="Semua file PDF siap cetak dan PNG sudah lengkap sesuai brief."
              className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </div>
          <button
            type="submit"
            disabled={actionBusy}
            className="w-full min-h-[48px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {actionBusy ? 'Mengirim...' : 'Kirim Hasil Kerja'}
          </button>
        </form>
      </Modal>

      {/* Apply to Project Modal */}
      <Modal
        open={Boolean(applyOpp)}
        onClose={() => setApplyOpp(null)}
        title={applyOpp ? `Lamar Proyek: ${applyOpp.title}` : ''}
        description={
          applyOpp
            ? `${applyOpp.businessName} · ${formatMoney(applyOpp.budgetMinor, applyOpp.currency, locale)}`
            : undefined
        }
      >
        <form onSubmit={handleApply} className="space-y-4">
          <div>
            <label htmlFor="dash-pitch" className="block text-xs font-bold text-ink mb-1.5">
              Pesan Singkat untuk UMKM (Min. 10 Karakter)
            </label>
            <textarea
              id="dash-pitch"
              rows={3}
              required
              minLength={10}
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              placeholder="Jelaskan pengalaman relevan dan estimasi penyelesaian..."
              className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="dash-port" className="block text-xs font-bold text-ink mb-1.5">
              Tautan Portofolio
            </label>
            <input
              id="dash-port"
              type="url"
              value={portfolioLink}
              onChange={(e) => setPortfolioLink(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <button
            type="submit"
            disabled={actionBusy}
            className="w-full min-h-[48px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {actionBusy ? 'Mengirim...' : 'Kirim Lamaran'}
          </button>
        </form>
      </Modal>

      {/* Withdraw Funds Modal */}
      <Modal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        title="Tarik Dana Dompet"
        description={`Saldo tersedia: ${formatMoney(Math.max(0, availableWalletMinor), 'IDR', locale)}`}
      >
        <form onSubmit={handleWithdraw} className="space-y-4">
          <div>
            <label htmlFor="wd-amount" className="block text-xs font-bold text-ink mb-1.5">
              Nominal Penarikan (IDR)
            </label>
            <input
              id="wd-amount"
              type="number"
              min={10000}
              max={Math.max(10000, availableWalletMinor)}
              required
              value={withdrawMajor}
              onChange={(e) => setWithdrawMajor(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="wd-dest" className="block text-xs font-bold text-ink mb-1.5">
              Rekening Bank / E-Wallet Tujuan
            </label>
            <input
              id="wd-dest"
              type="text"
              required
              value={payoutDest}
              onChange={(e) => setPayoutDest(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <button
            type="submit"
            disabled={actionBusy || availableWalletMinor <= 0}
            className="w-full min-h-[48px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {actionBusy ? 'Memproses...' : 'Konfirmasi Penarikan'}
          </button>
        </form>
      </Modal>

      {/* Transparent 10% Fee Ledger Modal */}
      <Modal
        open={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        title="Riwayat Transaksi & Biaya Admin 10%"
      >
        <div className="divide-y divide-line">
          {walletTransactions.map((tx) => (
            <div key={tx.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-semibold text-ink">{tx.description}</p>
                <p className="text-xs text-muted">{tx.status}</p>
              </div>
              <span
                className={`shrink-0 font-bold tabular-nums ${
                  tx.type === 'escrow_release' ? 'text-status-success-text' : 'text-muted'
                }`}
              >
                {tx.type === 'escrow_release' ? '+' : '-'}
                {formatMoney(tx.amountMinor, tx.currency, locale)}
              </span>
            </div>
          ))}
        </div>
      </Modal>

      {/* Two-Way Dispute Modal (Talent Side) */}
      {disputeOpen && activeContract && (
        <DisputeReportModal
          contract={activeContract}
          role="talent"
          easyMode={easyMode}
          conversationId={
            conversations.find((c) => c.contractId === activeContract.id)?.id
          }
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
                text: 'Laporan Anda diterima! Status proyek berubah menjadi Dalam Peninjauan dan dana Escrow dibekukan hingga mediasi selesai.',
              });
            }
            return res;
          }}
        />
      )}
    </div>
  );
};
