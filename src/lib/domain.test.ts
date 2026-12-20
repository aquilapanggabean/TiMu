import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBlindTalentCard,
  calculateDistanceKm,
  calculateEscrowBreakdown,
  calculateFirstQuestExp,
  calculateTimezoneOverlapHours,
  canAccessWorkspaceMode,
  canCancelOpportunityWithRefund,
  canCancelShortlist,
  canEmployerApproveRelease,
  canEmployerRequestRevision,
  canFileDispute,
  canTalentSubmitDeliverable,
  CAREER_FIELD_OPTIONS,
  COLLABORATION_INTEREST_OPTIONS,
  computeReviewDeadlineIso,
  deductTokenAtomically,
  DEMO_PRESET_ACCOUNTS,
  enrichApplicationForEmployer,
  evaluateFirstQuestSteps,
  findDemoPresetAccount,
  FIRST_QUEST_STEP_EXP,
  formatDistance,
  formatMoney,
  formatQuotaLabel,
  formatWorkModeAvailability,
  generateVerificationCode,
  getCareerGroupForField,
  getMissingWorkspaceMode,
  getOpportunityPostTokenCost,
  getSkillRecommendationsForField,
  getSubscriptionPriceMinor,
  getTierFromExp,
  getTokenPackPriceMinor,
  GROUPED_CAREER_FIELDS,
  isDualModeAccount,
  isOpportunityVisibleToTalent,
  isSafeExternalUrl,
  parseMajorToMinor,
  POST_PROJECT_TOKEN_COST,
  POST_TEAM_OR_HIRE_TOKEN_COST,
  STARTER_EMPLOYER_TOKENS,
  rankTalentsWithRookieRotation,
  resolveInitialRoleFlags,
  TOKEN_PACKS,
  UMKM_PRESET_SKILLS,
  UNLOCK_TALENT_TOKEN_COST,
  validateTopSkills,
} from './domain';
import type { Application, BlindTalentCardData, FirstQuestDraft, TalentPublicProfile } from '../types/timu';

test('calculateEscrowBreakdown applies exact 10% platform admin fee and 90% talent payout', () => {
  const idr = calculateEscrowBreakdown(250000);
  assert.equal(idr.grossAmountMinor, 250000);
  assert.equal(idr.platformFeeMinor, 25000);
  assert.equal(idr.netTalentMinor, 225000);
  assert.equal(idr.platformFeeMinor + idr.netTalentMinor, idr.grossAmountMinor);

  const usd = calculateEscrowBreakdown(15000);
  assert.equal(usd.platformFeeMinor, 1500);
  assert.equal(usd.netTalentMinor, 13500);

  const odd = calculateEscrowBreakdown(999);
  assert.equal(odd.platformFeeMinor + odd.netTalentMinor, 999);
});

test('formatMoney and parseMajorToMinor preserve ISO 4217 integer minor units', () => {
  assert.match(formatMoney(2500, 'USD', 'en'), /\$25\.00/);
  assert.match(formatMoney(250000, 'IDR', 'id'), /250\.000/);
  assert.equal(parseMajorToMinor('25.50', 'USD'), 2550);
  assert.equal(parseMajorToMinor('250000', 'IDR'), 250000);
});

test('Token packs and subscriptions match exact IDR and USD PRD rates', () => {
  const pack1 = TOKEN_PACKS[0];
  const pack5 = TOKEN_PACKS[1];
  const pack15 = TOKEN_PACKS[2];
  assert.equal(getTokenPackPriceMinor(pack1, 'IDR'), 10000);
  assert.equal(getTokenPackPriceMinor(pack1, 'USD'), 100);
  assert.equal(getTokenPackPriceMinor(pack5, 'IDR'), 50000);
  assert.equal(getTokenPackPriceMinor(pack5, 'USD'), 500);
  assert.equal(getTokenPackPriceMinor(pack15, 'IDR'), 150000);
  assert.equal(getTokenPackPriceMinor(pack15, 'USD'), 1500);

  assert.equal(getSubscriptionPriceMinor('employer_premium', 'IDR'), 100000);
  assert.equal(getSubscriptionPriceMinor('employer_premium', 'USD'), 699);
  assert.equal(getSubscriptionPriceMinor('verification_badge', 'IDR'), 50000);
  assert.equal(getSubscriptionPriceMinor('verification_badge', 'USD'), 349);
});

