export type WorkspaceMode = 'talent' | 'employer';
export type LocaleCode = 'en' | 'id';
export type CurrencyCode = 'USD' | 'IDR' | 'EUR' | 'GBP' | 'SGD';
export type ThemeMode = 'light' | 'dark';
export type DistanceUnit = 'km' | 'mi';

export type OpportunityType = 'escrow_gig' | 'part_time' | 'full_time';
export type WorkMode = 'remote' | 'onsite' | 'hybrid';
export type ApplicationStatus = 'applied' | 'shortlisted' | 'hired' | 'closed';

export type OpportunityStatus =
  | 'pending_payment'
  | 'open'
  | 'active'
  | 'awaiting_approval'
  | 'completed'
  | 'disputed'
  | 'closed';

export type EscrowStatus =
  | 'awaiting_acceptance'
  | 'pending_funding'
  | 'funded'
  | 'deliverable_submitted'
  | 'revision_requested'
  | 'released'
  | 'disputed'
  | 'refunded'
  | 'cancelled';

export type PlanType = 'talent_premium' | 'employer_premium' | 'verification_badge';

export interface RevisionRecord {
  note: string;
  requestedAt: string;
}

export interface DisputeReport {
  id: string;
  contractId: string;
  opportunityId?: string;
  reportedByRole: 'employer' | 'talent';
  reason: string;
  chronology: string;
  evidenceFileName?: string;
  evidenceUrl?: string;
  chatTranscriptAttached: boolean;
  conversationId?: string;
  status: 'under_review' | 'resolved';
  createdAt: string;
}

export type PlatformRole = 'user' | 'mediator' | 'admin';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string;
  activeMode: WorkspaceMode;
  platformRole?: PlatformRole;
  hasTalentProfile: boolean;
  hasEmployerProfile: boolean;
  easyMode?: boolean;
  countryCode: string;
  city: string;
  lat: number;
  lng: number;
  timezone: string;
  preferredCurrency: CurrencyCode;
  preferredLocale: LocaleCode;
  themePreference: ThemeMode;
  createdAt: string;
}

export interface TalentPublicProfile {
  userId: string;
  candidateCode: string;
  category: string;
  educationDetail: string;
  experienceSummary: string;
  hasNoFormalExperience: boolean;
  careerField: string;
  interests: string[];
  topSkills: string[];
  workModes: WorkMode[];
  bootcampHistory: string;
  portfolioUrl: string;
  linkedinUrl: string;
  city: string;
  countryCode: string;
  lat: number;
  lng: number;
  timezone: string;
  expPoints: number;
  tierLevel: number;
  firstQuestCompleted: boolean;
  profileCompletionExpAwarded?: boolean;
  isVerified: boolean;
  isPremium: boolean;
  openToWork?: boolean;
  completedGigsCount: number;
  avatarPalette: string;
  lastActiveAt?: string;
}

export interface TalentRevealedIdentity {
  userId: string;
  fullName: string;
  avatarUrl: string;
  headline: string;
}

export interface BlindTalentCardData {
  talent: TalentPublicProfile;
  isUnlocked: boolean;
  revealedIdentity?: TalentRevealedIdentity;
  distanceKm?: number;
  timezoneOverlapHours?: number;
  conversationId?: string;
  matchScore?: number;
  isRookieSpotlight?: boolean;
}

export interface EmployerProfile {
  userId: string;
  businessName: string;
  industry: string;
  city: string;
  countryCode: string;
  timezone: string;
  tokenBalance: number;
  isVerified: boolean;
  isPremium: boolean;
  premiumExpiresAt?: string;
}

export interface Opportunity {
  id: string;
  employerId: string;
  businessName: string;
  employerVerified: boolean;
  opportunityType: OpportunityType;
  title: string;
  description: string;
  deliverableScope: string;
  careerField: string;
  workMode: WorkMode;
  city: string;
  lat: number;
  lng: number;
  timezone: string;
  budgetMinor: number;
  currency: CurrencyCode;
  deadline: string;
  quotaTotal: number;
  quotaFilled: number;
  isPriority: boolean;
  status: OpportunityStatus;
  escrowFundedMinor?: number;
  escrowPaymentRef?: string;
  escrowPaidAt?: string;
  createdAt: string;
}

