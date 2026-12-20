import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  MagnifyingGlass,
  MapPin,
  ShieldCheck,
  SquaresFour,
  Stack,
  Users,
  X,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Opportunity } from '../types/timu';
import {
  calculateDistanceKm,
  formatDistance,
  formatMoney,
  formatQuotaLabel,
  isOpportunityVisibleToTalent,
} from '../lib/domain';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import './EmployerDiscoverPage.css';

type FilterChip = 'all' | 'priority' | 'mine' | 'escrow_gig' | 'part_time' | 'full_time' | 'remote';
type DiscoverViewMode = 'swipe' | 'grid';

function formatOpportunityTypeLabel(type: Opportunity['opportunityType'], easyMode: boolean): string {
  if (type === 'part_time') return 'Part-Time';
  if (type === 'full_time') return 'Full-Time';
  return easyMode ? 'Proyek Aman' : 'Proyek Escrow';
}

const SwipeOpportunityContent: React.FC<{
  opp: Opportunity;
  distanceKm: number | null;
  alreadyApplied: boolean;
  locale: 'id' | 'en';
  easyMode: boolean;
  active: boolean;
  onSkip: () => void;
  onApply: () => void;
}> = ({ opp, distanceKm, alreadyApplied, locale, easyMode, active, onSkip, onApply }) => {
  const netTalentMinor = Math.round(opp.budgetMinor * 0.9);
  return (
    <div className="tf-paper">
      <div className="tf-person">
        <div className="tf-person-top">
          <span className="tf-lockdisc tf-unlocked">
            <ShieldCheck className="h-5 w-5" weight="bold" aria-hidden="true" />
          </span>
          <div className="tf-identity">
            <p className="tf-minor tf-privacy">
              {formatOpportunityTypeLabel(opp.opportunityType, easyMode)} · Dana Escrow Terkunci
            </p>
            <h2 className="tf-name">{opp.businessName}</h2>
          </div>
          <Badge variant={opp.isPriority ? 'gold' : 'emerald'} className="tf-level">
            {opp.isPriority ? 'Prioritas' : 'Terbuka'}
          </Badge>
        </div>
        <p className="tf-location">
          {opp.workMode === 'remote'
            ? `Remote · ${opp.timezone}`
            : `${opp.city}${distanceKm !== null ? ` · ${formatDistance(distanceKm, 'km')}` : ''}`}
          {' · '}
          {opp.careerField}
        </p>
      </div>

      <div className="tf-main">
        <p className="tf-minor">Judul Proyek</p>
        <h3 className="tf-role">{opp.title}</h3>

        <div className="tf-skills">
          <span>{opp.careerField}</span>
          <span>{opp.workMode === 'remote' ? 'Remote' : opp.city}</span>
          <span>{formatQuotaLabel(opp.quotaTotal || 1, opp.quotaFilled || 0)}</span>
        </div>

        <div className="tf-stats">
          <div className="tf-fact">
            <p className="tf-minor">
              <Briefcase className="h-3.5 w-3.5 text-brand" weight="duotone" aria-hidden="true" />
              Nilai Proyek (Escrow)
            </p>
            <p className="tf-project">
              <span className="tabular-nums">{formatMoney(opp.budgetMinor, opp.currency, locale)}</span>
              {' · '}hak bersih {formatMoney(netTalentMinor, opp.currency, locale)}
            </p>
          </div>
          <div className="tf-fact">
            <p className="tf-minor">
              <Users className="h-3.5 w-3.5 text-emerald-accent" weight="duotone" aria-hidden="true" />
              Kebutuhan Tim
            </p>
            <p className="tf-cert">{formatQuotaLabel(opp.quotaTotal || 1, opp.quotaFilled || 0)}</p>
          </div>
        </div>

        {opp.description && <p className="tf-summary">{opp.description}</p>}

        <div className="tf-reference">
          <span className="tf-code">
            {opp.opportunityType === 'escrow_gig'
              ? 'Escrow 100% Pra-Tayang · Review 3×24 jam'
              : `${formatOpportunityTypeLabel(opp.opportunityType, easyMode)} · ${opp.city}`}
          </span>
        </div>

        <div className="tf-pair">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={active ? onSkip : undefined}
            tabIndex={active ? undefined : -1}
            className="tf-button tf-pass"
          >
            <X className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>Lewati</span>
          </Button>
          <Button
            type="button"
            variant="brand"
            size="lg"
            disabled={alreadyApplied}
            data-testid={active ? 'opportunity-select-btn' : undefined}
            onClick={active ? onApply : undefined}
            tabIndex={active ? undefined : -1}
            className="tf-button tf-contact"
          >
            <Check className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>
              {alreadyApplied
                ? 'Sudah Dilamar'
                : easyMode
                ? 'Lamar Pekerjaan'
                : 'Lamar Proyek'}
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
};

export const TalentOpportunitiesPage: React.FC = () => {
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
    applyToOpportunity,
  } = useWorkspace();

  const isId = locale === 'id';
  const [viewMode, setViewMode] = useState<DiscoverViewMode>('swipe');
  const [query, setQuery] = useState('');
  const [activeChip, setActiveChip] = useState<FilterChip>('all');
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [applyOpp, setApplyOpp] = useState<Opportunity | null>(null);
  const [pitch, setPitch] = useState('');
  const [portfolioLink, setPortfolioLink] = useState(talentProfile?.portfolioUrl || '');
  const [applyBusy, setApplyBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Swipe drag state (matching EmployerDiscoverPage)
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [swipeExitDir, setSwipeExitDir] = useState<'left' | 'right' | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (talentProfile?.portfolioUrl) {
      setPortfolioLink(talentProfile.portfolioUrl);
    }
  }, [talentProfile?.portfolioUrl]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  const myCareerField = talentProfile?.careerField || 'Art, Desain & Kreatif';

  const appliedOppIds = useMemo(
    () => new Set(applications.filter((a) => a.talentId === profile?.id).map((a) => a.opportunityId)),
    [applications, profile?.id]
  );

  // Only show opportunities that have completed Pre-Publish Escrow (status === 'open')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return opportunities
      .filter((o) => isOpportunityVisibleToTalent(o.status))
      .filter((o) => {
        if (activeChip === 'priority') return o.isPriority;
        if (activeChip === 'mine') return o.careerField === myCareerField;
        if (activeChip === 'escrow_gig') return o.opportunityType === 'escrow_gig';
        if (activeChip === 'part_time') return o.opportunityType === 'part_time';
        if (activeChip === 'full_time') return o.opportunityType === 'full_time';
        if (activeChip === 'remote') return o.workMode === 'remote';
        return true;
      })
      .filter((o) =>
        q
          ? o.title.toLowerCase().includes(q) ||
            o.businessName.toLowerCase().includes(q) ||
            o.careerField.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => Number(b.isPriority) - Number(a.isPriority));
  }, [opportunities, activeChip, myCareerField, query]);

  const swipeQueue = useMemo(() => {
    const skipSet = new Set(skippedIds);
    return filtered.filter((o) => !skipSet.has(o.id));
  }, [filtered, skippedIds]);

  const activeSwipeOpp = swipeQueue[0] || null;

  const handleSkipCurrent = useCallback(() => {
    if (!activeSwipeOpp || swipeExitDir) return;
    setSwipeExitDir('left');
    exitTimerRef.current = window.setTimeout(() => {
      setSkippedIds((prev) =>
        prev.includes(activeSwipeOpp.id) ? prev : [...prev, activeSwipeOpp.id]
      );
      setSwipeExitDir(null);
      setDragOffset({ x: 0, y: 0 });
    }, 180);
  }, [activeSwipeOpp, swipeExitDir]);

  const handleSelectCurrent = useCallback(() => {
    if (!activeSwipeOpp || swipeExitDir) return;
    if (appliedOppIds.has(activeSwipeOpp.id)) {
      handleSkipCurrent();
      return;
    }
    setApplyOpp(activeSwipeOpp);
    setDragOffset({ x: 0, y: 0 });
  }, [activeSwipeOpp, swipeExitDir, appliedOppIds, handleSkipCurrent]);

  // Keyboard shortcuts (ArrowLeft = Lewati, ArrowRight = Lamar)
  useEffect(() => {
    if (viewMode !== 'swipe' || !activeSwipeOpp || applyOpp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSkipCurrent();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSelectCurrent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, activeSwipeOpp, applyOpp, handleSkipCurrent, handleSelectCurrent]);

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, select')) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = (e.clientY - dragStartRef.current.y) * 0.25;
    setDragOffset({ x: dx, y: dy });
  };

  const finishCardDrag = () => {
    if (!dragStartRef.current) return;
    const dx = dragOffset.x;
    dragStartRef.current = null;
    setIsDragging(false);
    if (dx <= -90) {
      handleSkipCurrent();
    } else if (dx >= 90) {
      handleSelectCurrent();
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const cancelCardDrag = () => {
    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffset({ x: 0, y: 0 });
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyOpp || !pitch.trim()) return;
    setApplyBusy(true);
    const res = await applyToOpportunity(applyOpp.id, pitch.trim(), portfolioLink.trim());
    setApplyBusy(false);
    if (res.ok) {
      const submittedId = applyOpp.id;
      const submittedBiz = applyOpp.businessName;
      setApplyOpp(null);
      setPitch('');
      setSkippedIds((prev) => (prev.includes(submittedId) ? prev : [...prev, submittedId]));
      setFeedback({
        type: 'success',
        text: isId
          ? `Lamaran terkirim ke ${submittedBiz}.`
          : `Application submitted to ${submittedBiz}.`,
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim lamaran.' });
    }
  };

  if (loading && opportunities.length === 0) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const chips: { id: FilterChip; label: string }[] = [
    { id: 'all', label: 'Semua' },
    { id: 'priority', label: 'Prioritas' },
    { id: 'mine', label: `Bidang Saya` },
    { id: 'escrow_gig', label: 'Proyek' },
    { id: 'part_time', label: 'Part-Time' },
    { id: 'full_time', label: 'Full-Time' },
    { id: 'remote', label: 'Remote' },
  ];

  const leftSwipeProgress = Math.min(1, Math.max(0, -dragOffset.x / 110));
  const rightSwipeProgress = Math.min(1, Math.max(0, dragOffset.x / 110));
  const leftStampProgress = Math.min(1, Math.max(0, (-dragOffset.x - 28) / 82));
  const rightStampProgress = Math.min(1, Math.max(0, (dragOffset.x - 28) / 82));

  const activeDist =
    activeSwipeOpp && profile && activeSwipeOpp.workMode !== 'remote'
      ? calculateDistanceKm(profile.lat, profile.lng, activeSwipeOpp.lat, activeSwipeOpp.lng)
      : null;

  return (
    <div className="space-y-6">
      {/* Header + View Mode Switch (Swipe vs Grid) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <h1 className="type-h1 text-ink">
          {easyMode ? 'Cari Pekerjaan Aman' : isId ? 'Cari Proyek & UMKM' : 'Find Projects'}
        </h1>

        <div className="inline-flex items-center rounded-[var(--radius-md)] border border-line-subtle bg-surface p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('swipe')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-sm)] px-3 text-xs font-semibold transition-colors ${
              viewMode === 'swipe'
                ? 'bg-ink text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Stack className="h-4 w-4" weight="duotone" aria-hidden="true" />
            <span>Geser</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-sm)] px-3 text-xs font-semibold transition-colors ${
              viewMode === 'grid'
                ? 'bg-ink text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            <SquaresFour className="h-4 w-4" weight="duotone" aria-hidden="true" />
            <span>Grid</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setActiveChip(chip.id)}
              className={`min-h-[38px] rounded-[var(--radius-md)] px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeChip === chip.id
                  ? 'bg-ink text-white'
                  : 'border border-line-subtle bg-surface text-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-[280px] shrink-0">
          <MagnifyingGlass
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari proyek atau UMKM..."
            aria-label="Cari proyek atau UMKM"
            className="w-full min-h-[40px] rounded-[var(--radius-md)] border border-line-subtle bg-surface pr-3.5 pl-10 text-xs text-ink placeholder:text-muted/80 focus:border-line-strong"
          />
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-[var(--radius-md)] px-4 py-3 text-sm font-semibold ${
            feedback.type === 'success'
              ? 'bg-status-success-bg text-status-success-text'
              : 'bg-status-error-bg text-status-error-text'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Content: Swipe Deck OR Clean Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-6 py-12 text-center space-y-3">
          <h2 className="type-h2 text-ink">Tidak ada peluang yang cocok</h2>
          <p className="mx-auto max-w-md text-sm text-muted">
            Coba kata kunci lain atau tampilkan semua proyek &amp; lowongan UMKM yang terbuka.
          </p>
          <Button
            type="button"
            variant="brand"
            onClick={() => {
              setQuery('');
              setActiveChip('all');
              setSkippedIds([]);
            }}
          >
            <ArrowCounterClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>Tampilkan Semua</span>
          </Button>
        </div>
      ) : viewMode === 'swipe' ? (
        <div className="tf-deck-shell">
          <section
            id="timu-deck"
            data-bubbles="side"
            aria-label="Kartu Geser Proyek UMKM"
            className="mx-auto space-y-4"
          >
            {!activeSwipeOpp ? (
              <div className="mx-auto max-w-[600px] rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-6 py-12 text-center space-y-3">
                <h2 className="type-h2 text-ink">
                  Semua proyek pada filter ini sudah ditinjau
                </h2>
                <p className="mx-auto max-w-md text-sm text-muted">
                  Anda telah meninjau seluruh {filtered.length} peluang yang cocok. Tampilkan ulang
                  proyek yang dilewati atau beralih ke tampilan Grid.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <Button
                    type="button"
                    variant="brand"
                    onClick={() => setSkippedIds([])}
                  >
                    <ArrowCounterClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
                    <span>Tampilkan Ulang Proyek</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setViewMode('grid')}
                  >
                    <SquaresFour className="h-4 w-4" weight="duotone" aria-hidden="true" />
                    <span>Lihat Semua (Grid)</span>
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="tf-stage">
                  <div className="tf-board">
                    <div className="tf-info">
                      <div className="tf-match">
                        <span>
                          Escrow{' '}
                          <b className="tabular-nums">
                            {formatMoney(activeSwipeOpp.budgetMinor, activeSwipeOpp.currency, locale)}
                          </b>
                        </span>
                      </div>
                      <div className="tf-hint">
                        <ArrowLeft weight="bold" aria-hidden="true" />
                        <span id="tf-hint">Geser kartu</span>
                        <ArrowRight weight="bold" aria-hidden="true" />
                      </div>
                      <span className="tf-distance">
                        <MapPin className="h-3.5 w-3.5 text-brand" weight="fill" aria-hidden="true" />
                        <span className="tabular-nums">
                          {activeSwipeOpp.workMode === 'remote'
                            ? `Remote · ${activeSwipeOpp.timezone}`
                            : activeDist !== null
                            ? formatDistance(activeDist, 'km')
                            : activeSwipeOpp.city}
                        </span>
                      </span>
                    </div>

                    <div className="tf-stack">
                      {swipeQueue.slice(0, 3).map((opp, layer) => {
                        const active = layer === 0;
                        const oppDist =
                          profile && opp.workMode !== 'remote'
                            ? calculateDistanceKm(profile.lat, profile.lng, opp.lat, opp.lng)
                            : null;
                        const alreadyApplied = appliedOppIds.has(opp.id);
                        return (
                          <div
                            key={opp.id}
                            className="tf-card"
                            data-layer={layer}
                            data-drag={active && isDragging ? '' : undefined}
                            data-exiting={active && swipeExitDir ? swipeExitDir : undefined}
                            aria-hidden={active ? undefined : true}
                            inert={!active}
                            onPointerDown={active ? handleCardPointerDown : undefined}
                            onPointerMove={active ? handleCardPointerMove : undefined}
                            onPointerUp={active ? finishCardDrag : undefined}
                            onPointerCancel={active ? cancelCardDrag : undefined}
                            style={
                              active
                                ? {
                                    transform:
                                      swipeExitDir === 'left'
                                        ? 'translateX(-120%) rotate(-10deg)'
                                        : swipeExitDir === 'right'
                                        ? 'translateX(120%) rotate(10deg)'
                                        : `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${
                                            dragOffset.x * 0.035
                                          }deg)`,
                                    opacity: swipeExitDir ? 0 : 1,
                                    transition: isDragging
                                      ? 'none'
                                      : swipeExitDir
                                      ? 'transform 180ms ease-out, opacity 180ms ease-out'
                                      : undefined,
                                    touchAction: 'pan-y',
                                  }
                                : undefined
                            }
                          >
                            {active && (
                              <>
                                <div
                                  className="tf-swipe-overlay tf-swipe-overlay-pass"
                                  aria-hidden="true"
                                  style={{ opacity: leftSwipeProgress * 0.08 }}
                                />
                                <div
                                  className="tf-swipe-overlay tf-swipe-overlay-contact"
                                  aria-hidden="true"
                                  style={{ opacity: rightSwipeProgress * 0.08 }}
                                />
                                <div
                                  className="tf-stamp tf-stamp-pass"
                                  aria-hidden="true"
                                  style={{
                                    opacity: leftStampProgress,
                                    transform: `scale(${0.94 + leftStampProgress * 0.06})`,
                                  }}
                                >
                                  <span className="tf-stamp-label">
                                    <X weight="bold" aria-hidden="true" /> LEWATI
                                  </span>
                                </div>
                                <div
                                  className="tf-stamp tf-stamp-contact"
                                  aria-hidden="true"
                                  style={{
                                    opacity: rightStampProgress,
                                    transform: `scale(${0.94 + rightStampProgress * 0.06})`,
                                  }}
                                >
                                  <span className="tf-stamp-label">
                                    <Check weight="bold" aria-hidden="true" />
                                    {alreadyApplied ? 'SUDAH DILAMAR' : 'LAMAR PROYEK'}
                                  </span>
                                </div>
                              </>
                            )}
                            <SwipeOpportunityContent
                              opp={opp}
                              distanceKm={oppDist}
                              alreadyApplied={alreadyApplied}
                              locale={locale}
                              easyMode={easyMode}
                              active={active}
                              onSkip={handleSkipCurrent}
                              onApply={handleSelectCurrent}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="tf-footer flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-caption">
                  <span>
                    Geser kartu atau tekan panah ← / → ·{' '}
                    <strong className="tabular-nums text-ink">{swipeQueue.length}</strong> proyek
                    tersisa
                  </span>
                  {skippedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSkippedIds([])}
                      className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                    >
                      <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                      Tampilkan ulang ({skippedIds.length})
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filtered.map((opp) => {
            const dist = profile
              ? calculateDistanceKm(profile.lat, profile.lng, opp.lat, opp.lng)
              : 1.0;
            const alreadyApplied = appliedOppIds.has(opp.id);
            return (
              <article
                key={opp.id}
                className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5 sm:p-6 transition-colors hover:border-line-strong"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted">
                        {opp.businessName} · {formatOpportunityTypeLabel(opp.opportunityType, easyMode)}
                        {opp.isPriority ? ' · Prioritas' : ''}
                      </p>
                      <h2 className="mt-1 font-display text-lg font-bold text-ink leading-snug">
                        {opp.title}
                      </h2>
                    </div>
                    <span className="shrink-0 text-base font-bold text-ink tabular-nums">
                      {formatMoney(opp.budgetMinor, opp.currency, locale)}
                    </span>
                  </div>

                  <p className="text-xs text-muted">
                    {opp.workMode === 'remote'
                      ? `Remote · ${opp.timezone}`
                      : `${opp.city} · ${dist} km`}
                    {' · '}
                    {formatQuotaLabel(opp.quotaTotal || 1, opp.quotaFilled || 0)}
                  </p>

                  <p className="line-clamp-2 text-sm text-muted leading-relaxed">
                    {opp.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-line-subtle pt-4">
                  <span className="text-xs font-medium text-muted">{opp.careerField}</span>
                  <Button
                    type="button"
                    variant={alreadyApplied ? 'secondary' : 'brand'}
                    size="sm"
                    disabled={alreadyApplied}
                    onClick={() => setApplyOpp(opp)}
                  >
                    {alreadyApplied ? 'Sudah Dilamar' : easyMode ? 'Lamar Pekerjaan' : 'Lamar Proyek'}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Apply Modal */}
      <Modal
        open={Boolean(applyOpp)}
        onClose={() => setApplyOpp(null)}
        title={applyOpp ? `Lamar: ${applyOpp.title}` : ''}
        description={
          applyOpp
            ? `${applyOpp.businessName} · ${formatMoney(applyOpp.budgetMinor, applyOpp.currency, locale)} · ${formatQuotaLabel(
                applyOpp.quotaTotal || 1,
                applyOpp.quotaFilled || 0
              )}`
            : undefined
        }
      >
        <form onSubmit={handleApply} className="space-y-4">
          <div>
            <label htmlFor="opp-pitch" className="block text-xs font-bold text-ink mb-1.5">
              Pesan Lamaran (Min. 10 Karakter)
            </label>
            <textarea
              id="opp-pitch"
              rows={3}
              required
              minLength={10}
              placeholder="Jelaskan pengalaman relevan dan estimasi waktu penyelesaian..."
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              className="w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="opp-portfolio" className="block text-xs font-bold text-ink mb-1.5">
              Tautan Portofolio (Opsional)
            </label>
            <input
              id="opp-portfolio"
              type="url"
              placeholder="https://..."
              value={portfolioLink}
              onChange={(e) => setPortfolioLink(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setApplyOpp(null)}>
              Batal
            </Button>
            <Button type="submit" variant="brand" disabled={applyBusy || pitch.trim().length < 10}>
              {applyBusy ? 'Mengirim...' : 'Kirim Lamaran'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
