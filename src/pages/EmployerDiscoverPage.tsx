import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEntrance, prefersReducedMotion } from '../lib/motion';
import { useNavigate } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  ArrowsHorizontal,
  ArrowSquareOut,
  Briefcase,
  Cards,
  ChatCircleText,
  CheckCircle,
  Crown,
  GraduationCap,
  HandSwipeRight,
  Lock,
  LockOpen,
  MapPin,
  ShieldCheck,
  SquaresFour,
  X,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { BlindTalentCard } from '../components/BlindTalentCard';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Switch } from '../components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';
import {
  CAREER_FIELD_OPTIONS,
  formatDistance,
  formatMoney,
  formatWorkModeAvailability,
  getCareerGroupForField,
  getSubscriptionPriceMinor,
  isSafeExternalUrl,
  rankTalentsWithRookieRotation,
} from '../lib/domain';
import type { BlindTalentCardData } from '../types/timu';

const QUICK_FIELD_CHIPS = [
  { id: 'all', label: 'Semua Bidang', matchField: 'all' },
  { id: 'design', label: 'Desain & Kreatif', matchField: 'Art, Desain & Kreatif' },
  { id: 'marketing', label: 'Marketing & Medsos', matchField: 'Marketing & Media Sosial' },
  { id: 'tech', label: 'IT & Toko Online', matchField: 'IT, Web & Digital' },
] as const;

type DistanceFilter = 'all' | 'nearest' | '5' | '15' | '30' | '50';
type DiscoverViewMode = 'swipe' | 'grid';

const DISTANCE_FILTER_OPTIONS: { value: DistanceFilter; label: string }[] = [
  { value: 'all', label: 'Semua / Remote' },
  { value: 'nearest', label: 'Terdekat (urut km)' },
  { value: '5', label: 'Radius ≤ 5 km' },
  { value: '15', label: 'Radius ≤ 15 km' },
  { value: '30', label: 'Radius ≤ 30 km' },
  { value: '50', label: 'Radius ≤ 50 km' },
];

/**
 * P6 · Cari Talenta Anonim (/umkm/talents) + M1 · Modal Buka Kontak (1 Token)
 * Figma nodes 13:340 & 10:556:
 * - Clean grid of Domain / Blind Talent Card without dark gradient headers
 * - 30% Rookie Rotation badge + flat surface filter bar
 * - Clicking "Buka Kontak" opens M1 1-Token confirmation modal with 2×24h Auto-Refund guarantee
 */
