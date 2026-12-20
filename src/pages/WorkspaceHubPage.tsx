import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  ChatCircle,
  CheckCircle,
  Clock,
  FolderOpen,
  Kanban,
  SealCheck,
  ShieldCheck,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatMoney } from '../lib/domain';
import { EscrowStatusBadge } from '../components/StatusBadge';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Progress } from '../components/ui/progress';

function getProgressForStatus(status: string): number {
  switch (status) {
    case 'pending_funding':
      return 15;
    case 'funded':
      return 40;
    case 'revision_requested':
      return 60;
    case 'deliverable_submitted':
      return 82;
    case 'released':
      return 100;
    default:
      return 30;
  }
}

function getStageLabel(status: string, isEmployer: boolean): string {
  switch (status) {
    case 'pending_funding':
      return 'Menunggu konfirmasi setoran Escrow';
    case 'funded':
      return isEmployer
        ? 'Sedang dikerjakan oleh Talenta'
        : 'Dana aman terkunci — silakan kerjakan & kirim hasil';
    case 'deliverable_submitted':
      return isEmployer
        ? 'Hasil kerja terkirim — periksa dalam 3×24 jam'
        : 'Menunggu pemeriksaan UMKM (batas 3×24 jam)';
    case 'revision_requested':
      return 'Revisi diminta — dana tetap aman terkunci di Escrow';
    case 'disputed':
      return 'Dalam mediasi TiMu — dana dibekukan sementara';
    case 'released':
      return 'Selesai · Dana 90% cair & sertifikat terbit';
    case 'refunded':
      return 'Dibatalkan · Dana dikembalikan';
    default:
      return 'Aktif';
  }
}

