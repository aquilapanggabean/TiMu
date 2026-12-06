import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Briefcase,
  CheckCircle2,
  Compass,
  Crown,
  MessageCircle,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  ThumbsUp,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { BlindTalentCard } from '../components/BlindTalentCard';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import {
  CAREER_FIELD_OPTIONS,
  formatMoney,
  getCareerGroupForField,
  getSubscriptionPriceMinor,
  rankTalentsWithRookieRotation,
} from '../lib/domain';
import type { BlindTalentCardData } from '../types/timu';

export const EmployerDiscoverPage: React.FC = () => {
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
    contracts,
    unlockTalent,
    sendMessage,
    activateSubscription,
  } = useWorkspace();

  const isId = locale === 'id';
  const [locationMode, setLocationMode] = useState<'nearby' | 'all'>('nearby');
  const [selectedField, setSelectedField] = useState<string>('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [promoDismissed, setPromoDismissed] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [confirmUnlockId, setConfirmUnlockId] = useState<string | null>(null);
  const [postUnlockCard, setPostUnlockCard] = useState<BlindTalentCardData | null>(null);
  const [inviteModalCard, setInviteModalCard] = useState<BlindTalentCardData | null>(null);
  const [inviteBusyOppId, setInviteBusyOppId] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [premiumModalOpen, setPremiumModalOpen] = useState(false);
  const [premiumBusy, setPremiumBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const cardSectionRef = useRef<HTMLElement | null>(null);

  // Native pointer swipe gesture state (GPU transform only)
  const dragStartX = useRef<number | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const pendingApprovalsCount = useMemo(
    () =>
      contracts.filter(
        (c) => c.employerId === profile?.id && c.escrowStatus === 'deliverable_submitted'
      ).length,
    [contracts, profile?.id]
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
    const filtered = blindTalents
      .filter((item) => !skippedIds.includes(item.talent.userId))
      .filter((item) => {
        if (selectedField === 'all') return true;
        return (
          item.talent.careerField === selectedField ||
          getCareerGroupForField(item.talent.careerField) === selectedField
        );
      })
      .filter((item) => (verifiedOnly ? item.talent.isVerified : true));

    return rankTalentsWithRookieRotation(filtered, {
      preferredField: selectedField === 'all' ? undefined : selectedField,
    });
  }, [blindTalents, skippedIds, selectedField, verifiedOnly]);

  const currentCard = visibleDeck[0];
  const cardToUnlock = blindTalents.find((c) => c.talent.userId === confirmUnlockId);
  const premiumPrice = getSubscriptionPriceMinor('employer_premium', currency);

  const handleSkip = () => {
    if (!currentCard) return;
    setSkippedIds((prev) => [...prev, currentCard.talent.userId]);
    setFeedback(null);
  };

  // Keyboard shortcuts ArrowLeft (Skip) & ArrowRight (Unlock / Invite to Project)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmUnlockId || premiumModalOpen || postUnlockCard || inviteModalCard) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft' && currentCard) {
        e.preventDefault();
        handleSkip();
      } else if (e.key === 'ArrowRight' && currentCard) {
        e.preventDefault();
        if (currentCard.isUnlocked) setInviteModalCard(currentCard);
        else setConfirmUnlockId(currentCard.talent.userId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentCard, confirmUnlockId, premiumModalOpen, postUnlockCard, inviteModalCard]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    dragStartX.current = e.clientX;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || dragStartX.current === null) return;
    setDragOffsetX(e.clientX - dragStartX.current);
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    const finalOffset = dragOffsetX;
    setIsDragging(false);
    dragStartX.current = null;
    setDragOffsetX(0);

    if (finalOffset < -90 && currentCard) {
      handleSkip();
    } else if (finalOffset > 90 && currentCard) {
      if (currentCard.isUnlocked) setInviteModalCard(currentCard);
      else setConfirmUnlockId(currentCard.talent.userId);
    }
  };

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

  const handleInviteToProject = async (card: BlindTalentCardData, oppId: string, oppTitle: string) => {
    setInviteBusyOppId(oppId);
    if (card.conversationId) {
      await sendMessage(
        card.conversationId,
        `Halo ${card.revealedIdentity?.fullName || 'Kak'}! Kami mengundang Anda untuk bergabung di proyek "${oppTitle}" bersama ${employerProfile?.businessName || 'UMKM kami'}. Silakan cek detailnya dan balas di sini ya.`
      );
    }
    setInviteBusyOppId(null);
    setInviteModalCard(null);
    setPostUnlockCard(null);
    navigate('/employer/chat');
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
          ? 'Prioritas UMKM aktif! Lowonganmu tampil paling atas.'
          : 'SME Priority activated! Your projects now appear at the top.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengaktifkan paket.' });
    }
  };

  if (loading && blindTalents.length === 0) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const renderFilterControls = () => (
    <div className="space-y-5">
      {/* Work Location Segmented Control */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-ink">{isId ? 'Jangkauan Lokasi' : 'Location Scope'}</p>
        <div
          role="tablist"
          aria-label={isId ? 'Filter Lokasi Talenta' : 'Talent Location Filter'}
          className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={locationMode === 'nearby'}
            onClick={() => setLocationMode('nearby')}
            className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold transition-colors ${
              locationMode === 'nearby'
                ? 'bg-brand text-brand-fg shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            {isId ? 'Terdekat (km)' : 'Nearest (km)'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={locationMode === 'all'}
            onClick={() => setLocationMode('all')}
            className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold transition-colors ${
              locationMode === 'all'
                ? 'bg-brand text-brand-fg shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            {isId ? 'Semua / Remote' : 'All / Remote'}
          </button>
        </div>
      </div>

      {/* Career Field Filter */}
      <div className="space-y-2">
        <label htmlFor="discover-field-filter" className="block text-xs font-bold text-ink">
          {isId ? 'Bidang Keahlian' : 'Career Field'}
        </label>
        <select
          id="discover-field-filter"
          value={selectedField}
          onChange={(e) => setSelectedField(e.target.value)}
          className="w-full min-h-[42px] rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink"
        >
          <option value="all">{isId ? 'Semua Bidang' : 'All Fields'}</option>
          {availableFields.map((field) => (
            <option key={field} value={field}>
              {field}
            </option>
          ))}
        </select>
      </div>

      {/* Verified Only Toggle */}
      <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink">
        <span className="inline-flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-brand-fresh" aria-hidden="true" />
          {isId ? 'Hanya Terverifikasi' : 'Verified Only'}
        </span>
        <input
          type="checkbox"
          checked={verifiedOnly}
          onChange={(e) => setVerifiedOnly(e.target.checked)}
          className="h-4 w-4 accent-[#3B4D0C]"
        />
      </label>

      {/* Subtle Compact Dismissible SME Priority Card */}
      {!promoDismissed && !employerProfile?.isPremium && (
        <div className="rounded-2xl border border-line bg-subtle p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
              <Crown className="h-4 w-4 text-gold-soft-fg" aria-hidden="true" />
              {isId ? 'Prioritas UMKM' : 'SME Priority'}
            </span>
            <button
              type="button"
              onClick={() => setPromoDismissed(true)}
              aria-label={isId ? 'Tutup promo prioritas' : 'Dismiss priority upgrade'}
              className="rounded-lg p-1 text-muted hover:bg-surface hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs leading-relaxed text-muted">
            {isId
              ? `Tampilkan proyekmu di posisi teratas + 5 Token bonus (${formatMoney(premiumPrice, currency, locale)}/bln).`
              : `Pin your projects at the top + 5 bonus Tokens (${formatMoney(premiumPrice, currency, locale)}/mo).`}
          </p>
          <button
            type="button"
            onClick={() => setPremiumModalOpen(true)}
            className="w-full min-h-[38px] rounded-xl border border-line-strong bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas"
          >
            {isId ? 'Lihat Detail Paket' : 'View Priority Plan'}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className={easyMode ? 'space-y-8' : 'space-y-5'}>
      {/* EASY MODE: Simplified 4 Large Primary Action Buttons at Top of Home */}
      {easyMode && (
        <section
          aria-label="Menu Utama Mode Sederhana"
          className="rounded-[24px] border-2 border-line-strong bg-surface p-5 sm:p-6 space-y-4"
        >
          <div>
            <h1 className="type-h1 text-ink">Halo, {employerProfile?.businessName || 'Pemilik Usaha'}</h1>
            <p className="mt-1 text-sm text-muted">
              Pilih menu besar di bawah ini. Semua pembayaran aman melalui{' '}
              <strong className="text-ink">Rekening Bersama Aman</strong>.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => cardSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="flex min-h-[76px] items-center gap-4 rounded-2xl border-2 border-brand bg-brand px-5 py-4 text-left text-brand-fg shadow-xs hover:bg-brand-hover transition-colors"
            >
              <Compass className="h-7 w-7 shrink-0" aria-hidden="true" />
              <div>
                <span className="block text-base font-extrabold">Cari Pekerja</span>
                <span className="block text-xs opacity-90">Lihat calon pekerja satu per satu</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/employer/projects?create=1')}
              className="flex min-h-[76px] items-center gap-4 rounded-2xl border-2 border-gold bg-gold px-5 py-4 text-left text-gold-fg shadow-xs hover:bg-gold-hover transition-colors"
            >
              <PlusCircle className="h-7 w-7 shrink-0" aria-hidden="true" />
              <div>
                <span className="block text-base font-extrabold">Buat Pekerjaan</span>
                <span className="block text-xs opacity-90">Tulis kebutuhan & kunci Rekening Bersama</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/employer/projects')}
              className="flex min-h-[76px] items-center justify-between gap-4 rounded-2xl border-2 border-line-strong bg-canvas px-5 py-4 text-left text-ink hover:border-brand transition-colors"
            >
              <span className="flex items-center gap-4">
                <Briefcase className="h-7 w-7 shrink-0 text-brand" aria-hidden="true" />
                <span>
                  <span className="block text-base font-extrabold">Pekerjaan Berjalan</span>
                  <span className="block text-xs text-muted">Periksa hasil kerja & cairkan dana</span>
                </span>
              </span>
              {pendingApprovalsCount > 0 && (
                <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-extrabold text-white">
                  {pendingApprovalsCount} perlu dicek
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('/employer/chat')}
              className="flex min-h-[76px] items-center gap-4 rounded-2xl border-2 border-line-strong bg-canvas px-5 py-4 text-left text-ink hover:border-brand transition-colors"
            >
              <MessageCircle className="h-7 w-7 shrink-0 text-brand" aria-hidden="true" />
              <div>
                <span className="block text-base font-extrabold">Pesan</span>
                <span className="block text-xs text-muted">Ngobrol aman dengan pekerja</span>
              </div>
            </button>
          </div>
        </section>
      )}

      {/* Standard Header Row (hidden when Easy Mode hero is shown) */}
      {!easyMode && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="type-h1 text-ink">
              {isId ? 'Cari Talenta Tanpa Bias' : 'Discover Blind Talent'}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {isId
                ? 'Urutan berbobot adil (skor keahlian, pengalaman, lokasi + rotasi talenta pemula).'
                : 'Weighted fair ranking (skills, experience, distance + Rookie spotlight rotation).'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {isId ? 'Filter' : 'Filters'}
          </button>
        </div>
      )}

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

      {/* Desktop: Left Filter Rail (hidden in Easy Mode) + Centered Blind Talent Stage */}
      <div
        className={
          easyMode
            ? 'mx-auto w-full max-w-[540px]'
            : 'grid grid-cols-1 gap-8 lg:grid-cols-[300px_minmax(0,1fr)] items-start'
        }
      >
        {!easyMode && (
          <aside className="hidden lg:block rounded-[20px] border border-line bg-surface p-5">
            {renderFilterControls()}
          </aside>
        )}

        {/* Center/Right Focal Stage */}
        <section
          ref={cardSectionRef}
          className={`mx-auto w-full space-y-4 ${easyMode ? 'max-w-[520px]' : 'max-w-[460px]'}`}
        >
          {currentCard ? (
            <>
              {/* Fair Ranking / Rookie Spotlight Strip */}
              <div className="flex items-center justify-between gap-2 px-1 text-xs">
                {currentCard.isRookieSpotlight ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-50 px-2.5 py-1 font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {easyMode ? 'Pekerja Baru Potensial' : 'Rookie Spotlight · Kesempatan Adil'}
                  </span>
                ) : (
                  <span className="font-semibold text-muted">
                    {easyMode ? 'Rekomendasi pekerja untuk Anda' : 'Peringkat berbobot aktif'}
                  </span>
                )}
                {typeof currentCard.matchScore === 'number' && !easyMode && (
                  <span
                    data-testid="match-score-badge"
                    className="rounded-lg bg-subtle px-2.5 py-1 font-bold text-ink tabular-nums"
                  >
                    {isId ? `Kecocokan ${currentCard.matchScore}%` : `${currentCard.matchScore}% Match`}
                  </span>
                )}
              </div>

              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{
                  transform: `translate3d(${dragOffsetX}px, 0, 0) rotate(${dragOffsetX * 0.025}deg)`,
                  transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="touch-pan-y cursor-grab active:cursor-grabbing"
              >
                <BlindTalentCard card={currentCard} />
              </div>

              {/* Explicit "Lewati" and "Buka Kontak & Undang (1 Token)" / "Buka Chat & Undang ke Proyek" Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-[136px_1fr] gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSkip}
                  data-testid="talent-skip-btn"
                  className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl border-2 border-line-strong bg-surface px-4 text-sm font-extrabold text-ink shadow-xs transition-all hover:border-ink hover:bg-subtle active:scale-[0.99]"
                >
                  <X className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                  <span>Lewati</span>
                </button>

                {currentCard.isUnlocked ? (
                  <button
                    type="button"
                    onClick={() => setInviteModalCard(currentCard)}
                    data-testid="talent-select-btn"
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-extrabold text-brand-fg shadow-xs transition-colors hover:bg-brand-hover"
                  >
                    <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="text-center leading-tight">
                      {easyMode ? 'Buka Pesan & Undang' : 'Buka Chat & Undang ke Proyek'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmUnlockId(currentCard.talent.userId)}
                    data-testid="talent-select-btn"
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-gold px-4 text-sm font-extrabold text-gold-fg shadow-xs transition-colors hover:bg-gold-hover active:scale-[0.99]"
                  >
                    <ThumbsUp className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="text-center leading-tight">
                      {easyMode ? 'Buka Kontak (1 Token)' : 'Buka Kontak & Undang (1 Token)'}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between px-1 text-xs text-muted">
                <span>
                  {easyMode
                    ? 'Tekan tombol Lewati atau Buka Kontak di atas'
                    : isId
                    ? 'Tekan tombol di atas, geser kartu, atau panah ← / →'
                    : 'Use buttons above, swipe card, or press ← / →'}
                </span>
                <span className="tabular-nums font-semibold">
                  {visibleDeck.length} {easyMode ? 'pekerja tersedia' : isId ? 'kandidat tersisa' : 'left'}
                </span>
              </div>
            </>
          ) : (
            <div className="rounded-[20px] border border-line bg-surface px-6 py-12 text-center space-y-3">
              <h2 className="type-h2 text-ink">
                {easyMode
                  ? 'Semua pekerja sudah dilihat'
                  : isId
                  ? 'Tidak ada kandidat tersisa di filter ini'
                  : 'No candidates left in this view'}
              </h2>
              <p className="mx-auto max-w-sm text-sm text-muted">
                {easyMode
                  ? 'Tekan tombol di bawah untuk melihat ulang daftar pekerja dari awal.'
                  : isId
                  ? 'Atur ulang filter atau muat ulang kandidat yang dilewati untuk melanjutkan.'
                  : 'Reset your filters or reload skipped candidates to continue browsing.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSkippedIds([]);
                  setSelectedField('all');
                  setVerifiedOnly(false);
                }}
                className="mt-2 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-gold px-5 text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {easyMode ? 'Lihat Ulang Daftar Pekerja' : isId ? 'Muat Ulang Kandidat' : 'Reload Candidates'}
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Mobile Filters Sheet */}
      <Modal
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title={isId ? 'Filter Talenta' : 'Filter Talent'}
      >
        {renderFilterControls()}
      </Modal>

      {/* Transparent 1 Token Reveal Confirmation Modal */}
      <Modal
        open={Boolean(cardToUnlock)}
        onClose={() => setConfirmUnlockId(null)}
        title={
          easyMode
            ? 'Pilih Pekerja & Buka Pesan'
            : isId
            ? 'Pilih & Buka Profil Talenta (1 Token)'
            : 'Unlock Chat & Hire (1 Token)'
        }
        description={
          easyMode
            ? 'Anda akan melihat nama lengkap pekerja dan langsung bisa mengirim pesan. Pembayaran pekerjaan dilakukan terpisah lewat Rekening Bersama Aman.'
            : isId
            ? 'Memakai 1 Token membuka identitas lengkap talenta dan ruang Chat. Pendanaan Escrow proyek dilakukan terpisah nanti dengan biaya admin 10%.'
            : 'Spending 1 Token reveals full identity and opens Chat. Project Escrow funding is separate later with a 10% admin fee.'
        }
      >
        {cardToUnlock && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-subtle p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink">{cardToUnlock.talent.category}</span>
                <span className="text-xs font-semibold text-muted">{cardToUnlock.talent.candidateCode}</span>
              </div>
              <p className="text-muted">{cardToUnlock.talent.educationDetail}</p>
              <div className="flex items-center justify-between border-t border-line pt-2.5 text-xs">
                <span className="text-muted">{isId ? 'Saldo Token setelah ini' : 'Balance after unlock'}</span>
                <span className="font-bold text-ink tabular-nums">
                  {employerProfile?.tokenBalance ?? 0} →{' '}
                  {Math.max(0, (employerProfile?.tokenBalance ?? 0) - 1)} Token
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-gold-soft px-3.5 py-2.5 text-xs font-medium text-gold-soft-fg leading-relaxed">
              {isId
                ? 'Privasi WhatsApp: Nomor telepon atau WhatsApp hanya dibagikan jika pekerja memilih membagikannya secara sukarela di dalam chat.'
                : 'Privacy guarantee: Direct WhatsApp or phone numbers are only shared if the talent opts in inside chat.'}
            </div>

            {(employerProfile?.tokenBalance ?? 0) < 1 ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmUnlockId(null);
                  navigate('/employer/profile');
                }}
                className="w-full min-h-[48px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
              >
                {isId ? 'Isi Saldo Token' : 'Top Up Tokens'}
              </button>
            ) : (
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmUnlockId(null)}
                  className="flex-1 min-h-[48px] rounded-xl border border-line bg-surface text-sm font-semibold text-muted hover:text-ink"
                >
                  {isId ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={unlockBusy}
                  onClick={handleConfirmUnlock}
                  className="flex-1 min-h-[48px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
                >
                  {unlockBusy
                    ? 'Membuka...'
                    : easyMode
                    ? 'Ya, Pilih Pekerja'
                    : isId
                    ? 'Konfirmasi (1 Token)'
                    : 'Confirm (1 Token)'}
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Post-Unlock Confirmation + Project Invite Modal */}
      <Modal
        open={Boolean(postUnlockCard)}
        onClose={() => setPostUnlockCard(null)}
        title={easyMode ? 'Kontak Pekerja Terbuka' : isId ? 'Kontak & Undangan Terbuka' : 'Contact & Invite Unlocked'}
      >
        {postUnlockCard && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl bg-status-success-bg p-4 text-status-success-text">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="text-sm leading-relaxed">
                <p className="font-bold">
                  Profil {postUnlockCard.revealedIdentity?.fullName || 'Talenta'} berhasil dibuka (1 Token).
                </p>
                <p className="mt-1 opacity-90">
                  {easyMode
                    ? 'Anda dapat langsung mengirim pesan atau mengundang pekerja ini ke pekerjaan aktif Anda.'
                    : 'Ruang Chat sudah aktif. Anda bisa langsung mengundang talenta ini ke salah satu proyek aktif UMKM Anda.'}
                </p>
              </div>
            </div>

            {myInvitableProjects.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-ink">Undang ke Proyek Aktif Anda:</p>
                <div className="space-y-2">
                  {myInvitableProjects.map((opp) => (
                    <button
                      key={opp.id}
                      type="button"
                      disabled={inviteBusyOppId === opp.id}
                      onClick={() => void handleInviteToProject(postUnlockCard, opp.id, opp.title)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3.5 py-3 text-left hover:border-brand hover:bg-subtle transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">{opp.title}</p>
                        <p className="text-xs text-muted">
                          {formatMoney(opp.budgetMinor, opp.currency, locale)} · {opp.careerField}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-brand-fg">
                        {inviteBusyOppId === opp.id ? 'Mengirim...' : 'Undang'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setPostUnlockCard(null)}
                className="flex-1 min-h-[46px] rounded-xl border border-line bg-surface text-sm font-semibold text-ink"
              >
                {isId ? 'Lanjut Cari' : 'Keep Browsing'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPostUnlockCard(null);
                  navigate('/employer/chat');
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
              >
                {easyMode ? 'Buka Pesan Sekarang' : isId ? 'Buka Chat Sekarang' : 'Open Chat Now'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Invite Unlocked Talent to Active Project Modal */}
      <Modal
        open={Boolean(inviteModalCard)}
        onClose={() => setInviteModalCard(null)}
        title={
          easyMode
            ? `Undang ${inviteModalCard?.revealedIdentity?.fullName || 'Pekerja'}`
            : `Buka Chat & Undang ${inviteModalCard?.revealedIdentity?.fullName || 'Talenta'} ke Proyek`
        }
        description={
          isId
            ? 'Pilih proyek aktif UMKM untuk mengirim undangan otomatis di chat, atau langsung buka percakapan.'
            : 'Pick an active project to send an automatic invitation in chat, or jump straight to messaging.'
        }
      >
        {inviteModalCard && (
          <div className="space-y-4">
            {myInvitableProjects.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-bold text-ink">Proyek Terbuka / Aktif Anda:</p>
                {myInvitableProjects.map((opp) => (
                  <button
                    key={opp.id}
                    type="button"
                    disabled={inviteBusyOppId === opp.id}
                    onClick={() => void handleInviteToProject(inviteModalCard, opp.id, opp.title)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-4 py-3 text-left hover:border-brand hover:bg-subtle transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">{opp.title}</p>
                      <p className="text-xs text-muted">
                        {formatMoney(opp.budgetMinor, opp.currency, locale)} · {opp.careerField}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-gold px-3 py-1.5 text-xs font-extrabold text-gold-fg">
                      {inviteBusyOppId === opp.id ? 'Mengirim...' : 'Undang & Chat'}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-line bg-subtle p-4 text-xs text-muted space-y-2.5">
                <p className="font-semibold text-ink">Belum ada proyek aktif yang sedang tayang.</p>
                <p>Anda bisa langsung membuka chat atau membuat proyek baru terlebih dahulu.</p>
                <button
                  type="button"
                  onClick={() => {
                    setInviteModalCard(null);
                    navigate('/employer/projects?create=1');
                  }}
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-line-strong bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas"
                >
                  + Buat Proyek Baru (5 Token)
                </button>
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setInviteModalCard(null)}
                className="flex-1 min-h-[46px] rounded-xl border border-line bg-surface text-sm font-semibold text-muted hover:text-ink"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setInviteModalCard(null);
                  navigate('/employer/chat');
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-brand text-sm font-extrabold text-brand-fg hover:bg-brand-hover"
              >
                Buka Chat Langsung
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* SME Priority Upgrade Modal */}
      <Modal
        open={premiumModalOpen}
        onClose={() => setPremiumModalOpen(false)}
        title={isId ? 'Paket Prioritas UMKM' : 'SME Priority Plan'}
        description={
          isId
            ? 'Tampilkan lowongan proyek di posisi teratas plus 5 Token bulanan.'
            : 'Pin your projects at the top of talent search plus 5 monthly Tokens.'
        }
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-subtle p-4">
            <p className="font-display text-2xl font-extrabold text-ink tabular-nums">
              {formatMoney(premiumPrice, currency, locale)}
              <span className="text-sm font-medium text-muted">/{isId ? 'bulan' : 'month'}</span>
            </p>
            <ul className="mt-3 space-y-1.5 text-sm text-muted">
              <li>• {isId ? 'Proyek tampil di urutan teratas Cari Proyek' : 'Top placement in Find Projects'}</li>
              <li>• {isId ? 'Bonus 5 Token setiap bulan' : '5 bonus Tokens every month'}</li>
              <li>• {isId ? 'Dukungan prioritas untuk kontrak Escrow' : 'Priority Escrow review support'}</li>
            </ul>
          </div>
          <button
            type="button"
            disabled={premiumBusy || employerProfile?.isPremium}
            onClick={handleUpgradePremium}
            className="w-full min-h-[44px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {premiumBusy
              ? isId
                ? 'Mengaktifkan...'
                : 'Activating...'
              : isId
              ? 'Aktifkan Prioritas UMKM'
              : 'Activate SME Priority'}
          </button>
        </div>
      </Modal>
    </div>
  );
};
