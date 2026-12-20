import type {
  Application,
  ApplicationStatus,
  BlindTalentCardData,
  CurrencyCode,
  DistanceUnit,
  EscrowStatus,
  FirstQuestDraft,
  LocaleCode,
  Opportunity,
  OpportunityStatus,
  OpportunityType,
  PlanType,
  TalentPublicProfile,
  TalentRevealedIdentity,
  UserProfile,
  WorkspaceMode,
} from '../types/timu';

export const PLATFORM_ADMIN_FEE_RATE = 0.1;
export const STARTER_EMPLOYER_TOKENS = 3;
export const UNLOCK_TALENT_TOKEN_COST = 1;
export const POST_PROJECT_TOKEN_COST = 5;
export const POST_TEAM_OR_HIRE_TOKEN_COST = 10;
export const FIRST_QUEST_TOTAL_EXP = 100;
export const FIRST_QUEST_STEP_EXP = [17, 17, 17, 16, 33] as const;
export const PROFILE_COMPLETION_EXP_REWARD = 20;
export const POST_PAYOUT_EXP_REWARD = 75;
export const REVIEW_WINDOW_HOURS = 72; // 3 x 24 hours Shopee-style inspection window

export interface CareerFieldGroup {
  group: string;
  roles: readonly string[];
}

export const GROUPED_CAREER_FIELDS: readonly CareerFieldGroup[] = [
  {
    group: 'IT, Web & Digital',
    roles: [
      'UI/UX & Product Design',
      'Frontend / Backend / Full-Stack Developer',
      'Mobile App Developer',
      'Pembuatan Website UMKM / WordPress',
      'IT Support & Troubleshooting',
      'Data Entry & Analyst',
    ],
  },
  {
    group: 'Art, Desain & Kreatif',
    roles: [
      'Desain Grafis & Feed Medsos',
      'Ilustrator',
      'Video Editor (Reels/TikTok/YouTube)',
      'Fotografer Produk',
      'Motion Graphics',
      'Branding & Logo Design',
    ],
  },
  {
    group: 'Marketing & Media Sosial',
    roles: [
      'Social Media Manager',
      'Content Creator / KOL',
      'Copywriter & Penulis Artikel',
      'Digital Ads Specialist (Meta/TikTok Ads)',
      'Admin Marketplace (Shopee/Tokopedia)',
      'Live Host / Presenter',
    ],
  },
  {
    group: 'Hospitality, F&B & Event',
    roles: [
      'Barista',
      'Waitstaff / Crew F&B',
      'Event Crew / Usher',
      'MC / Moderator',
      'Resepsionis & Customer Service',
      'Kitchen Helper / Baker',
    ],
  },
  {
    group: 'Bisnis, Administrasi & Keuangan',
    roles: [
      'Admin Operasional',
      'Pembukuan & Akuntansi UMKM',
      'Virtual Assistant',
      'Sales & Business Development',
      'Kasir / Store Crew',
    ],
  },
  {
    group: 'Pendidikan & Jasa Umum',
    roles: [
      'Tutor / Pengajar Les',
      'Penerjemah (Translator)',
      'MC / Voice Over',
      'Kurir / Logistik Lokal',
    ],
  },
] as const;

export const CAREER_FIELD_OPTIONS = [
  'IT, Web & Digital',
  'Art, Desain & Kreatif',
  'Marketing & Media Sosial',
  'Hospitality, F&B & Event',
  'Bisnis, Administrasi & Keuangan',
  'Pendidikan & Jasa Umum',
] as const;