export const EmployerDiscoverPage: React.FC = () => {
  useEntrance('section.grid.items-stretch > *', [], { staggerMs: 60, translateY: 20 });
  const navigate = useNavigate();
  const {
    locale,
    currency,
    easyMode,
    loading,
    error,
    retryLoad,
    profile,
    blindTalents,
    employerProfile,
    opportunities,
    unlockTalent,
    sendMessage,
    activateSubscription,
  } = useWorkspace();

  const isId = locale === 'id';
  const [viewMode, setViewMode] = useState<DiscoverViewMode>('swipe');
  const [selectedField, setSelectedField] = useState<string>('all');
  const [distanceFilter, setDistanceFilter] = useState<DistanceFilter>('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [swipeExitDir, setSwipeExitDir] = useState<'left' | 'right' | null>(null);
  const [nudgeOffset, setNudgeOffset] = useState(0);
  const [hasInteractedSwipe, setHasInteractedSwipe] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const [promoDismissed, setPromoDismissed] = useState(false);

  const [confirmUnlockId, setConfirmUnlockId] = useState<string | null>(null);
  const [postUnlockCard, setPostUnlockCard] = useState<BlindTalentCardData | null>(null);
  const [inviteModalCard, setInviteModalCard] = useState<BlindTalentCardData | null>(null);
  const [inviteBusyOppId, setInviteBusyOppId] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [premiumModalOpen, setPremiumModalOpen] = useState(false);
  const [premiumBusy, setPremiumBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const myInvitableProjects = useMemo(
    () =>
      opportunities.filter(
        (o) => o.employerId === profile?.id && (o.status === 'open' || o.status === 'active')
      ),
    [opportunities, profile?.id]
  );

  const availableFields = useMemo(() => Array.from(CAREER_FIELD_OPTIONS), []);

  const visibleDeck = useMemo(() => {
    const maxKm =
      distanceFilter === 'all' || distanceFilter === 'nearest' ? null : Number(distanceFilter);

    const filtered = blindTalents
      .filter((item) => {
        if (selectedField === 'all') return true;
        return (
          item.talent.careerField === selectedField ||
          getCareerGroupForField(item.talent.careerField) === selectedField
        );
      })
      .filter((item) => {
        if (maxKm === null) return true;
        return typeof item.distanceKm === 'number' && item.distanceKm <= maxKm;
      })
      .filter((item) => (verifiedOnly ? item.talent.isVerified : true));

    const ranked = rankTalentsWithRookieRotation(filtered, {
      preferredField: selectedField === 'all' ? undefined : selectedField,
    });

    if (distanceFilter !== 'all') {
      return [...ranked].sort((a, b) => {
        const da = typeof a.distanceKm === 'number' ? a.distanceKm : Number.POSITIVE_INFINITY;
        const db = typeof b.distanceKm === 'number' ? b.distanceKm : Number.POSITIVE_INFINITY;
        return da - db;
      });
    }

    return ranked;
  }, [blindTalents, selectedField, distanceFilter, verifiedOnly]);

  const swipeQueue = useMemo(() => {
    if (skippedIds.length === 0) return visibleDeck;
    const skipSet = new Set(skippedIds);
    return visibleDeck.filter((c) => !skipSet.has(c.talent.userId));
  }, [visibleDeck, skippedIds]);

  const activeSwipeCard = swipeQueue[0] ?? null;
  const nextSwipeCard = swipeQueue[1] ?? null;
  const thirdSwipeCard = swipeQueue[2] ?? null;

  // One-time gentle nudge peek animation on Swipe view so users immediately recognize cards are swipeable
  useEffect(() => {
    if (viewMode !== 'swipe' || !activeSwipeCard || hasInteractedSwipe || prefersReducedMotion()) {
      return;
    }
    const t1 = window.setTimeout(() => setNudgeOffset(24), 450);
    const t2 = window.setTimeout(() => setNudgeOffset(-20), 900);
    const t3 = window.setTimeout(() => setNudgeOffset(0), 1320);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [viewMode, activeSwipeCard?.talent.userId, hasInteractedSwipe]);

  const openChatRoute = useCallback(
    (conversationId?: string) => {
      if (conversationId) {
        navigate(`/employer/chat?conv=${encodeURIComponent(conversationId)}`);
      } else {
        navigate('/employer/chat');
      }
    },
    [navigate]
  );

  const handleSkipCurrent = useCallback(() => {
    if (!activeSwipeCard || swipeExitDir) return;
    const targetId = activeSwipeCard.talent.userId;
    setSwipeExitDir('left');
    window.setTimeout(() => {
      setSkippedIds((prev) => (prev.includes(targetId) ? prev : [...prev, targetId]));
      setDragOffset({ x: 0, y: 0 });
      setSwipeExitDir(null);
    }, 180);
  }, [activeSwipeCard, swipeExitDir]);

  const handleSelectCurrent = useCallback(() => {
    if (!activeSwipeCard) return;
    if (activeSwipeCard.isUnlocked) {
      setInviteModalCard(activeSwipeCard);
    } else {
      setConfirmUnlockId(activeSwipeCard.talent.userId);
    }
  }, [activeSwipeCard]);

  useEffect(() => {
    if (viewMode !== 'swipe') return;
    const anyModalOpen = Boolean(
      confirmUnlockId || postUnlockCard || inviteModalCard || premiumModalOpen
    );
    if (anyModalOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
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
  }, [
    viewMode,
    confirmUnlockId,
    postUnlockCard,
    inviteModalCard,
    premiumModalOpen,
    handleSkipCurrent,
    handleSelectCurrent,
  ]);

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select')) return;
    setHasInteractedSwipe(true);
    setNudgeOffset(0);
    dragStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || dragStartRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = (e.clientY - dragStartRef.current.y) * 0.2;
    setDragOffset({ x: dx, y: dy });
  };

  const finishCardDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || dragStartRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragStartRef.current.x;
    dragStartRef.current = null;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // pointer capture may already be released
    }

    if (dx <= -95) {
      handleSkipCurrent();
    } else if (dx >= 95) {
      setDragOffset({ x: 0, y: 0 });
      handleSelectCurrent();
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const cardToUnlock = blindTalents.find((c) => c.talent.userId === confirmUnlockId);
  const tokenBalance = employerProfile?.tokenBalance ?? 0;
  const premiumPrice = getSubscriptionPriceMinor('employer_premium', currency);

  const handleConfirmUnlock = async () => {
    if (!confirmUnlockId) return;
    setUnlockBusy(true);
    setFeedback(null);
    const res = await unlockTalent(confirmUnlockId);
    setUnlockBusy(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Gagal membuka profil talenta.' });
      setConfirmUnlockId(null);
      return;
    }

    setConfirmUnlockId(null);
    if (res.card) {
      setPostUnlockCard(res.card);
    }
  };

  const handleInviteToProject = async (
    card: BlindTalentCardData,
    oppId: string,
    oppTitle: string
  ) => {
    setInviteBusyOppId(oppId);
    if (card.conversationId) {
      await sendMessage(
        card.conversationId,
        `Halo ${
          card.revealedIdentity?.fullName || 'Kak'
        }! Kami mengundang Anda untuk bergabung di proyek "${oppTitle}" bersama ${
          employerProfile?.businessName || 'UMKM kami'
        }. Silakan cek detailnya dan balas di sini ya.`
      );
    }
    setInviteBusyOppId(null);
    setInviteModalCard(null);
    setPostUnlockCard(null);
    openChatRoute(card.conversationId);
  };

  const handleUpgradePremium = async () => {
    setPremiumBusy(true);
    const res = await activateSubscription('employer_premium', currency, 'employer');
    setPremiumBusy(false);
    if (res.ok) {
      setPremiumModalOpen(false);
      setFeedback({
        type: 'success',
        text: isId
          ? 'Prioritas UMKM aktif! Lowongan Anda kini tampil di urutan teratas.'
          : 'SME Priority activated! Your projects now appear at the top.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengaktifkan paket.' });
    }
  };

  if (loading && blindTalents.length === 0) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  return (
    <div className="space-y-6">
      {/* Header Row (Figma P6 node 13:373) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="type-label-ui text-brand">
            {easyMode ? 'Cari Pekerja Terpercaya' : 'Blind Skill-First Discovery'}
          </p>
          <h1 className="type-h1 text-ink">
            {easyMode
              ? 'Pilih Pekerja Sesuai Kebutuhan Usaha Anda'
              : isId
              ? 'Temukan Talenta Berdasarkan Keahlian Nyata'
              : 'Discover Talent by Verified Skills'}
          </h1>
          {easyMode && (
            <p className="text-sm text-muted">
              Cukup pilih bidang di bawah, lalu geser kartu ke kanan atau klik tombol biru untuk
              mulai mengobrol.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {!easyMode && (
            <Badge variant="emerald">
              <span className="font-mono-num">30%</span> Kuota Rotasi Pemula Aktif
            </Badge>
          )}

          <ToggleGroup
            type="single"
            value={viewMode}
            onValueChange={(v) => {
              if (v === 'swipe' || v === 'grid') setViewMode(v);
            }}
            variant="outline"
            spacing={1}
            aria-label="Mode tampilan kandidat"
          >
            <ToggleGroupItem
              value="swipe"
              className="min-h-[38px] gap-1.5 px-3 text-xs font-semibold data-[state=on]:bg-brand-soft data-[state=on]:text-brand data-[state=on]:border-brand/40"
            >
              <Cards className="h-4 w-4" weight="duotone" aria-hidden="true" />
              <span>Kartu Geser</span>
            </ToggleGroupItem>
            <ToggleGroupItem
              value="grid"
              className="min-h-[38px] gap-1.5 px-3 text-xs font-semibold data-[state=on]:bg-brand-soft data-[state=on]:text-brand data-[state=on]:border-brand/40"
            >
              <SquaresFour className="h-4 w-4" weight="duotone" aria-hidden="true" />
              <span>Grid</span>
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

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

      {/* Clean Editorial Filter Bar (Simplified to 4 big buttons in Mode Sederhana) */}
      {easyMode ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {QUICK_FIELD_CHIPS.map((chip) => {
            const active = selectedField === chip.matchField;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSelectedField(chip.matchField)}
                className={`min-h-[52px] rounded-2xl border-2 px-4 py-2.5 text-sm font-extrabold transition-colors ${
                  active
                    ? 'border-brand bg-brand text-brand-fg shadow-xs'
                    : 'border-line-strong bg-surface text-ink hover:border-brand/50'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      ) : (
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-4 py-3.5 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <ToggleGroup
            type="single"
            value={selectedField}
            onValueChange={(v) => setSelectedField(v || 'all')}
            variant="outline"
            spacing={2}
            className="flex flex-wrap"
          >
            {QUICK_FIELD_CHIPS.map((chip) => (
              <ToggleGroupItem
                key={chip.id}
                value={chip.matchField}
                className="min-h-[40px] px-3.5 text-xs font-semibold data-[state=on]:bg-brand-soft data-[state=on]:text-brand data-[state=on]:border-brand/40"
              >
                {chip.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <div className="flex flex-wrap items-center gap-3 border-l border-line-subtle pl-3">
            <div className="flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-brand shrink-0" weight="duotone" aria-hidden="true" />
              <Select
                value={distanceFilter}
                onValueChange={(v) => setDistanceFilter(v as DistanceFilter)}
              >
                <SelectTrigger
                  id="discover-distance-filter"
                  aria-label="Saring jarak terdekat dalam kilometer"
                  className="w-[175px] h-[40px] bg-canvas text-xs font-semibold"
                >
                  <SelectValue placeholder="Jarak (km)" />
                </SelectTrigger>
                <SelectContent>
                  {DISTANCE_FILTER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <label className="inline-flex min-h-[40px] items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
              <Switch checked={verifiedOnly} onCheckedChange={setVerifiedOnly} />
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-4 w-4 text-emerald-accent" weight="duotone" aria-hidden="true" />
                Terverifikasi
              </span>
            </label>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Select value={selectedField} onValueChange={setSelectedField}>
            <SelectTrigger id="discover-field-filter" className="w-full sm:w-[230px] h-[42px] bg-canvas text-xs font-semibold">
              <SelectValue placeholder="Semua Kategori Bidang" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua Kategori Bidang</SelectItem>
              {availableFields.map((field) => (
                <SelectItem key={field} value={field}>
                  {field}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      )}

      {/* Blind Talent Discovery: Swipeable Card Deck OR Clean Grid */}
      {visibleDeck.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-6 py-12 text-center space-y-3">
          <h2 className="type-h2 text-ink">
            {isId
              ? 'Tidak ada kandidat yang cocok dengan filter ini'
              : 'No candidates match this filter'}
          </h2>
          <p className="mx-auto max-w-md type-body-sm text-muted">
            {isId
              ? 'Atur ulang filter bidang atau radius jarak (km) untuk menampilkan kembali seluruh kandidat anonim.'
              : 'Reset your field or distance (km) filters to view all anonymous candidates.'}
          </p>
          <Button
            type="button"
            variant="brand"
            onClick={() => {
              setSelectedField('all');
              setDistanceFilter('all');
              setVerifiedOnly(false);
              setSkippedIds([]);
            }}
          >
            <ArrowCounterClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>{isId ? 'Atur Ulang Filter' : 'Reset Filters'}</span>
          </Button>
        </div>
      ) : viewMode === 'swipe' ? (
        <section
          aria-label={isId ? 'Kartu Geser Talenta Anonim' : 'Anonymous Talent Swipe Deck'}
          className="mx-auto max-w-[600px] space-y-4"
        >
          {!activeSwipeCard ? (
            <div className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-6 py-12 text-center shadow-card space-y-3">
              <h2 className="type-h2 text-ink">
                Semua kandidat pada filter ini telah ditinjau
              </h2>
              <p className="mx-auto max-w-md type-body-sm text-muted">
                Anda telah meninjau seluruh {visibleDeck.length} kandidat yang cocok. Tampilkan ulang
                kandidat yang dilewati atau beralih ke tampilan Grid.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="brand"
                  onClick={() => setSkippedIds([])}
                >
                  <ArrowCounterClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
                  <span>Tampilkan Ulang Kandidat</span>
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
              {/* Clear Visual Swipe Direction Cue Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/25 bg-brand-soft/60 px-4 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-rose-700">
                  <span>← Geser Kiri:</span>
                  <span className="font-semibold text-muted">Lewati</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 font-bold text-brand shadow-xs">
                  <HandSwipeRight className="h-4 w-4 animate-pulse" weight="duotone" aria-hidden="true" />
                  <span>Kartu Bisa Digeser</span>
                  <ArrowsHorizontal className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                </span>
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-ink">
                  <span className="font-semibold text-muted">Pilih:</span>
                  <span>Geser Kanan →</span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
                <div className="flex flex-wrap items-center gap-2">
                  {(activeSwipeCard.isRookieSpotlight ||
                    activeSwipeCard.talent.completedGigsCount === 0) && (
                    <Badge variant="gold">Rookie Spotlight · Kesempatan Adil</Badge>
                  )}
                  {typeof activeSwipeCard.matchScore === 'number' && (
                    <span className="font-mono-num text-ink">
                      Kecocokan {Math.round(activeSwipeCard.matchScore)}%
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-1 font-mono-num text-ink">
                  <MapPin className="h-3.5 w-3.5 text-brand" weight="fill" aria-hidden="true" />
                  {typeof activeSwipeCard.distanceKm === 'number'
                    ? formatDistance(activeSwipeCard.distanceKm, 'km')
                    : `Remote · ${activeSwipeCard.talent.timezone}`}
                </span>
              </div>

              {(() => {
                const effectiveX = isDragging ? dragOffset.x : dragOffset.x || nudgeOffset;
                const dragProgress = Math.min(1, Math.abs(effectiveX) / 150);
                const borderFeedbackClass =
                  effectiveX <= -35
                    ? 'border-rose-400 ring-2 ring-rose-200/70'
                    : effectiveX >= 35
                    ? 'border-emerald-500 ring-2 ring-emerald-200/70'
                    : 'border-line-subtle';

                return (
              <div className="relative pt-1 pb-8">
                {/* 3rd Card Layer (Deepest stack card with subtle counter-tilt & rise physics) */}
                {thirdSwipeCard && (
                  <div
                    aria-hidden="true"
                    style={{
                      transform: `translate3d(0, ${26 - dragProgress * 12}px, 0) scale(${
                        0.9 + dragProgress * 0.05
                      }) rotate(${-1.8 + dragProgress * 0.6}deg)`,
                      opacity: 0.45 + dragProgress * 0.25,
                      transition: isDragging
                        ? 'none'
                        : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out',
                    }}
                    className="pointer-events-none absolute inset-x-4 top-2 bottom-2 rounded-[var(--radius-lg)] border border-line bg-subtle/80 shadow-sm"
                  />
                )}

                {/* 2nd Card Layer (Next candidate peek card that rises into focus while dragging) */}
                {nextSwipeCard && (
                  <div
                    aria-hidden="true"
                    style={{
                      transform: `translate3d(0, ${14 - dragProgress * 14}px, 0) scale(${
                        0.95 + dragProgress * 0.05
                      }) rotate(${1.5 - dragProgress * 1.5}deg)`,
                      opacity: 0.78 + dragProgress * 0.22,
                      transition: isDragging
                        ? 'none'
                        : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
                    }}
                    className="pointer-events-none absolute inset-x-2 top-1 bottom-4 rounded-[var(--radius-lg)] border border-line bg-surface shadow-card overflow-hidden flex flex-col justify-between"
                  >
                    <div className="border-b border-line-subtle bg-subtle/60 px-5 py-4 flex items-center justify-between">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-caption">
                          Kandidat Berikutnya di Tumpukan
                        </p>
                        <p className="font-display text-sm font-extrabold text-ink">
                          {nextSwipeCard.isUnlocked && nextSwipeCard.revealedIdentity
                            ? nextSwipeCard.revealedIdentity.fullName
                            : `Talenta Anonim · ${nextSwipeCard.talent.candidateCode}`}
                        </p>
                      </div>
                      <Badge variant="neutral">Lv. {nextSwipeCard.talent.tierLevel}</Badge>
                    </div>
                    <div className="px-5 py-3 bg-canvas/80 text-xs font-semibold text-muted flex items-center justify-between">
                      <span>{nextSwipeCard.talent.careerField}</span>
                      <span>{nextSwipeCard.talent.city}</span>
                    </div>
                  </div>
                )}

                <div
                  key={activeSwipeCard.talent.userId}
                  onPointerDown={handleCardPointerDown}
                  onPointerMove={handleCardPointerMove}
                  onPointerUp={finishCardDrag}
                  onPointerCancel={finishCardDrag}
                  style={{
                    transform:
                      swipeExitDir === 'left'
                        ? 'translateX(-125%) rotate(-12deg)'
                        : swipeExitDir === 'right'
                        ? 'translateX(125%) rotate(12deg)'
                        : `translate3d(${effectiveX}px, ${dragOffset.y}px, 0) rotate(${
                            effectiveX * 0.04
                          }deg)`,
                    opacity: swipeExitDir ? 0 : 1,
                    transition: isDragging
                      ? 'none'
                      : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
                    touchAction: 'pan-y',
                  }}
                  className={`relative z-10 select-none cursor-grab active:cursor-grabbing rounded-[var(--radius-lg)] border bg-surface shadow-focal overflow-hidden transition-colors ${borderFeedbackClass}`}
                >
                  {/* Visual drag stamp overlays */}
                  {effectiveX <= -38 && (
                    <div
                      style={{ opacity: Math.min(1, Math.abs(effectiveX) / 90) }}
                      className="pointer-events-none absolute right-5 top-5 z-20 -rotate-6 rounded-xl border-2 border-rose-500 bg-rose-50/95 px-3.5 py-1.5 text-xs font-extrabold tracking-wider text-rose-700 shadow-sm"
                    >
                      ✕ LEWATI
                    </div>
                  )}
                  {effectiveX >= 38 && (
                    <div
                      style={{ opacity: Math.min(1, Math.abs(effectiveX) / 90) }}
                      className="pointer-events-none absolute left-5 top-5 z-20 rotate-6 rounded-xl border-2 border-emerald-600 bg-emerald-soft/95 px-3.5 py-1.5 text-xs font-extrabold tracking-wider text-emerald-ink shadow-sm"
                    >
                      {activeSwipeCard.isUnlocked ? '✓ BUKA CHAT (GRATIS)' : '✓ BUKA KONTAK · 1 TOKEN'}
                    </div>
                  )}

                  {/* Top Identity Band */}
                  <div className="border-b border-line-subtle bg-subtle/60 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                            activeSwipeCard.isUnlocked
                              ? 'bg-emerald-soft text-emerald-ink'
                              : 'bg-brand-soft text-brand'
                          }`}
                        >
                          {activeSwipeCard.isUnlocked ? (
                            <LockOpen className="h-5 w-5" weight="bold" aria-hidden="true" />
                          ) : (
                            <Lock className="h-5 w-5" weight="bold" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-caption">
                            {activeSwipeCard.isUnlocked
                              ? 'Identitas Terbuka'
                              : 'Identitas tersembunyi sampai dibuka'}
                          </p>
                          <h2 className="truncate font-display text-lg font-extrabold text-ink">
                            {activeSwipeCard.isUnlocked && activeSwipeCard.revealedIdentity
                              ? activeSwipeCard.revealedIdentity.fullName
                              : `Talenta Anonim · ${activeSwipeCard.talent.candidateCode}`}
                          </h2>
                        </div>
                      </div>

                      <Badge variant="emerald">
                        Lv. <span className="font-mono-num">{activeSwipeCard.talent.tierLevel}</span>
                        {activeSwipeCard.talent.isVerified ? ' · Terverifikasi' : ''}
                      </Badge>
                    </div>

                    <p className="mt-2.5 text-xs font-medium text-muted">
                      {activeSwipeCard.talent.city} ·{' '}
                      {formatWorkModeAvailability(activeSwipeCard.talent.workModes, isId)}
                      {activeSwipeCard.talent.educationDetail
                        ? ` · ${activeSwipeCard.talent.educationDetail}`
                        : ''}
                    </p>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 space-y-4">
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-caption">
                        Bidang &amp; Spesialisasi
                      </p>
                      <h3 className="type-h3 text-ink">
                        {activeSwipeCard.talent.careerField || activeSwipeCard.talent.category}
                      </h3>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-caption">
                        3 Keahlian Utama
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {activeSwipeCard.talent.topSkills.slice(0, 3).map((skill) => (
                          <span
                            key={skill}
                            className="inline-flex items-center rounded-[var(--radius-sm)] bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-[var(--radius-md)] bg-canvas p-3.5 border border-line-subtle">
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-caption">
                          <Briefcase className="h-3.5 w-3.5 text-brand" weight="duotone" aria-hidden="true" />
                          Proyek Selesai
                        </p>
                        <p className="mt-1 text-sm font-bold text-ink">
                          <span className="font-mono-num">
                            {activeSwipeCard.talent.completedGigsCount}
                          </span>{' '}
                          proyek terverifikasi
                        </p>
                      </div>
                      <div className="rounded-[var(--radius-md)] bg-canvas p-3.5 border border-line-subtle">
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-caption">
                          <GraduationCap className="h-3.5 w-3.5 text-emerald-accent" weight="duotone" aria-hidden="true" />
                          Pelatihan &amp; Sertifikasi
                        </p>
                        <p className="mt-1 text-xs font-semibold text-ink line-clamp-2">
                          {activeSwipeCard.talent.bootcampHistory || 'Siap proyek & evaluasi portofolio'}
                        </p>
                      </div>
                    </div>

                    {activeSwipeCard.talent.experienceSummary && (
                      <p className="type-body-sm text-muted leading-relaxed">
                        {activeSwipeCard.talent.experienceSummary}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3 text-xs text-caption">
                      <span className="font-mono-num">
                        {activeSwipeCard.talent.candidateCode} ·{' '}
                        {activeSwipeCard.talent.workModes.join(' / ')}
                      </span>
                      {activeSwipeCard.talent.portfolioUrl &&
                        isSafeExternalUrl(activeSwipeCard.talent.portfolioUrl) && (
                          <a
                            href={activeSwipeCard.talent.portfolioUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                          >
                            <span>Pratinjau Portofolio</span>
                            <ArrowSquareOut className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                          </a>
                        )}
                    </div>

                    {/* Primary Swipe / Jemput Bola Actions */}
                    <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-12">
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={handleSkipCurrent}
                        className="sm:col-span-4"
                      >
                        <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                        <span>Lewati</span>
                      </Button>
                      <Button
                        type="button"
                        variant="brand"
                        size="lg"
                        data-testid="talent-select-btn"
                        onClick={handleSelectCurrent}
                        className="sm:col-span-8"
                      >
                        {activeSwipeCard.isUnlocked ? (
                          <>
                            <ChatCircleText className="h-4 w-4" weight="bold" aria-hidden="true" />
                            <span>Buka Chat &amp; Undang ke Proyek</span>
                          </>
                        ) : (
                          <>
                            <LockOpen className="h-4 w-4" weight="bold" aria-hidden="true" />
                            <span>
                              Buka Kontak &amp; Undang (<span className="font-mono-num">1 Token</span>)
                            </span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
                );
              })()}

              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-caption">
                <span>
                  Tekan tombol di atas, geser kartu, atau panah ← / → ·{' '}
                  <strong className="font-mono-num text-ink">{swipeQueue.length}</strong> kandidat
                  tersisa
                </span>
                {skippedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSkippedIds([])}
                    className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                  >
                    <ArrowCounterClockwise className="h-3.5 w-3.5" aria-hidden="true" />
                    Ulangi {skippedIds.length} dilewati
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      ) : (
        <section
          aria-label={isId ? 'Daftar Kandidat Anonim' : 'Anonymous Talent Grid'}
          className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 items-stretch"
        >
          {visibleDeck.map((card) => (
            <BlindTalentCard
              key={card.talent.userId}
              card={card}
              onUnlockClick={(c) => setConfirmUnlockId(c.talent.userId)}
              onInviteClick={(c) => setInviteModalCard(c)}
            />
          ))}
        </section>
      )}

      {/* Optional Dismissible SME Priority Upgrade Strip */}
      {!promoDismissed && !employerProfile?.isPremium && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[var(--radius-lg)] bg-subtle px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-gold-soft text-gold-ink">
              <Crown className="h-5 w-5" weight="duotone" aria-hidden="true" />
            </span>
            <div>
              <p className="type-label-ui text-ink">Prioritas UMKM</p>
              <p className="type-body-sm text-muted">
                Tampilkan lowongan proyek Anda di urutan teratas + bonus{' '}
                <span className="font-mono-num font-semibold text-ink">5 Token</span>/bulan (
                <span className="font-mono-num font-semibold text-ink">
                  {formatMoney(premiumPrice, currency, locale)}
                </span>
                ).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPremiumModalOpen(true)}
            >
              Lihat Paket
            </Button>
            <button
              type="button"
              onClick={() => setPromoDismissed(true)}
              aria-label="Tutup informasi Prioritas UMKM"
              className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] text-caption hover:bg-surface hover:text-ink"
            >
              <X className="h-4 w-4" weight="bold" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* M1 · Modal Buka Kontak (1 Token) — Figma node 10:556 */}
      <Modal
        open={Boolean(cardToUnlock)}
        onClose={() => setConfirmUnlockId(null)}
        maxWidthClass="max-w-[480px]"
        badge={
          <Badge variant="gold">
            Pemotongan <span className="font-mono-num">1 Token</span> · Auto-Refund{' '}
            <span className="font-mono-num">2×24 Jam</span>
          </Badge>
        }
        title={
          cardToUnlock
            ? `Buka Identitas & Kontak Kandidat ${cardToUnlock.talent.candidateCode}?`
            : 'Buka Identitas & Kontak Kandidat?'
        }
        description={`Saldo Anda saat ini ${tokenBalance} Token. Identitas lengkap terbuka & ruang Chat langsung dibuat. Jika kandidat tidak merespons dalam 2×24 jam atau tidak terjadi kesepakatan kerja (sebelum Escrow dibuat), 1 Token dikembalikan 100% (Auto-Refund Token).`}
      >
        {cardToUnlock && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-md)] bg-subtle px-4 py-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="type-label-ui text-ink">
                  {cardToUnlock.talent.careerField || cardToUnlock.talent.category}
                </span>
                <span className="type-mono-num text-caption">
                  {cardToUnlock.talent.candidateCode}
                </span>
              </div>
              <p className="type-body-sm text-muted">{cardToUnlock.talent.educationDetail}</p>
            </div>

            {tokenBalance < 1 ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmUnlockId(null)}
                >
                  Batalkan
                </Button>
                <Button
                  type="button"
                  variant="brand"
                  onClick={() => {
                    setConfirmUnlockId(null);
                    navigate('/umkm/billing');
                  }}
                >
                  Isi Saldo Token
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmUnlockId(null)}
                >
                  Batalkan
                </Button>
                <Button
                  type="button"
                  variant="brand"
                  disabled={unlockBusy}
                  onClick={() => void handleConfirmUnlock()}
                >
                  {unlockBusy ? (
                    'Membuka...'
                  ) : (
                    <>
                      Konfirmasi Buka Kontak (<span className="font-mono-num">1 Token</span>)
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Post-Unlock Confirmation + Project Invite Modal */}
      <Modal
        open={Boolean(postUnlockCard)}
        onClose={() => setPostUnlockCard(null)}
        badge={<Badge variant="emerald">Identitas &amp; Ruang Diskusi Terbuka</Badge>}
        title={
          easyMode
            ? 'Kontak Pekerja Berhasil Dibuka'
            : 'Identitas Kandidat & Ruang Chat Aktif'
        }
      >
        {postUnlockCard && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-[var(--radius-md)] bg-emerald-soft p-4 text-emerald-ink">
              <CheckCircle className="mt-0.5 h-5 w-5 shrink-0" weight="fill" aria-hidden="true" />
              <div className="type-body-sm">
                <p className="font-bold">
                  Profil {postUnlockCard.revealedIdentity?.fullName || 'Talenta'} telah dibuka (
                  <span className="font-mono-num">1 Token</span>).
                </p>
                <p className="mt-1">
                  Anda dapat langsung membuka ruang diskusi atau mengundang kandidat ke proyek aktif
                  UMKM Anda.
                </p>
              </div>
            </div>

            {myInvitableProjects.length > 0 && (
              <div className="space-y-2">
                <p className="type-label-ui text-ink">Undang ke Proyek Aktif Anda:</p>
                <div className="space-y-2">
                  {myInvitableProjects.map((opp) => (
                    <button
                      key={opp.id}
                      type="button"
                      disabled={inviteBusyOppId === opp.id}
                      onClick={() => void handleInviteToProject(postUnlockCard, opp.id, opp.title)}
                      className="flex w-full min-h-[52px] items-center justify-between gap-3 rounded-[var(--radius-md)] bg-canvas px-4 py-3 text-left hover:bg-subtle transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="truncate type-label-ui text-ink">{opp.title}</p>
                        <p className="type-body-sm text-caption">
                          <span className="font-mono-num">
                            {formatMoney(opp.budgetMinor, opp.currency, locale)}
                          </span>{' '}
                          · {opp.careerField}
                        </p>
                      </div>
                      <Badge variant="brand">
                        {inviteBusyOppId === opp.id ? 'Mengirim...' : 'Undang'}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPostUnlockCard(null)}
              >
                Lanjut Cari
              </Button>
              <Button
                type="button"
                variant="brand"
                onClick={() => {
                  const targetConvId = postUnlockCard.conversationId;
                  setPostUnlockCard(null);
                  openChatRoute(targetConvId);
                }}
              >
                Buka Chat Sekarang
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Invite Unlocked Talent to Active Project Modal */}
      <Modal
        open={Boolean(inviteModalCard)}
        onClose={() => setInviteModalCard(null)}
        title={`Undang ${
          inviteModalCard?.revealedIdentity?.fullName || 'Talenta'
        } ke Proyek`}
        description="Pilih proyek terbuka UMKM Anda untuk mengirim undangan otomatis, atau buka ruang chat langsung."
      >
        {inviteModalCard && (
          <div className="space-y-4">
            {myInvitableProjects.length > 0 ? (
              <div className="space-y-2">
                {myInvitableProjects.map((opp) => (
                  <button
                    key={opp.id}
                    type="button"
                    disabled={inviteBusyOppId === opp.id}
                    onClick={() => void handleInviteToProject(inviteModalCard, opp.id, opp.title)}
                    className="flex w-full min-h-[52px] items-center justify-between gap-3 rounded-[var(--radius-md)] bg-canvas px-4 py-3 text-left hover:bg-subtle transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate type-label-ui text-ink">{opp.title}</p>
                      <p className="type-body-sm text-caption">
                        <span className="font-mono-num">
                          {formatMoney(opp.budgetMinor, opp.currency, locale)}
                        </span>{' '}
                        · {opp.careerField}
                      </p>
                    </div>
                    <Badge variant="brand">
                      {inviteBusyOppId === opp.id ? 'Mengirim...' : 'Undang & Chat'}
                    </Badge>
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-[var(--radius-md)] bg-subtle p-4 space-y-2.5">
                <p className="type-label-ui text-ink">Belum ada proyek terbuka yang sedang tayang.</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setInviteModalCard(null);
                    navigate('/umkm/projects/new');
                  }}
                >
                  Buat Proyek Baru (<span className="font-mono-num">5 Token</span>)
                </Button>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setInviteModalCard(null)}
              >
                Tutup
              </Button>
              <Button
                type="button"
                variant="brand"
                onClick={() => {
                  const targetConvId = inviteModalCard.conversationId;
                  setInviteModalCard(null);
                  openChatRoute(targetConvId);
                }}
              >
                Buka Chat Langsung
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* SME Priority Upgrade Modal */}
      <Modal
        open={premiumModalOpen}
        onClose={() => setPremiumModalOpen(false)}
        badge={<Badge variant="gold">Prioritas UMKM</Badge>}
        title={isId ? 'Paket Prioritas UMKM' : 'SME Priority Plan'}
        description="Tampilkan lowongan proyek di posisi teratas pencarian talenta plus bonus 5 Token bulanan."
      >
        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] bg-subtle p-4 space-y-2">
            <p className="type-mono-metric text-ink">
              {formatMoney(premiumPrice, currency, locale)}
              <span className="ml-1 font-sans text-sm font-normal text-muted">/bulan</span>
            </p>
            <ul className="space-y-1 type-body-sm text-muted">
              <li>• Proyek tampil di urutan teratas Cari Proyek</li>
              <li>
                • Bonus <span className="font-mono-num font-semibold text-ink">5 Token</span> setiap
                bulan
              </li>
              <li>• Prioritas dukungan peninjauan kontrak Escrow</li>
            </ul>
          </div>
          <Button
            type="button"
            variant="brand"
            disabled={premiumBusy || employerProfile?.isPremium}
            onClick={() => void handleUpgradePremium()}
            className="w-full"
          >
            {premiumBusy ? 'Mengaktifkan...' : 'Aktifkan Prioritas UMKM'}
          </Button>
        </div>
      </Modal>
    </div>
  );
};