export interface Application {
  id: string;
  opportunityId: string;
  opportunityTitle: string;
  employerId: string;
  businessName: string;
  talentId: string;
  candidateCode: string;
  talentName?: string;
  talentHeadline?: string;
  talentEducation?: string;
  talentCity?: string;
  talentCareerField?: string;
  talentCompletedGigsCount?: number;
  talentAvatarUrl?: string;
  talentSkills: string[];
  talentTierLevel: number;
  talentVerified: boolean;
  pitch: string;
  portfolioLink: string;
  status: ApplicationStatus;
  createdAt: string;
}

export interface TokenLedgerEntry {
  id: string;
  employerId: string;
  delta: number;
  reason: string;
  referenceId: string;
  createdAt: string;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  planType: PlanType;
  status: 'active' | 'cancelled';
  amountMinor: number;
  currency: CurrencyCode;
  currentPeriodEnd: string;
  providerSubscriptionId: string;
}

export interface EscrowContract {
  id: string;
  opportunityId: string;
  employerId: string;
  businessName: string;
  talentId: string;
  talentName: string;
  title: string;
  scopeSummary: string;
  grossAmountMinor: number;
  platformFeeMinor: number;
  netTalentMinor: number;
  currency: CurrencyCode;
  escrowProvider: 'sandbox_simulator' | 'stripe_connect_express' | 'regional_psp';
  escrowStatus: EscrowStatus;
  providerPaymentIntentId: string;
  deliverableUrl: string;
  deliverableNote: string;
  deliverableSubmittedAt?: string;
  reviewDeadlineAt?: string;
  revisionNotes?: RevisionRecord[];
  dispute?: DisputeReport;
  createdAt: string;
  updatedAt: string;
}

export interface VerifiableCertificate {
  id: string;
  verificationCode: string;
  contractId: string;
  talentId: string;
  talentName: string;
  employerId: string;
  businessName: string;
  projectTitle: string;
  skillsValidated: string[];
  issuedAt: string;
  revokedAt?: string;
  revocationReason?: string;
}

export interface SkillBadge {
  id: string;
  talentId: string;
  badgeName: string;
  careerField: string;
  earnedFromContractId: string;
  awardedAt: string;
}

export interface Conversation {
  id: string;
  employerId: string;
  businessName: string;
  talentId: string;
  talentName: string;
  talentAvatarUrl: string;
  talentCandidateCode: string;
  contractId?: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  /** Set when the discussion was closed without agreement; sending is blocked. */
  closedAt?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  body: string;
  attachmentUrl?: string;
  sharedContactPayload?: {
    phone: string;
    channel: 'whatsapp' | 'phone';
    consentedAt: string;
  };
  readAt?: string;
  createdAt: string;
}

export interface WalletTransaction {
  id: string;
  talentId: string;
  contractId?: string;
  type: 'escrow_release' | 'platform_fee' | 'withdrawal';
  description: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: 'pending' | 'available' | 'completed' | 'failed';
  payoutDestination?: string;
  createdAt: string;
}

export interface ContactConsentStatusResponse {
  conversationId: string;
  status: string;
  channel: string;
  employerConsented: boolean;
  talentConsented: boolean;
  mutualUnlocked: boolean;
}

export interface SharedContactsResponse {
  conversationId: string;
  channel: string;
  employerPhone: string;
  talentPhone: string;
  whatsappDeepLink: string;
}

export interface FirstQuestDraft {
  fullName: string;
  phonePrivate: string;
  city: string;
  countryCode: string;
  timezone: string;
  workModes: WorkMode[];
  category: string;
  educationDetail: string;
  hasNoFormalExperience: boolean;
  experienceSummary: string;
  bootcampHistory: string;
  interests: string[];
  careerField: string;
  topSkills: string[];
  portfolioUrl: string;
}

export interface AdminDailyVolumePoint {
  date: string;
  settledMinor: number;
  escrowLockedMinor: number;
  txCount: number;
}

export interface AdminOverviewStats {
  totalUsers: number;
  openOpportunities: number;
  fundedContractsCount: number;
  lockedEscrowMinor: number;
  openDisputesCount: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsMinor: number;
  failedWebhooksCount: number;
  dailyVolume7d: AdminDailyVolumePoint[];
}