test('First Quest awards 100 EXP across 5 steps (17+17+17+16+33) and supports min 3 skills + grouped recommendations', () => {
  assert.deepEqual(Array.from(FIRST_QUEST_STEP_EXP), [17, 17, 17, 16, 33]);
  assert.equal(FIRST_QUEST_STEP_EXP.reduce((a, b) => a + b, 0), 100);
  assert.equal(GROUPED_CAREER_FIELDS.length, 6);
  assert.equal(COLLABORATION_INTEREST_OPTIONS.length, 7);

  const fullDraft: FirstQuestDraft = {
    fullName: 'Nadia Putri',
    phonePrivate: '+628123456789',
    city: 'Bandung',
    countryCode: 'ID',
    timezone: 'UTC+7',
    workModes: ['remote', 'onsite'],
    category: 'Mahasiswa',
    educationDetail: 'Teknik Informatika, Semester 5',
    hasNoFormalExperience: true,
    experienceSummary: '',
    bootcampHistory: 'UI/UX Design Cohort 2025',
    interests: ['UMKM Kuliner & F&B', 'Konten Harian Medsos'],
    careerField: 'Barista',
    topSkills: ['Latte Art', 'Kasir POS', 'Customer Service', 'Food Handling'],
    portfolioUrl: 'https://portfolio.example.com/nadia',
  };

  const steps = evaluateFirstQuestSteps(fullDraft);
  assert.deepEqual(steps, [true, true, true, true, true]);
  const exp = calculateFirstQuestExp(steps);
  assert.equal(exp, 100);
  assert.equal(getTierFromExp(exp).level, 1);
  assert.equal(getTierFromExp(exp).labelEn, 'Rookie Lv 1');

  // Step 5 requires BOTH >= 3 skills AND >= 1 interest
  assert.equal(evaluateFirstQuestSteps({ ...fullDraft, interests: [] })[4], false);
  assert.equal(evaluateFirstQuestSteps({ ...fullDraft, topSkills: ['Latte Art', 'Kasir POS'] })[4], false);

  // Min 3 skills, allows 4+ up to 10
  assert.equal(validateTopSkills(['Figma', 'Copywriting']).valid, false);
  assert.equal(validateTopSkills(['Figma', 'Copywriting', 'Custom Skill']).valid, true);
  assert.equal(validateTopSkills(['Figma', 'Copywriting', 'React', 'SQL']).valid, true);

  // Dynamic recommendations by career field / group
  assert.equal(getCareerGroupForField('Barista'), 'Hospitality, F&B & Event');
  assert.ok(getSkillRecommendationsForField('Barista').includes('Latte Art'));
  assert.ok(getSkillRecommendationsForField('Social Media Manager').includes('Meta Ads'));
});

test('Pre-Funded Escrow & Pre-Publish state machine guards prevent invalid transitions', () => {
  // Pre-publish lock: pending_payment is NOT visible to talent
  assert.equal(isOpportunityVisibleToTalent('pending_payment'), false);
  assert.equal(isOpportunityVisibleToTalent('open'), true);
  assert.equal(isOpportunityVisibleToTalent('active'), false);
  assert.equal(isOpportunityVisibleToTalent('disputed'), false);

  // Cancel & Refund allowed ONLY on pending_payment or open with 0 hired
  assert.equal(canCancelOpportunityWithRefund({ status: 'pending_payment', quotaFilled: 0 }), true);
  assert.equal(canCancelOpportunityWithRefund({ status: 'open', quotaFilled: 0 }), true);
  assert.equal(canCancelOpportunityWithRefund({ status: 'open', quotaFilled: 1 }), false);
  assert.equal(canCancelOpportunityWithRefund({ status: 'active', quotaFilled: 1 }), false);

  // Shortlist cancel allowed only when shortlisted and no active contract
  assert.equal(canCancelShortlist('shortlisted', false), true);
  assert.equal(canCancelShortlist('shortlisted', true), false);
  assert.equal(canCancelShortlist('hired', false), false);

  // Talent cannot submit deliverable until funds are locked in Escrow (funded or revision_requested)
  assert.equal(canTalentSubmitDeliverable('pending_funding'), false);
  assert.equal(canTalentSubmitDeliverable('funded'), true);
  assert.equal(canTalentSubmitDeliverable('revision_requested'), true);
  assert.equal(canTalentSubmitDeliverable('deliverable_submitted'), false);
  assert.equal(canTalentSubmitDeliverable('disputed'), false);
  assert.equal(canTalentSubmitDeliverable('released'), false);

  // Employer approval & revision require deliverable_submitted
  assert.equal(canEmployerApproveRelease('funded'), false);
  assert.equal(canEmployerApproveRelease('deliverable_submitted'), true);
  assert.equal(canEmployerApproveRelease('disputed'), false);
  assert.equal(canEmployerRequestRevision('deliverable_submitted'), true);
  assert.equal(canEmployerRequestRevision('funded'), false);

  // Two-way dispute available during active/submitted/revision
  assert.equal(canFileDispute('funded'), true);
  assert.equal(canFileDispute('deliverable_submitted'), true);
  assert.equal(canFileDispute('revision_requested'), true);
  assert.equal(canFileDispute('released'), false);
  assert.equal(canFileDispute('disputed'), false);
});