export const SKILL_RECOMMENDATIONS_BY_GROUP: Record<string, readonly string[]> = {
  'IT, Web & Digital': [
    'Figma / UI Design',
    'React / TypeScript',
    'WordPress & Landing Page',
    'Pembuatan Website UMKM',
    'Data Entry & Spreadsheet',
    'IT Support & Troubleshooting',
    'HTML / CSS / Tailwind',
    'Integrasi WhatsApp Web',
  ],
  'Art, Desain & Kreatif': [
    'Desain Feed IG/Canva',
    'Desain Kemasan & Menu',
    'Edit Video TikTok/Reels',
    'CapCut / Premiere Pro',
    'Foto Produk',
    'Adobe Illustrator / Photoshop',
    'Branding & Logo Design',
    'Ilustrasi Digital',
  ],
  'Marketing & Media Sosial': [
    'Canva',
    'CapCut',
    'Meta Ads',
    'TikTok Ads',
    'Admin Shopee / Tokopedia',
    'Copywriting',
    'Content Planning Medsos',
    'Live Streaming Host',
  ],
  'Hospitality, F&B & Event': [
    'Latte Art',
    'Kasir POS',
    'Customer Service',
    'Food Handling',
    'Barista/Waitstaff Event',
    'Event Crew & Usher',
    'MC & Moderator Event',
    'Manual Brew Kopi',
  ],
  'Bisnis, Administrasi & Keuangan': [
    'Pembukuan & Arus Kas',
    'Excel & Laporan Keuangan',
    'Admin Operasional',
    'Customer Service Chat',
    'Virtual Assistant',
    'Kasir POS & Stok',
    'Sales & Follow-up Klien',
    'Data Entry',
  ],
  'Pendidikan & Jasa Umum': [
    'Mengajar / Les Privat',
    'Penerjemah EN-ID',
    'Voice Over & MC',
    'Public Speaking',
    'Kurir & Logistik Lokal',
    'Dokumentasi Acara',
    'Penulisan Modul',
    'Customer Service',
  ],
};

export const UMKM_PRESET_SKILLS = [
  'Desain Feed IG/Canva',
  'Edit Video TikTok/Reels',
  'Admin Shopee / Tokopedia',
  'Foto Produk',
  'Copywriting',
  'Pembuatan Website UMKM',
  'Pembukuan & Arus Kas',
  'Barista/Waitstaff Event',
  'Desain Kemasan & Menu',
  'Meta Ads',
  'Latte Art',
  'Kasir POS',
  'Customer Service',
] as const;

export const COLLABORATION_INTEREST_OPTIONS = [
  'UMKM Kuliner & F&B',
  'Fesyen & Kecantikan',
  'Konten Harian Medsos',
  'Proyek Desain & Website',
  'Event & Booth Akhir Pekan',
  'Kerja Part-Time Rutin',
  'Proyek Jangka Pendek (1–7 Hari)',
] as const;

const LEGACY_GROUP_MAP: Record<string, string> = {
  'it & digital': 'IT, Web & Digital',
  'art, desain & kreatif': 'Art, Desain & Kreatif',
  'pemasaran & media sosial': 'Marketing & Media Sosial',
  'hospitality & f&b': 'Hospitality, F&B & Event',
  'operasional & event': 'Hospitality, F&B & Event',
  'administrasi & keuangan': 'Bisnis, Administrasi & Keuangan',
  'penulisan & konten': 'Marketing & Media Sosial',
};

export function getCareerGroupForField(field: string): string {
  const normalized = field.trim().toLowerCase();
  if (!normalized) return CAREER_FIELD_OPTIONS[1];

  if (LEGACY_GROUP_MAP[normalized]) return LEGACY_GROUP_MAP[normalized];

  for (const entry of GROUPED_CAREER_FIELDS) {
    if (entry.group.toLowerCase() === normalized) return entry.group;
    if (entry.roles.some((r) => r.toLowerCase() === normalized)) return entry.group;
  }

  // Keyword heuristics for custom user-typed roles
  if (/(barista|waitstaff|chef|baker|kitchen|event|usher|f&b|kafe|kopi|hotel|resepsionis)/i.test(normalized)) {
    return 'Hospitality, F&B & Event';
  }
  if (/(dev|web|mobile|ui\/ux|ux|frontend|backend|fullstack|it |software|data|wordpress|programmer)/i.test(normalized)) {
    return 'IT, Web & Digital';
  }
  if (/(desain|design|grafis|ilustra|video|foto|motion|logo|brand|kreatif|editor)/i.test(normalized)) {
    return 'Art, Desain & Kreatif';
  }
  if (/(market|sosial|medsos|konten|content|copywrit|ads|iklan|shopee|tokopedia|kol|live host|tiktok|ig)/i.test(normalized)) {
    return 'Marketing & Media Sosial';
  }
  if (/(admin|akuntansi|pembukuan|keuangan|kasir|sales|bisnis|virtual assistant|operasional|finance)/i.test(normalized)) {
    return 'Bisnis, Administrasi & Keuangan';
  }
  if (/(tutor|les|ajar|guru|terjemah|translat|voice|kurir|logistik|mc)/i.test(normalized)) {
    return 'Pendidikan & Jasa Umum';
  }

  return '';
}