export interface AdminDisputeItem {
  id: string;
  contractId: string;
  opportunityId: string;
  contractTitle: string;
  grossAmountMinor: number;
  currency: CurrencyCode;
  escrowStatus: EscrowStatus;
  employerId: string;
  businessName: string;
  talentId: string;
  talentName: string;
  reportedByUserId: string;
  reportedByRole: 'employer' | 'talent';
  reason: string;
  chronology: string;
  evidenceFileName?: string;
  evidenceS3Key?: string;
  evidenceUrl?: string;
  chatTranscriptAttached: boolean;
  conversationId?: string;
  status: 'under_review' | 'resolved';
  resolutionOutcome?: 'release_to_talent' | 'refund_to_employer' | 'split_settlement';
  resolutionNote?: string;
  talentPayoutMinor?: number;
  employerRefundMinor?: number;
  resolvedAt?: string;
  createdAt: string;
}

export interface AdminWithdrawalItem {
  id: string;
  talentId: string;
  talentName: string;
  contractId?: string;
  description: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: 'pending' | 'available' | 'completed' | 'failed';
  payoutDestination?: string;
  createdAt: string;
}

export interface AdminUserItem {
  id: string;
  email?: string;
  fullName: string;
  platformRole: PlatformRole;
  activeMode: WorkspaceMode;
  hasTalentProfile: boolean;
  hasEmployerProfile: boolean;
  city: string;
  tokenBalance: number;
  createdAt: string;
}

export interface AdminAuditLogItem {
  seqId: number;
  actorUserId?: string;
  actorRole?: string;
  entityType: string;
  entityId: string;
  action: string;
  prevHash: string;
  entryHash: string;
  occurredAtWib: string;
  chainKey?: string;
}

export type LegalEntityType = 'individual' | 'company_pt' | 'company_cv';

export interface ComplianceFlags {
  directPayoutMode: boolean;
  enablePmk37Pph22: boolean;
  isPkpPpnEnabled: boolean;
  pjpProvider: string;
  pjpIsSandbox: boolean;
}

export interface ComplianceProfile {
  legalEntityType: LegalEntityType;
  nikNpwpMasked?: string;
  hasTaxAddress: boolean;
  payoutBankCode?: string;
  payoutAccountMasked?: string;
  payoutAccountHolderName?: string;
  pmk37Under500mDeclared: boolean;
  pmk37DeclarationS3Key?: string;
  pmk37SkbS3Key?: string;
  annualGrossMinor: number;
  flags: ComplianceFlags;
}

export interface PayoutLedgerItem {
  id: string;
  contractId: string;
  provider: string;
  providerPayoutId?: string;
  grossAmountMinor: number;
  platformFeeMinor: number;
  pph22WithheldMinor: number;
  ppnOnFeeMinor: number;
  netTalentMinor: number;
  currency: CurrencyCode;
  destinationMasked?: string;
  status: 'queued' | 'disbursed' | 'failed' | 'requires_bank_details';
  failureReason?: string;
  createdAt: string;
  disbursedAt?: string;
}

export interface ContractTaxDocuments {
  contractId: string;
  contractTitle: string;
  contractType: string;
  escrowStatus: string;
  currency: CurrencyCode;
  issuedAt: string;
  clickwrapVersion?: string;
  clickwrapSummaryHash?: string;
  talentServiceInvoice: {
    documentNumber: string;
    issuerName: string;
    issuerEntityType: string;
    issuerTaxIdMasked?: string;
    recipientName: string;
    recipientEntityType: string;
    recipientTaxIdMasked?: string;
    grossServiceMinor: number;
    pph22WithheldMinor: number;
    netAfterTaxMinor: number;
    taxGuidanceNote: string;
  };
  platformFeeReceipt: {
    documentNumber: string;
    issuerName: string;
    recipientName: string;
    feeBaseMinor: number;
    dppNilaiLainMinor: number;
    ppnMinor: number;
    totalWithPpnMinor: number;
    isPkpActive: boolean;
    vatNote: string;
  };
  psak115Note: string;
}
