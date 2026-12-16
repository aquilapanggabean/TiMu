import React, { useMemo, useState } from 'react';
import { useEntrance } from '../lib/motion';
import { useNavigate } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  CheckCircle,
  Crown,
  ShieldCheck,
  X,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { BlindTalentCard } from '../components/BlindTalentCard';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  CAREER_FIELD_OPTIONS,
  formatMoney,
  getCareerGroupForField,
  getSubscriptionPriceMinor,
  rankTalentsWithRookieRotation,
} from '../lib/domain';
import type { BlindTalentCardData } from '../types/timu';

const QUICK_FIELD_CHIPS = [
  { id: 'all', label: 'Semua Bidang', matchField: 'all' },
  { id: 'design', label: 'Desain & Kreatif', matchField: 'Art, Desain & Kreatif' },
  { id: 'marketing', label: 'Marketing & Medsos', matchField: 'Marketing & Media Sosial' },
  { id: 'tech', label: 'IT & Toko Online', matchField: 'IT, Web & Digital' },
] as const;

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
  const [selectedField, setSelectedField] = useState<string>('all');
  const [nearbyOnly, setNearbyOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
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
    const filtered = blindTalents
      .filter((item) => {
        if (selectedField === 'all') return true;
        return (
          item.talent.careerField === selectedField ||
          getCareerGroupForField(item.talent.careerField) === selectedField
        );
      })
      .filter((item) => {
        if (!nearbyOnly) return true;
        return typeof item.distanceKm === 'number' && item.distanceKm <= 15;
      })
      .filter((item) => (verifiedOnly ? item.talent.isVerified : true));

    return rankTalentsWithRookieRotation(filtered, {
      preferredField: selectedField === 'all' ? undefined : selectedField,
    });
  }, [blindTalents, selectedField, nearbyOnly, verifiedOnly]);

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
          <p className="type-label-ui text-brand">Blind Skill-First Discovery</p>
          <h1 className="type-h1 text-ink">
            {easyMode
              ? 'Pilih Pekerja Berdasarkan Keahlian'
              : isId
              ? 'Temukan Talenta Berdasarkan Keahlian Nyata'
              : 'Discover Talent by Verified Skills'}
          </h1>
        </div>

        <Badge variant="emerald" className="self-start sm:self-auto">
          <span className="font-mono-num">30%</span> Kuota Rotasi Pemula Aktif
        </Badge>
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

      {/* Clean Filter Bar (Figma P6 node 13:379) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {QUICK_FIELD_CHIPS.map((chip) => {
            const active = selectedField === chip.matchField;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSelectedField(chip.matchField)}
                className={`inline-flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3.5 py-2 font-sans text-[12px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-brand-soft text-brand'
                    : 'bg-subtle text-muted hover:text-ink'
                }`}
              >
                {chip.label}
              </button>
            );
          })}

          <button
            type="button"
            aria-pressed={nearbyOnly}
            onClick={() => setNearbyOnly((v) => !v)}
            className={`inline-flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3.5 py-2 font-sans text-[12px] font-semibold transition-colors whitespace-nowrap ${
              nearbyOnly
                ? 'bg-brand-soft text-brand'
                : 'bg-subtle text-muted hover:text-ink'
            }`}
          >
            Jarak &lt; <span className="ml-1 font-mono-num">15 km</span>
          </button>

          <button
            type="button"
            aria-pressed={verifiedOnly}
            onClick={() => setVerifiedOnly((v) => !v)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-sm)] px-3.5 py-2 font-sans text-[12px] font-semibold transition-colors whitespace-nowrap ${
              verifiedOnly
                ? 'bg-emerald-soft text-emerald-ink'
                : 'bg-subtle text-muted hover:text-ink'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" weight="duotone" aria-hidden="true" />
            <span>Hanya Terverifikasi</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <label htmlFor="discover-field-filter" className="sr-only">
            {isId ? 'Filter Semua Bidang Karier' : 'Filter All Career Fields'}
          </label>
          <select
            id="discover-field-filter"
            value={selectedField}
            onChange={(e) => setSelectedField(e.target.value)}
            className="h-[44px] rounded-[var(--radius-sm)] border border-line-strong bg-canvas px-3 py-0 leading-normal type-body-sm font-medium text-ink"
          >
            <option value="all">{isId ? 'Semua Kategori Bidang' : 'All Career Fields'}</option>
            {availableFields.map((field) => (
              <option key={field} value={field}>
                {field}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Blind Talent Cards Grid (Figma P6 node 13:388 — clean cards without dark headers) */}
      {visibleDeck.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-6 py-12 text-center space-y-3">
          <h2 className="type-h2 text-ink">
            {isId
              ? 'Tidak ada kandidat yang cocok dengan filter ini'
              : 'No candidates match this filter'}
          </h2>
          <p className="mx-auto max-w-md type-body-sm text-muted">
            {isId
              ? 'Atur ulang filter bidang atau lokasi untuk menampilkan kembali seluruh kandidat anonim.'
              : 'Reset your field or distance filters to view all anonymous candidates.'}
          </p>
          <Button
            type="button"
            variant="brand"
            onClick={() => {
              setSelectedField('all');
              setNearbyOnly(false);
              setVerifiedOnly(false);
            }}
          >
            <ArrowCounterClockwise className="h-4 w-4" weight="bold" aria-hidden="true" />
            <span>{isId ? 'Atur Ulang Filter' : 'Reset Filters'}</span>
          </Button>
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
        description={`Saldo Anda saat ini ${tokenBalance} Token. Jika kandidat tidak merespons dalam 2×24 jam, 1 Token otomatis dikembalikan 100%.`}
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
                  setPostUnlockCard(null);
                  navigate('/employer/chat');
                }}
              >
                Buka Diskusi Sekarang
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
                  setInviteModalCard(null);
                  navigate('/employer/chat');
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