export function getSkillRecommendationsForField(field: string): readonly string[] {
  const group = getCareerGroupForField(field);
  if (group && SKILL_RECOMMENDATIONS_BY_GROUP[group]) {
    return SKILL_RECOMMENDATIONS_BY_GROUP[group];
  }
  return UMKM_PRESET_SKILLS;
}

export function formatWorkModeAvailability(workModes: readonly string[], isId = true): string {
  const set = new Set(workModes.map((m) => m.toLowerCase()));
  const hasOnsite = set.has('onsite');
  const hasRemote = set.has('remote');
  const hasHybrid = set.has('hybrid');

  if (hasOnsite && hasRemote) {
    return isId ? 'Siap Onsite & Remote' : 'Ready Onsite & Remote';
  }
  if (hasOnsite && hasHybrid) {
    return isId ? 'Tersedia: Onsite & Hybrid' : 'Available: Onsite & Hybrid';
  }
  if (hasRemote && hasHybrid) {
    return isId ? 'Tersedia: Remote & Hybrid' : 'Available: Remote & Hybrid';
  }
  if (hasOnsite) {
    return isId ? 'Tersedia: Onsite' : 'Available: Onsite';
  }
  if (hasRemote) {
    return isId ? 'Tersedia: Remote' : 'Available: Remote';
  }
  if (hasHybrid) {
    return isId ? 'Tersedia: Fleksibel' : 'Available: Flexible';
  }
  return isId ? 'Tersedia: Fleksibel' : 'Available: Flexible';
}

export const EMPLOYER_REPORT_REASONS = [
  'Melewati deadline yang disepakati',
  'Talenta tidak dapat dihubungi (ghosting)',
  'Hasil tidak sesuai brief / kesepakatan',
  'Indikasi penipuan atau pelanggaran aturan',
] as const;

export const TALENT_REPORT_REASONS = [
  'UMKM tidak merespons setelah hasil dikirim',
  'Permintaan di luar kesepakatan awal (scope creep)',
  'UMKM menolak menyelesaikan proyek tanpa alasan jelas',
  'Indikasi pelanggaran aturan atau transaksi di luar Escrow',
] as const;

export interface CurrencyConfig {
  code: CurrencyCode;
  minorUnits: number;
  localeDefault: string;
  symbol: string;
}

export const CURRENCY_CONFIG: Record<CurrencyCode, CurrencyConfig> = {
  USD: { code: 'USD', minorUnits: 2, localeDefault: 'en-US', symbol: '$' },
  IDR: { code: 'IDR', minorUnits: 0, localeDefault: 'id-ID', symbol: 'Rp' },
  EUR: { code: 'EUR', minorUnits: 2, localeDefault: 'de-DE', symbol: '€' },
  GBP: { code: 'GBP', minorUnits: 2, localeDefault: 'en-GB', symbol: '£' },
  SGD: { code: 'SGD', minorUnits: 2, localeDefault: 'en-SG', symbol: 'S$' },
};

export interface TokenPack {
  id: 'pack_1' | 'pack_5' | 'pack_15';
  tokens: number;
  priceIdrMinor: number;
  priceUsdMinor: number;
  savingsLabel?: string;
}

export const TOKEN_PACKS: TokenPack[] = [
  { id: 'pack_1', tokens: 1, priceIdrMinor: 10000, priceUsdMinor: 100 },
  { id: 'pack_5', tokens: 5, priceIdrMinor: 50000, priceUsdMinor: 500 },
  { id: 'pack_15', tokens: 15, priceIdrMinor: 150000, priceUsdMinor: 1500 },
];

export const SUBSCRIPTION_PRICING: Record<
  PlanType,
  { priceIdrMinor: number; priceUsdMinor: number; periodDays: number }
> = {
  talent_premium: { priceIdrMinor: 100000, priceUsdMinor: 699, periodDays: 30 },
  employer_premium: { priceIdrMinor: 100000, priceUsdMinor: 699, periodDays: 30 },
  verification_badge: { priceIdrMinor: 50000, priceUsdMinor: 349, periodDays: 30 },
};

const USD_MINOR_MULTIPLIER: Record<CurrencyCode, number> = {
  USD: 1,
  IDR: 100,
  EUR: 0.92,
  GBP: 0.79,
  SGD: 1.34,
};

export function getTokenPackPriceMinor(pack: TokenPack, currency: CurrencyCode): number {
  if (currency === 'IDR') return pack.priceIdrMinor;
  if (currency === 'USD') return pack.priceUsdMinor;
  return Math.round(pack.priceUsdMinor * USD_MINOR_MULTIPLIER[currency]);
}