test('Review deadline adds 72 hours (3x24h) and quota labels format individual vs team', () => {
  const start = '2026-12-01T10:00:00.000Z';
  const deadline = computeReviewDeadlineIso(start);
  assert.equal(deadline, '2026-12-04T10:00:00.000Z');

  assert.equal(formatQuotaLabel(1, 0, true, false), 'Butuh 1 Orang (Individu)');
  assert.equal(formatQuotaLabel(1, 0, true, true), 'Butuh 1 Orang (Sendiri)');
  assert.equal(formatQuotaLabel(3, 1, true, false), 'Butuh 3 Orang (Tim) · Terisi 1/3');
});

test('Weighted talent ranking prioritizes score while rotating a Rookie into early position #2', () => {
  const makeCard = (
    userId: string,
    tierLevel: number,
    expPoints: number,
    completedGigsCount: number,
    careerField: string
  ): BlindTalentCardData => ({
    talent: {
      userId,
      candidateCode: `TM-${userId}`,
      category: 'Mahasiswa',
      educationDetail: 'Universitas',
      experienceSummary: 'Pengalaman proyek UMKM',
      hasNoFormalExperience: false,
      careerField,
      interests: ['UMKM Kuliner'],
      topSkills: ['Desain Feed IG/Canva', 'Copywriting', 'Foto Produk'],
      workModes: ['remote'],
      bootcampHistory: '',
      portfolioUrl: '',
      linkedinUrl: '',
      city: 'Bandung',
      countryCode: 'ID',
      lat: -6.9,
      lng: 107.6,
      timezone: 'UTC+7',
      expPoints,
      tierLevel,
      firstQuestCompleted: true,
      isVerified: true,
      isPremium: false,
      completedGigsCount,
      avatarPalette: '#3B4D0C',
    },
    isUnlocked: false,
  });

  const ranked = rankTalentsWithRookieRotation(
    [
      makeCard('pro_a', 3, 600, 5, 'Art, Desain & Kreatif'),
      makeCard('pro_b', 2, 340, 4, 'Art, Desain & Kreatif'),
      makeCard('rookie_c', 1, 110, 0, 'Art, Desain & Kreatif'),
    ],
    { preferredField: 'Art, Desain & Kreatif' }
  );

  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].talent.userId, 'pro_a');
  // Rookie spotlight rotated fairly into position #2 (index 1)
  assert.equal(ranked[1].talent.userId, 'rookie_c');
  assert.equal(ranked[1].isRookieSpotlight, true);
  assert.equal(ranked[2].talent.userId, 'pro_b');
  assert.ok(CAREER_FIELD_OPTIONS.includes('Hospitality, F&B & Event'));
  assert.ok(UMKM_PRESET_SKILLS.includes('Barista/Waitstaff Event'));
});

