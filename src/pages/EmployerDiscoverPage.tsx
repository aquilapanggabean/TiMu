import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './EmployerDiscoverPage.css';
import { useEntrance } from '../lib/motion';
import { useNavigate } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowRight,
  ArrowSquareOut,
  Briefcase,
  Cards,
  ChatCircleText,
  Check,
  CheckCircle,
  Crown,
  GraduationCap,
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

/** Shared presentation for the three real profiles; only the front is interactive. */
const SwipeTalentContent: React.FC<{
  card: BlindTalentCardData;
  isId: boolean;
  active: boolean;
  onSkip: () => void;
  onSelect: () => void;
}> = ({ card, isId, active, onSkip, onSelect }) => (
  <div className="tf-paper">
    <div className="tf-person">
      <div className="tf-person-top">
        <span className={`tf-lockdisc${card.isUnlocked ? ' tf-unlocked' : ''}`}>
          {card.isUnlocked ? (
            <LockOpen className="h-5 w-5" weight="bold" aria-hidden="true" />
          ) : (
            <Lock className="h-5 w-5" weight="bold" aria-hidden="true" />
          )}
        </span>
        <div className="tf-identity">
          <p className="tf-minor tf-privacy">
            {card.isUnlocked ? 'Identitas Terbuka' : 'Identitas tersembunyi sampai dibuka'}
          </p>
          <h2 className="tf-name">
            {card.isUnlocked && card.revealedIdentity
              ? card.revealedIdentity.fullName
              : `Talenta Anonim · ${card.talent.candidateCode}`}
          </h2>
        </div>
        <Badge variant="emerald" className="tf-level">
          Lv. <span className="font-mono-num">{card.talent.tierLevel}</span>
          {card.talent.isVerified ? ' · Terverifikasi' : ''}
        </Badge>
      </div>
      <p className="tf-location">
        {card.talent.city} · {formatWorkModeAvailability(card.talent.workModes, isId)}
        {card.talent.educationDetail ? ` · ${card.talent.educationDetail}` : ''}
      </p>
    </div>

    <div className="tf-main">
      <p className="tf-minor">Bidang &amp; Spesialisasi</p>
      <h3 className="tf-role">{card.talent.careerField || card.talent.category}</h3>
      <p className="tf-minor">3 Keahlian Utama</p>
      <div className="tf-skills">
        {card.talent.topSkills.slice(0, 3).map((skill) => <span key={skill}>{skill}</span>)}
      </div>

      <div className="tf-stats">
        <div className="tf-fact">
          <p className="tf-minor">
            <Briefcase className="h-3.5 w-3.5 text-brand" weight="duotone" aria-hidden="true" />
            Proyek Selesai
          </p>
          <p className="tf-project">
            <span className="font-mono-num">{card.talent.completedGigsCount}</span>{' '}
            proyek terverifikasi
          </p>
        </div>
        <div className="tf-fact">
          <p className="tf-minor">
            <GraduationCap className="h-3.5 w-3.5 text-emerald-accent" weight="duotone" aria-hidden="true" />
            Pelatihan &amp; Sertifikasi
          </p>
          <p className="tf-cert">
            {card.talent.bootcampHistory || 'Siap proyek & evaluasi portofolio'}
          </p>
        </div>
      </div>

      {card.talent.experienceSummary && (
        <p className="tf-summary">{card.talent.experienceSummary}</p>
      )}

      <div className="tf-reference">
        <span className="tf-code">
          {card.talent.candidateCode} · {card.talent.workModes.join(' / ')}
        </span>
        {card.talent.portfolioUrl && isSafeExternalUrl(card.talent.portfolioUrl) && (
          <a
            href={card.talent.portfolioUrl}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={active ? undefined : -1}
            className="tf-link"
          >
            <span>Pratinjau Portofolio</span>
            <ArrowSquareOut className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
          </a>
        )}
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
          data-testid={active ? 'talent-select-btn' : undefined}
          onClick={active ? onSelect : undefined}
          tabIndex={active ? undefined : -1}
          className="tf-button tf-contact"
        >
          {card.isUnlocked ? (
            <>
              <ChatCircleText className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Buka Chat &amp; Undang ke Proyek</span>
            </>
          ) : (
            <>
              <LockOpen className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>Buka Kontak &amp; Undang (<span className="font-mono-num">1 Token</span>)</span>
            </>
          )}
        </Button>
      </div>
    </div>
  </div>
);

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
  const dragStartRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
    axis: 'pending' | 'horizontal' | 'vertical';
  } | null>(null);
  const deckRef = useRef<HTMLElement | null>(null);
  const stackRef = useRef<HTMLDivElement | null>(null);
  const frontCardRef = useRef<HTMLDivElement | null>(null);
  const deckShellRef = useRef<HTMLDivElement | null>(null);
  const bubbleActionsRef = useRef<HTMLDivElement | null>(null);
  const bubbleSlotRef = useRef<HTMLDivElement | null>(null);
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
  const leftSwipeProgress = Math.min(1, Math.max(0, -dragOffset.x / 95));
  const rightSwipeProgress = Math.min(1, Math.max(0, dragOffset.x / 95));
  const leftStampProgress = Math.min(1, Math.max(0, (-dragOffset.x - 45) / 50));
  const rightStampProgress = Math.min(1, Math.max(0, (dragOffset.x - 45) / 50));

  useLayoutEffect(() => {
    const deck = deckRef.current;
    const stack = stackRef.current;
    if (viewMode !== 'swipe' || !deck || !stack) return;

    // Measure the untransformed stack, never the rotating card's bounding box.
    // These are the original prototype's geometry calculations.
    const measure = () => {
      const w = stack.offsetWidth;
      const h = stack.offsetHeight;
      if (!w || !h) return;
      const room = Math.max(10, (deck.clientWidth - w) / 2 - 6);
      const spread = Math.min(w * 0.08, room * 0.53);
      const angle = Math.min(
        9,
        Math.asin(Math.min(1, 2 * (room - spread * 1.055) / h)) * 180 / Math.PI
      );
      const drop = -Math.min(h * 0.02, 15);
      const topEdge = Math.ceil(Math.sin(angle * Math.PI / 180) * w / 2);
      const properties = {
        '--shift': `${spread}px`,
        '--angle': `${angle}deg`,
        '--drop': `${drop}px`,
        '--info-gap': `${topEdge - drop + 12}px`,
        '--air': `${Math.max(21, topEdge + drop + 18)}px`,
      };
      for (const [name, value] of Object.entries(properties)) {
        if (deck.style.getPropertyValue(name) !== value) deck.style.setProperty(name, value);
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(deck);
    observer.observe(stack);
    return () => observer.disconnect();
  }, [viewMode, activeSwipeCard?.talent.userId, loading, error]);

  useLayoutEffect(() => {
    const shell = deckShellRef.current;
    const deck = deckRef.current;
    const stack = stackRef.current;
    const actions = bubbleActionsRef.current;
    const slot = bubbleSlotRef.current;
    const left = actions?.querySelector<HTMLButtonElement>('[data-action="skip"]');
    const right = actions?.querySelector<HTMLButtonElement>('[data-action="select"]');
    if (viewMode !== 'swipe' || !shell || !deck || !stack || !actions || !slot || !left || !right) return;

    const measure = () => {
      const w = stack.offsetWidth;
      const h = stack.offsetHeight;
      if (!w || !h) return;
      const shift = parseFloat(deck.style.getPropertyValue('--shift')) || 0;
      const angle = (parseFloat(deck.style.getPropertyValue('--angle')) || 0) * Math.PI / 180;
      const drop = parseFloat(deck.style.getPropertyValue('--drop')) || 0;
      let minX = -w / 2;
      let maxX = w / 2;
      let minY = 0;
      let maxY = h;

      // Include the full rotated rear profiles, not just the front card or its center edge.
      for (let layer = 1; layer < Math.min(3, swipeQueue.length); layer++) {
        const rotation = angle * (layer === 1 ? 1 : .95);
        const x = shift * (layer === 1 ? -1 : 1.055);
        const halfWidth = (w * Math.cos(rotation) + h * Math.sin(rotation)) / 2;
        const halfHeight = (h * Math.cos(rotation) + w * Math.sin(rotation)) / 2;
        minX = Math.min(minX, x - halfWidth);
        maxX = Math.max(maxX, x + halfWidth);
        minY = Math.min(minY, h / 2 + drop - halfHeight);
        maxY = Math.max(maxY, h / 2 + drop + halfHeight);
      }

      const gap = 20;
      const edgeAllowance = 16; // Reserve shadow/focus room beyond the maximum 1.10 scale.
      const leftWidth = left.offsetWidth;
      const rightWidth = right.offsetWidth;
      const sideRoom = shell.clientWidth / 2;
      const beside = sideRoom >= Math.max(
        -minX + gap + leftWidth * 1.1 + edgeAllowance,
        maxX + gap + rightWidth * 1.1 + edgeAllowance
      );
      const placement = beside ? 'side' : 'above';
      if (deck.dataset.bubbles !== placement) deck.dataset.bubbles = placement;

      const set = (name: string, value: string) => {
        if (deck.style.getPropertyValue(name) !== value) deck.style.setProperty(name, value);
      };
      set('--bubble-row-width', beside ? `${maxX - minX + gap * 2 + leftWidth + rightWidth}px` : `${w}px`);
      set('--bubble-row-left', beside ? `${deck.clientWidth / 2 + minX - gap - leftWidth}px` : `${(deck.clientWidth - w) / 2}px`);
      // Read the wrapped row after its width changes; reserve its actual height on mobile.
      set('--bubble-row-height', `${actions.offsetHeight}px`);
      const deckTop = deck.getBoundingClientRect().top;
      const y = beside
        ? stack.getBoundingClientRect().top - deckTop + (minY + maxY) / 2
        : slot.getBoundingClientRect().top - deckTop + actions.offsetHeight / 2;
      set('--bubble-row-top', `${y}px`);
    };

    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [shell, deck, stack, actions, left, right]) observer.observe(element);
    return () => observer.disconnect();
  }, [viewMode, activeSwipeCard?.talent.userId, swipeQueue.length, loading, error]);

  useEffect(() => {
    const card = frontCardRef.current;
    if (
      viewMode !== 'swipe' || !profile?.id || !card || loading || error ||
      isDragging || swipeExitDir || confirmUnlockId || postUnlockCard ||
      inviteModalCard || premiumModalOpen || document.visibilityState === 'hidden'
    ) return;

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motionPreference.matches || typeof card.animate !== 'function') return;
    const storageKey = `timu:swipe-tutorial:v1:${profile.id}`;
    try {
      if (window.localStorage.getItem(storageKey) === '1') return;
    } catch {
      // Skip rather than replay on every visit when account persistence is unavailable.
      return;
    }

    let animation: Animation | null = null;
    let frame = 0;
    const interactionEvents = ['pointerdown', 'touchstart', 'keydown', 'click', 'wheel', 'scroll', 'focusin'] as const;
    const cleanup = () => {
      window.cancelAnimationFrame(frame);
      animation?.cancel();
      for (const event of interactionEvents) window.removeEventListener(event, cancelTutorial, true);
      motionPreference.removeEventListener('change', cancelTutorial);
      document.removeEventListener('visibilitychange', cancelTutorial);
    };
    const cancelTutorial = () => {
      try {
        window.localStorage.setItem(storageKey, '1');
      } catch {
        // Cancellation must still work if storage becomes unavailable.
      }
      cleanup();
    };

    // Capture input before React's swipe/button handlers, without consuming any events.
    for (const event of interactionEvents) {
      window.addEventListener(event, cancelTutorial, { capture: true, passive: true });
    }
    motionPreference.addEventListener('change', cancelTutorial);
    document.addEventListener('visibilitychange', cancelTutorial);

    // Deferring the persistent flag also makes StrictMode's setup/cleanup replay safe.
    frame = window.requestAnimationFrame(() => {
      try {
        if (window.localStorage.getItem(storageKey) === '1') {
          cleanup();
          return;
        }
        window.localStorage.setItem(storageKey, '1');
      } catch {
        cleanup();
        return;
      }
      // Individual translate leaves the existing drag/exit transform and state untouched.
      animation = card.animate([
        { translate: '0px 0px', offset: 0, easing: 'ease-in-out' },
        { translate: '-16px 0px', offset: 1 / 3, easing: 'ease-in-out' },
        { translate: '16px 0px', offset: 2 / 3, easing: 'ease-in-out' },
        { translate: '0px 0px', offset: 1 },
      ], { duration: 1500, iterations: 1 });
      animation.onfinish = cleanup;
    });

    return cleanup;
  }, [
    viewMode, profile?.id, activeSwipeCard?.talent.userId, loading, error,
    isDragging, swipeExitDir, confirmUnlockId, postUnlockCard, inviteModalCard, premiumModalOpen,
  ]);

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
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select')) return;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      pointerId: e.pointerId,
      axis: 'pending',
    };
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (start.axis === 'vertical') return;

    if (start.axis === 'pending') {
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      // Ignore small micro-jitter before deciding gesture intent
      if (Math.hypot(dx, dy) < 12) return;
      // If vertical movement is dominant or close to equal, lock to vertical page scroll
      if (absY >= absX * 0.85) {
        start.axis = 'vertical';
        setIsDragging(false);
        setDragOffset({ x: 0, y: 0 });
        return;
      }
      // Require unmistakably intentional horizontal gesture before capturing pointer
      if (absX >= 16 && absX > absY * 1.35) {
        start.axis = 'horizontal';
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture is unavailable
        }
      } else {
        return;
      }
    }

    setDragOffset({ x: dx, y: dy * 0.14 });
  };

  const cancelCardDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffset({ x: 0, y: 0 });
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // pointer capture may already be released
    }
  };

  const finishCardDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const wasHorizontal = start.axis === 'horizontal';
    dragStartRef.current = null;
    setIsDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // pointer capture may already be released
    }

    if (!wasHorizontal) {
      setDragOffset({ x: 0, y: 0 });
      return;
    }

    if (dx <= -105) {
      handleSkipCurrent();
    } else if (dx >= 105) {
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
        <div ref={deckShellRef} className="tf-deck-shell">
        <section
          id="timu-deck"
          ref={deckRef}
          aria-label={isId ? 'Kartu Geser Talenta Anonim' : 'Anonymous Talent Swipe Deck'}
          className="mx-auto space-y-4"
        >
          {!activeSwipeCard ? (
            <div className="mx-auto max-w-[600px] rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-6 py-12 text-center shadow-card space-y-3">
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
              <div className="tf-stage">
                <div className="tf-board">
                  <div className="tf-info">
                    <div className="tf-match">
                      {(activeSwipeCard.isRookieSpotlight ||
                        activeSwipeCard.talent.completedGigsCount === 0) && (
                        <Badge variant="gold" className="tf-rookie">
                          Rookie Spotlight · Kesempatan Adil
                        </Badge>
                      )}
                      {typeof activeSwipeCard.matchScore === 'number' && (
                        <span>Kecocokan <b className="font-mono-num">{Math.round(activeSwipeCard.matchScore)}%</b></span>
                      )}
                    </div>
                    <div className="tf-hint">
                      <ArrowLeft weight="bold" aria-hidden="true" />
                      <span id="tf-hint">Geser kartu</span>
                      <ArrowRight weight="bold" aria-hidden="true" />
                    </div>
                    <span className="tf-distance">
                      <MapPin className="h-3.5 w-3.5 text-brand" weight="fill" aria-hidden="true" />
                      <span className="font-mono-num">
                        {typeof activeSwipeCard.distanceKm === 'number'
                          ? formatDistance(activeSwipeCard.distanceKm, 'km')
                          : `Remote · ${activeSwipeCard.talent.timezone}`}
                      </span>
                    </span>
                  </div>

                  <div ref={bubbleSlotRef} className="tf-bubble-slot" aria-hidden="true" />
                  <div ref={stackRef} className="tf-stack">
                    {swipeQueue.slice(0, 3).map((card, layer) => {
                      const active = layer === 0;
                      return (
                        <div
                          key={card.talent.userId}
                          ref={active ? frontCardRef : undefined}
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
                          style={active ? {
                            transform:
                              swipeExitDir === 'left'
                                ? 'translateX(-120%) rotate(-10deg)'
                                : swipeExitDir === 'right'
                                ? 'translateX(120%) rotate(10deg)'
                                : `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${dragOffset.x * 0.035}deg)`,
                            opacity: swipeExitDir ? 0 : 1,
                            // Keep exit aligned with the existing 180 ms skip timer.
                            transition: isDragging
                              ? 'none'
                              : swipeExitDir
                              ? 'transform 180ms ease-out, opacity 180ms ease-out'
                              : undefined,
                            touchAction: 'pan-y',
                          } : undefined}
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
                                style={{ opacity: leftStampProgress, transform: `scale(${0.94 + leftStampProgress * 0.06})` }}
                              >
                                <span className="tf-stamp-label">
                                  <X weight="bold" aria-hidden="true" /> LEWATI
                                </span>
                              </div>
                              <div
                                className="tf-stamp tf-stamp-contact"
                                aria-hidden="true"
                                style={{ opacity: rightStampProgress, transform: `scale(${0.94 + rightStampProgress * 0.06})` }}
                              >
                                <span className="tf-stamp-label">
                                  <Check weight="bold" aria-hidden="true" />
                                  {card.isUnlocked ? 'BUKA CHAT' : 'BUKA KONTAK'}
                                </span>
                                {!card.isUnlocked && <span className="tf-stamp-token">1 Token</span>}
                              </div>
                            </>
                          )}
                          <SwipeTalentContent
                            card={card}
                            isId={isId}
                            active={active}
                            onSkip={handleSkipCurrent}
                            onSelect={handleSelectCurrent}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div ref={bubbleActionsRef} className="tf-bubble-actions" data-dragging={isDragging ? '' : undefined}>
                <button
                  type="button"
                  data-action="skip"
                  className="tf-bubble tf-bubble-pass"
                  onClick={handleSkipCurrent}
                  style={{ '--bubble-progress': leftSwipeProgress } as React.CSSProperties}
                >
                  <ArrowLeft weight="bold" aria-hidden="true" />
                  <span>Lewati</span>
                </button>
                <button
                  type="button"
                  data-action="select"
                  className="tf-bubble tf-bubble-contact"
                  onClick={handleSelectCurrent}
                  style={{ '--bubble-progress': rightSwipeProgress } as React.CSSProperties}
                >
                  <span>{activeSwipeCard.isUnlocked ? 'Buka Chat' : 'Buka Kontak'}</span>
                  <ArrowRight weight="bold" aria-hidden="true" />
                </button>
              </div>

              {!activeSwipeCard.isUnlocked && (
                <p className="tf-token-note">
                  <Lock weight="regular" aria-hidden="true" />
                  <span>Token hanya digunakan setelah kamu mengonfirmasi pembukaan kontak.</span>
                </p>
              )}

              <div className="tf-footer flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-caption">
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
        </div>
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