export function getSubscriptionPriceMinor(plan: PlanType, currency: CurrencyCode): number {
  const cfg = SUBSCRIPTION_PRICING[plan];
  if (currency === 'IDR') return cfg.priceIdrMinor;
  if (currency === 'USD') return cfg.priceUsdMinor;
  return Math.round(cfg.priceUsdMinor * USD_MINOR_MULTIPLIER[currency]);
}

export interface EscrowBreakdown {
  grossAmountMinor: number;
  platformFeeMinor: number;
  netTalentMinor: number;
  feePercentage: number;
}

/**
 * Calculates exact integer minor-unit escrow breakdown:
 * 100% gross funded by Employer -> 10% Platform Admin Fee + 90% Net Talent Payout.
 */
export function calculateEscrowBreakdown(grossAmountMinor: number): EscrowBreakdown {
  if (!Number.isFinite(grossAmountMinor) || grossAmountMinor < 0) {
    throw new Error('Gross amount must be a non-negative integer minor unit.');
  }
  const safeGross = Math.round(grossAmountMinor);
  const platformFeeMinor = Math.round(safeGross * PLATFORM_ADMIN_FEE_RATE);
  const netTalentMinor = safeGross - platformFeeMinor;
  return {
    grossAmountMinor: safeGross,
    platformFeeMinor,
    netTalentMinor,
    feePercentage: 10,
  };
}

/**
 * Formats integer minor units using Intl.NumberFormat.
 */
export function formatMoney(
  amountMinor: number,
  currency: CurrencyCode,
  locale: LocaleCode = 'en'
): string {
  const cfg = CURRENCY_CONFIG[currency] ?? CURRENCY_CONFIG.USD;
  const majorAmount = cfg.minorUnits === 0 ? amountMinor : amountMinor / Math.pow(10, cfg.minorUnits);
  const formatLocale = locale === 'id' ? 'id-ID' : currency === 'IDR' ? 'id-ID' : cfg.localeDefault;
  return new Intl.NumberFormat(formatLocale, {
    style: 'currency',
    currency: cfg.code,
    minimumFractionDigits: cfg.minorUnits,
    maximumFractionDigits: cfg.minorUnits,
  }).format(majorAmount);
}

/**
 * Parses a user-entered major currency string (e.g. "250000" for IDR or "45.50" for USD) into integer minor units.
 */
export function parseMajorToMinor(raw: string, currency: CurrencyCode): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  const minorUnits = CURRENCY_CONFIG[currency]?.minorUnits ?? 2;
  return Math.round(parsed * Math.pow(10, minorUnits));
}

export interface TierInfo {
  level: number;
  labelEn: string;
  labelId: string;
  minExp: number;
  nextTierExp: number | null;
}

export const TIER_THRESHOLDS: TierInfo[] = [
  { level: 0, labelEn: 'Starter Lv 0', labelId: 'Pemula Lv 0', minExp: 0, nextTierExp: 100 },
  { level: 1, labelEn: 'Rookie Lv 1', labelId: 'Rookie Lv 1', minExp: 100, nextTierExp: 250 },
  { level: 2, labelEn: 'Rising Lv 2', labelId: 'Rising Lv 2', minExp: 250, nextTierExp: 500 },
  { level: 3, labelEn: 'Proven Lv 3', labelId: 'Proven Lv 3', minExp: 500, nextTierExp: 900 },
  { level: 4, labelEn: 'Master Lv 4', labelId: 'Master Lv 4', minExp: 900, nextTierExp: null },
];

export function getTierFromExp(expPoints: number): TierInfo {
  const safeExp = Math.max(0, Math.floor(expPoints));
  let current = TIER_THRESHOLDS[0];
  for (const tier of TIER_THRESHOLDS) {
    if (safeExp >= tier.minExp) {
      current = tier;
    }
  }
  return current;
}

export function evaluateFirstQuestSteps(draft: FirstQuestDraft): boolean[] {
  const step1 =
    draft.fullName.trim().length >= 2 &&
    draft.phonePrivate.trim().length >= 6 &&
    draft.city.trim().length >= 2 &&
    draft.timezone.trim().length >= 3 &&
    draft.workModes.length > 0;

  const step2 = draft.category.trim().length >= 2 && draft.educationDetail.trim().length >= 3;

  const step3 = draft.hasNoFormalExperience || draft.experienceSummary.trim().length >= 10;

  const step4 = draft.careerField.trim().length >= 2;

  const step5 = validateTopSkills(draft.topSkills).valid && draft.interests.length >= 1;

  return [step1, step2, step3, step4, step5];
}

