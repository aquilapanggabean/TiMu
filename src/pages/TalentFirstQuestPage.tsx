import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CaretDown as ChevronDown,
  CaretUp as ChevronUp,
  Certificate as Award,
  CheckCircle as CheckCircle2,
  Eye,
  PlusCircle as Sparkles,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { BlindTalentCard } from '../components/BlindTalentCard';
import { CareerFieldCombobox } from '../components/CareerFieldCombobox';
import { Modal } from '../components/Modal';
import { LoadingSkeleton, ErrorState } from '../components/StateBlocks';
import { SkillTagInput } from '../components/SkillTagInput';
import {
  calculateFirstQuestExp,
  COLLABORATION_INTEREST_OPTIONS,
  evaluateFirstQuestSteps,
  FIRST_QUEST_STEP_EXP,
  getCareerGroupForField,
  getSkillRecommendationsForField,
  validateTopSkills,
} from '../lib/domain';
import type { BlindTalentCardData, FirstQuestDraft, WorkMode } from '../types/timu';

const MAX_INTEREST_SELECTIONS = 3;

export const TalentFirstQuestPage: React.FC = () => {
  const {
    profile,
    talentProfile,
    loading,
    error,
    retryLoad,
    completeFirstQuest,
    dict,
  } = useWorkspace();
  const navigate = useNavigate();

  // Safely sanitize existing interests against the 7 streamlined UMKM chips (preserving up to 3)
  const initialInterests = useMemo(() => {
    const existing = talentProfile?.interests || [];
    const matched = existing.filter((i) =>
      (COLLABORATION_INTEREST_OPTIONS as readonly string[]).includes(i)
    );
    if (matched.length > 0) return matched.slice(0, MAX_INTEREST_SELECTIONS);
    return [COLLABORATION_INTEREST_OPTIONS[0], COLLABORATION_INTEREST_OPTIONS[2]];
  }, [talentProfile?.interests]);

  const [draft, setDraft] = useState<FirstQuestDraft>(() => ({
    fullName: profile?.fullName || 'Aldi Pratama',
    phonePrivate: '+6281210248899',
    city: talentProfile?.city || 'Bandung',
    countryCode: talentProfile?.countryCode || 'ID',
    timezone: talentProfile?.timezone || 'UTC+7',
    workModes: talentProfile?.workModes?.length ? talentProfile.workModes : ['remote', 'hybrid'],
    category: talentProfile?.category || 'Mahasiswa Tingkat Akhir',
    educationDetail: talentProfile?.educationDetail || 'S1 Desain Komunikasi Visual, Bandung',
    hasNoFormalExperience: talentProfile?.hasNoFormalExperience ?? false,
    experienceSummary:
      talentProfile?.experienceSummary ||
      'Merancang katalog media sosial dan buku menu cetak untuk 2 kedai kopi lokal di Bandung.',
    bootcampHistory: talentProfile?.bootcampHistory || 'Kelas Desain Produk UMKM (2025)',
    interests: initialInterests,
    careerField: talentProfile?.careerField || 'Desain Grafis & Feed Medsos',
    topSkills: talentProfile?.topSkills?.length
      ? talentProfile.topSkills.slice(0, 10)
      : ['Desain Feed IG/Canva', 'Desain Kemasan & Menu'],
    portfolioUrl: talentProfile?.portfolioUrl || '',
  }));

  const [openStep, setOpenStep] = useState<number>(4);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [interestLimitHint, setInterestLimitHint] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [levelUpSuccess, setLevelUpSuccess] = useState(false);

  const stepDone = useMemo(() => evaluateFirstQuestSteps(draft), [draft]);
  const questExp = useMemo(() => calculateFirstQuestExp(stepDone), [stepDone]);
  const skillValidation = useMemo(() => validateTopSkills(draft.topSkills), [draft.topSkills]);
  const allStepsComplete = stepDone.every(Boolean);

  const dynamicSkillPresets = useMemo(
    () => getSkillRecommendationsForField(draft.careerField),
    [draft.careerField]
  );

  const detectedCareerGroup = useMemo(
    () => getCareerGroupForField(draft.careerField),
    [draft.careerField]
  );

  const livePreviewCard: BlindTalentCardData = useMemo(
    () => ({
      talent: {
        userId: talentProfile?.userId || 'preview_self',
        candidateCode: talentProfile?.candidateCode || 'TM-1024',
        category: draft.category || 'Talenta Muda',
        educationDetail: draft.educationDetail || 'Tambahkan pendidikan atau status saat ini',
        experienceSummary: draft.hasNoFormalExperience
          ? 'Belum ada pengalaman formal. Siap belajar melalui proyek UMKM ber-Escrow.'
          : draft.experienceSummary || 'Ceritakan proyek kampus, organisasi, atau karya lepas.',
        hasNoFormalExperience: draft.hasNoFormalExperience,
        careerField: draft.careerField,
        interests: draft.interests,
        topSkills: draft.topSkills.length ? draft.topSkills : ['Pilih min. 3 skill'],
        workModes: draft.workModes.length ? draft.workModes : ['remote'],
        bootcampHistory: draft.bootcampHistory,
        portfolioUrl: draft.portfolioUrl,
        linkedinUrl: '',
        city: draft.city || 'Bandung',
        countryCode: draft.countryCode || 'ID',
        lat: -6.9175,
        lng: 107.6191,
        timezone: draft.timezone || 'UTC+7',
        expPoints: Math.max(questExp, talentProfile?.expPoints || 0),
        tierLevel: questExp >= 100 ? 1 : 0,
        firstQuestCompleted: questExp >= 100,
        isVerified: talentProfile?.isVerified ?? false,
        isPremium: talentProfile?.isPremium ?? false,
        completedGigsCount: talentProfile?.completedGigsCount ?? 0,
        avatarPalette: '#4F6110',
      },
      isUnlocked: false,
    }),
    [draft, questExp, talentProfile]
  );

  const toggleWorkMode = (wm: WorkMode) => {
    setDraft((prev) => ({
      ...prev,
      workModes: prev.workModes.includes(wm)
        ? prev.workModes.filter((m) => m !== wm)
        : [...prev.workModes, wm],
    }));
  };

  const toggleInterest = (item: string) => {
    setDraft((prev) => {
      if (prev.interests.includes(item)) {
        setInterestLimitHint(false);
        return { ...prev, interests: prev.interests.filter((i) => i !== item) };
      }
      if (prev.interests.length >= MAX_INTEREST_SELECTIONS) {
        setInterestLimitHint(true);
        return prev;
      }
      setInterestLimitHint(false);
      return { ...prev, interests: [...prev.interests, item] };
    });
  };

  const handleSubmit = async () => {
    setSubmitError(null);
    if (!allStepsComplete) {
      setSubmitError(
        'Mohon lengkapi ke-5 langkah termasuk memilih bidang karier, minimal 3 skill, dan minimal 1 minat proyek.'
      );
      return;
    }
    setSaving(true);
    const res = await completeFirstQuest(draft);
    setSaving(false);
    if (!res.ok) {
      setSubmitError(res.error || 'Gagal menyimpan First Quest.');
      return;
    }
    setLevelUpSuccess(true);
  };

  if (loading) return <LoadingSkeleton label="Memuat First Quest..." variant="split" />;
  if (error) return <ErrorState message={error} onRetry={() => void retryLoad()} />;

  const stepsMeta = [
    { idx: 0, title: '1. Identitas, WhatsApp Privat & Mode Kerja', exp: FIRST_QUEST_STEP_EXP[0] },
    { idx: 1, title: '2. Pendidikan & Status Saat Ini', exp: FIRST_QUEST_STEP_EXP[1] },
    { idx: 2, title: '3. Pengalaman & Pelatihan', exp: FIRST_QUEST_STEP_EXP[2] },
    { idx: 3, title: '4. Primary Career Field & Role', exp: FIRST_QUEST_STEP_EXP[3] },
    {
      idx: 4,
      title: `5. Skills & Minat Proyek (${draft.topSkills.length} skill · ${draft.interests.length} minat)`,
      exp: FIRST_QUEST_STEP_EXP[4],
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="type-h1 text-ink">{dict.firstQuest.title}</h1>
          <p className="mt-1 text-sm text-muted">
            Selesaikan 5 langkah ringkas untuk meraih +100 EXP (Rookie Lv 1) dan tampil di pencarian UMKM.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPreviewModalOpen(true)}
          className="lg:hidden inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-[1.5px] border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle self-start"
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          Pratinjau Kartu Blind
        </button>
      </div>

      {levelUpSuccess && (
        <div
          role="status"
          className="rounded-2xl border border-status-success-text/30 bg-status-success-bg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 text-status-success-text">
            <Award className="h-6 w-6 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold">Rookie Lv 1 Terbuka (100 EXP)</h2>
              <p className="text-sm opacity-90">
                Kartu Talenta Blind Anda sudah aktif dengan peran, keahlian, dan minat proyek terbaru.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/talent/dashboard')}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-brand px-5 text-sm font-bold text-brand-fg hover:bg-brand-hover"
          >
            Buka Beranda
          </button>
        </div>
      )}

      {/* Desktop 2-Column Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-4">
          {/* Sticky EXP Progress Header */}
          <div className="sticky top-14 lg:top-4 z-20 rounded-2xl bg-wallet p-4 text-white shadow-card">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="inline-flex items-center gap-1.5 font-bold text-white">
                <Sparkles className="h-4 w-4 text-gold" aria-hidden="true" />
                Progres First Quest (5 Langkah)
              </span>
              <span data-testid="first-quest-exp-counter" className="font-bold text-white tabular-nums">
                {questExp} / 100 EXP {questExp >= 100 ? '· Rookie Lv 1' : '· Starter Lv 0'}
              </span>
            </div>
            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-gold transition-[width] duration-300 ease-out"
                style={{ width: `${Math.min(100, questExp)}%` }}
              />
            </div>
          </div>

          {/* 5-Step Minimalist Green-Accented Accordion */}
          <div className="space-y-3" data-testid="first-quest-accordion">
            {stepsMeta.map((step) => {
              const isOpen = openStep === step.idx;
              const isDone = stepDone[step.idx];
              return (
                <section
                  key={step.idx}
                  data-testid={`first-quest-step-${step.idx + 1}`}
                  className={`rounded-2xl border bg-surface transition-colors ${
                    isDone ? 'border-brand/35' : 'border-line'
                  } ${isOpen ? 'overflow-visible' : 'overflow-hidden'}`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenStep(isOpen ? -1 : step.idx)}
                    className="flex w-full min-h-[56px] items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-subtle/60 transition-colors rounded-2xl"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CheckCircle2
                        data-completed={isDone ? 'true' : 'false'}
                        className={`h-5 w-5 shrink-0 ${
                          isDone ? 'text-status-success-text' : 'text-muted opacity-50'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-bold text-ink truncate">{step.title}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          isDone ? 'text-status-success-text' : 'text-muted'
                        }`}
                      >
                        +{step.exp} EXP
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-muted" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-line-subtle px-5 py-4 space-y-4">
                      {step.idx === 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="fq-name" className="block text-sm font-medium text-ink mb-1">
                              Nama Lengkap (disembunyikan sebelum dibuka)
                            </label>
                            <input
                              id="fq-name"
                              type="text"
                              value={draft.fullName}
                              onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                            />
                          </div>
                          <div>
                            <label htmlFor="fq-phone" className="block text-sm font-medium text-ink mb-1">
                              Nomor WhatsApp Privat (dibagikan jika setuju)
                            </label>
                            <input
                              id="fq-phone"
                              type="tel"
                              value={draft.phonePrivate}
                              onChange={(e) => setDraft({ ...draft, phonePrivate: e.target.value })}
                              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                            />
                          </div>
                          <div>
                            <label htmlFor="fq-city" className="block text-sm font-medium text-ink mb-1">
                              Kota
                            </label>
                            <input
                              id="fq-city"
                              type="text"
                              value={draft.city}
                              onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                            />
                          </div>
                          <div>
                            <label htmlFor="fq-tz" className="block text-sm font-medium text-ink mb-1">
                              Zona Waktu
                            </label>
                            <select
                              id="fq-tz"
                              value={draft.timezone}
                              onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
                              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                            >
                              <option value="UTC+7">UTC+7 (WIB)</option>
                              <option value="UTC+8">UTC+8 (WITA)</option>
                              <option value="UTC+9">UTC+9 (WIT)</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <span className="block text-sm font-medium text-ink mb-2">
                              Mode Kerja Pilihan
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {(['remote', 'onsite', 'hybrid'] as WorkMode[]).map((wm) => {
                                const active = draft.workModes.includes(wm);
                                return (
                                  <button
                                    key={wm}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => toggleWorkMode(wm)}
                                    className={`min-h-[42px] rounded-xl px-4 text-xs font-bold border transition-colors ${
                                      active
                                        ? 'border-brand bg-brand text-brand-fg'
                                        : 'border-line-strong bg-canvas text-ink hover:bg-subtle'
                                    }`}
                                  >
                                    {wm === 'onsite' ? 'On-site' : wm === 'remote' ? 'Remote' : 'Hybrid'}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}

                      {step.idx === 1 && (
                        <div className="space-y-4">
                          <div>
                            <label htmlFor="fq-cat" className="block text-sm font-medium text-ink mb-1">
                              Status Saat Ini
                            </label>
                            <select
                              id="fq-cat"
                              value={draft.category}
                              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                            >
                              <option value="Mahasiswa">Mahasiswa</option>
                              <option value="Mahasiswa Tingkat Akhir">Mahasiswa Tingkat Akhir</option>
                              <option value="Fresh Graduate">Fresh Graduate</option>
                              <option value="Alumni Bootcamp">Alumni Bootcamp</option>
                              <option value="Freelancer Pemula">Freelancer Pemula</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="fq-edu" className="block text-sm font-medium text-ink mb-1">
                              Pendidikan / Jurusan / Kampus
                            </label>
                            <input
                              id="fq-edu"
                              type="text"
                              value={draft.educationDetail}
                              onChange={(e) => setDraft({ ...draft, educationDetail: e.target.value })}
                              placeholder="Contoh: Teknik Informatika, Semester 6"
                              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                            />
                          </div>
                        </div>
                      )}

                      {step.idx === 2 && (
                        <div className="space-y-4">
                          <label
                            htmlFor="fq-no-exp"
                            className="flex items-center gap-3 rounded-xl border border-line bg-canvas p-3.5 text-sm font-semibold text-ink"
                          >
                            <input
                              id="fq-no-exp"
                              type="checkbox"
                              checked={draft.hasNoFormalExperience}
                              onChange={(e) =>
                                setDraft({ ...draft, hasNoFormalExperience: e.target.checked })
                              }
                              className="h-5 w-5 accent-[var(--brand-primary)]"
                            />
                            <span>Belum memiliki pengalaman kerja formal (siap proyek UMKM pemula)</span>
                          </label>

                          {!draft.hasNoFormalExperience && (
                            <div>
                              <label htmlFor="fq-exp-summary" className="block text-sm font-medium text-ink mb-1">
                                Ringkasan Pengalaman / Proyek Kampus
                              </label>
                              <textarea
                                id="fq-exp-summary"
                                rows={3}
                                value={draft.experienceSummary}
                                onChange={(e) =>
                                  setDraft({ ...draft, experienceSummary: e.target.value })
                                }
                                className="w-full rounded-xl border border-line-strong bg-canvas p-3 text-sm text-ink"
                              />
                            </div>
                          )}

                          <div>
                            <label htmlFor="fq-bootcamp" className="block text-sm font-medium text-ink mb-1">
                              Pelatihan / Sertifikasi (opsional)
                            </label>
                            <input
                              id="fq-bootcamp"
                              type="text"
                              value={draft.bootcampHistory}
                              onChange={(e) => setDraft({ ...draft, bootcampHistory: e.target.value })}
                              placeholder="Contoh: Kelas Desain Produk UMKM 2025"
                              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                            />
                          </div>

                          <div>
                            <label htmlFor="fq-portfolio" className="block text-sm font-medium text-ink mb-1">
                              Tautan Portofolio (opsional)
                            </label>
                            <input
                              id="fq-portfolio"
                              type="url"
                              value={draft.portfolioUrl}
                              onChange={(e) => setDraft({ ...draft, portfolioUrl: e.target.value })}
                              placeholder="https://..."
                              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-canvas px-3.5 text-sm text-ink"
                            />
                          </div>
                        </div>
                      )}

                      {step.idx === 3 && (
                        <div className="space-y-3">
                          <CareerFieldCombobox
                            id="fq-career-field"
                            value={draft.careerField}
                            onChange={(nextField) => setDraft((prev) => ({ ...prev, careerField: nextField }))}
                            label="Bidang Karier & Peran Utama (6 Kelompok + Input Bebas)"
                          />
                        </div>
                      )}

                      {step.idx === 4 && (
                        <div className="space-y-6">
                          {/* Sub-section A: Top Skills (Min 3, can add more) */}
                          <div className="space-y-3">
                            <p
                              className={`text-xs font-semibold ${
                                skillValidation.valid ? 'text-status-success-text' : 'text-muted'
                              }`}
                            >
                              Pilih minimal 3 skill utama (boleh tambah lebih hingga 10) yang relevan dengan peran Anda.
                            </p>
                            <SkillTagInput
                              selectedSkills={draft.topSkills}
                              onChange={(nextSkills) =>
                                setDraft((prev) => ({ ...prev, topSkills: nextSkills.slice(0, 10) }))
                              }
                              minSkills={3}
                              maxSkills={10}
                              presets={dynamicSkillPresets}
                              label="A. Top Skills (Minimal 3 skill)"
                              recommendationLabel={
                                detectedCareerGroup
                                  ? `Rekomendasi skill untuk bidang ${detectedCareerGroup} (klik untuk menambah):`
                                  : 'Rekomendasi skill populer UMKM (klik untuk menambah):'
                              }
                            />
                          </div>

                          {/* Sub-section B: Minat Kolaborasi / Jenis Proyek (1-3 chips) */}
                          <div className="border-t border-line pt-4 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-bold text-ink">
                                B. Minat Kolaborasi / Jenis Proyek
                              </span>
                              <span
                                data-testid="interest-count-badge"
                                className={`rounded-lg px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                                  draft.interests.length >= 1
                                    ? 'bg-status-success-bg text-status-success-text'
                                    : 'bg-subtle text-muted'
                                }`}
                              >
                                {draft.interests.length}/{MAX_INTEREST_SELECTIONS} dipilih (min. 1)
                              </span>
                            </div>
                            <p className="text-xs text-muted">
                              Pilih 1 hingga 3 jenis proyek UMKM yang paling ingin Anda kerjakan.
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {COLLABORATION_INTEREST_OPTIONS.map((item) => {
                                const active = draft.interests.includes(item);
                                return (
                                  <button
                                    key={item}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => toggleInterest(item)}
                                    className={`min-h-[40px] rounded-xl px-3.5 text-xs font-bold border transition-colors ${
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
                            {interestLimitHint && (
                              <p className="text-xs font-semibold text-status-error-text">
                                Maksimal {MAX_INTEREST_SELECTIONS} minat proyek dapat dipilih. Hapus salah satu untuk mengganti.
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-status-error-text/30 bg-status-error-bg px-4 py-3 text-sm font-medium text-status-error-text"
            >
              {submitError}
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              data-testid="submit-first-quest-btn"
              disabled={!allStepsComplete || saving}
              onClick={() => void handleSubmit()}
              className="w-full min-h-[48px] rounded-xl bg-gold px-6 py-3 text-sm font-extrabold text-gold-fg hover:bg-gold-hover transition-colors"
            >
              {saving ? 'Menyimpan First Quest...' : 'Selesaikan First Quest (+100 EXP)'}
            </button>
          </div>
        </div>

        {/* Desktop Right Sticky Preview */}
        <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink">Pratinjau Kartu Blind Anda</h2>
            <span className="text-xs text-muted">Diperbarui otomatis</span>
          </div>
          <BlindTalentCard card={livePreviewCard} previewMode />
        </div>
      </div>

      <Modal
        open={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        title="Pratinjau Kartu Blind"
        description="Begini tampilan profil Anda sebelum UMKM membuka identitas."
      >
        <BlindTalentCard card={livePreviewCard} previewMode />
      </Modal>
    </div>
  );
};
