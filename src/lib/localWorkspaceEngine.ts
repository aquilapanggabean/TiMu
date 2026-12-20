import { createInitialSeedWorkspace, type WorkspaceState } from '../../server/seedData';
import {
  buildBlindTalentCard,
  calculateDistanceKm,
  calculateEscrowBreakdown,
  calculateFirstQuestExp,
  calculateTimezoneOverlapHours,
  canCancelOpportunityWithRefund,
  canCancelShortlist,
  canEmployerApproveRelease,
  canEmployerRequestRevision,
  canFileDispute,
  canTalentSubmitDeliverable,
  computeProfileCompleteness,
  computeReviewDeadlineIso,
  deductTokenAtomically,
  enrichApplicationForEmployer,
  evaluateFirstQuestSteps,
  generateVerificationCode,
  getOpportunityPostTierLabel,
  getOpportunityPostTokenCost,
  getSubscriptionPriceMinor,
  getTierFromExp,
  getTokenPackPriceMinor,
  POST_PAYOUT_EXP_REWARD,
  PROFILE_COMPLETION_EXP_REWARD,
  STARTER_EMPLOYER_TOKENS,
  TOKEN_PACKS,
  UNLOCK_TALENT_TOKEN_COST,
  validateTopSkills,
} from './domain';
import type {
  Application,
  ApplicationStatus,
  BlindTalentCardData,
  ChatMessage,
  Conversation,
  CurrencyCode,
  DisputeReport,
  EscrowContract,
  FirstQuestDraft,
  Opportunity,
  OpportunityType,
  PlanType,
  SkillBadge,
  SubscriptionRecord,
  VerifiableCertificate,
  WorkspaceMode,
  WorkMode,
} from '../types/timu';

// Bump storage key to v7 for expanded Indonesian Talenta & UMKM dummy dataset
const STORAGE_PREFIX = 'timu_local_workspace_v7_';

function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function getStorageKey(sessionKey: string): string {
  const safe = sessionKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'demo_default';
  return `${STORAGE_PREFIX}${safe}`;
}

function loadState(sessionKey: string): WorkspaceState {
  const key = getStorageKey(sessionKey);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceState;
      if (parsed && parsed.profile && parsed.talentProfile && parsed.employerProfile) {
        return parsed;
      }
    }
  } catch {
    // fall through to fresh seed workspace
  }
  const fresh = createInitialSeedWorkspace(sessionKey === 'demo_default' ? 'demo_user_1' : sessionKey);
  saveState(sessionKey, fresh);
  return fresh;
}

function saveState(sessionKey: string, state: WorkspaceState): void {
  try {
    localStorage.setItem(getStorageKey(sessionKey), JSON.stringify(state));
  } catch {
    // ignore quota/private-mode storage errors
  }
}

function buildCards(ws: WorkspaceState): BlindTalentCardData[] {
  return ws.candidates.map((cand) => {
    const isUnlocked = ws.unlockedTalentIds.includes(cand.publicProfile.userId);
    const conv = ws.conversations.find(
      (c) => c.talentId === cand.publicProfile.userId && c.employerId === ws.profile.id
    );
    return buildBlindTalentCard({
      talent: cand.publicProfile,
      identity: cand.identity,
      isUnlocked,
      distanceKm: calculateDistanceKm(
        ws.profile.lat,
        ws.profile.lng,
        cand.publicProfile.lat,
        cand.publicProfile.lng
      ),
      timezoneOverlapHours: calculateTimezoneOverlapHours(
        ws.employerProfile.timezone,
        cand.publicProfile.timezone
      ),
      conversationId: conv?.id,
    });
  });
}

function appendSystemMessage(ws: WorkspaceState, conversationId: string, body: string, senderName = 'TIMU') {
  const conv = ws.conversations.find((c) => c.id === conversationId);
  if (!conv) return;
  const nowIso = new Date().toISOString();
  const msg: ChatMessage = {
    id: randomId('msg'),
    conversationId,
    senderId: 'system',
    senderName,
    body,
    createdAt: nowIso,
  };
  ws.messagesByConversation[conversationId] = [
    ...(ws.messagesByConversation[conversationId] || []),
    msg,
  ];
  conv.lastMessagePreview = body.slice(0, 120);
  conv.lastMessageAt = nowIso;
}