export function calculateFirstQuestExp(stepCompletion: boolean[]): number {
  let total = 0;
  for (let i = 0; i < FIRST_QUEST_STEP_EXP.length; i++) {
    if (stepCompletion[i]) {
      total += FIRST_QUEST_STEP_EXP[i];
    }
  }
  return total;
}

export function validateTopSkills(skills: string[]): { valid: boolean; count: number; error?: string } {
  const unique = Array.from(new Set(skills.map((s) => s.trim()).filter(Boolean)));
  if (unique.length < 3) {
    return {
      valid: false,
      count: unique.length,
      error: `Pilih minimal 3 keahlian utama (${unique.length}/3 terpilih).`,
    };
  }
  if (unique.length > 10) {
    return {
      valid: false,
      count: unique.length,
      error: `Maksimal 10 keahlian utama (${unique.length}/10 terpilih).`,
    };
  }
  return { valid: true, count: unique.length };
}

/**
 * Computes review deadline ISO string (+72 hours / 3x24h Shopee-style inspection window).
 */
export function computeReviewDeadlineIso(submittedAtIso: string, hours = REVIEW_WINDOW_HOURS): string {
  const baseMs = new Date(submittedAtIso).getTime();
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeBase + hours * 3600000).toISOString();
}

/**
 * State Machine Guards (Pre-Funded Escrow, Pre-Publish Lock, Shortlist Cancel, Dispute Freeze)
 */
export function canTalentSubmitDeliverable(status: EscrowStatus): boolean {
  return status === 'funded' || status === 'revision_requested';
}

export function canEmployerApproveRelease(status: EscrowStatus): boolean {
  return status === 'deliverable_submitted';
}

export function canEmployerRequestRevision(status: EscrowStatus): boolean {
  return status === 'deliverable_submitted';
}

export function canFileDispute(status: EscrowStatus): boolean {
  return status === 'funded' || status === 'deliverable_submitted' || status === 'revision_requested';
}

/**
 * Statuses where escrow money is actually locked and backs an ongoing project.
 * Offers, unpaid contracts, and cancellations must not count as active escrow.
 */
export function isActiveEscrowStatus(status: EscrowStatus): boolean {
  return (
    status === 'funded' ||
    status === 'deliverable_submitted' ||
    status === 'revision_requested' ||
    status === 'disputed'
  );
}

export function canCancelOpportunityWithRefund(opp: Pick<Opportunity, 'status' | 'quotaFilled'>): boolean {
  if (opp.status === 'pending_payment') return true;
  return opp.status === 'open' && (opp.quotaFilled ?? 0) === 0;
}

export function canCancelShortlist(appStatus: ApplicationStatus, hasActiveContract: boolean): boolean {
  return appStatus === 'shortlisted' && !hasActiveContract;
}

export function isOpportunityVisibleToTalent(status: OpportunityStatus): boolean {
  return status === 'open';
}

export function formatQuotaLabel(
  quotaTotal: number,
  quotaFilled: number,
  isId = true,
  easyMode = false
): string {
  const safeTotal = Math.max(1, Math.floor(quotaTotal || 1));
  const safeFilled = Math.max(0, Math.min(safeTotal, Math.floor(quotaFilled || 0)));
  if (safeTotal === 1) {
    if (isId) {
      return easyMode ? 'Butuh 1 Orang (Sendiri)' : 'Butuh 1 Orang (Individu)';
    }
    return 'Needs 1 Person (Individual)';
  }
  if (isId) {
    return `Butuh ${safeTotal} Orang (Tim) · Terisi ${safeFilled}/${safeTotal}`;
  }
  return `Needs ${safeTotal} People (Team) · Filled ${safeFilled}/${safeTotal}`;
}

export function computeProfileCompleteness(talent: TalentPublicProfile, fullName: string): boolean {
  return (
    fullName.trim().length >= 2 &&
    talent.educationDetail.trim().length >= 3 &&
    talent.experienceSummary.trim().length >= 10 &&
    talent.topSkills.length >= 3 &&
    talent.interests.length >= 1 &&
    talent.careerField.trim().length >= 2
  );
}