test('buildBlindTalentCard strictly strips identity and private phone when locked', () => {
  const talent: TalentPublicProfile = {
    userId: 'talent_1',
    candidateCode: 'TM-4082',
    category: 'Bootcamp Alumni',
    educationDetail: 'Fullstack Web Bootcamp',
    experienceSummary: 'Built 2 SME storefronts',
    hasNoFormalExperience: false,
    careerField: 'IT & Digital',
    interests: ['Toko Online / Marketplace'],
    topSkills: ['Pembuatan Website UMKM', 'Admin Marketplace', 'Copywriting'],
    workModes: ['remote'],
    bootcampHistory: 'Hacktiv8 Web Dev',
    portfolioUrl: 'https://anon-portfolio.timu.app/tm-4082',
    linkedinUrl: '',
    city: 'Jakarta',
    countryCode: 'ID',
    lat: -6.2,
    lng: 106.8,
    timezone: 'UTC+7',
    expPoints: 175,
    tierLevel: 1,
    firstQuestCompleted: true,
    isVerified: true,
    isPremium: false,
    completedGigsCount: 2,
    avatarPalette: '#4F6110',
  };

  const locked = buildBlindTalentCard({
    talent,
    identity: {
      userId: 'talent_1',
      fullName: 'Secret Real Name',
      avatarUrl: 'https://example.com/secret.png',
      headline: 'Frontend Dev',
      phonePrivate: '+628111111111',
    },
    isUnlocked: false,
  });

  assert.equal(locked.isUnlocked, false);
  assert.equal(locked.revealedIdentity, undefined);
  assert.equal(JSON.stringify(locked).includes('Secret Real Name'), false);
  assert.equal(JSON.stringify(locked).includes('+628111111111'), false);

  const unlocked = buildBlindTalentCard({
    talent,
    identity: {
      userId: 'talent_1',
      fullName: 'Secret Real Name',
      avatarUrl: 'https://example.com/secret.png',
      headline: 'Frontend Dev',
      phonePrivate: '+628111111111',
    },
    isUnlocked: true,
    conversationId: 'conv_1',
  });

  assert.equal(unlocked.isUnlocked, true);
  assert.equal(unlocked.revealedIdentity?.fullName, 'Secret Real Name');
  assert.equal(JSON.stringify(unlocked).includes('+628111111111'), false);

  // Posted-job applicant is openly visible (included in 5-Token job post) while keeping phonePrivate hidden
  const rawApp: Application = {
    id: 'opp_1_talent_1',
    opportunityId: 'opp_1',
    opportunityTitle: 'Desain menu kafe',
    employerId: 'emp_1',
    businessName: 'Kopi Senja',
    talentId: 'talent_1',
    candidateCode: 'TM-4082',
    talentSkills: talent.topSkills,
    talentTierLevel: talent.tierLevel,
    talentVerified: talent.isVerified,
    pitch: 'Siap bantu proyek UMKM ini.',
    portfolioLink: '',
    status: 'applied',
    createdAt: '2026-12-01T10:00:00.000Z',
  };
  const enriched = enrichApplicationForEmployer(rawApp, {
    publicProfile: talent,
    identity: {
      userId: 'talent_1',
      fullName: 'Secret Real Name',
      avatarUrl: '',
      headline: 'Frontend Dev',
      phonePrivate: '+628111111111',
    },
  });
  assert.equal(enriched.talentName, 'Secret Real Name');
  assert.equal(enriched.talentHeadline, 'Frontend Dev');
  assert.equal(enriched.talentEducation, 'Fullstack Web Bootcamp');
  assert.equal(enriched.talentCity, 'Jakarta');
  assert.equal(enriched.talentCompletedGigsCount, 2);
  assert.equal(enriched.portfolioLink, 'https://anon-portfolio.timu.app/tm-4082');
  assert.equal(JSON.stringify(enriched).includes('+628111111111'), false);
});

test('deductTokenAtomically and getOpportunityPostTokenCost enforce 1 Token unlock, 5 Token solo gig, and 10 Token team/part-time/full-time costs', () => {
  assert.equal(UNLOCK_TALENT_TOKEN_COST, 1);
  assert.equal(POST_PROJECT_TOKEN_COST, 5);
  assert.equal(POST_TEAM_OR_HIRE_TOKEN_COST, 10);

  assert.equal(getOpportunityPostTokenCost({ opportunityType: 'escrow_gig', quotaTotal: 1 }), 5);
  assert.equal(getOpportunityPostTokenCost({ opportunityType: 'escrow_gig', quotaTotal: 3 }), 10);
  assert.equal(getOpportunityPostTokenCost({ opportunityType: 'part_time', quotaTotal: 1 }), 10);
  assert.equal(getOpportunityPostTokenCost({ opportunityType: 'full_time', quotaTotal: 1 }), 10);

  const unlockOk = deductTokenAtomically(5, UNLOCK_TALENT_TOKEN_COST);
  assert.equal(unlockOk.ok, true);
  if (unlockOk.ok) assert.equal(unlockOk.nextBalance, 4);

  const postSoloOk = deductTokenAtomically(5, POST_PROJECT_TOKEN_COST);
  assert.equal(postSoloOk.ok, true);
  if (postSoloOk.ok) assert.equal(postSoloOk.nextBalance, 0);

  const postTeamFail = deductTokenAtomically(5, POST_TEAM_OR_HIRE_TOKEN_COST);
  assert.equal(postTeamFail.ok, false);

  const postTeamOk = deductTokenAtomically(10, POST_TEAM_OR_HIRE_TOKEN_COST);
  assert.equal(postTeamOk.ok, true);
  if (postTeamOk.ok) assert.equal(postTeamOk.nextBalance, 0);

  const unlockFail = deductTokenAtomically(0, UNLOCK_TALENT_TOKEN_COST);
  assert.equal(unlockFail.ok, false);
});