export const localWorkspaceEngine = {
  getWorkspaceSnapshot(sessionKey: string) {
    const ws = loadState(sessionKey);
    return {
      profile: ws.profile,
      talentProfile: ws.talentProfile,
      employerProfile: ws.employerProfile,
      blindTalents: buildCards(ws),
      opportunities: ws.opportunities,
      applications: ws.applications.map((a) => {
        const cand = ws.candidates.find((c) => c.publicProfile.userId === a.talentId);
        return enrichApplicationForEmployer(a, cand);
      }),
      tokenLedger: ws.tokenLedger,
      subscriptions: ws.subscriptions,
      contracts: ws.contracts,
      certificates: ws.certificates.filter(
        (c) => c.talentId === ws.profile.id || c.employerId === ws.profile.id
      ),
      skillBadges: ws.skillBadges,
      conversations: ws.conversations,
      messagesByConversation: ws.messagesByConversation,
      walletTransactions: ws.walletTransactions,
      paymentProviders: {
        isSandbox: true,
        internationalProvider: 'Sandbox Payment Simulator (Offline / Static Mode)',
        regionalProvider: 'Sandbox Payment Simulator (Offline / Static Mode)',
      },
    };
  },

  findCertificateByCode(sessionKey: string, code: string): VerifiableCertificate | null {
    const cleaned = code.trim().toUpperCase();
    const ws = loadState(sessionKey);
    const localMatch = ws.certificates.find((c) => c.verificationCode.toUpperCase() === cleaned);
    if (localMatch) return localMatch;
    const seed = createInitialSeedWorkspace('demo_user_1');
    return seed.certificates.find((c) => c.verificationCode.toUpperCase() === cleaned) || null;
  },

  updateActiveMode(sessionKey: string, activeMode: WorkspaceMode) {
    const ws = loadState(sessionKey);
    ws.profile.activeMode = activeMode;
    saveState(sessionKey, ws);
    return { profile: ws.profile };
  },

  updatePreferences(
    sessionKey: string,
    patch: {
      activeMode?: WorkspaceMode;
      hasTalentProfile?: boolean;
      hasEmployerProfile?: boolean;
      fullName?: string;
      email?: string;
    }
  ) {
    const ws = loadState(sessionKey);
    Object.assign(ws.profile, patch);
    saveState(sessionKey, ws);
    return { profile: ws.profile };
  },

  activateRole(
    sessionKey: string,
    payload: {
      role: WorkspaceMode;
      businessName?: string;
      industry?: string;
      city?: string;
      timezone?: string;
      fullName?: string;
      category?: string;
      careerField?: string;
    }
  ) {
    const ws = loadState(sessionKey);
    if (payload.role === 'employer') {
      const bName = (payload.businessName || '').trim();
      const ind = (payload.industry || '').trim();
      if (bName.length < 2 || ind.length < 2) {
        return {
          ok: false as const,
          error: 'Nama usaha dan bidang usaha wajib diisi untuk mengaktifkan mode UMKM.',
        };
      }
      ws.profile.hasEmployerProfile = true;
      ws.profile.activeMode = 'employer';
      ws.employerProfile = {
        ...ws.employerProfile,
        businessName: bName,
        industry: ind,
        city: (payload.city || '').trim() || ws.profile.city || ws.employerProfile.city,
        timezone: (payload.timezone || '').trim() || ws.profile.timezone || ws.employerProfile.timezone,
        tokenBalance: Math.max(ws.employerProfile.tokenBalance, STARTER_EMPLOYER_TOKENS),
      };
      saveState(sessionKey, ws);
      return {
        ok: true as const,
        profile: ws.profile,
        employerProfile: ws.employerProfile,
        tokenLedger: ws.tokenLedger,
      };
    }

    ws.profile.hasTalentProfile = true;
    ws.profile.activeMode = 'talent';
    if (payload.fullName?.trim()) ws.profile.fullName = payload.fullName.trim();
    if (payload.city?.trim()) ws.profile.city = payload.city.trim();
    ws.talentProfile = {
      ...ws.talentProfile,
      category: payload.category?.trim() || ws.talentProfile.category,
      careerField: payload.careerField?.trim() || ws.talentProfile.careerField,
      city: payload.city?.trim() || ws.profile.city || ws.talentProfile.city,
    };
    saveState(sessionKey, ws);
    return {
      ok: true as const,
      profile: ws.profile,
      talentProfile: ws.talentProfile,
    };
  },

  completeFirstQuest(sessionKey: string, draft: FirstQuestDraft) {
    const ws = loadState(sessionKey);
    const skillCheck = validateTopSkills(draft.topSkills);
    if (!skillCheck.valid) {
      return { ok: false as const, error: skillCheck.error || 'Pilih tepat 3 Keahlian Utama.' };
    }
    const steps = evaluateFirstQuestSteps(draft);
    const questExp = calculateFirstQuestExp(steps);

    ws.profile.fullName = draft.fullName.trim();
    ws.profile.city = draft.city.trim();
    ws.profile.countryCode = draft.countryCode.trim();
    ws.profile.timezone = draft.timezone.trim();
    ws.talentPhonePrivate = draft.phonePrivate.trim();

    const nextExp = Math.max(ws.talentProfile.expPoints, questExp);
    ws.talentProfile = {
      ...ws.talentProfile,
      category: draft.category.trim(),
      educationDetail: draft.educationDetail.trim(),
      hasNoFormalExperience: draft.hasNoFormalExperience,
      experienceSummary: draft.hasNoFormalExperience
        ? 'Belum ada pengalaman kerja formal. Siap belajar melalui proyek UMKM ber-Escrow.'
        : draft.experienceSummary.trim(),
      bootcampHistory: draft.bootcampHistory.trim(),
      interests: draft.interests,
      careerField: draft.careerField.trim(),
      topSkills: draft.topSkills,
      workModes: draft.workModes,
      portfolioUrl: draft.portfolioUrl.trim(),
      city: draft.city.trim(),
      countryCode: draft.countryCode.trim(),
      timezone: draft.timezone.trim(),
      expPoints: nextExp,
      tierLevel: getTierFromExp(nextExp).level,
      firstQuestCompleted: questExp >= 100,
    };

    saveState(sessionKey, ws);
    return { ok: true as const, profile: ws.profile, talentProfile: ws.talentProfile };
  },

  saveTalentProfile(
    sessionKey: string,
    payload: {
      fullName: string;
      educationDetail: string;
      experienceSummary: string;
      bootcampHistory: string;
      portfolioUrl: string;
      linkedinUrl: string;
      city: string;
      timezone: string;
      careerField?: string;
      topSkills?: string[];
      interests?: string[];
    }
  ) {
    const ws = loadState(sessionKey);
    ws.profile.fullName = payload.fullName.trim() || ws.profile.fullName;
    ws.profile.city = payload.city.trim() || ws.profile.city;
    ws.profile.timezone = payload.timezone.trim() || ws.profile.timezone;
    const nextSkills =
      payload.topSkills && payload.topSkills.length > 0
        ? Array.from(new Set(payload.topSkills.map((s) => s.trim()).filter(Boolean))).slice(0, 10)
        : ws.talentProfile.topSkills;
    const nextInterests =
      payload.interests && payload.interests.length > 0
        ? Array.from(new Set(payload.interests.map((i) => i.trim()).filter(Boolean))).slice(0, 10)
        : ws.talentProfile.interests;

    ws.talentProfile = {
      ...ws.talentProfile,
      educationDetail: payload.educationDetail.trim(),
      experienceSummary: payload.experienceSummary.trim(),
      bootcampHistory: payload.bootcampHistory.trim(),
      portfolioUrl: payload.portfolioUrl.trim(),
      linkedinUrl: payload.linkedinUrl.trim(),
      city: payload.city.trim() || ws.talentProfile.city,
      timezone: payload.timezone.trim() || ws.talentProfile.timezone,
      careerField: payload.careerField?.trim() || ws.talentProfile.careerField,
      topSkills: nextSkills,
      interests: nextInterests,
    };

    // Award one-time +20 EXP when profile is complete
    let expAwarded = 0;
    if (
      !ws.talentProfile.profileCompletionExpAwarded &&
      computeProfileCompleteness(ws.talentProfile, ws.profile.fullName)
    ) {
      ws.talentProfile.expPoints += PROFILE_COMPLETION_EXP_REWARD;
      ws.talentProfile.tierLevel = getTierFromExp(ws.talentProfile.expPoints).level;
      ws.talentProfile.profileCompletionExpAwarded = true;
      expAwarded = PROFILE_COMPLETION_EXP_REWARD;
    }

    saveState(sessionKey, ws);
    return { ok: true as const, profile: ws.profile, talentProfile: ws.talentProfile, expAwarded };
  },

  saveEmployerProfile(
    sessionKey: string,
    payload: { businessName: string; industry: string; city: string; timezone: string }
  ) {
    const ws = loadState(sessionKey);
    ws.employerProfile = {
      ...ws.employerProfile,
      businessName: payload.businessName.trim() || ws.employerProfile.businessName,
      industry: payload.industry.trim() || ws.employerProfile.industry,
      city: payload.city.trim() || ws.employerProfile.city,
      timezone: payload.timezone.trim() || ws.employerProfile.timezone,
    };
    saveState(sessionKey, ws);
    return { ok: true as const, employerProfile: ws.employerProfile };
  },

  unlockTalent(sessionKey: string, talentId: string) {
    const ws = loadState(sessionKey);
    const cand = ws.candidates.find((c) => c.publicProfile.userId === talentId);
    if (!cand) return { ok: false as const, error: 'Kandidat tidak ditemukan.' };

    const alreadyUnlocked = ws.unlockedTalentIds.includes(talentId);
    if (!alreadyUnlocked) {
      const deduction = deductTokenAtomically(ws.employerProfile.tokenBalance, 1);
      if (!deduction.ok) {
        return { ok: false as const, error: 'Saldo Token tidak cukup. Isi Token untuk membuka profil.' };
      }
      ws.employerProfile.tokenBalance = deduction.nextBalance;
      ws.unlockedTalentIds.push(talentId);
      ws.tokenLedger.unshift({
        id: randomId('tl'),
        employerId: ws.profile.id,
        delta: -1,
        reason: `Buka Profil Talenta (${cand.publicProfile.candidateCode})`,
        referenceId: talentId,
        createdAt: new Date().toISOString(),
      });
    }

    let conv = ws.conversations.find(
      (c) => c.talentId === talentId && c.employerId === ws.profile.id
    );
    const nowIso = new Date().toISOString();
    if (!conv) {
      conv = {
        id: randomId('conv'),
        employerId: ws.profile.id,
        businessName: ws.employerProfile.businessName,
        talentId,
        talentName: cand.identity.fullName,
        talentAvatarUrl: cand.identity.avatarUrl,
        talentCandidateCode: cand.publicProfile.candidateCode,
        lastMessagePreview: 'Profil terbuka. Silakan diskusikan detail proyek dan Rekening Bersama (Escrow).',
        lastMessageAt: nowIso,
      };
      ws.conversations.unshift(conv);
      ws.messagesByConversation[conv.id] = [
        {
          id: randomId('msg'),
          conversationId: conv.id,
          senderId: 'system',
          senderName: 'TIMU',
          body: `${cand.identity.fullName} terbuka (1 Token). Transaksi dan kesepakatan di chat TiMu dilindungi Escrow.`,
          createdAt: nowIso,
        },
      ];
    }

    const card = buildBlindTalentCard({
      talent: cand.publicProfile,
      identity: cand.identity,
      isUnlocked: true,
      distanceKm: calculateDistanceKm(
        ws.profile.lat,
        ws.profile.lng,
        cand.publicProfile.lat,
        cand.publicProfile.lng
      ),
      timezoneOverlapHours: calculateTimezoneOverlapHours(
        ws.employerProfile.timezone,
        cand.publicProfile.timezone
      ),
      conversationId: conv.id,
    });

    saveState(sessionKey, ws);
    return {
      ok: true as const,
      employerProfile: ws.employerProfile,
      tokenLedger: ws.tokenLedger,
      card,
      conversation: conv,
      messages: ws.messagesByConversation[conv.id] || [],
    };
  },

  /**
   * Pre-Publish Lock: Creating a project saves it as 'pending_payment'
   * and does NOT publish it to the talent feed until Escrow payment is confirmed.
   */
  publishOpportunity(
    sessionKey: string,
    payload: {
      opportunityType: OpportunityType;
      title: string;
      description: string;
      deliverableScope: string;
      careerField: string;
      workMode: WorkMode;
      city: string;
      timezone: string;
      budgetMinor: number;
      currency: CurrencyCode;
      deadline: string;
      quotaTotal?: number;
      isPriority?: boolean;
    }
  ) {
    const ws = loadState(sessionKey);
    const isPassiveJobBoard = payload.opportunityType !== 'escrow_gig';
    const quotaTotal = isPassiveJobBoard
      ? 1
      : Math.max(1, Math.min(20, Math.floor(payload.quotaTotal || 1)));
    const opportunity: Opportunity = {
      id: randomId('opp'),
      employerId: ws.profile.id,
      businessName: ws.employerProfile.businessName,
      employerVerified: ws.employerProfile.isVerified,
      opportunityType: payload.opportunityType,
      title: payload.title.trim(),
      description: payload.description.trim(),
      deliverableScope: payload.deliverableScope.trim(),
      careerField: payload.careerField.trim(),
      workMode: payload.workMode,
      city: payload.city.trim(),
      lat: ws.profile.lat,
      lng: ws.profile.lng,
      timezone: payload.timezone.trim(),
      budgetMinor: Math.max(1, Math.round(payload.budgetMinor)),
      currency: payload.currency,
      deadline: payload.deadline,
      quotaTotal,
      quotaFilled: 0,
      isPriority: Boolean(payload.isPriority) || ws.employerProfile.isPremium,
      status: 'pending_payment',
      createdAt: new Date().toISOString(),
    };
    ws.opportunities.unshift(opportunity);
    saveState(sessionKey, ws);
    return {
      ok: true as const,
      opportunity,
      employerProfile: ws.employerProfile,
      tokenLedger: ws.tokenLedger,
    };
  },

  confirmOpportunityEscrow(sessionKey: string, opportunityId: string) {
    const ws = loadState(sessionKey);
    const opp = ws.opportunities.find((o) => o.id === opportunityId);
    if (!opp) return { ok: false as const, error: 'Proyek tidak ditemukan.' };
    if (opp.status !== 'pending_payment') {
      return { ok: false as const, error: 'Escrow proyek ini sudah dibayar sebelumnya.' };
    }

    const requiredTokens = getOpportunityPostTokenCost(opp);
    const tierLabel = getOpportunityPostTierLabel(opp, true);
    const deduction = deductTokenAtomically(ws.employerProfile.tokenBalance, requiredTokens);
    if (!deduction.ok) {
      return {
        ok: false as const,
        insufficientTokens: true as const,
        error: `Saldo Token tidak mencukupi. Dibutuhkan ${requiredTokens} Token untuk menayangkan ${tierLabel} (saldo saat ini: ${ws.employerProfile.tokenBalance} Token).`,
      };
    }

    const nowIso = new Date().toISOString();
    ws.employerProfile.tokenBalance = deduction.nextBalance;
    ws.tokenLedger.unshift({
      id: randomId('tl'),
      employerId: ws.profile.id,
      delta: -requiredTokens,
      reason: `Posting ${tierLabel}: ${opp.title}`,
      referenceId: opp.id,
      createdAt: nowIso,
    });

    opp.status = 'open';
    // Charge for every seat up front, same as the backend billing model.
    opp.escrowFundedMinor = opp.budgetMinor * Math.max(1, opp.quotaTotal || 1);
    opp.escrowPaymentRef = `escrow_pre_${Math.random().toString(36).slice(2, 10)}`;
    opp.escrowPaidAt = nowIso;
    saveState(sessionKey, ws);
    return {
      ok: true as const,
      opportunity: opp,
      employerProfile: ws.employerProfile,
      tokenLedger: ws.tokenLedger,
    };
  },

  cancelOpportunityWithRefund(sessionKey: string, opportunityId: string) {
    const ws = loadState(sessionKey);
    const opp = ws.opportunities.find((o) => o.id === opportunityId);
    if (!opp) return { ok: false as const, error: 'Proyek tidak ditemukan.' };
    if (!canCancelOpportunityWithRefund(opp)) {
      return {
        ok: false as const,
        error: 'Proyek yang sudah memiliki talenta aktif tidak dapat dibatalkan langsung.',
      };
    }
    const wasPaid = opp.status === 'open' && (opp.escrowFundedMinor ?? 0) > 0;
    opp.status = 'closed';
    for (const app of ws.applications) {
      if (app.opportunityId === opp.id && app.status !== 'hired') {
        app.status = 'closed';
      }
    }
    saveState(sessionKey, ws);
    return { ok: true as const, opportunity: opp, refundedMinor: wasPaid ? opp.escrowFundedMinor || opp.budgetMinor : 0 };
  },

  toggleOpportunityPriority(sessionKey: string, opportunityId: string, isPriority: boolean) {
    const ws = loadState(sessionKey);
    const opp = ws.opportunities.find((o) => o.id === opportunityId);
    if (!opp) return { ok: false as const, error: 'Proyek tidak ditemukan.' };
    opp.isPriority = isPriority;
    saveState(sessionKey, ws);
    return { ok: true as const, opportunity: { ...opp } };
  },

  deleteOpportunity(sessionKey: string, opportunityId: string) {
    const ws = loadState(sessionKey);
    const opp = ws.opportunities.find((o) => o.id === opportunityId);
    if (!opp) return { ok: false as const, error: 'Proyek tidak ditemukan.' };
    const hasActiveContract = ws.contracts.some(
      (c) =>
        c.opportunityId === opportunityId &&
        ['funded', 'deliverable_submitted', 'revision_requested', 'disputed'].includes(
          c.escrowStatus
        )
    );
    if (hasActiveContract || (opp.quotaFilled || 0) > 0) {
      return {
        ok: false as const,
        error: 'Proyek yang memiliki kontrak Escrow aktif atau talenta terpilih tidak dapat dihapus.',
      };
    }
    ws.opportunities = ws.opportunities.filter((o) => o.id !== opportunityId);
    ws.applications = ws.applications.filter((a) => a.opportunityId !== opportunityId);
    saveState(sessionKey, ws);
    return { ok: true as const, deletedId: opportunityId };
  },

  applyToOpportunity(sessionKey: string, opportunityId: string, pitch: string, portfolioLink: string) {
    const ws = loadState(sessionKey);
    const opp = ws.opportunities.find((o) => o.id === opportunityId);
    if (!opp) return { ok: false as const, error: 'Proyek tidak ditemukan.' };
    if (opp.status !== 'open') {
      return { ok: false as const, error: 'Proyek belum tayang atau sudah tidak menerima pelamar.' };
    }
    const existing = ws.applications.find(
      (a) => a.opportunityId === opportunityId && a.talentId === ws.profile.id
    );
    if (existing) {
      return { ok: false as const, error: 'Anda sudah melamar proyek ini.' };
    }
    const application: Application = {
      id: `${opportunityId}_${ws.profile.id}`,
      opportunityId,
      opportunityTitle: opp.title,
      employerId: opp.employerId,
      businessName: opp.businessName,
      talentId: ws.profile.id,
      candidateCode: ws.talentProfile.candidateCode,
      talentName: ws.profile.fullName,
      talentHeadline: `${ws.talentProfile.category} · ${ws.talentProfile.careerField}`,
      talentEducation: ws.talentProfile.educationDetail,
      talentCity: ws.talentProfile.city,
      talentCareerField: ws.talentProfile.careerField,
      talentCompletedGigsCount: ws.talentProfile.completedGigsCount,
      talentAvatarUrl: ws.profile.avatarUrl,
      talentSkills: ws.talentProfile.topSkills,
      talentTierLevel: ws.talentProfile.tierLevel,
      talentVerified: ws.talentProfile.isVerified,
      pitch: pitch.trim(),
      portfolioLink: portfolioLink.trim() || ws.talentProfile.portfolioUrl,
      status: 'applied',
      createdAt: new Date().toISOString(),
    };
    ws.applications.unshift(application);
    saveState(sessionKey, ws);
    return { ok: true as const, application };
  },

  openApplicantChat(sessionKey: string, applicationId: string) {
    const ws = loadState(sessionKey);
    const appRec = ws.applications.find((a) => a.id === applicationId);
    if (!appRec) return { ok: false as const, error: 'Lamaran tidak ditemukan.' };
    if (appRec.employerId !== ws.profile.id) {
      return { ok: false as const, error: 'Tidak memiliki akses ke lamaran ini.' };
    }
    const cand = ws.candidates.find((c) => c.publicProfile.userId === appRec.talentId);
    const talentName = appRec.talentName || cand?.identity.fullName || appRec.candidateCode;
    const talentAvatarUrl = appRec.talentAvatarUrl || cand?.identity.avatarUrl || '';
    const nowIso = new Date().toISOString();

    let conv = ws.conversations.find(
      (c) => c.employerId === ws.profile.id && c.talentId === appRec.talentId
    );
    if (!conv) {
      const convId = `conv_${ws.profile.id}_${appRec.talentId}`;
      conv = {
        id: convId,
        employerId: ws.profile.id,
        businessName: ws.employerProfile.businessName,
        talentId: appRec.talentId,
        talentName,
        talentAvatarUrl,
        talentCandidateCode: appRec.candidateCode,
        lastMessagePreview: `Diskusi pelamar untuk proyek "${appRec.opportunityTitle}".`,
        lastMessageAt: nowIso,
      };
      ws.conversations.unshift(conv);
      ws.messagesByConversation[convId] = [
        {
          id: randomId('msg'),
          conversationId: convId,
          senderId: 'system',
          senderName: 'TIMU',
          body: `Ruang chat dengan ${talentName} dibuka otomatis untuk "${appRec.opportunityTitle}" (termasuk dalam biaya tayang, tanpa potongan token tambahan).`,
          createdAt: nowIso,
        },
      ];
      saveState(sessionKey, ws);
    }

    return {
      ok: true as const,
      conversation: conv,
      messages: ws.messagesByConversation[conv.id] || [],
    };
  },

  updateApplicationStatus(sessionKey: string, applicationId: string, status: ApplicationStatus) {
    const ws = loadState(sessionKey);
    const app = ws.applications.find((a) => a.id === applicationId);
    if (!app) return { ok: false as const, error: 'Lamaran tidak ditemukan.' };

    if (status === 'hired' && app.status === 'closed') {
      return { ok: false as const, error: 'Lamaran ini tidak dapat diubah menjadi hired.' };
    }

    // Guard shortlist cancellation if contract already started
    if (app.status === 'shortlisted' && status === 'applied') {
      const hasActive = ws.contracts.some(
        (c) =>
          c.opportunityId === app.opportunityId &&
          c.talentId === app.talentId &&
          c.escrowStatus !== 'refunded' &&
          c.escrowStatus !== 'cancelled'
      );
      if (!canCancelShortlist(app.status, hasActive)) {
        return {
          ok: false as const,
          error: 'Shortlist tidak dapat dibatalkan karena kontrak Escrow sudah dimulai.',
        };
      }
    }

    app.status = status;
    saveState(sessionKey, ws);
    return { ok: true as const, application: app };
  },

  fundContract(
    sessionKey: string,
    payload: {
      conversationId?: string;
      opportunityId?: string;
      talentId: string;
      title: string;
      scopeSummary: string;
      grossAmountMinor: number;
      currency: CurrencyCode;
    }
  ) {
    const ws = loadState(sessionKey);
    const breakdown = calculateEscrowBreakdown(payload.grossAmountMinor);

    // Parity with backend funding guards: a project contract only exists for a
    // hired applicant, never two active contracts for the same talent, and never
    // more than the escrow actually prepaid for the project.
    if (payload.opportunityId) {
      const opp = ws.opportunities.find((o) => o.id === payload.opportunityId);
      if (!opp) return { ok: false as const, error: 'Proyek tidak ditemukan.' };
      if (opp.currency !== payload.currency) {
        return { ok: false as const, error: 'Mata uang kontrak harus sama dengan mata uang proyek.' };
      }
      if (breakdown.grossAmountMinor !== opp.budgetMinor) {
        return { ok: false as const, error: 'Nominal kontrak harus sesuai dengan anggaran proyek.' };
      }

      const app = ws.applications.find(
        (a) => a.opportunityId === payload.opportunityId && a.talentId === payload.talentId
      );
      if (!app || app.status !== 'hired') {
        return {
          ok: false as const,
          error: 'Lamaran talenta harus berstatus hired sebelum dana Escrow dikunci.',
        };
      }

      const hasActive = ws.contracts.some(
        (c) =>
          c.opportunityId === payload.opportunityId &&
          c.talentId === payload.talentId &&
          c.escrowStatus !== 'refunded' &&
          c.escrowStatus !== 'cancelled'
      );
      if (hasActive) {
        return {
          ok: false as const,
          error: 'Kontrak Escrow aktif untuk talenta ini sudah ada pada proyek tersebut.',
        };
      }

      const allocated = ws.contracts
        .filter(
          (c) =>
            c.opportunityId === payload.opportunityId &&
            c.escrowStatus !== 'refunded' &&
            c.escrowStatus !== 'cancelled'
        )
        .reduce((sum, c) => sum + c.grossAmountMinor, 0);
      const prepaid = opp.escrowFundedMinor ?? opp.budgetMinor;
      if (allocated + breakdown.grossAmountMinor > prepaid) {
        return {
          ok: false as const,
          error: 'Dana Escrow proyek yang sudah dibayar tidak mencukupi untuk kontrak tambahan.',
        };
      }
    }

    const cand = ws.candidates.find((c) => c.publicProfile.userId === payload.talentId);
    const talentName =
      payload.talentId === ws.profile.id
        ? ws.profile.fullName
        : cand?.identity.fullName || 'TIMU Talent';
    const nowIso = new Date().toISOString();
    const contract: EscrowContract = {
      id: randomId('ctr'),
      opportunityId: payload.opportunityId || 'direct_hire',
      employerId: ws.profile.id,
      businessName: ws.employerProfile.businessName,
      talentId: payload.talentId,
      talentName,
      title: payload.title.trim(),
      scopeSummary: payload.scopeSummary.trim(),
      grossAmountMinor: breakdown.grossAmountMinor,
      platformFeeMinor: breakdown.platformFeeMinor,
      netTalentMinor: breakdown.netTalentMinor,
      currency: payload.currency,
      escrowProvider: 'sandbox_simulator',
      escrowStatus: 'funded',
      providerPaymentIntentId: `escrow_sbx_${Math.random().toString(36).slice(2, 10)}`,
      deliverableUrl: '',
      deliverableNote: '',
      revisionNotes: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    ws.contracts.unshift(contract);

    // Sync linked Opportunity status -> 'active' & increment quotaFilled
    let updatedOpp: Opportunity | undefined;
    if (payload.opportunityId) {
      const opp = ws.opportunities.find((o) => o.id === payload.opportunityId);
      if (opp) {
        opp.quotaFilled = Math.min(opp.quotaTotal || 1, (opp.quotaFilled || 0) + 1);
        opp.status = 'active';
        opp.escrowFundedMinor = opp.escrowFundedMinor || breakdown.grossAmountMinor;
        updatedOpp = opp;
      }
      // Mark matching application as hired
      const matchingApp = ws.applications.find(
        (a) => a.opportunityId === payload.opportunityId && a.talentId === payload.talentId
      );
      if (matchingApp) matchingApp.status = 'hired';
    }

    let conv = payload.conversationId
      ? ws.conversations.find((c) => c.id === payload.conversationId)
      : ws.conversations.find((c) => c.talentId === payload.talentId && c.employerId === ws.profile.id);
    if (!conv) {
      const convId = `conv_${ws.profile.id}_${payload.talentId}`;
      conv = {
        id: convId,
        employerId: ws.profile.id,
        businessName: ws.employerProfile.businessName,
        talentId: payload.talentId,
        talentName,
        talentAvatarUrl: cand?.identity.avatarUrl || '',
        talentCandidateCode: cand?.publicProfile.candidateCode || 'TM-TALENT',
        contractId: contract.id,
        lastMessagePreview: `Dana Escrow untuk "${contract.title}" ditahan aman.`,
        lastMessageAt: nowIso,
      };
      ws.conversations.unshift(conv);
      ws.messagesByConversation[convId] = [];
    }
    if (conv) {
      conv.contractId = contract.id;
      appendSystemMessage(
        ws,
        conv.id,
        `Dana Escrow untuk "${contract.title}" telah ditahan aman oleh sistem. Proyek kini berstatus Aktif.`,
        ws.employerProfile.businessName
      );
    }

    saveState(sessionKey, ws);
    return {
      ok: true as const,
      contract,
      opportunity: updatedOpp,
      opportunities: ws.opportunities,
      applications: ws.applications,
      conversations: ws.conversations,
      messagesByConversation: ws.messagesByConversation,
    };
  },

  submitDeliverable(sessionKey: string, contractId: string, deliverableUrl: string, deliverableNote: string) {
    const ws = loadState(sessionKey);
    const contract = ws.contracts.find((c) => c.id === contractId);
    if (!contract) return { ok: false as const, error: 'Kontrak Escrow tidak ditemukan.' };
    if (!canTalentSubmitDeliverable(contract.escrowStatus)) {
      return {
        ok: false as const,
        error:
          contract.escrowStatus === 'pending_funding'
            ? 'Dana Escrow belum masuk. Tunggu UMKM mengunci dana sebelum mengirim hasil kerja.'
            : 'Hasil kerja tidak dapat dikirim pada status kontrak saat ini.',
      };
    }

    const nowIso = new Date().toISOString();
    contract.deliverableUrl = deliverableUrl.trim();
    contract.deliverableNote = deliverableNote.trim();
    contract.escrowStatus = 'deliverable_submitted';
    contract.deliverableSubmittedAt = nowIso;
    contract.reviewDeadlineAt = computeReviewDeadlineIso(nowIso);
    contract.updatedAt = nowIso;

    if (contract.opportunityId) {
      const opp = ws.opportunities.find((o) => o.id === contract.opportunityId);
      if (opp) opp.status = 'awaiting_approval';
    }

    const conv = ws.conversations.find((c) => c.contractId === contract.id);
    if (conv) {
      appendSystemMessage(
        ws,
        conv.id,
        `Hasil kerja untuk "${contract.title}" telah diunggah. UMKM memiliki waktu 3x24 jam untuk memeriksa dan menyetujui.`,
        contract.talentName
      );
    }

    saveState(sessionKey, ws);
    return { ok: true as const, contract, opportunities: ws.opportunities };
  },

  requestRevision(sessionKey: string, contractId: string, note: string) {
    const ws = loadState(sessionKey);
    const contract = ws.contracts.find((c) => c.id === contractId);
    if (!contract) return { ok: false as const, error: 'Kontrak Escrow tidak ditemukan.' };
    if (!canEmployerRequestRevision(contract.escrowStatus)) {
      return { ok: false as const, error: 'Revisi hanya dapat diminta saat hasil kerja sedang menunggu persetujuan.' };
    }
    const cleanNote = note.trim();
    if (cleanNote.length < 5) {
      return { ok: false as const, error: 'Mohon isi catatan revisi minimal 5 karakter.' };
    }

    const nowIso = new Date().toISOString();
    contract.escrowStatus = 'revision_requested';
    contract.revisionNotes = [...(contract.revisionNotes || []), { note: cleanNote, requestedAt: nowIso }];
    contract.updatedAt = nowIso;

    if (contract.opportunityId) {
      const opp = ws.opportunities.find((o) => o.id === contract.opportunityId);
      if (opp) opp.status = 'active';
    }

    const conv = ws.conversations.find((c) => c.contractId === contract.id);
    if (conv) {
      appendSystemMessage(
        ws,
        conv.id,
        `UMKM meminta revisi untuk "${contract.title}": ${cleanNote}`,
        contract.businessName
      );
    }

    saveState(sessionKey, ws);
    return { ok: true as const, contract, opportunities: ws.opportunities };
  },

  reportDispute(
    sessionKey: string,
    contractId: string,
    payload: {
      reportedByRole: 'employer' | 'talent';
      reason: string;
      chronology: string;
      evidenceFileName?: string;
      evidenceUrl?: string;
      chatTranscriptAttached: boolean;
      conversationId?: string;
    }
  ) {
    const ws = loadState(sessionKey);
    const contract = ws.contracts.find((c) => c.id === contractId);
    if (!contract) return { ok: false as const, error: 'Kontrak Escrow tidak ditemukan.' };
    if (!canFileDispute(contract.escrowStatus)) {
      return { ok: false as const, error: 'Laporan sengketa hanya bisa diajukan pada proyek aktif atau menunggu persetujuan.' };
    }
    if (!payload.reason.trim() || payload.chronology.trim().length < 10) {
      return { ok: false as const, error: 'Pilih alasan laporan dan jelaskan kronologi minimal 10 karakter.' };
    }

    const nowIso = new Date().toISOString();
    const conv = payload.conversationId
      ? ws.conversations.find((c) => c.id === payload.conversationId)
      : ws.conversations.find((c) => c.contractId === contract.id);

    const dispute: DisputeReport = {
      id: randomId('dsp'),
      contractId: contract.id,
      opportunityId: contract.opportunityId,
      reportedByRole: payload.reportedByRole,
      reason: payload.reason.trim(),
      chronology: payload.chronology.trim(),
      evidenceFileName: payload.evidenceFileName?.trim() || undefined,
      evidenceUrl: payload.evidenceUrl?.trim() || undefined,
      chatTranscriptAttached: payload.chatTranscriptAttached,
      conversationId: conv?.id,
      status: 'under_review',
      createdAt: nowIso,
    };

    contract.escrowStatus = 'disputed';
    contract.dispute = dispute;
    contract.updatedAt = nowIso;

    if (contract.opportunityId) {
      const opp = ws.opportunities.find((o) => o.id === contract.opportunityId);
      if (opp) opp.status = 'disputed';
    }

    if (conv) {
      appendSystemMessage(
        ws,
        conv.id,
        `[SENGKETA / DALAM PENINJAUAN] ${
          payload.reportedByRole === 'employer' ? 'UMKM' : 'Talenta'
        } mengajukan laporan: "${dispute.reason}". Dana Escrow dibekukan sementara hingga peninjauan selesai.${
          dispute.chatTranscriptAttached ? ' Riwayat Chat TiMu ditautkan sebagai bukti sah.' : ''
        }`
      );
    }

    saveState(sessionKey, ws);
    return { ok: true as const, contract, dispute, opportunities: ws.opportunities };
  },

  releaseContract(sessionKey: string, contractId: string) {
    const ws = loadState(sessionKey);
    const contract = ws.contracts.find((c) => c.id === contractId);
    if (!contract) return { ok: false as const, error: 'Kontrak Escrow tidak ditemukan.' };
    if (contract.escrowStatus === 'released') {
      return { ok: false as const, error: 'Dana Escrow sudah dicairkan sebelumnya.' };
    }
    if (!canEmployerApproveRelease(contract.escrowStatus)) {
      return {
        ok: false as const,
        error: 'Dana hanya dapat dicairkan setelah talenta mengunggah hasil kerja dan tidak dalam sengketa.',
      };
    }

    const nowIso = new Date().toISOString();
    contract.escrowStatus = 'released';
    contract.updatedAt = nowIso;

    if (contract.opportunityId) {
      const opp = ws.opportunities.find((o) => o.id === contract.opportunityId);
      if (opp) opp.status = 'completed';
    }

    ws.walletTransactions.unshift(
      {
        id: randomId('wtx'),
        talentId: contract.talentId,
        contractId: contract.id,
        type: 'escrow_release',
        description: `Pencairan Escrow (90%) - ${contract.title}`,
        amountMinor: contract.netTalentMinor,
        currency: contract.currency,
        status: 'available',
        createdAt: nowIso,
      },
      {
        id: randomId('wtx'),
        talentId: contract.talentId,
        contractId: contract.id,
        type: 'platform_fee',
        description: `Biaya Admin Platform (10%) - ${contract.title}`,
        amountMinor: contract.platformFeeMinor,
        currency: contract.currency,
        status: 'completed',
        createdAt: nowIso,
      }
    );

    const cand = ws.candidates.find((c) => c.publicProfile.userId === contract.talentId);
    const targetTalent = cand ? cand.publicProfile : ws.talentProfile;
    targetTalent.completedGigsCount += 1;
    targetTalent.expPoints += POST_PAYOUT_EXP_REWARD;
    targetTalent.tierLevel = getTierFromExp(targetTalent.expPoints).level;

    const validatedSkills = targetTalent.topSkills.length ? targetTalent.topSkills : ['Verified Skill'];

    const certificate: VerifiableCertificate = {
      id: randomId('cert'),
      verificationCode: generateVerificationCode(new Date().getFullYear(), Math.random().toString(36).slice(2, 8)),
      contractId: contract.id,
      talentId: contract.talentId,
      talentName: contract.talentName,
      employerId: contract.employerId,
      businessName: contract.businessName,
      projectTitle: contract.title,
      skillsValidated: validatedSkills,
      issuedAt: nowIso,
    };
    ws.certificates.unshift(certificate);

    const badge: SkillBadge = {
      id: randomId('badge'),
      talentId: contract.talentId,
      badgeName: `Verified ${targetTalent.careerField}`,
      careerField: targetTalent.careerField,
      earnedFromContractId: contract.id,
      awardedAt: nowIso,
    };
    ws.skillBadges.unshift(badge);

    const conv = ws.conversations.find((c) => c.contractId === contract.id);
    if (conv) {
      appendSystemMessage(
        ws,
        conv.id,
        `Proyek disetujui selesai! Dana Escrow cair ke ${contract.talentName} (+${POST_PAYOUT_EXP_REWARD} EXP) dan Sertifikat ${certificate.verificationCode} terbit.`,
        contract.businessName
      );
    }

    saveState(sessionKey, ws);
    return {
      ok: true as const,
      contract,
      certificate,
      badge,
      talentProfile: ws.talentProfile,
      blindTalents: buildCards(ws),
      opportunities: ws.opportunities,
      walletTransactions: ws.walletTransactions,
    };
  },

  withdrawWallet(sessionKey: string, amountMinor: number, currency: CurrencyCode, payoutDestination: string) {
    const ws = loadState(sessionKey);
    const available = ws.walletTransactions
      .filter((t) => t.currency === currency && t.type === 'escrow_release' && t.status === 'available')
      .reduce((acc, t) => acc + t.amountMinor, 0);
    const withdrawn = ws.walletTransactions
      .filter((t) => t.currency === currency && t.type === 'withdrawal')
      .reduce((acc, t) => acc + t.amountMinor, 0);
    if (amountMinor > Math.max(0, available - withdrawn)) {
      return { ok: false as const, error: 'Nominal penarikan melebihi saldo tersedia.' };
    }
    ws.walletTransactions.unshift({
      id: randomId('wtx'),
      talentId: ws.profile.id,
      type: 'withdrawal',
      description: `Penarikan ke ${payoutDestination.trim()}`,
      amountMinor,
      currency,
      status: 'completed',
      createdAt: new Date().toISOString(),
    });
    saveState(sessionKey, ws);
    return { ok: true as const, walletTransactions: ws.walletTransactions };
  },

  sandboxTopUpWallet(
    sessionKey: string,
    opts?: { amountMinor?: number; addTokens?: number }
  ) {
    const ws = loadState(sessionKey);
    if ((ws.profile.email || '').trim().toLowerCase() !== 'alwansuryadi25@gmail.com') {
      return {
        ok: false as const,
        error: 'Fitur top-up testing hanya diizinkan untuk akun testing yang terdaftar.',
      };
    }
    const rawAmount = opts?.amountMinor ?? 0;
    const addTokens = Math.max(0, Math.min(500, Math.floor(opts?.addTokens ?? 0)));
    const creditedMinor =
      rawAmount === 0 && addTokens === 0
        ? 1_000_000
        : Math.max(0, Math.min(10_000_000, Math.round(rawAmount)));
    const nowIso = new Date().toISOString();

    if (creditedMinor > 0) {
      ws.walletTransactions.unshift({
        id: randomId('wtx'),
        talentId: ws.profile.id,
        type: 'escrow_release',
        description: 'Top-Up Saldo Testing',
        amountMinor: creditedMinor,
        currency: 'IDR',
        status: 'available',
        createdAt: nowIso,
      });
    }
    if (addTokens > 0) {
      ws.employerProfile.tokenBalance += addTokens;
      ws.tokenLedger.unshift({
        id: randomId('tok'),
        employerId: ws.profile.id,
        delta: addTokens,
        reason: 'Top-Up Token Testing',
        referenceId: 'sandbox_topup',
        createdAt: nowIso,
      });
    }
    saveState(sessionKey, ws);
    return {
      ok: true as const,
      walletTransactions: ws.walletTransactions,
      employerProfile: ws.employerProfile,
      tokenLedger: ws.tokenLedger,
    };
  },

  buyTokenPack(sessionKey: string, packId: 'pack_1' | 'pack_5' | 'pack_15', currency: CurrencyCode) {
    const ws = loadState(sessionKey);
    const pack = TOKEN_PACKS.find((p) => p.id === packId);
    if (!pack) return { ok: false as const, error: 'Paket Token tidak valid.' };
    const price = getTokenPackPriceMinor(pack, currency);
    ws.employerProfile.tokenBalance += pack.tokens;
    ws.tokenLedger.unshift({
      id: randomId('tl'),
      employerId: ws.profile.id,
      delta: pack.tokens,
      reason: `Isi Token (${pack.tokens} Token · ${currency} ${price})`,
      referenceId: randomId('chk'),
      createdAt: new Date().toISOString(),
    });
    saveState(sessionKey, ws);
    return { ok: true as const, employerProfile: ws.employerProfile, tokenLedger: ws.tokenLedger };
  },

  activateSubscription(sessionKey: string, planType: PlanType, currency: CurrencyCode, targetRole: WorkspaceMode) {
    const ws = loadState(sessionKey);
    const amountMinor = getSubscriptionPriceMinor(planType, currency);
    const periodEnd = new Date(Date.now() + 30 * 86400000).toISOString();
    const subscription: SubscriptionRecord = {
      id: randomId('sub'),
      userId: ws.profile.id,
      planType,
      status: 'active',
      amountMinor,
      currency,
      currentPeriodEnd: periodEnd,
      providerSubscriptionId: randomId('sbx_sub'),
    };
    ws.subscriptions.unshift(subscription);

    if (planType === 'talent_premium') {
      ws.talentProfile.isPremium = true;
    } else if (planType === 'employer_premium') {
      ws.employerProfile.isPremium = true;
      ws.employerProfile.premiumExpiresAt = periodEnd;
      ws.employerProfile.tokenBalance += 5;
      ws.tokenLedger.unshift({
        id: randomId('tl'),
        employerId: ws.profile.id,
        delta: 5,
        reason: 'Bonus Token Prioritas UMKM',
        referenceId: subscription.id,
        createdAt: new Date().toISOString(),
      });
    } else if (planType === 'verification_badge') {
      if (targetRole === 'talent') ws.talentProfile.isVerified = true;
      else ws.employerProfile.isVerified = true;
    }

    saveState(sessionKey, ws);
    return {
      ok: true as const,
      subscription,
      talentProfile: ws.talentProfile,
      employerProfile: ws.employerProfile,
      tokenLedger: ws.tokenLedger,
    };
  },

  sendMessage(
    sessionKey: string,
    conversationId: string,
    body: string,
    options?: { attachmentUrl?: string; shareContactOptIn?: boolean; contactChannel?: 'whatsapp' | 'phone' }
  ) {
    const ws = loadState(sessionKey);
    const conv = ws.conversations.find((c) => c.id === conversationId);
    if (!conv) return { ok: false as const, error: 'Percakapan tidak ditemukan.' };
    const nowIso = new Date().toISOString();
    const senderName =
      ws.profile.activeMode === 'employer' ? ws.employerProfile.businessName : ws.profile.fullName;
    const message: ChatMessage = {
      id: randomId('msg'),
      conversationId,
      senderId: ws.profile.id,
      senderName,
      body: body.trim(),
      attachmentUrl: options?.attachmentUrl || undefined,
      sharedContactPayload: options?.shareContactOptIn
        ? {
            phone: ws.talentPhonePrivate,
            channel: options.contactChannel || 'whatsapp',
            consentedAt: nowIso,
          }
        : undefined,
      createdAt: nowIso,
    };
    ws.messagesByConversation[conversationId] = [
      ...(ws.messagesByConversation[conversationId] || []),
      message,
    ];
    conv.lastMessagePreview = message.body.slice(0, 120);
    conv.lastMessageAt = nowIso;
    saveState(sessionKey, ws);
    return { ok: true as const, message, conversation: conv };
  },
};