/**
 * Weighted Score Talent Ranking with Fair Rookie Rotation:
 * - Skill & career field match: up to 45 pts
 * - Level & EXP strength: up to 30 pts
 * - Active & Verified trust signals: up to 25 pts
 * Inserts an eligible Rookie (Lv <= 1 or completedGigs <= 1) into early slot #2 (index 1)
 * and every 4th slot thereafter so emerging talents are never buried.
 */
export function calculateTalentWeightedScore(
  card: BlindTalentCardData,
  options?: { preferredField?: string; targetSkills?: string[] }
): number {
  const t = card.talent;
  // Base readiness score so match percentage reads naturally (e.g. 72% - 98%)
  let score = 20;

  // 1. Skill & career field / group fit (max 40)
  const prefField = options?.preferredField?.trim();
  if (prefField && prefField.toLowerCase() !== 'all') {
    const exactMatch = t.careerField.toLowerCase() === prefField.toLowerCase();
    const talentGroup = getCareerGroupForField(t.careerField);
    const prefGroup = getCareerGroupForField(prefField);
    if (exactMatch) {
      score += 24;
    } else if (talentGroup && prefGroup && talentGroup === prefGroup) {
      score += 20;
    }
  } else {
    score += 18;
  }

  const targets = (options?.targetSkills || []).map((s) => s.toLowerCase());
  if (targets.length > 0) {
    const matched = t.topSkills.filter((sk) =>
      targets.some((tg) => sk.toLowerCase().includes(tg) || tg.includes(sk.toLowerCase()))
    ).length;
    score += Math.min(16, matched * 6);
  } else {
    score += Math.min(16, t.topSkills.length * 5);
  }

  // 2. Level & EXP strength (max 22)
  score += Math.min(12, t.tierLevel * 4);
  score += Math.min(10, Math.floor(t.expPoints / 45));

  // 3. Active & Verified trust signals (max 16)
  if (t.isVerified) score += 8;
  if (t.firstQuestCompleted) score += 5;
  if (t.isPremium) score += 3;

  return Math.min(99, Math.max(50, Math.round(score)));
}

export function rankTalentsWithRookieRotation(
  cards: BlindTalentCardData[],
  options?: { preferredField?: string; targetSkills?: string[] }
): BlindTalentCardData[] {
  if (cards.length <= 1) {
    return cards.map((c) => ({
      ...c,
      matchScore: calculateTalentWeightedScore(c, options),
      isRookieSpotlight: c.talent.tierLevel <= 1 || c.talent.completedGigsCount <= 1,
    }));
  }

  const scored = cards.map((c) => ({
    card: {
      ...c,
      matchScore: calculateTalentWeightedScore(c, options),
      isRookieSpotlight: false,
    },
    isRookie: c.talent.tierLevel <= 1 || c.talent.completedGigsCount <= 1,
  }));

  const established = scored
    .filter((x) => !x.isRookie)
    .sort((a, b) => (b.card.matchScore ?? 0) - (a.card.matchScore ?? 0));

  const rookies = scored
    .filter((x) => x.isRookie)
    .sort((a, b) => (b.card.matchScore ?? 0) - (a.card.matchScore ?? 0));

  if (established.length === 0 || rookies.length === 0) {
    return scored
      .sort((a, b) => (b.card.matchScore ?? 0) - (a.card.matchScore ?? 0))
      .map((x) => ({ ...x.card, isRookieSpotlight: x.isRookie }));
  }

  const result: BlindTalentCardData[] = [];
  let eIdx = 0;
  let rIdx = 0;

  while (eIdx < established.length || rIdx < rookies.length) {
    // Position 1 (index 1), 4 (index 4), 8 (index 8)... weave in a Rookie spotlight
    const isRookieSlot = (result.length === 1 || (result.length > 1 && result.length % 4 === 0)) && rIdx < rookies.length;
    if (isRookieSlot) {
      result.push({ ...rookies[rIdx].card, isRookieSpotlight: true });
      rIdx += 1;
    } else if (eIdx < established.length) {
      result.push(established[eIdx].card);
      eIdx += 1;
    } else if (rIdx < rookies.length) {
      result.push({ ...rookies[rIdx].card, isRookieSpotlight: true });
      rIdx += 1;
    }
  }

  return result;
}

/**
 * Server-enforced Blind Discovery sanitizer.
 * Guarantees fullName, avatarUrl, and phonePrivate are NEVER present on locked cards.
 */
