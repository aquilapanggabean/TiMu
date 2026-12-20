import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowSquareOut as ExternalLink,
  Certificate as Award,
  PencilSimple as Edit3,
  PlusCircle as Sparkles,
  ShieldCheck,
  SignOut as LogOut,
  UserCircle as UserRound,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { WorkspaceMode } from '../types/timu';
import {
  CAREER_FIELD_OPTIONS,
  COLLABORATION_INTEREST_OPTIONS,
  formatMoney,
  getCareerGroupForField,
  getSkillRecommendationsForField,
  getSubscriptionPriceMinor,
  getTierFromExp,
  isDualModeAccount,
  PROFILE_COMPLETION_EXP_REWARD,
} from '../lib/domain';
import { CareerFieldCombobox } from '../components/CareerFieldCombobox';
import { DeleteAccountSection } from '../components/DeleteAccountSection';
import { DualModeSwitcher } from '../components/DualModeSwitcher';
import { Modal } from '../components/Modal';
import { RoleActivationModal } from '../components/RoleActivationModal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { SkillTagInput } from '../components/SkillTagInput';
import { Switch } from '../components/ui/switch';

export const TalentProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    locale,
    currency,
    loading,
    error,
    retryLoad,
    profile,
    talentProfile,
    certificates,
    skillBadges,
    saveTalentProfile,
    setOpenToWork,
    uploadProfileAvatar,
    removeProfileAvatar,
    activateSubscription,
    switchMode,
    logout,
  } = useWorkspace();

  const isId = locale === 'id';
  const [editOpen, setEditOpen] = useState(false);
  const [addRoleTarget, setAddRoleTarget] = useState<WorkspaceMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [openToWorkBusy, setOpenToWorkBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarInputRef = React.useRef<HTMLInputElement | null>(null);

  const isOpenToWork = talentProfile?.openToWork !== false;
  const userInitials = (profile?.fullName || 'TM')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarBusy(true);
    setFeedback(null);
    const res = await uploadProfileAvatar(file);
    setAvatarBusy(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: 'Foto profil berhasil diperbarui.' });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengunggah foto profil.' });
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setFeedback(null);
    const res = await removeProfileAvatar();
    setAvatarBusy(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: 'Foto profil dihapus.' });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal menghapus foto profil.' });
    }
  };

  const handleToggleOpenToWork = async (next: boolean) => {
    setOpenToWorkBusy(true);
    setFeedback(null);
    const res = await setOpenToWork(next);
    setOpenToWorkBusy(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: next
          ? 'Status Open to Work aktif. UMKM sekarang bisa menemukan profil & mengajak Anda kerja.'
          : 'Status Open to Work nonaktif. Profil Anda disembunyikan dari pencarian & undangan baru UMKM.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal memperbarui status Open to Work.' });
    }
  };

  const [fullName, setFullName] = useState('');
  const [educationDetail, setEducationDetail] = useState('');
  const [experienceSummary, setExperienceSummary] = useState('');
  const [bootcampHistory, setBootcampHistory] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [city, setCity] = useState('');
  const [timezone, setTimezone] = useState('UTC+7');
  const [careerField, setCareerField] = useState<string>(CAREER_FIELD_OPTIONS[1]);
  const [topSkills, setTopSkills] = useState<string[]>([]);
  const [interests, setInterests] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Bug Fix: Always hydrate edit modal form fields from the latest workspace state when opened
  useEffect(() => {
    if (!editOpen) return;
    setFullName(profile?.fullName || '');
    setEducationDetail(talentProfile?.educationDetail || '');
    setExperienceSummary(talentProfile?.experienceSummary || '');
    setBootcampHistory(talentProfile?.bootcampHistory || '');
    setPortfolioUrl(talentProfile?.portfolioUrl || '');
    setLinkedinUrl(talentProfile?.linkedinUrl || '');
    setCity(profile?.city || talentProfile?.city || 'Bandung');
    setTimezone(profile?.timezone || talentProfile?.timezone || 'UTC+7');
    setCareerField(talentProfile?.careerField || CAREER_FIELD_OPTIONS[1]);
    setTopSkills(talentProfile?.topSkills || []);
    setInterests(talentProfile?.interests || []);
  }, [editOpen, profile, talentProfile]);

  const toggleInterest = (item: string) => {
    setInterests((prev) =>
      prev.includes(item)
        ? prev.filter((i) => i !== item)
        : prev.length < 3
        ? [...prev, item]
        : prev
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topSkills.length === 0) {
      setFeedback({ type: 'error', text: 'Tambahkan minimal 1 keahlian utama.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await saveTalentProfile({
      fullName: fullName.trim(),
      educationDetail: educationDetail.trim(),
      experienceSummary: experienceSummary.trim(),
      bootcampHistory: bootcampHistory.trim(),
      portfolioUrl: portfolioUrl.trim(),
      linkedinUrl: linkedinUrl.trim(),
      city: city.trim(),
      timezone: timezone.trim(),
      careerField,
      topSkills,
      interests,
    });
    setBusy(false);
    if (res.ok) {
      setEditOpen(false);
      setFeedback({
        type: 'success',
        text:
          res.expAwarded && res.expAwarded > 0
            ? `Profil berhasil diperbarui! Anda mendapat bonus +${res.expAwarded} EXP karena melengkapi profil.`
            : 'Profil talenta, bidang karier, dan keahlian berhasil diperbarui.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan profil.' });
    }
  };

  const handleActivateBadge = async () => {
    setBusy(true);
    const res = await activateSubscription('verification_badge', currency, 'talent');
    setBusy(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: 'Lencana Verifikasi Talenta aktif.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengaktifkan lencana.' });
    }
  };

  const handleModeSwitch = async (next: WorkspaceMode) => {
    const ok = await switchMode(next);
    if (!ok) {
      setAddRoleTarget(next);
      return;
    }
    if (next === 'employer') navigate('/employer/discover');
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (loading && !profile) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const expPoints = talentProfile?.expPoints ?? 100;
  const tier = getTierFromExp(expPoints);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="type-h1 text-ink">Profil, Keahlian & Sertifikat</h1>
        <p className="mt-1 text-sm text-muted">
          Kelola bidang karier, keahlian khusus (custom), minat kolaborasi UMKM, dan sertifikat proyek.
        </p>
      </div>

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

      {/* 1. Identity Header Card + 2. Dual-Mode Switcher */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-start">
        <section className="md:col-span-7 rounded-[var(--radius-lg)] border border-line bg-surface p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                {profile?.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.fullName || 'Foto profil'}
                    className="h-16 w-16 rounded-full border border-line object-cover bg-subtle"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-full border border-line bg-subtle font-display text-lg font-bold text-ink">
                    {userInitials}
                  </div>
                )}
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleAvatarFileChange(e)}
                  className="hidden"
                  aria-label="Unggah foto profil"
                />
              </div>
              <div>
                <h2 className="font-display text-xl font-extrabold text-ink">
                  {profile?.fullName || 'Talenta TiMu'}
                </h2>
                <p className="text-xs text-muted">
                  {talentProfile?.educationDetail} · {profile?.city}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold text-ink">
                    Level {tier.level} · {expPoints} EXP
                  </span>
                  {talentProfile?.isVerified && (
                    <span className="text-emerald-ink font-semibold">Terverifikasi</span>
                  )}
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => avatarInputRef.current?.click()}
                    className="font-semibold text-brand hover:underline disabled:opacity-50"
                  >
                    {avatarBusy ? 'Mengunggah...' : profile?.avatarUrl ? 'Ganti Foto' : 'Unggah Foto'}
                  </button>
                  {profile?.avatarUrl && (
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => void handleRemoveAvatar()}
                      className="font-medium text-muted hover:text-ink disabled:opacity-50"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              data-testid="edit-talent-profile-btn"
              onClick={() => setEditOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-subtle transition-colors"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Profil
            </button>
          </div>

          {/* Open to Work Toggle */}
          <div className="flex items-center justify-between gap-4 border-t border-line pt-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    isOpenToWork ? 'bg-emerald-accent' : 'bg-line-strong'
                  }`}
                />
                <span className="text-sm font-semibold text-ink">
                  {isOpenToWork ? 'Open to Work' : 'Tidak Tersedia'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted">
                {isOpenToWork
                  ? 'UMKM bisa menemukan profil anonim Anda dan mengirim undangan kerja.'
                  : 'Profil disembunyikan dari pencarian UMKM. Tidak ada undangan baru yang bisa masuk.'}
              </p>
            </div>
            <Switch
              checked={isOpenToWork}
              disabled={openToWorkBusy}
              onCheckedChange={(checked) => void handleToggleOpenToWork(checked)}
              aria-label="Status Open to Work"
              data-testid="open-to-work-toggle"
            />
          </div>

          {/* Career Field, Custom Skills & Interests summary */}
          <div className="space-y-3 border-t border-line pt-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-muted">Bidang Karier</span>
              <span className="rounded-lg bg-subtle px-2.5 py-1 font-bold text-ink">
                {talentProfile?.careerField}
              </span>
            </div>

            <div>
              <p className="font-semibold text-muted mb-1.5">Keahlian Utama</p>
              <div className="flex flex-wrap gap-1.5">
                {(talentProfile?.topSkills || []).map((skill) => (
                  <span
                    key={skill}
                    className="rounded-lg bg-brand px-2.5 py-1 text-xs font-bold text-brand-fg"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>

            {talentProfile?.interests && talentProfile.interests.length > 0 && (
              <div>
                <p className="font-semibold text-muted mb-1.5">Minat Kolaborasi UMKM</p>
                <div className="flex flex-wrap gap-1.5">
                  {talentProfile.interests.map((item) => (
                    <span
                      key={item}
                      className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs font-semibold text-ink"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {!talentProfile?.profileCompletionExpAwarded && (
              <div className="flex items-center gap-2 rounded-[var(--radius-md)] bg-gold-soft px-3 py-2 text-xs font-bold text-gold-soft-fg">
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Lengkapi biodata, portofolio, & minimal 3 keahlian untuk dapat bonus +
                  {PROFILE_COMPLETION_EXP_REWARD} EXP!
                </span>
              </div>
            )}
          </div>
        </section>

        <section className="md:col-span-5 flex flex-col justify-center rounded-[var(--radius-lg)] border border-line bg-surface p-5 sm:p-6 space-y-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Mode Ruang Kerja</h2>
            <p className="text-xs text-muted">
              {isDualModeAccount(profile)
                ? 'Kedua mode aktif. Pindah langsung ke ruang kerja UMKM dengan akun yang sama.'
                : 'Akun ini saat ini khusus mode Talenta. Tambahkan mode UMKM kapan saja jika ingin merekrut talenta.'}
            </p>
          </div>
          <DualModeSwitcher
            mode="talent"
            onChange={handleModeSwitch}
            onRequestAddRole={(role) => setAddRoleTarget(role)}
          />
          <RoleActivationModal
            targetRole={addRoleTarget}
            onClose={() => setAddRoleTarget(null)}
            onActivated={(role) => {
              setAddRoleTarget(null);
              navigate(role === 'employer' ? '/employer/discover' : '/talent/first-quest');
            }}
          />
        </section>
      </div>

      {/* 3. Verifiable Certificates Gallery */}
      <section className="rounded-[var(--radius-lg)] border border-line bg-surface p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="inline-flex items-center gap-2 font-display text-lg font-bold text-ink">
              <Award className="h-5 w-5 text-brand-fresh" aria-hidden="true" />
              Galeri Sertifikat Terverifikasi
            </h2>
            <p className="text-xs text-muted">
              Setiap proyek Escrow yang disetujui selesai otomatis menerbitkan sertifikat publik +75 EXP.
            </p>
          </div>

          {!talentProfile?.isVerified && (
            <button
              type="button"
              disabled={busy}
              onClick={handleActivateBadge}
              className="min-h-[40px] rounded-[var(--radius-md)] bg-brand px-4 text-xs font-bold text-brand-fg hover:bg-brand-hover"
            >
              Aktifkan Lencana Verifikasi (
              {formatMoney(getSubscriptionPriceMinor('verification_badge', currency), currency, locale)})
            </button>
          )}
        </div>

        {skillBadges.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {skillBadges.map((b) => (
              <span
                key={b.id}
                className="rounded-[var(--radius-sm)] bg-subtle px-3.5 py-1 text-xs font-semibold text-ink"
              >
                {b.badgeName} · {b.careerField}
              </span>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {certificates.map((cert) => (
            <Link
              key={cert.id}
              to={`/verify/${cert.verificationCode}`}
              className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-line bg-canvas p-4 transition-colors hover:border-line-strong hover:shadow-card"
            >
              <div>
                <p className="text-xs font-semibold text-muted">{cert.businessName}</p>
                <h3 className="mt-1 font-display text-base font-bold text-ink">{cert.projectTitle}</h3>
                <p className="mt-1.5 text-xs text-muted">{cert.skillsValidated.join(' · ')}</p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs">
                <span className="font-mono font-bold text-ink">{cert.verificationCode}</span>
                <span className="inline-flex items-center gap-1 font-bold text-brand">
                  Buka Sertifikat
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. App Preferences & Sign Out */}
      <section className="rounded-[var(--radius-lg)] border border-line bg-surface divide-y divide-line overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <span className="text-sm font-semibold text-ink">Bahasa &amp; Mata Uang</span>
          <span className="text-xs font-semibold text-muted">
            Bahasa Indonesia · IDR (Rp)
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs text-muted">
          <div className="flex flex-wrap gap-4">
            <Link to="/legal/terms" className="hover:text-ink">
              Syarat & Ketentuan
            </Link>
            <Link to="/legal/privacy" className="hover:text-ink">
              Privasi
            </Link>
            <Link to="/legal/escrow-policy" className="hover:text-ink">
              Kebijakan Escrow
            </Link>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line px-4 text-xs font-bold text-muted hover:border-line-strong hover:text-ink"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Keluar
          </button>
        </div>
      </section>

      <DeleteAccountSection />

      {/* Edit Talent Profile Modal (Synced cleanly on open + Custom Skills + 7 Career Fields + Interests) */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        variant="drawer"
        title="Edit Profil, Bidang & Keahlian"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="flex items-center gap-4 rounded-[var(--radius-md)] border border-line-subtle bg-canvas p-3.5">
            {profile?.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.fullName || 'Foto profil'}
                className="h-14 w-14 shrink-0 rounded-full border border-line object-cover bg-subtle"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-line bg-subtle font-display text-base font-bold text-ink">
                {userInitials}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-bold text-ink">Foto Profil</p>
              <p className="text-[11px] text-muted">JPG, PNG, atau WEBP (maks. 5 MB)</p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex min-h-[34px] items-center rounded-[var(--radius-sm)] border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-subtle disabled:opacity-50"
                >
                  {avatarBusy
                    ? 'Mengunggah...'
                    : profile?.avatarUrl
                    ? 'Ganti Foto'
                    : 'Unggah Foto'}
                </button>
                {profile?.avatarUrl && (
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => void handleRemoveAvatar()}
                    className="inline-flex min-h-[34px] items-center rounded-[var(--radius-sm)] px-2.5 text-xs font-medium text-muted hover:text-ink disabled:opacity-50"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="tp-name" className="block text-xs font-bold text-ink mb-1.5">
              Nama Lengkap
            </label>
            <input
              id="tp-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>

          <CareerFieldCombobox
            id="tp-field"
            value={careerField}
            onChange={setCareerField}
            label="Bidang Karier & Peran Utama"
          />

          <SkillTagInput
            selectedSkills={topSkills}
            onChange={setTopSkills}
            minSkills={3}
            maxSkills={10}
            presets={getSkillRecommendationsForField(careerField)}
            label="Keahlian Utama (Minimal 3, Maks. 10)"
            recommendationLabel={
              getCareerGroupForField(careerField)
                ? `Rekomendasi skill untuk ${getCareerGroupForField(careerField)}:`
                : 'Rekomendasi skill populer UMKM:'
            }
          />

          <div className="space-y-2">
            <span className="block text-xs font-bold text-ink">
              Minat Kolaborasi / Jenis Proyek (Pilih 1–3)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {COLLABORATION_INTEREST_OPTIONS.map((item) => {
                const active = interests.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleInterest(item)}
                    className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                      active
                        ? 'border-brand bg-brand text-brand-fg'
                        : 'border-line bg-canvas text-ink hover:bg-subtle'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="tp-edu" className="block text-xs font-bold text-ink mb-1.5">
              Pendidikan / Status Saat Ini
            </label>
            <input
              id="tp-edu"
              type="text"
              required
              value={educationDetail}
              onChange={(e) => setEducationDetail(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>

          <div>
            <label htmlFor="tp-exp" className="block text-xs font-bold text-ink mb-1.5">
              Ringkasan Pengalaman
            </label>
            <textarea
              id="tp-exp"
              rows={3}
              value={experienceSummary}
              onChange={(e) => setExperienceSummary(e.target.value)}
              className="w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tp-city" className="block text-xs font-bold text-ink mb-1.5">
                Kota
              </label>
              <input
                id="tp-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
              />
            </div>
            <div>
              <label htmlFor="tp-tz" className="block text-xs font-bold text-ink mb-1.5">
                Zona Waktu
              </label>
              <input
                id="tp-tz"
                type="text"
                required
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tp-boot" className="block text-xs font-bold text-ink mb-1.5">
              Pelatihan / Bootcamp
            </label>
            <input
              id="tp-boot"
              type="text"
              value={bootcampHistory}
              onChange={(e) => setBootcampHistory(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>

          <div>
            <label htmlFor="tp-port" className="block text-xs font-bold text-ink mb-1.5">
              Tautan Portofolio
            </label>
            <input
              id="tp-port"
              type="url"
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>

          <div>
            <label htmlFor="tp-li" className="block text-xs font-bold text-ink mb-1.5">
              LinkedIn URL
            </label>
            <input
              id="tp-li"
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            data-testid="save-talent-profile-btn"
            className="w-full min-h-[48px] rounded-[var(--radius-md)] bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {busy ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </form>
      </Modal>
    </div>
  );
};