export const WorkspaceHubPage: React.FC = () => {
  const {
    locale,
    currency,
    easyMode,
    loading,
    error,
    retryLoad,
    profile,
    contracts,
    certificates,
    conversations,
  } = useWorkspace();

  const isEmployerMode = profile?.activeMode === 'employer';

  const myContracts = useMemo(() => {
    if (!profile) return [];
    return contracts.filter((c) =>
      isEmployerMode ? c.employerId === profile.id : c.talentId === profile.id
    );
  }, [contracts, isEmployerMode, profile]);

  const activeWorkspaces = useMemo(
    () =>
      myContracts.filter(
        (c) => c.escrowStatus !== 'released' && c.escrowStatus !== 'refunded'
      ),
    [myContracts]
  );

  const completedWorkspaces = useMemo(
    () =>
      myContracts.filter(
        (c) => c.escrowStatus === 'released' || c.escrowStatus === 'refunded'
      ),
    [myContracts]
  );

  const awaitingReviewCount = useMemo(
    () => activeWorkspaces.filter((c) => c.escrowStatus === 'deliverable_submitted').length,
    [activeWorkspaces]
  );

  const totalLockedMinor = useMemo(
    () => activeWorkspaces.reduce((sum, c) => sum + c.grossAmountMinor, 0),
    [activeWorkspaces]
  );

  if (loading && !profile) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="type-label-ui text-brand">Ruang Kerja Escrow</p>
          <h1 className="type-h1 text-ink">Ruang Kerja Proyek</h1>
          <p className="type-body-sm text-muted max-w-2xl">
            Pantau progres pengerjaan, unggah atau periksa hasil kerja (deliverable), ajukan revisi,
            hingga cairkan dana Escrow 90/10 dan terbitkan sertifikat QR di satu tempat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button asChild variant="outline">
            <Link to={isEmployerMode ? '/employer/chat' : '/talent/chat'}>
              <ChatCircle className="h-4 w-4" weight="duotone" aria-hidden="true" />
              <span>Buka Pesan</span>
            </Link>
          </Button>
          <Button asChild variant="brand">
            <Link to={isEmployerMode ? '/umkm/projects/new' : '/talent/opportunities'}>
              <Briefcase className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>{isEmployerMode ? 'Buat Proyek Baru' : 'Cari Proyek Baru'}</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="shadow-card">
          <CardContent className="p-5 space-y-1">
            <span className="text-xs font-semibold text-muted">Ruang Kerja Aktif</span>
            <p className="tabular-nums text-2xl font-extrabold text-ink">
              {activeWorkspaces.length}
            </p>
            <span className="text-xs text-caption">
              {awaitingReviewCount > 0
                ? `${awaitingReviewCount} menunggu review 3×24 jam`
                : 'Semua progres terpantau aman'}
            </span>
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardContent className="p-5 space-y-1">
            <span className="text-xs font-semibold text-muted">Total Dana Escrow Terkunci</span>
            <p className="tabular-nums text-2xl font-extrabold text-brand">
              {formatMoney(totalLockedMinor, currency, locale)}
            </p>
            <span className="text-xs text-emerald-accent font-semibold">
              100% dilindungi Rekening Bersama
            </span>
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardContent className="p-5 space-y-1">
            <span className="text-xs font-semibold text-muted">Proyek Selesai &amp; Tersertifikasi</span>
            <p className="tabular-nums text-2xl font-extrabold text-ink">
              {completedWorkspaces.length}
            </p>
            <span className="text-xs text-caption">Sertifikat QR permanen diterbitkan</span>
          </CardContent>
        </Card>
      </div>

      {/* Active Workspaces */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="type-h2 text-ink">Proyek Berjalan</h2>
          <Badge variant="brand" className="tabular-nums">
            {activeWorkspaces.length} Aktif
          </Badge>
        </div>

        {activeWorkspaces.length === 0 ? (
          <Card className="shadow-card">
            <CardContent className="p-8 sm:p-10 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] bg-brand-soft text-brand">
                <FolderOpen className="h-7 w-7" weight="duotone" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="type-h3 text-ink">Belum ada Ruang Kerja aktif</h3>
                <p className="text-sm text-muted leading-relaxed">
                  {isEmployerMode
                    ? 'Ruang Kerja otomatis terbuka setelah Anda membuat proyek Escrow dan memilih (hire) pelamar, atau membuka kontrak Escrow langsung dari menu Pesan.'
                    : 'Ruang Kerja otomatis terbuka setelah lamaran Anda diterima UMKM dan dana proyek dikunci di Rekening Bersama Aman.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-2xl mx-auto pt-2 text-left text-xs">
                <div className="rounded-[var(--radius-md)] border border-line bg-canvas p-3">
                  <p className="font-bold text-ink">1. Sepakat di Pesan</p>
                  <p className="mt-0.5 text-muted">
                    Diskusikan brief &amp; target hasil kerja langsung di ruang Pesan TiMu.
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-line bg-canvas p-3">
                  <p className="font-bold text-ink">2. Kunci Dana Escrow</p>
                  <p className="mt-0.5 text-muted">
                    Dana proyek 100% dikunci aman sehingga kedua pihak terlindungi.
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-line bg-canvas p-3">
                  <p className="font-bold text-ink">3. Serah Terima &amp; Cair</p>
                  <p className="mt-0.5 text-muted">
                    Kirim hasil di Ruang Kerja, review 3×24 jam, cair 90% + Sertifikat QR.
                  </p>
                </div>
              </div>
              <div className="pt-2">
                <Button asChild variant="brand">
                  <Link to={isEmployerMode ? '/employer/projects' : '/talent/opportunities'}>
                    {isEmployerMode ? 'Kelola Proyek & Pelamar' : 'Jelajahi Proyek Terbuka'}
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {activeWorkspaces.map((ctr) => {
              const progress = getProgressForStatus(ctr.escrowStatus);
              const stageHint = getStageLabel(ctr.escrowStatus, isEmployerMode);
              const linkedConv = conversations.find(
                (c) =>
                  c.contractId === ctr.id ||
                  (c.employerId === ctr.employerId && c.talentId === ctr.talentId)
              );
              const chatHref = linkedConv
                ? `${isEmployerMode ? '/employer/chat' : '/talent/chat'}?conv=${encodeURIComponent(
                    linkedConv.id
                  )}`
                : isEmployerMode
                ? '/employer/chat'
                : '/talent/chat';

              return (
                <Card
                  key={ctr.id}
                  className={`shadow-card transition-colors hover:border-brand/40 ${
                    ctr.escrowStatus === 'deliverable_submitted'
                      ? 'border-brand/50 ring-1 ring-brand/15'
                      : ''
                  }`}
                >
                  <CardContent className="p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <EscrowStatusBadge status={ctr.escrowStatus} easyMode={easyMode} />
                          <span className="tabular-nums text-[11px] font-semibold text-caption">
                            #{ctr.id}
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-extrabold text-ink leading-snug">
                          {ctr.title}
                        </h3>
                        <p className="text-xs text-muted">
                          {isEmployerMode ? `Talenta: ${ctr.talentName}` : `UMKM: ${ctr.businessName}`}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="tabular-nums text-lg font-extrabold text-brand">
                          {formatMoney(ctr.grossAmountMinor, ctr.currency, locale)}
                        </p>
                        <p className="text-[11px] text-emerald-accent font-semibold">
                          Hak Talenta: {formatMoney(ctr.netTalentMinor, ctr.currency, locale)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                          <Clock className="h-3.5 w-3.5 text-brand" weight="bold" aria-hidden="true" />
                          {stageHint}
                        </span>
                        <span className="tabular-nums font-bold text-muted">{progress}%</span>
                      </div>
                      <Progress value={progress} className="h-2 bg-subtle [&>*]:bg-brand" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={chatHref}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line bg-canvas px-3 text-xs font-bold text-ink hover:bg-subtle transition-colors"
                        >
                          <ChatCircle className="h-4 w-4 text-brand" weight="duotone" aria-hidden="true" />
                          <span>Pesan</span>
                        </Link>
                        <Link
                          to={`/workspace/${ctr.id}/board`}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-brand/30 bg-brand-soft/50 px-3 text-xs font-bold text-brand hover:bg-brand-soft transition-colors"
                        >
                          <Kanban className="h-4 w-4" weight="duotone" aria-hidden="true" />
                          <span>Papan Tugas</span>
                        </Link>
                      </div>

                      <Button asChild variant="brand" size="sm">
                        <Link to={`/workspace/${ctr.id}`}>
                          <span>
                            {ctr.escrowStatus === 'deliverable_submitted' && isEmployerMode
                              ? 'Periksa & Cairkan Dana'
                              : 'Masuk Ruang Kerja'}
                          </span>
                          <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Workspaces */}
      {completedWorkspaces.length > 0 && (
        <section className="space-y-3">
          <h2 className="type-h2 text-ink">Riwayat Ruang Kerja Selesai</h2>
          <div className="divide-y divide-line overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface">
            {completedWorkspaces.map((ctr) => {
              const cert = certificates.find((c) => c.contractId === ctr.id);
              return (
                <div
                  key={ctr.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CheckCircle
                        className="h-4 w-4 text-emerald-accent shrink-0"
                        weight="fill"
                        aria-hidden="true"
                      />
                      <span className="font-display text-sm font-bold text-ink">{ctr.title}</span>
                      <EscrowStatusBadge status={ctr.escrowStatus} easyMode={easyMode} />
                    </div>
                    <p className="text-xs text-muted">
                      {isEmployerMode ? ctr.talentName : ctr.businessName} ·{' '}
                      <span className="tabular-nums font-semibold text-ink">
                        {formatMoney(ctr.grossAmountMinor, ctr.currency, locale)}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {cert && (
                      <Link
                        to={`/verify/${cert.verificationCode}`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-md)] bg-emerald-soft px-3 text-xs font-bold text-emerald-ink hover:opacity-90"
                      >
                        <SealCheck className="h-4 w-4" weight="fill" aria-hidden="true" />
                        <span>Sertifikat QR</span>
                      </Link>
                    )}
                    <Link
                      to={`/workspace/${ctr.id}`}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-[var(--radius-md)] border border-line bg-canvas px-3 text-xs font-bold text-ink hover:bg-subtle"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-brand" weight="duotone" aria-hidden="true" />
                      <span>Detail</span>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