export function buildBlindTalentCard(params: {
  talent: TalentPublicProfile;
  identity: TalentRevealedIdentity & { phonePrivate?: string };
  isUnlocked: boolean;
  distanceKm?: number;
  timezoneOverlapHours?: number;
  conversationId?: string;
}): BlindTalentCardData {
  if (!params.isUnlocked) {
    return {
      talent: { ...params.talent },
      isUnlocked: false,
      distanceKm: params.distanceKm,
      timezoneOverlapHours: params.timezoneOverlapHours,
    };
  }

  return {
    talent: { ...params.talent },
    isUnlocked: true,
    revealedIdentity: {
      userId: params.identity.userId,
      fullName: params.identity.fullName,
      avatarUrl: params.identity.avatarUrl,
      headline: params.identity.headline,
    },
    distanceKm: params.distanceKm,
    timezoneOverlapHours: params.timezoneOverlapHours,
    conversationId: params.conversationId,
  };
}

/**
 * Posted-Job Open Applicant Profile:
 * Because UMKM already paid 5 Tokens to post a project, every applicant's profile
 * (name, headline, education, city, portfolio, completed gigs) is immediately visible
 * without blind masking or extra token fees. Private phone stays strictly stripped.
 */
export function enrichApplicationForEmployer(
  app: Application,
  candidate?: {
    publicProfile: TalentPublicProfile;
    identity: TalentRevealedIdentity & { phonePrivate?: string };
  }
): Application {
  if (!candidate) return { ...app };
  return {
    ...app,
    talentName: app.talentName || candidate.identity.fullName,
    talentHeadline: app.talentHeadline || candidate.identity.headline,
    talentEducation: app.talentEducation || candidate.publicProfile.educationDetail,
    talentCity: app.talentCity || candidate.publicProfile.city,
    talentCareerField: app.talentCareerField || candidate.publicProfile.careerField,
    talentCompletedGigsCount:
      typeof app.talentCompletedGigsCount === 'number'
        ? app.talentCompletedGigsCount
        : candidate.publicProfile.completedGigsCount,
    talentAvatarUrl: app.talentAvatarUrl || candidate.identity.avatarUrl,
    portfolioLink: app.portfolioLink || candidate.publicProfile.portfolioUrl,
  };
}

export function calculateDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatDistance(distanceKm: number, unit: DistanceUnit): string {
  if (unit === 'mi') {
    const miles = Math.round(distanceKm * 0.621371 * 10) / 10;
    return `${miles} mi`;
  }
  return `${distanceKm} km`;
}

