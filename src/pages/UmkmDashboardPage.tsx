import React, { useMemo, useState } from 'react';
import { useEntrance } from '../lib/motion';
import { Link, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  ChatCircleText,
  Check,
  Coins,
  Compass,
  ShieldCheck,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatMoney } from '../lib/domain';
import { EmptyState, PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { EscrowStatusBadge, OpportunityStatusBadge } from '../components/StatusBadge';
import { QuickTokenTopUpModal } from '../components/QuickTokenTopUpModal';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Progress } from '../components/ui/progress';

function getEscrowStageProgress(status: string): number {
  switch (status) {
    case 'funded':
      return 35;
    case 'revision_requested':
      return 55;
    case 'deliverable_submitted':
      return 78;
    case 'released':
      return 100;
    default:
      return 20;
  }
}

function formatReviewHoursLeft(reviewDeadlineAt?: string): string {
  if (!reviewDeadlineAt) return '3×24 Jam';
  const diffMs = new Date(reviewDeadlineAt).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Segera Tinjau';
  const totalMins = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hours} jam ${mins} mnt`;
}

/**
 * P4 · Dasbor UMKM — Standard & P5 · Dasbor UMKM — Mode Sederhana (Figma nodes 13:192 & 13:265)
 * - Standard: Decision-first review banner at top + 3 KPI cards + active Escrow contract list + incoming applicants
 * - Mode Sederhana: +20% typographic scale + 4 large direct action cards (min-height >= 108px)
 */
export const UmkmDashboardPage: React.FC = () => {
  useEntrance('[data-testid="umkm-standard-dashboard"] > *, [data-testid="umkm-easy-dashboard"] > *', [], { staggerMs: 80 });
  const navigate = useNavigate();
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
    openApplicantChat,
  } = useWorkspace();

  const isId = locale === 'id';
  const [busyAppId, setBusyAppId] = useState<string | null>(null);
  const [quickTopUpOpen, setQuickTopUpOpen] = useState(false);

  const myOpportunities = useMemo(
    () => opportunities.filter((o) => o.employerId === profile?.id),
    [opportunities, profile?.id]
  );

  const openOpportunities = useMemo(
    () =>
      myOpportunities.filter(
        (o) => o.status === 'open' || o.status === 'active' || o.status === 'awaiting_approval'
      ),
    [myOpportunities]
  );

  const myContracts = useMemo(
    () => contracts.filter((c) => c.employerId === profile?.id),
    [contracts, profile?.id]
  );

  const activeContracts = useMemo(
    () =>
      myContracts.filter(
        (c) => c.escrowStatus !== 'released' && c.escrowStatus !== 'refunded'
      ),
    [myContracts]
  );

  const lockedEscrowMinor = useMemo(
    () => activeContracts.reduce((sum, c) => sum + c.grossAmountMinor, 0),
    [activeContracts]
  );

  const pendingApprovals = useMemo(
    () => myContracts.filter((c) => c.escrowStatus === 'deliverable_submitted'),
    [myContracts]
  );

  const myApplications = useMemo(
    () => applications.filter((a) => a.employerId === profile?.id && a.status !== 'closed'),
    [applications, profile?.id]
  );

  const handleOpenApplicant = async (applicationId: string) => {
    setBusyAppId(applicationId);
    const res = await openApplicantChat(applicationId);
    setBusyAppId(null);
    if (res.ok && res.conversationId) {
      navigate(`/employer/chat?conv=${encodeURIComponent(res.conversationId)}`);
    }
  };

  if (loading) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={() => void retryLoad()} />;

  const businessLabel =
    employerProfile?.businessName || profile?.fullName || (isId ? 'Usaha UMKM' : 'SME Workspace');
  const cityLabel = employerProfile?.city || profile?.city || 'Indonesia';
  const tokenBalance = employerProfile?.tokenBalance ?? 0;

  // P5 · Dasbor UMKM — Mode Sederhana (Figma node 13:265 & Mobile 4:452)
  if (easyMode) {
    const targetContractPath = pendingApprovals[0]
      ? `/workspace/${pendingApprovals[0].id}`
      : activeContracts[0]
      ? `/workspace/${activeContracts[0].id}`
      : '/employer/projects';

    return (
      <div className="space-y-6" data-testid="umkm-easy-dashboard">
        <div className="space-y-3">
          <Badge variant="brand">Mode Sederhana Aktif · Teks +20% · Menu Langsung</Badge>
          <h1 className="type-h1 text-ink">Halo, {businessLabel}</h1>
          <p className="type-body text-muted max-w-[760px]">
            Pilih salah satu dari 4 menu besar di bawah untuk mencari pekerja atau memeriksa hasil
            pekerjaan.
          </p>
        </div>

        {pendingApprovals.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-brand bg-brand-soft px-6 py-5">
            <div className="space-y-1">
              <h2 className="type-h3 text-ink">
                <span className="tabular-nums">{pendingApprovals.length}</span> Hasil Kerja Siap
                Anda Periksa (Batas{' '}
                <span className="tabular-nums">
                  {formatReviewHoursLeft(pendingApprovals[0].reviewDeadlineAt)}
                </span>
                )
              </h2>
              <p className="type-body-sm text-muted">
                {pendingApprovals[0].title} · Pekerja: {pendingApprovals[0].talentName} ·{' '}
                <span className="tabular-nums font-bold text-ink">
                  {formatMoney(
                    pendingApprovals[0].grossAmountMinor,
                    pendingApprovals[0].currency,
                    locale
                  )}
                </span>
              </p>
            </div>
            <Button asChild variant="brand" size="lg" className="shrink-0">
              <Link to={`/workspace/${pendingApprovals[0].id}`}>Periksa &amp; Cairkan</Link>
            </Button>
          </div>
        )}

        <section
          aria-label="Menu Utama Mode Sederhana"
          className="grid grid-cols-1 gap-5 md:grid-cols-2"
        >
          <Link
            to="/umkm/talents"
            className="flex min-h-[108px] items-center gap-[18px] rounded-[var(--radius-lg)] border-[1.5px] border-line-strong bg-surface p-5 sm:p-[26px] shadow-card hover:border-brand transition-colors"
          >
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-soft text-brand">
              <Compass className="h-6 w-6" weight="duotone" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="type-h2 text-ink">Cari Pekerja</h2>
              <p className="type-body text-muted">
                Lihat keahlian kandidat anonim lalu buka kontak (
                <span className="tabular-nums font-semibold text-ink">1 Token</span>).
              </p>
            </div>
          </Link>

          <Link
            to="/umkm/projects/new"
            className="flex min-h-[108px] items-center gap-[18px] rounded-[var(--radius-lg)] border-[1.5px] border-line-strong bg-surface p-5 sm:p-[26px] shadow-card hover:border-brand transition-colors"
          >
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-emerald-soft text-emerald-accent">
              <Check className="h-6 w-6" weight="bold" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="type-h2 text-ink">Buat Pekerjaan Baru</h2>
              <p className="type-body text-muted">
                Gunakan contoh brief 1-klik dan setoran aman QRIS/VA.
              </p>
            </div>
          </Link>

          <Link
            to={targetContractPath}
            className="flex min-h-[108px] items-center gap-[18px] rounded-[var(--radius-lg)] border-[1.5px] border-line-strong bg-surface p-5 sm:p-[26px] shadow-card hover:border-brand transition-colors"
          >
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-soft text-brand">
              <Briefcase className="h-6 w-6" weight="duotone" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="type-h2 text-ink">Pekerjaan Sedang Dikerjakan</h2>
              <p className="type-body text-muted">
                {pendingApprovals.length > 0 ? (
                  <>
                    <span className="tabular-nums font-semibold text-ink">
                      {pendingApprovals.length}
                    </span>{' '}
                    hasil kerja siap Anda periksa (batas{' '}
                    <span className="tabular-nums font-semibold text-ink">3×24 jam</span>).
                  </>
                ) : (
                  <>
                    <span className="tabular-nums font-semibold text-ink">
                      {activeContracts.length}
                    </span>{' '}
                    pekerjaan aktif sedang berjalan.
                  </>
                )}
              </p>
            </div>
          </Link>

          <Link
            to="/umkm/billing"
            className="flex min-h-[108px] items-center gap-[18px] rounded-[var(--radius-lg)] border-[1.5px] border-line-strong bg-surface p-5 sm:p-[26px] shadow-card hover:border-brand transition-colors"
          >
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-gold-soft text-gold">
              <Coins className="h-6 w-6" weight="duotone" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="type-h2 text-ink">Isi Token Usaha</h2>
              <p className="type-body text-muted">
                Sisa Saldo:{' '}
                <span className="tabular-nums font-semibold text-gold-ink">
                  {tokenBalance} Token
                </span>{' '}
                · Top up instan QRIS.
              </p>
            </div>
          </Link>
        </section>
      </div>
    );
  }

  // P4 · Dasbor UMKM — Standard (Editorial Deep Navy Hero + 8/4 Asymmetric Layout)
  return (
    <div className="space-y-6" data-testid="umkm-standard-dashboard">
      {/* Decision-First Review Banner at Top */}
      {pendingApprovals.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-brand bg-brand-soft px-6 py-[18px]">
          <div className="space-y-1">
            <h2 className="type-h3 text-ink">
              <span className="tabular-nums">{pendingApprovals.length}</span> Hasil Kerja Menunggu
              Pemeriksaan (Batas{' '}
              <span className="tabular-nums">
                {formatReviewHoursLeft(pendingApprovals[0].reviewDeadlineAt)}
              </span>
              )
            </h2>
            <p className="type-body-sm text-muted">
              Proyek <span className="tabular-nums">#{pendingApprovals[0].id}</span> ·{' '}
              {pendingApprovals[0].title} · Nilai Escrow{' '}
              <span className="tabular-nums font-semibold text-ink">
                {formatMoney(
                  pendingApprovals[0].grossAmountMinor,
                  pendingApprovals[0].currency,
                  locale
                )}
              </span>
            </p>
          </div>
          <Button asChild variant="brand" className="shrink-0">
            <Link to={`/workspace/${pendingApprovals[0].id}`}>Periksa &amp; Cairkan</Link>
          </Button>
        </div>
      )}

      {/* Deep Navy Editorial Escrow Hero */}
      <section
        aria-label="Ringkasan Metrik UMKM"
        className="rounded-[var(--radius-lg)] bg-[var(--bg-navy)] p-6 sm:p-8 text-white shadow-focal"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-white/10 text-[#34D399] border-white/15">
                {businessLabel} · {cityLabel}
              </Badge>
              <span className="tabular-nums text-xs font-semibold text-white/70">
                {openOpportunities.length} Proyek Terbuka · {myApplications.length} Pelamar
              </span>
            </div>
            <h1 className="type-h1 text-white">Dasbor Usaha UMKM</h1>
            <p className="type-body-sm text-white/75">
              Pantau dana terkunci di Rekening Bersama Aman, tinjau pelamar tanpa bias, dan cairkan
              hasil kerja dengan sertifikat QR terverifikasi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              asChild
              variant="outline"
              className="border-white/25 bg-white/5 text-white hover:bg-white/15 hover:text-white"
            >
              <Link to="/umkm/talents">Cari Talenta Anonim</Link>
            </Button>
            <Button asChild variant="emerald">
              <Link to="/umkm/projects/new">Buat Proyek Baru</Link>
            </Button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3 border-t border-white/15 pt-5">
          <Link
            to="/employer/projects"
            className="rounded-[var(--radius-md)] bg-white/[0.06] px-4 py-3.5 hover:bg-white/[0.1] transition-colors"
          >
            <span className="text-xs font-medium text-white/70">Dana Escrow Terkunci</span>
            <p className="mt-1 tabular-nums text-2xl font-bold text-white">
              {formatMoney(lockedEscrowMinor, currency, locale)}
            </p>
            <span className="text-xs text-[#34D399]">
              {activeContracts.length} kontrak aktif berjalan
            </span>
          </Link>

          <Link
            to="/employer/projects"
            className="rounded-[var(--radius-md)] bg-white/[0.06] px-4 py-3.5 hover:bg-white/[0.1] transition-colors"
          >
            <span className="text-xs font-medium text-white/70">Proyek &amp; Pelamar</span>
            <p className="mt-1 tabular-nums text-2xl font-bold text-white">
              {openOpportunities.length} Proyek
            </p>
            <span className="text-xs text-white/70">
              {myApplications.length} pelamar siap ditinjau
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setQuickTopUpOpen(true)}
            className="rounded-[var(--radius-md)] bg-white/[0.06] px-4 py-3.5 text-left hover:bg-white/[0.12] transition-colors flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-xs font-medium text-white/70">Saldo Token Usaha</span>
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-subtle px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950">
                + Beli Token
              </span>
            </div>
            <p className="mt-1 tabular-nums text-2xl font-bold text-[#FBBF24]">
              {tokenBalance} Token
            </p>
            <span className="text-xs text-white/75">
              {tokenBalance >= 5
                ? `Cukup untuk ${Math.floor(tokenBalance / 5)} proyek · Klik untuk top-up cepat`
                : 'Klik di sini untuk isi Token cepat (QRIS / VA)'}
            </span>
          </button>
        </div>
      </section>

      {/* Asymmetric 8/4 Main Workspace Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left 8 Columns: Active Escrow Contracts with Milestone Progress */}
        <Card className="lg:col-span-8 overflow-hidden py-0">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 bg-subtle px-6 py-4 border-b border-line-subtle">
            <CardTitle className="type-h3">Kontrak Rekening Bersama Aktif</CardTitle>
            <Link
              to="/employer/projects"
              className="inline-flex min-h-[36px] items-center type-label-ui text-brand hover:underline"
            >
              Kelola semua kontrak →
            </Link>
          </CardHeader>

          <CardContent className="p-0">
            {myContracts.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<ShieldCheck className="h-6 w-6" weight="duotone" aria-hidden="true" />}
                  title="Belum ada kontrak Escrow aktif"
                  description="Terbitkan proyek baru atau buka kontak kandidat untuk mengunci dana aman di Rekening Bersama."
                  actionLabel="Buat Proyek Baru"
                  onAction={() => navigate('/umkm/projects/new')}
                />
              </div>
            ) : (
              <div className="divide-y divide-line-subtle">
                {myContracts.map((contract) => (
                  <Link
                    key={contract.id}
                    to={`/workspace/${contract.id}`}
                    className="block px-6 py-[18px] hover:bg-canvas transition-colors space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="type-label-ui text-ink">{contract.title}</p>
                        <p className="type-body-sm text-caption">
                          {contract.talentName} · Hak Talenta 90%:{' '}
                          <span className="tabular-nums font-semibold text-emerald-ink">
                            {formatMoney(contract.netTalentMinor, contract.currency, locale)}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <span className="type-mono-num text-ink">
                          {formatMoney(contract.grossAmountMinor, contract.currency, locale)}
                        </span>
                        <EscrowStatusBadge status={contract.escrowStatus} easyMode={easyMode} />
                      </div>
                    </div>

                    <Progress
                      value={getEscrowStageProgress(contract.escrowStatus)}
                      className="h-1.5 bg-subtle [&>*]:bg-emerald-accent"
                    />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right 4 Columns: Incoming Applicants & Published Opportunities Rail */}
        <div className="lg:col-span-4 space-y-5">
          <Card className="overflow-hidden py-0">
            <CardHeader className="bg-subtle px-5 py-3.5 border-b border-line-subtle">
              <CardTitle className="text-sm font-bold text-ink">Pelamar Masuk Terbaru</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {myApplications.length === 0 ? (
                <p className="p-5 type-body-sm text-caption">
                  Belum ada pelamar masuk pada lowongan terbuka Anda.
                </p>
              ) : (
                <div className="divide-y divide-line-subtle">
                  {myApplications.slice(0, 3).map((app) => (
                    <div key={app.id} className="px-5 py-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="type-label-ui text-ink truncate">
                            {app.talentName || (
                              <span className="tabular-nums">{app.candidateCode}</span>
                            )}
                          </p>
                          <p className="type-body-sm text-caption truncate">
                            {app.opportunityTitle}
                          </p>
                        </div>
                        <Badge variant="brand" className="tabular-nums shrink-0">
                          Lv {app.talentTierLevel}
                        </Badge>
                      </div>
                      <p className="type-body-sm text-muted line-clamp-2">{app.pitch}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Button
                          type="button"
                          variant="brand"
                          size="sm"
                          disabled={busyAppId === app.id}
                          onClick={() => void handleOpenApplicant(app.id)}
                        >
                          <ChatCircleText className="h-4 w-4" weight="bold" aria-hidden="true" />
                          {busyAppId === app.id ? 'Membuka...' : 'Chat'}
                        </Button>
                        <Button asChild variant="outline" size="sm">
                          <Link to="/employer/projects">Detail</Link>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="overflow-hidden py-0">
            <CardHeader className="bg-subtle px-5 py-3.5 border-b border-line-subtle">
              <CardTitle className="text-sm font-bold text-ink">Lowongan Proyek Anda</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {myOpportunities.length === 0 ? (
                <p className="p-5 type-body-sm text-caption">
                  Belum ada lowongan proyek yang diterbitkan.
                </p>
              ) : (
                <div className="divide-y divide-line-subtle">
                  {myOpportunities.slice(0, 4).map((opp) => (
                    <div
                      key={opp.id}
                      className="flex items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate type-label-ui text-ink">{opp.title}</p>
                        <p className="type-mono-num text-caption">
                          {formatMoney(opp.budgetMinor, opp.currency, locale)}
                        </p>
                      </div>
                      <OpportunityStatusBadge status={opp.status} easyMode={easyMode} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <QuickTokenTopUpModal
        open={quickTopUpOpen}
        onClose={() => setQuickTopUpOpen(false)}
      />
    </div>
  );
};