test('distance, work-mode availability, verification code, and safe URL checks work accurately', () => {
  const km = calculateDistanceKm(-6.2088, 106.8456, -6.9175, 107.6191);
  assert.ok(km > 100 && km < 130);
  assert.match(formatDistance(10, 'km'), /^10 km$/);
  assert.match(formatDistance(10, 'mi'), /^6\.2 mi$/);

  assert.equal(formatWorkModeAvailability(['onsite', 'remote'], true), 'Siap Onsite & Remote');
  assert.equal(formatWorkModeAvailability(['remote'], true), 'Tersedia: Remote');
  assert.equal(formatWorkModeAvailability(['onsite'], true), 'Tersedia: Onsite');
  assert.equal(formatWorkModeAvailability(['hybrid'], true), 'Tersedia: Fleksibel');

  assert.equal(calculateTimezoneOverlapHours('UTC+7', 'UTC+8'), 7);
  assert.equal(calculateTimezoneOverlapHours('UTC+7', 'UTC-5'), 0);

  assert.equal(generateVerificationCode(2026, 'a84k2p99'), 'TIMU-2026-A84K2P');

  assert.equal(isSafeExternalUrl('https://timu.app/portfolio'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('single-role initialization and opt-in dual-mode helpers gate unactivated roles', () => {
  const talentOnly = resolveInitialRoleFlags('talent');
  assert.deepEqual(talentOnly, {
    activeMode: 'talent',
    hasTalentProfile: true,
    hasEmployerProfile: false,
  });
  assert.equal(canAccessWorkspaceMode(talentOnly, 'talent'), true);
  assert.equal(canAccessWorkspaceMode(talentOnly, 'employer'), false);
  assert.equal(isDualModeAccount(talentOnly), false);
  assert.equal(getMissingWorkspaceMode(talentOnly), 'employer');

  const employerOnly = resolveInitialRoleFlags('employer');
  assert.deepEqual(employerOnly, {
    activeMode: 'employer',
    hasTalentProfile: false,
    hasEmployerProfile: true,
  });
  assert.equal(canAccessWorkspaceMode(employerOnly, 'employer'), true);
  assert.equal(canAccessWorkspaceMode(employerOnly, 'talent'), false);
  assert.equal(isDualModeAccount(employerOnly), false);
  assert.equal(getMissingWorkspaceMode(employerOnly), 'talent');

  const dualMode = { hasTalentProfile: true, hasEmployerProfile: true };
  assert.equal(canAccessWorkspaceMode(dualMode, 'talent'), true);
  assert.equal(canAccessWorkspaceMode(dualMode, 'employer'), true);
  assert.equal(isDualModeAccount(dualMode), true);
  assert.equal(getMissingWorkspaceMode(dualMode), null);

  // Verify 3 dummy preset accounts cover talent-only, employer-only, and dual-mode
  assert.equal(DEMO_PRESET_ACCOUNTS.length, 3);
  const tOnly = findDemoPresetAccount('talenta@timu.demo');
  assert.ok(tOnly);
  assert.equal(tOnly.hasTalentProfile, true);
  assert.equal(tOnly.hasEmployerProfile, false);
  assert.equal(isDualModeAccount(tOnly), false);

  const eOnly = findDemoPresetAccount('umkm@timu.demo');
  assert.ok(eOnly);
  assert.equal(eOnly.hasTalentProfile, false);
  assert.equal(eOnly.hasEmployerProfile, true);
  assert.equal(isDualModeAccount(eOnly), false);

  const both = findDemoPresetAccount('dual@timu.demo');
  assert.ok(both);
  assert.equal(both.hasTalentProfile, true);
  assert.equal(both.hasEmployerProfile, true);
  assert.equal(isDualModeAccount(both), true);
  assert.equal(STARTER_EMPLOYER_TOKENS, 3);
});