export function parseUtcOffsetHours(tz: string): number {
  const match = tz.match(/UTC([+-]?\d+(?:\.\d+)?)/i);
  if (!match) return 0;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Estimates overlapping standard 9:00-17:00 (8h) working hours between two UTC offsets.
 */
export function calculateTimezoneOverlapHours(tzA: string, tzB: string): number {
  const diff = Math.abs(parseUtcOffsetHours(tzA) - parseUtcOffsetHours(tzB));
  return Math.max(0, Math.min(8, Math.round((8 - diff) * 10) / 10));
}

export function generateVerificationCode(year: number, uniqueSeed: string): string {
  const cleaned = uniqueSeed.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const suffix = (cleaned + 'X9K2M7').slice(0, 6);
  return `TIMU-${year}-${suffix}`;
}

export function isSafeExternalUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getOpportunityPostTokenCost(params: {
  opportunityType: OpportunityType;
  quotaTotal?: number;
}): number {
  const quota = Math.max(1, Math.floor(params.quotaTotal || 1));
  if (params.opportunityType === 'part_time' || params.opportunityType === 'full_time' || quota > 1) {
    return POST_TEAM_OR_HIRE_TOKEN_COST;
  }
  return POST_PROJECT_TOKEN_COST;
}

export function getOpportunityPostTierLabel(
  params: { opportunityType: OpportunityType; quotaTotal?: number },
  isId = true
): string {
  const quota = Math.max(1, Math.floor(params.quotaTotal || 1));
  if (params.opportunityType === 'full_time') {
    return isId ? 'Lowongan Full-Time' : 'Full-Time Role';
  }
  if (params.opportunityType === 'part_time') {
    return isId ? 'Lowongan Part-Time' : 'Part-Time Role';
  }
  if (quota > 1) {
    return isId ? `Proyek Tim (${quota} Orang)` : `Team Project (${quota} Talents)`;
  }
  return isId ? 'Proyek Satuan (1 Orang)' : 'Solo Project (1 Talent)';
}

export function deductTokenAtomically(
  currentBalance: number,
  cost = 1
): { ok: true; nextBalance: number } | { ok: false; error: string } {
  if (currentBalance < cost) {
    return { ok: false, error: 'Insufficient Tokens. Purchase a Token Pack to continue.' };
  }
  return { ok: true, nextBalance: currentBalance - cost };
}

export type RoleFlags = Pick<UserProfile, 'hasTalentProfile' | 'hasEmployerProfile'>;

export function resolveInitialRoleFlags(initialRole: WorkspaceMode): RoleFlags & {
  activeMode: WorkspaceMode;
} {
  return {
    activeMode: initialRole,
    hasTalentProfile: initialRole === 'talent',
    hasEmployerProfile: initialRole === 'employer',
  };
}

export function canAccessWorkspaceMode(
  profile: RoleFlags | null | undefined,
  mode: WorkspaceMode
): boolean {
  if (!profile) return false;
  return mode === 'talent' ? Boolean(profile.hasTalentProfile) : Boolean(profile.hasEmployerProfile);
}

export function isDualModeAccount(profile: RoleFlags | null | undefined): boolean {
  return Boolean(profile?.hasTalentProfile && profile?.hasEmployerProfile);
}

export function getMissingWorkspaceMode(profile: RoleFlags | null | undefined): WorkspaceMode | null {
  if (!profile) return null;
  if (profile.hasTalentProfile && profile.hasEmployerProfile) return null;
  if (profile.hasTalentProfile && !profile.hasEmployerProfile) return 'employer';
  if (!profile.hasTalentProfile && profile.hasEmployerProfile) return 'talent';
  return 'talent';
}

export type DemoPresetId = 'talent_only' | 'employer_only' | 'dual_mode';

export interface DemoPresetAccount {
  id: DemoPresetId;
  email: string;
  passwordHint: string;
  fullName: string;
  businessName?: string;
  hasTalentProfile: boolean;
  hasEmployerProfile: boolean;
  defaultMode: WorkspaceMode;
  labelId: string;
  labelEn: string;
  badgeId: string;
  badgeEn: string;
  descId: string;
  descEn: string;
}

export const DEMO_PRESET_ACCOUNTS: readonly DemoPresetAccount[] = [
  {
    id: 'talent_only',
    email: 'talenta@timu.demo',
    passwordHint: 'timu123',
    fullName: 'Aldi Pratama',
    hasTalentProfile: true,
    hasEmployerProfile: false,
    defaultMode: 'talent',
    labelId: 'Akun Talenta Saja',
    labelEn: 'Talent-Only Account',
    badgeId: 'Talenta Only',
    badgeEn: 'Talent Only',
    descId: 'Hanya mode Pencari Kerja (bisa coba + Tambah Mode UMKM)',
    descEn: 'Talent mode only (try + Add SME Mode anytime)',
  },
  {
    id: 'employer_only',
    email: 'umkm@timu.demo',
    passwordHint: 'timu123',
    fullName: 'Sari Wulandari',
    businessName: 'Kopi Senja',
    hasTalentProfile: false,
    hasEmployerProfile: true,
    defaultMode: 'employer',
    labelId: 'Akun UMKM Saja',
    labelEn: 'SME-Only Account',
    badgeId: 'UMKM Only',
    badgeEn: 'SME Only',
    descId: 'Hanya mode UMKM (bisa coba + Tambah Mode Talenta)',
    descEn: 'SME mode only (try + Add Talent Mode anytime)',
  },
  {
    id: 'dual_mode',
    email: 'dual@timu.demo',
    passwordHint: 'timu123',
    fullName: 'Raka Pratama',
    businessName: 'Kopi Senja',
    hasTalentProfile: true,
    hasEmployerProfile: true,
    defaultMode: 'talent',
    labelId: 'Akun Dual Mode (Keduanya)',
    labelEn: 'Dual-Mode Account (Both)',
    badgeId: 'Talenta + UMKM',
    badgeEn: 'Talent + SME',
    descId: 'Sudah aktif Talenta & UMKM sekaligus (langsung bisa switch)',
    descEn: 'Both Talent & SME modes active (instant mode switcher)',
  },
] as const;

export function findDemoPresetAccount(emailOrId: string): DemoPresetAccount | undefined {
  const normalized = emailOrId.trim().toLowerCase();
  return DEMO_PRESET_ACCOUNTS.find(
    (acc) => acc.email.toLowerCase() === normalized || acc.id === normalized
  );
}


