import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getDictionary, type Dictionary } from '../lib/i18n';
import {
  DEMO_PRESET_ACCOUNTS,
  canAccessWorkspaceMode,
  findDemoPresetAccount,
  resolveInitialRoleFlags,
  type DemoPresetAccount,
  type DemoPresetId,
} from '../lib/domain';
import { IS_DEMO_MODE } from '../lib/env';
import { runMidtransCheckout } from '../lib/midtransSnap';
import type { HumanVerificationPayload } from '../components/HumanVerificationBox';

type LocalWorkspaceEngine = typeof import('../lib/localWorkspaceEngine')['localWorkspaceEngine'];
let cachedLocalEngine: LocalWorkspaceEngine | null = null;
async function loadLocalEngine(): Promise<LocalWorkspaceEngine | null> {
  if (!IS_DEMO_MODE) return null;
  if (cachedLocalEngine) return cachedLocalEngine;
  const mod = await import('../lib/localWorkspaceEngine');
  cachedLocalEngine = mod.localWorkspaceEngine;
  return cachedLocalEngine;
}
import type {
  Application,
  ApplicationStatus,
  BlindTalentCardData,
  ChatMessage,
  ContactConsentStatusResponse,
  Conversation,
  CurrencyCode,
  DistanceUnit,
  EmployerProfile,
  EscrowContract,
  FirstQuestDraft,
  LocaleCode,
  Opportunity,
  OpportunityType,
  PlanType,
  SharedContactsResponse,
  SkillBadge,
  SubscriptionRecord,
  TalentPublicProfile,
  ThemeMode,
  TokenLedgerEntry,
  UserProfile,
  VerifiableCertificate,
  WalletTransaction,
  WorkMode,
  WorkspaceMode,
} from '../types/timu';

interface PaymentProvidersSummary {
  isSandbox: boolean;
  internationalProvider: string;
  regionalProvider: string;
  midtransClientKey?: string;
  asyncSnap?: boolean;
}

interface WorkspaceContextValue {
  accountEmail: string | null;
  accessToken: string | null;
  authReady: boolean;
  remoteBackendAvailable: boolean;
  isDemoWorkspace: boolean;
  demoBannerDismissed: boolean;
  dismissDemoBanner: () => void;
  loading: boolean;
  error: string | null;
  retryLoad: () => Promise<void>;

  locale: LocaleCode;
  setLocale: (loc: LocaleCode) => void;
  dict: Dictionary;
  currency: CurrencyCode;
  setCurrency: (cur: CurrencyCode) => void;
  distanceUnit: DistanceUnit;
  setDistanceUnit: (u: DistanceUnit) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  easyMode: boolean;
  toggleEasyMode: () => void;
  setEasyModeDirect: (enabled: boolean) => void;

  profile: UserProfile | null;
  talentProfile: TalentPublicProfile | null;
  employerProfile: EmployerProfile | null;
  blindTalents: BlindTalentCardData[];
  opportunities: Opportunity[];
  applications: Application[];
  tokenLedger: TokenLedgerEntry[];
  subscriptions: SubscriptionRecord[];
  contracts: EscrowContract[];
  certificates: VerifiableCertificate[];
  skillBadges: SkillBadge[];
  conversations: Conversation[];
  messagesByConversation: Record<string, ChatMessage[]>;
  walletTransactions: WalletTransaction[];
  paymentProviders: PaymentProvidersSummary;

  activeMode: WorkspaceMode;
  switchMode: (mode: WorkspaceMode) => Promise<boolean>;
  activateRole: (payload: {
    role: WorkspaceMode;
    businessName?: string;
    industry?: string;
    city?: string;
    timezone?: string;
    fullName?: string;
    category?: string;
    careerField?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  signInWithAccount: (payload: {
    fullName?: string;
    email: string;
    password?: string;
    role?: WorkspaceMode;
    isSignup?: boolean;
    birthYear?: number;
    businessName?: string;
    industry?: string;
    humanVerification?: HumanVerificationPayload | null;
  }) => Promise<{
    ok: boolean;
    activeMode?: WorkspaceMode;
    isDualMode?: boolean;
    requiresEmailVerification?: boolean;
    email?: string;
    message?: string;
    devOtpCode?: string;
    error?: string;
  }>;
  verifyEmailOtp: (
    email: string,
    code: string,
    preferredMode?: WorkspaceMode
  ) => Promise<{ ok: boolean; activeMode?: WorkspaceMode; isDualMode?: boolean; error?: string }>;
  resendEmailOtp: (
    email: string
  ) => Promise<{ ok: boolean; message?: string; devOtpCode?: string; error?: string }>;
  signInWithGoogle: (
    idToken: string,
    preferredMode?: WorkspaceMode
  ) => Promise<{ ok: boolean; activeMode?: WorkspaceMode; isDualMode?: boolean; error?: string }>;
  requestPasswordReset: (
    email: string,
    humanVerification?: HumanVerificationPayload | null
  ) => Promise<{ ok: boolean; message?: string; devOtpCode?: string; error?: string }>;
  resetPasswordWithOtp: (
    email: string,
    code: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  demoPresets: readonly DemoPresetAccount[];
  signInWithDemoPreset: (
    presetId: DemoPresetId,
    preferredMode?: WorkspaceMode
  ) => Promise<{ ok: boolean; activeMode: WorkspaceMode; isDualMode: boolean; error?: string }>;
  enterDemoWorkspace: (mode: WorkspaceMode) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; message?: string; error?: string }>;

  completeFirstQuest: (draft: FirstQuestDraft) => Promise<{ ok: boolean; error?: string }>;
  saveTalentProfile: (payload: {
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
  }) => Promise<{ ok: boolean; expAwarded?: number; error?: string }>;
  setOpenToWork: (open: boolean) => Promise<{ ok: boolean; error?: string }>;
  uploadProfileAvatar: (file: File) => Promise<{ ok: boolean; avatarUrl?: string; error?: string }>;
  removeProfileAvatar: () => Promise<{ ok: boolean; error?: string }>;
  saveEmployerProfile: (payload: {
    businessName: string;
    industry: string;
    city: string;
    timezone: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  unlockTalent: (
    talentId: string
  ) => Promise<{ ok: boolean; card?: BlindTalentCardData; conversationId?: string; error?: string }>;
  refundUnlockNoDeal: (
    conversationId: string
  ) => Promise<{ ok: boolean; refundedTokens?: number; error?: string }>;
  publishOpportunity: (payload: {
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
  }) => Promise<{ ok: boolean; opportunity?: Opportunity; error?: string }>;
  confirmOpportunityEscrow: (
    opportunityId: string
  ) => Promise<{ ok: boolean; opportunity?: Opportunity; insufficientTokens?: boolean; error?: string }>;
  cancelOpportunityWithRefund: (
    opportunityId: string
  ) => Promise<{ ok: boolean; refundedMinor?: number; error?: string }>;
  toggleOpportunityPriority: (
    opportunityId: string,
    isPriority: boolean
  ) => Promise<{ ok: boolean; opportunity?: Opportunity; error?: string }>;
  deleteOpportunity: (
    opportunityId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  applyToOpportunity: (
    opportunityId: string,
    pitch: string,
    portfolioLink: string
  ) => Promise<{ ok: boolean; error?: string }>;
  openApplicantChat: (
    applicationId: string
  ) => Promise<{ ok: boolean; conversationId?: string; error?: string }>;
  updateApplicationStatus: (
    applicationId: string,
    status: ApplicationStatus
  ) => Promise<{ ok: boolean; conversationId?: string; error?: string }>;
  fundContract: (payload: {
    conversationId?: string;
    opportunityId?: string;
    talentId: string;
    title: string;
    scopeSummary: string;
    grossAmountMinor: number;
    currency: CurrencyCode;
    clickwrapAccepted?: boolean;
  }) => Promise<{ ok: boolean; contract?: EscrowContract; error?: string }>;
  acceptContract: (contractId: string) => Promise<{ ok: boolean; contract?: EscrowContract; error?: string }>;
  declineContract: (contractId: string) => Promise<{ ok: boolean; contract?: EscrowContract; error?: string }>;
  payContract: (contractId: string) => Promise<{ ok: boolean; contract?: EscrowContract; error?: string }>;
  submitDeliverable: (
    contractId: string,
    deliverableUrl: string,
    deliverableNote: string,
    deliverableS3Key?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  uploadContractDeliverable: (
    contractId: string,
    file: File
  ) => Promise<{ ok: boolean; s3Key?: string; error?: string }>;
  getDeliverableVaultPreview: (contractId: string) => Promise<{
    ok: boolean;
    previewUrl?: string | null;
    hasMasterFile?: boolean;
    masterUnlocked?: boolean;
    isWatermarked?: boolean;
    error?: string;
  }>;
  getDeliverableVaultDownload: (
    contractId: string
  ) => Promise<{ ok: boolean; downloadUrl?: string; error?: string }>;
  requestRevision: (contractId: string, note: string) => Promise<{ ok: boolean; error?: string }>;
  reportDispute: (
    contractId: string,
    payload: {
      reportedByRole: 'employer' | 'talent';
      reason: string;
      chronology: string;
      evidenceFileName?: string;
      evidenceUrl?: string;
      evidenceS3Key?: string;
      chatTranscriptAttached: boolean;
      conversationId?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  releaseContract: (
    contractId: string
  ) => Promise<{ ok: boolean; certificate?: VerifiableCertificate; error?: string }>;
  submitContractReview: (
    contractId: string,
    rating: number,
    comment: string
  ) => Promise<{ ok: boolean; error?: string }>;
  withdrawWallet: (
    amountMinor: number,
    currency: CurrencyCode,
    payoutDestination: string
  ) => Promise<{ ok: boolean; error?: string }>;
  sandboxTopUpWallet: (opts?: {
    amountMinor?: number;
    addTokens?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  buyTokenPack: (
    packId: 'pack_1' | 'pack_5' | 'pack_15',
    currency: CurrencyCode
  ) => Promise<{ ok: boolean; error?: string }>;
  activateSubscription: (
    planType: PlanType,
    currency: CurrencyCode,
    targetRole: WorkspaceMode
  ) => Promise<{ ok: boolean; error?: string }>;
  sendMessage: (
    conversationId: string,
    body: string,
    options?: {
      attachmentUrl?: string;
      attachmentS3Key?: string;
      shareContactOptIn?: boolean;
      contactChannel?: 'whatsapp' | 'phone';
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  grantContactConsent: (
    conversationId: string,
    channel?: 'whatsapp' | 'phone'
  ) => Promise<{ ok: boolean; consent?: ContactConsentStatusResponse; error?: string }>;
  revokeContactConsent: (
    conversationId: string
  ) => Promise<{ ok: boolean; consent?: ContactConsentStatusResponse; error?: string }>;
  fetchSharedContacts: (
    conversationId: string
  ) => Promise<{ ok: boolean; contacts?: SharedContactsResponse; error?: string }>;
  presignAndUploadFile: (
    file: File,
    folder: 'deliverables' | 'disputes' | 'attachments',
    referenceId?: string
  ) => Promise<{ ok: boolean; s3Key?: string; uploadUrl?: string; error?: string }>;
  joinConversationSocket: (conversationId: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const TOKEN_STORAGE_KEY = 'timu_access_token';
const ACCOUNT_STORAGE_KEY = 'timu_account_v1';

function getOrCreateSessionId(): string {
  try {
    const existing = sessionStorage.getItem('timu_session_id');
    if (existing) return existing;
    const generated = `sess_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem('timu_session_id', generated);
    return generated;
  } catch {
    return 'demo_default';
  }
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function fetchJsonSafe(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; isJson: boolean; data: any }> {
  try {
    const res = await fetch(input, {
      credentials: 'include',
      ...init,
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawText = await res.text();
    const trimmed = rawText.trim();
    if (!contentType.includes('application/json') || !trimmed || trimmed.startsWith('<')) {
      return { ok: false, status: res.status, isJson: false, data: null };
    }
    const data = JSON.parse(trimmed);
    return { ok: res.ok, status: res.status, isJson: true, data };
  } catch {
    return { ok: false, status: 0, isJson: false, data: null };
  }
}

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [accountEmail, setAccountEmail] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { email?: string };
      return typeof parsed.email === 'string' && parsed.email.includes('@') ? parsed.email : null;
    } catch {
      return null;
    }
  });
  const [accessToken, setAccessToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [authReady] = useState(true);
  const [sessionId, setSessionId] = useState<string>(() => getOrCreateSessionId());
  const [demoBannerDismissed, setDemoBannerDismissed] = useState(false);
  const [remoteBackendAvailable, setRemoteBackendAvailable] = useState<boolean>(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const locale: LocaleCode = 'id';
  const currency: CurrencyCode = 'IDR';
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>('km');
  const theme: ThemeMode = 'light';
  const [easyMode, setEasyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('timu_easy_mode') === 'true';
    } catch {
      return false;
    }
  });

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [talentProfile, setTalentProfile] = useState<TalentPublicProfile | null>(null);
  const [employerProfile, setEmployerProfile] = useState<EmployerProfile | null>(null);
  const [blindTalents, setBlindTalents] = useState<BlindTalentCardData[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [tokenLedger, setTokenLedger] = useState<TokenLedgerEntry[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [contracts, setContracts] = useState<EscrowContract[]>([]);
  const [certificates, setCertificates] = useState<VerifiableCertificate[]>([]);
  const [skillBadges, setSkillBadges] = useState<SkillBadge[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messagesByConversation, setMessagesByConversation] = useState<Record<string, ChatMessage[]>>({});
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [paymentProviders, setPaymentProviders] = useState<PaymentProvidersSummary>({
    isSandbox: true,
    internationalProvider: 'Sandbox Payment Simulator',
    regionalProvider: 'Sandbox Payment Simulator',
  });

  const wsRef = useRef<WebSocket | null>(null);
  const joinedRoomsRef = useRef<Set<string>>(new Set());
  const backendModeRef = useRef<'remote' | 'local'>('remote');
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const accessTokenRef = useRef<string | null>(accessToken);
  const accountEmailRef = useRef<string | null>(accountEmail);
  const paymentProvidersRef = useRef<PaymentProvidersSummary>(paymentProviders);
  const easyModeRef = useRef<boolean>(easyMode);

  useEffect(() => {
    accessTokenRef.current = accessToken;
  }, [accessToken]);

  useEffect(() => {
    accountEmailRef.current = accountEmail;
  }, [accountEmail]);

  useEffect(() => {
    paymentProvidersRef.current = paymentProviders;
  }, [paymentProviders]);

  useEffect(() => {
    easyModeRef.current = easyMode;
  }, [easyMode]);

  const activeSessionKey = sessionId;

  const storeAccessToken = useCallback((token: string | null) => {
    accessTokenRef.current = token;
    setAccessToken(token);
    try {
      if (token) {
        sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const buildHeaders = useCallback(
    (tokenOverride?: string | null, withIdempotency = false): Record<string, string> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-timu-session': activeSessionKey,
      };
      const tok = tokenOverride !== undefined ? tokenOverride : accessTokenRef.current;
      if (tok) {
        headers.Authorization = `Bearer ${tok}`;
      }
      if (withIdempotency) {
        headers['Idempotency-Key'] = createIdempotencyKey();
      }
      return headers;
    },
    [activeSessionKey]
  );

  // Singleflight access token rotation via HttpOnly refresh cookie (`timu_rt`)
  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }
    const promise = (async () => {
      const res = await fetchJsonSafe('/api/auth/refresh', { method: 'POST' });
      if (res.ok && res.isJson && typeof res.data?.token === 'string') {
        storeAccessToken(res.data.token);
        return res.data.token as string;
      }
      if (res.status === 401 || res.status === 403) {
        storeAccessToken(null);
      }
      return null;
    })().finally(() => {
      refreshPromiseRef.current = null;
    });
    refreshPromiseRef.current = promise;
    return promise;
  }, [storeAccessToken]);

  const apiCall = useCallback(
    async (
      url: string,
      options: { method?: string; body?: unknown; idempotent?: boolean } = {}
    ): Promise<{ ok: boolean; status: number; isJson: boolean; data: any }> => {
      const idempotencyKey = options.idempotent ? createIdempotencyKey() : undefined;
      const runOnce = (tok?: string | null) => {
        const headers = buildHeaders(tok, false);
        if (idempotencyKey) {
          headers['Idempotency-Key'] = idempotencyKey;
        }
        return fetchJsonSafe(url, {
          method: options.method || 'GET',
          headers,
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        });
      };

      const first = await runOnce();
      if (first.status === 401 && accessTokenRef.current) {
        const nextTok = await refreshAccessToken();
        if (nextTok) {
          return runOnce(nextTok);
        }
      }
      return first;
    },
    [buildHeaders, refreshAccessToken]
  );

  // Lock light theme, Indonesian locale, and IDR currency
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.classList.remove('dark');
    document.documentElement.lang = 'id';
    try {
      localStorage.removeItem('timu_theme');
      localStorage.removeItem('timu_locale');
      localStorage.removeItem('timu_currency');
    } catch {
      // ignore storage errors
    }
  }, []);

  // Sync Easy Mode (+20% font scale & spacing) to documentElement
  useEffect(() => {
    document.documentElement.setAttribute('data-easy-mode', easyMode ? 'true' : 'false');
    if (easyMode) {
      document.documentElement.classList.add('easy-mode');
    } else {
      document.documentElement.classList.remove('easy-mode');
    }
    try {
      localStorage.setItem('timu_easy_mode', easyMode ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }, [easyMode]);

  const toggleTheme = useCallback(() => {
    // Dark mode is disabled; TiMu uses Warm Editorial Light Mode only.
  }, []);

  const toggleEasyMode = useCallback(() => {
    const next = !easyModeRef.current;
    easyModeRef.current = next;
    setEasyMode(next);
    try {
      localStorage.setItem('timu_easy_mode', next ? 'true' : 'false');
    } catch {
      // ignore
    }
    if (backendModeRef.current === 'remote') {
      void apiCall('/api/workspace/preferences', {
        method: 'POST',
        body: { easyMode: next },
      });
    }
  }, [apiCall]);

  const setEasyModeDirect = useCallback((enabled: boolean) => {
    setEasyMode(enabled);
  }, []);

  const setLocale = useCallback((_loc: LocaleCode) => {
    // Locked to Bahasa Indonesia ('id').
  }, []);

  const setCurrency = useCallback((_cur: CurrencyCode) => {
    // Locked to IDR.
  }, []);

  const applyWorkspacePayload = useCallback((data: any) => {
    setProfile(data.profile);
    try {
      const explicitPref = localStorage.getItem('timu_easy_mode');
      if (explicitPref === null && typeof data.profile?.easyMode === 'boolean' && data.profile.easyMode) {
        easyModeRef.current = true;
        setEasyMode(true);
      }
    } catch {
      // ignore
    }
    setTalentProfile(data.talentProfile);
    setEmployerProfile(data.employerProfile);
    setBlindTalents(data.blindTalents || []);
    setOpportunities(data.opportunities || []);
    setApplications(data.applications || []);
    setTokenLedger(data.tokenLedger || []);
    setSubscriptions(data.subscriptions || []);
    setContracts(data.contracts || []);
    setCertificates(data.certificates || []);
    setSkillBadges(data.skillBadges || []);
    setConversations(data.conversations || []);
    setMessagesByConversation(data.messagesByConversation || {});
    setWalletTransactions(data.walletTransactions || []);
    if (data.paymentProviders) setPaymentProviders(data.paymentProviders);
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (!IS_DEMO_MODE && !accessTokenRef.current) {
      if (accountEmailRef.current) {
        const refreshed = await refreshAccessToken();
        if (!refreshed) {
          setAccountEmail(null);
          setProfile(null);
          try {
            localStorage.removeItem(ACCOUNT_STORAGE_KEY);
          } catch {
            // ignore
          }
          setLoading(false);
          return;
        }
      } else {
        setLoading(false);
        return;
      }
    }
    try {
      const result = await apiCall('/api/workspace');
      if (result.ok && result.isJson && result.data?.profile) {
        backendModeRef.current = 'remote';
        setRemoteBackendAvailable(true);
        applyWorkspacePayload(result.data);
      } else if (IS_DEMO_MODE) {
        const localEngine = await loadLocalEngine();
        if (localEngine) {
          backendModeRef.current = 'local';
          setRemoteBackendAvailable(false);
          const localData = localEngine.getWorkspaceSnapshot(activeSessionKey);
          applyWorkspacePayload(localData);
        }
      } else {
        backendModeRef.current = 'remote';
        setRemoteBackendAvailable(result.status !== 0);
        if (result.status === 401) {
          storeAccessToken(null);
          setAccountEmail(null);
          setProfile(null);
          try {
            localStorage.removeItem(ACCOUNT_STORAGE_KEY);
          } catch {
            // ignore
          }
        } else {
          setError('Gagal memuat ruang kerja dari server TiMu.');
        }
      }
    } catch {
      if (IS_DEMO_MODE) {
        const localEngine = await loadLocalEngine();
        if (localEngine) {
          backendModeRef.current = 'local';
          setRemoteBackendAvailable(false);
          const localData = localEngine.getWorkspaceSnapshot(activeSessionKey);
          applyWorkspacePayload(localData);
        }
      } else {
        backendModeRef.current = 'remote';
        setRemoteBackendAvailable(false);
        setError('Gagal terhubung ke server TiMu.');
      }
    } finally {
      setLoading(false);
    }
  }, [activeSessionKey, apiCall, applyWorkspacePayload, refreshAccessToken, storeAccessToken]);

  useEffect(() => {
    if (authReady) {
      void loadWorkspace();
    }
  }, [authReady, loadWorkspace]);

  // Real-time WebSocket connection when live Rust backend is reachable (OAuth 2.1 auth frame)
  useEffect(() => {
    if (typeof window === 'undefined' || !remoteBackendAvailable) return;
    let active = true;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (!active) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const query = accessToken ? '' : `?session=${encodeURIComponent(activeSessionKey)}`;
        const socket = new WebSocket(`${proto}//${window.location.host}/ws${query}`);
        wsRef.current = socket;

        socket.onopen = () => {
          if (accessToken) {
            socket.send(JSON.stringify({ type: 'auth', token: accessToken }));
          }
          for (const roomId of joinedRoomsRef.current) {
            socket.send(JSON.stringify({ type: 'room:join', conversationId: roomId }));
          }
        };

        socket.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data) as {
              type?: string;
              message?: ChatMessage;
              contract?: EscrowContract;
              certificate?: VerifiableCertificate;
            };
            if (payload.type === 'auth:ok') {
              for (const roomId of joinedRoomsRef.current) {
                socket.send(JSON.stringify({ type: 'room:join', conversationId: roomId }));
              }
            }
            if (payload.type === 'message:created' && payload.message) {
              const msg = payload.message;
              setMessagesByConversation((prev) => {
                const list = prev[msg.conversationId] || [];
                if (list.some((m) => m.id === msg.id)) return prev;
                return { ...prev, [msg.conversationId]: [...list, msg] };
              });
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === msg.conversationId
                    ? { ...c, lastMessagePreview: msg.body.slice(0, 120), lastMessageAt: msg.createdAt }
                    : c
                )
              );
            }
            if (payload.contract) {
              const updatedContract = payload.contract;
              setContracts((prev) => {
                const exists = prev.some((c) => c.id === updatedContract.id);
                return exists
                  ? prev.map((c) => (c.id === updatedContract.id ? updatedContract : c))
                  : [updatedContract, ...prev];
              });
            }
            if (payload.certificate) {
              const cert = payload.certificate;
              setCertificates((prev) => (prev.some((c) => c.id === cert.id) ? prev : [cert, ...prev]));
            }
          } catch {
            // ignore invalid frames
          }
        };

        socket.onerror = () => {
          // Handled cleanly in onclose
        };

        socket.onclose = () => {
          if (active && backendModeRef.current === 'remote') {
            reconnectTimer = window.setTimeout(connect, 4000);
          }
        };
      } catch {
        // Ignore websocket construction issues
      }
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [accessToken, activeSessionKey, remoteBackendAvailable]);

  const joinConversationSocket = useCallback((conversationId: string) => {
    joinedRoomsRef.current.add(conversationId);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'room:join', conversationId }));
    }
  }, []);

  const completeAsyncMidtransCheckout = useCallback(
    async (
      info: { orderId?: string; status?: string; snapToken?: string; redirectUrl?: string } | undefined
    ) => {
      if (!info || (!info.snapToken && !info.redirectUrl) || info.status !== 'pending') {
        return { settled: true, pending: false };
      }
      const res = await runMidtransCheckout({
        snapToken: info.snapToken,
        redirectUrl: info.redirectUrl,
        orderId: info.orderId,
        clientKey: paymentProvidersRef.current.midtransClientKey,
        isSandbox: paymentProvidersRef.current.isSandbox,
        pollStatus: async (oid) => {
          const r = await apiCall(`/api/payments/${encodeURIComponent(oid)}/status`);
          return r.ok && r.isJson ? (r.data as { status: string }) : null;
        },
      });
      await loadWorkspace();
      return res;
    },
    [apiCall, loadWorkspace]
  );

  const persistRoleFlagsForEmail = useCallback(
    (email: string, flags: { hasTalentProfile: boolean; hasEmployerProfile: boolean }) => {
      try {
        const raw = localStorage.getItem('timu_account_roles_v1');
        const map = raw
          ? (JSON.parse(raw) as Record<string, { hasTalentProfile: boolean; hasEmployerProfile: boolean }>)
          : {};
        map[email.trim().toLowerCase()] = flags;
        localStorage.setItem('timu_account_roles_v1', JSON.stringify(map));
      } catch {
        // ignore storage errors
      }
    },
    []
  );

  const readSavedRoleFlagsForEmail = useCallback(
    (email: string): { hasTalentProfile: boolean; hasEmployerProfile: boolean } | null => {
      try {
        const raw = localStorage.getItem('timu_account_roles_v1');
        if (!raw) return null;
        const map = JSON.parse(raw) as Record<
          string,
          { hasTalentProfile: boolean; hasEmployerProfile: boolean }
        >;
        const entry = map[email.trim().toLowerCase()];
        if (
          entry &&
          typeof entry.hasTalentProfile === 'boolean' &&
          typeof entry.hasEmployerProfile === 'boolean'
        ) {
          return entry;
        }
        return null;
      } catch {
        return null;
      }
    },
    []
  );

  const switchMode = useCallback(
    async (mode: WorkspaceMode) => {
      if (profile && !canAccessWorkspaceMode(profile, mode)) {
        return false;
      }
      setProfile((prev) => (prev ? { ...prev, activeMode: mode } : prev));
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (localEngine) {
          const res = localEngine.updateActiveMode(activeSessionKey, mode);
          setProfile(res.profile);
        }
        return true;
      }
      try {
        const res = await apiCall('/api/workspace/preferences', {
          method: 'POST',
          body: { activeMode: mode },
        });
        if (res.ok && res.data?.profile) {
          setProfile(res.data.profile);
        }
      } catch {
        // optimistic state already updated
      }
      return true;
    },
    [activeSessionKey, apiCall, profile]
  );

  const activateRole = useCallback(
    async (payload: {
      role: WorkspaceMode;
      businessName?: string;
      industry?: string;
      city?: string;
      timezone?: string;
      fullName?: string;
      category?: string;
      careerField?: string;
    }) => {
      const applyResult = (data: {
        profile: UserProfile;
        employerProfile?: EmployerProfile;
        talentProfile?: TalentPublicProfile;
        tokenLedger?: TokenLedgerEntry[];
      }) => {
        setProfile(data.profile);
        if (data.employerProfile) setEmployerProfile(data.employerProfile);
        if (data.talentProfile) setTalentProfile(data.talentProfile);
        if (data.tokenLedger) setTokenLedger(data.tokenLedger);
        if (accountEmail) {
          persistRoleFlagsForEmail(accountEmail, {
            hasTalentProfile: data.profile.hasTalentProfile,
            hasEmployerProfile: data.profile.hasEmployerProfile,
          });
        }
      };

      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.activateRole(activeSessionKey, payload);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyResult(localRes);
        return { ok: true };
      }

      try {
        const res = await apiCall('/api/workspace/activate-role', {
          method: 'POST',
          body: payload,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.activateRole(activeSessionKey, payload);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyResult(localRes);
          return { ok: true };
        }
        if (!res.ok) {
          return { ok: false, error: res.data?.error || 'Gagal mengaktifkan mode baru.' };
        }
        applyResult(res.data);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.activateRole(activeSessionKey, payload);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyResult(localRes);
        return { ok: true };
      }
    },
    [accountEmail, activeSessionKey, apiCall, persistRoleFlagsForEmail]
  );

  const finalizeSignedInProfile = useCallback(
    async (token: string, nextProfile: UserProfile, preferredMode?: WorkspaceMode) => {
      setError(null);
      storeAccessToken(token);
      setAccountEmail(nextProfile.email);
      try {
        localStorage.setItem(
          ACCOUNT_STORAGE_KEY,
          JSON.stringify({ email: nextProfile.email, fullName: nextProfile.fullName })
        );
      } catch {
        // ignore
      }
      persistRoleFlagsForEmail(nextProfile.email, {
        hasTalentProfile: nextProfile.hasTalentProfile,
        hasEmployerProfile: nextProfile.hasEmployerProfile,
      });

      if (nextProfile.easyMode) {
        setEasyMode(true);
      }

      if (
        preferredMode &&
        preferredMode !== nextProfile.activeMode &&
        canAccessWorkspaceMode(nextProfile, preferredMode)
      ) {
        await fetchJsonSafe('/api/workspace/preferences', {
          method: 'POST',
          headers: buildHeaders(token, false),
          body: JSON.stringify({ activeMode: preferredMode }),
        });
        nextProfile = { ...nextProfile, activeMode: preferredMode };
      }

      setProfile(nextProfile);

      const wsRes = await fetchJsonSafe('/api/workspace', {
        headers: buildHeaders(token, false),
      });
      if (wsRes.ok && wsRes.isJson && wsRes.data?.profile) {
        backendModeRef.current = 'remote';
        setRemoteBackendAvailable(true);
        applyWorkspacePayload(wsRes.data);
      }

      return {
        ok: true as const,
        activeMode: (nextProfile.activeMode as WorkspaceMode) || 'talent',
        isDualMode: Boolean(nextProfile.hasTalentProfile && nextProfile.hasEmployerProfile),
      };
    },
    [applyWorkspacePayload, buildHeaders, persistRoleFlagsForEmail, storeAccessToken]
  );

  const signInWithAccount = useCallback(
    async (payload: {
      fullName?: string;
      email: string;
      password?: string;
      role?: WorkspaceMode;
      isSignup?: boolean;
      birthYear?: number;
      businessName?: string;
      industry?: string;
      humanVerification?: HumanVerificationPayload | null;
    }) => {
      const normalizedEmail = payload.email.trim().toLowerCase();
      if (!normalizedEmail.includes('@')) {
        return { ok: false, error: 'Masukkan alamat email yang valid.' };
      }
      const preset = IS_DEMO_MODE ? findDemoPresetAccount(normalizedEmail) : undefined;
      const initialMode: WorkspaceMode = payload.role || preset?.defaultMode || 'talent';
      const fallbackName = normalizedEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
      const resolvedName = (payload.fullName || '').trim() || preset?.fullName || fallbackName || 'Pengguna TiMu';

      if (payload.birthYear && new Date().getFullYear() - payload.birthYear >= 45) {
        setEasyMode(true);
      }

      // 1. Attempt real Rust backend authentication first (/api/auth/register or /api/auth/login)
      if (payload.password) {
        const endpoint = payload.isSignup ? '/api/auth/register' : '/api/auth/login';
        const hv = payload.humanVerification || undefined;
        const body = payload.isSignup
          ? {
              fullName: resolvedName,
              email: normalizedEmail,
              password: payload.password,
              role: initialMode,
              birthYear: payload.birthYear,
              businessName: payload.businessName,
              industry: payload.industry,
              ...(hv || {}),
            }
          : {
              email: normalizedEmail,
              password: payload.password,
              ...(hv || {}),
            };

        const authRes = await fetchJsonSafe(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

        if (authRes.ok && authRes.isJson && authRes.data?.requiresEmailVerification) {
          return {
            ok: false,
            requiresEmailVerification: true,
            email: authRes.data?.profile?.email || normalizedEmail,
            message:
              authRes.data?.message ||
              'Kode OTP 6 digit telah dikirim ke email Anda. Masukkan kode untuk mengaktifkan akun.',
            devOtpCode: authRes.data?.devOtpCode,
          };
        }

        if (authRes.ok && authRes.isJson && authRes.data?.token && authRes.data?.profile) {
          return finalizeSignedInProfile(
            authRes.data.token,
            authRes.data.profile as UserProfile,
            payload.role
          );
        }

        // If backend explicitly rejected credentials/duplicate email (4xx), surface the real error
        if (authRes.isJson && authRes.status >= 400 && authRes.status < 500) {
          return {
            ok: false,
            error: authRes.data?.error || 'Email atau kata sandi tidak sesuai.',
          };
        }
      }

      if (!IS_DEMO_MODE) {
        return {
          ok: false,
          error: 'Gagal terhubung ke server TiMu. Silakan coba beberapa saat lagi.',
        };
      }

      // 2. Resilient local / static fallback if Rust server is unreachable (dev/demo only)
      let roleFlags: { activeMode: WorkspaceMode; hasTalentProfile: boolean; hasEmployerProfile: boolean };
      if (preset) {
        const presetDual = preset.hasTalentProfile && preset.hasEmployerProfile;
        roleFlags = {
          activeMode: presetDual ? initialMode : preset.defaultMode,
          hasTalentProfile: preset.hasTalentProfile,
          hasEmployerProfile: preset.hasEmployerProfile,
        };
      } else {
        const savedFlags = payload.isSignup ? null : readSavedRoleFlagsForEmail(normalizedEmail);
        roleFlags = savedFlags
          ? {
              activeMode: initialMode,
              hasTalentProfile: savedFlags.hasTalentProfile || initialMode === 'talent',
              hasEmployerProfile: savedFlags.hasEmployerProfile || initialMode === 'employer',
            }
          : resolveInitialRoleFlags(initialMode);
      }

      try {
        localStorage.setItem(
          ACCOUNT_STORAGE_KEY,
          JSON.stringify({ email: normalizedEmail, fullName: resolvedName })
        );
      } catch {
        // ignore
      }
      persistRoleFlagsForEmail(normalizedEmail, {
        hasTalentProfile: roleFlags.hasTalentProfile,
        hasEmployerProfile: roleFlags.hasEmployerProfile,
      });

      const localEngine = await loadLocalEngine();
      if (!localEngine) {
        return {
          ok: false,
          error: 'Mode demo lokal hanya tersedia di localhost.',
        };
      }
      setAccountEmail(normalizedEmail);
      const updated = localEngine.updatePreferences(activeSessionKey, {
        activeMode: roleFlags.activeMode,
        hasTalentProfile: roleFlags.hasTalentProfile,
        hasEmployerProfile: roleFlags.hasEmployerProfile,
        fullName: resolvedName,
        email: normalizedEmail,
      });
      setProfile(updated.profile);

      return {
        ok: true,
        activeMode: roleFlags.activeMode,
        isDualMode: roleFlags.hasTalentProfile && roleFlags.hasEmployerProfile,
      };
    },
    [activeSessionKey, finalizeSignedInProfile, persistRoleFlagsForEmail, readSavedRoleFlagsForEmail]
  );

  const verifyEmailOtp = useCallback(
    async (email: string, code: string, preferredMode?: WorkspaceMode) => {
      const res = await fetchJsonSafe('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim() }),
      });
      if (res.ok && res.isJson && res.data?.token && res.data?.profile) {
        return finalizeSignedInProfile(
          res.data.token,
          res.data.profile as UserProfile,
          preferredMode
        );
      }
      return {
        ok: false,
        error: res.data?.error || 'Kode OTP tidak valid atau sudah kedaluwarsa.',
      };
    },
    [finalizeSignedInProfile]
  );

  const resendEmailOtp = useCallback(async (email: string) => {
    const res = await fetchJsonSafe('/api/auth/resend-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
    if (res.ok && res.isJson) {
      return {
        ok: true,
        message: res.data?.message || 'Kode OTP baru telah dikirim ke email Anda.',
        devOtpCode: res.data?.devOtpCode as string | undefined,
      };
    }
    return {
      ok: false,
      error: res.data?.error || 'Gagal mengirim ulang kode OTP. Tunggu sebentar lalu coba lagi.',
    };
  }, []);

  const signInWithGoogle = useCallback(
    async (idToken: string, preferredMode?: WorkspaceMode) => {
      const res = await fetchJsonSafe('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          role: preferredMode || 'talent',
        }),
      });
      if (res.ok && res.isJson && res.data?.token && res.data?.profile) {
        return finalizeSignedInProfile(
          res.data.token,
          res.data.profile as UserProfile,
          preferredMode
        );
      }
      return {
        ok: false,
        error: res.data?.error || 'Gagal masuk dengan akun Google.',
      };
    },
    [finalizeSignedInProfile]
  );

  const requestPasswordReset = useCallback(
    async (email: string, humanVerification?: HumanVerificationPayload | null) => {
      const res = await fetchJsonSafe('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          ...(humanVerification || {}),
        }),
      });
      if (res.ok && res.isJson) {
        return {
          ok: true,
          message:
            res.data?.message ||
            'Jika email terdaftar di TiMu, kode reset kata sandi 6 digit telah dikirim.',
          devOtpCode: res.data?.devOtpCode as string | undefined,
        };
      }
      return {
        ok: false,
        error: res.data?.error || 'Gagal mengirim kode reset kata sandi. Coba lagi sebentar.',
      };
    },
    []
  );

  const resetPasswordWithOtp = useCallback(
    async (email: string, code: string, newPassword: string) => {
      const res = await fetchJsonSafe('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: code.trim(),
          newPassword,
        }),
      });
      if (res.ok && res.isJson) {
        return {
          ok: true,
          message:
            res.data?.message ||
            'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.',
        };
      }
      return {
        ok: false,
        error: res.data?.error || 'Kode reset tidak valid atau sudah kedaluwarsa.',
      };
    },
    []
  );

  const signInWithDemoPreset = useCallback(
    async (presetId: DemoPresetId, preferredMode?: WorkspaceMode) => {
      if (!IS_DEMO_MODE) {
        return {
          ok: false,
          activeMode: 'talent' as WorkspaceMode,
          isDualMode: false,
          error: 'Mode demo hanya tersedia di localhost.',
        };
      }
      const preset = findDemoPresetAccount(presetId);
      if (!preset) {
        return { ok: false, activeMode: 'talent' as WorkspaceMode, isDualMode: false };
      }
      const res = await signInWithAccount({
        email: preset.email,
        password: preset.passwordHint,
        fullName: preset.fullName,
        role:
          preset.hasTalentProfile && preset.hasEmployerProfile
            ? preferredMode || preset.defaultMode
            : preset.defaultMode,
      });
      return {
        ok: res.ok,
        activeMode: res.activeMode || preset.defaultMode,
        isDualMode: Boolean(res.isDualMode),
        error: res.error,
      };
    },
    [signInWithAccount]
  );

  const enterDemoWorkspace = useCallback(
    async (mode: WorkspaceMode) => {
      const roleFlags = resolveInitialRoleFlags(mode);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              activeMode: roleFlags.activeMode,
              hasTalentProfile: roleFlags.hasTalentProfile,
              hasEmployerProfile: roleFlags.hasEmployerProfile,
            }
          : prev
      );
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (localEngine) {
          const updated = localEngine.updatePreferences(activeSessionKey, roleFlags);
          setProfile(updated.profile);
        }
        return;
      }
      try {
        const res = await apiCall('/api/workspace/preferences', {
          method: 'POST',
          body: roleFlags,
        });
        if (res.ok && res.isJson && res.data?.profile) {
          setProfile(res.data.profile);
        }
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (localEngine) {
          const updated = localEngine.updatePreferences(activeSessionKey, roleFlags);
          setProfile(updated.profile);
        }
      }
    },
    [activeSessionKey, apiCall]
  );

  const logout = useCallback(async () => {
    try {
      await fetchJsonSafe('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    storeAccessToken(null);
    try {
      localStorage.removeItem(ACCOUNT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setAccountEmail(null);
  }, [storeAccessToken]);

  const deleteAccount = useCallback(async () => {
    try {
      const res = await apiCall('/api/account/erasure', { method: 'POST' });
      if (!res.isJson) {
        return { ok: false, error: 'Gagal menghubungi server database TiMu untuk menghapus akun.' };
      }
      if (!res.ok) {
        return {
          ok: false,
          error: res.data?.error || 'Akun belum dapat dihapus saat ini. Periksa syarat penghapusan.',
        };
      }
      storeAccessToken(null);
      try {
        localStorage.removeItem(ACCOUNT_STORAGE_KEY);
      } catch {
        // ignore
      }
      setAccountEmail(null);
      setProfile(null);
      setTalentProfile(null);
      setEmployerProfile(null);
      return {
        ok: true,
        message: res.data?.message || 'Akun dan data pribadi Anda telah dihapus permanen dari database.',
      };
    } catch {
      return { ok: false, error: 'Koneksi ke server terputus saat menghapus akun.' };
    }
  }, [apiCall, storeAccessToken]);

  const completeFirstQuest = useCallback(
    async (draft: FirstQuestDraft) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.completeFirstQuest(activeSessionKey, draft);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setProfile(localRes.profile);
        setTalentProfile(localRes.talentProfile);
        return { ok: true };
      }
      try {
        const res = await apiCall('/api/talent/first-quest', {
          method: 'POST',
          body: draft,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          backendModeRef.current = 'local';
          const localRes = localEngine.completeFirstQuest(activeSessionKey, draft);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          setProfile(localRes.profile);
          setTalentProfile(localRes.talentProfile);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal menyimpan First Quest.' };
        setProfile(res.data.profile);
        setTalentProfile(res.data.talentProfile);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.completeFirstQuest(activeSessionKey, draft);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setProfile(localRes.profile);
        setTalentProfile(localRes.talentProfile);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const saveTalentProfile = useCallback(
    async (payload: {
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
    }) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.saveTalentProfile(activeSessionKey, payload);
        setProfile(localRes.profile);
        setTalentProfile(localRes.talentProfile);
        return { ok: true, expAwarded: localRes.expAwarded };
      }
      try {
        const res = await apiCall('/api/talent/profile', {
          method: 'POST',
          body: payload,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.saveTalentProfile(activeSessionKey, payload);
          setProfile(localRes.profile);
          setTalentProfile(localRes.talentProfile);
          return { ok: true, expAwarded: localRes.expAwarded };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal menyimpan profil.' };
        setProfile(res.data.profile);
        setTalentProfile(res.data.talentProfile);
        return { ok: true, expAwarded: res.data.expAwarded || 0 };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.saveTalentProfile(activeSessionKey, payload);
        setProfile(localRes.profile);
        setTalentProfile(localRes.talentProfile);
        return { ok: true, expAwarded: localRes.expAwarded };
      }
    },
    [activeSessionKey, apiCall]
  );

  const setOpenToWork = useCallback(
    async (open: boolean): Promise<{ ok: boolean; error?: string }> => {
      const prev = talentProfile?.openToWork ?? true;
      setTalentProfile((cur) => (cur ? { ...cur, openToWork: open } : cur));

      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        return { ok: true };
      }
      try {
        const res = await apiCall('/api/talent/open-to-work', {
          method: 'PATCH',
          body: { openToWork: open },
        });
        if (!res.ok) {
          setTalentProfile((cur) => (cur ? { ...cur, openToWork: prev } : cur));
          return { ok: false, error: res.data?.error || 'Gagal memperbarui status Open to Work.' };
        }
        if (res.data?.talentProfile) {
          setTalentProfile(res.data.talentProfile as TalentPublicProfile);
        }
        return { ok: true };
      } catch {
        setTalentProfile((cur) => (cur ? { ...cur, openToWork: prev } : cur));
        return { ok: false, error: 'Gagal menghubungi server TiMu.' };
      }
    },
    [apiCall, talentProfile?.openToWork]
  );

  const uploadProfileAvatar = useCallback(
    async (file: File): Promise<{ ok: boolean; avatarUrl?: string; error?: string }> => {
      const allowed = ['image/jpeg', 'image/png', 'image/webp'];
      if (!allowed.includes(file.type)) {
        return { ok: false, error: 'Gunakan format JPG, PNG, atau WEBP.' };
      }
      if (file.size === 0 || file.size > 5 * 1024 * 1024) {
        return { ok: false, error: 'Ukuran foto maksimal 5 MB.' };
      }

      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
          reader.readAsDataURL(file);
        }).catch(() => '');
        if (!dataUrl) return { ok: false, error: 'Gagal memproses gambar.' };
        setProfile((cur) => (cur ? { ...cur, avatarUrl: dataUrl } : cur));
        return { ok: true, avatarUrl: dataUrl };
      }

      try {
        const presign = await apiCall('/api/uploads/presign', {
          method: 'POST',
          body: {
            folder: 'avatars',
            fileName: file.name || 'avatar.jpg',
            contentType: file.type,
            contentLengthBytes: file.size,
          },
        });
        if (!presign.ok || !presign.data?.uploadUrl || !presign.data?.s3Key) {
          return {
            ok: false,
            error: presign.data?.error || 'Gagal menyiapkan upload ke Object Storage S3.',
          };
        }

        const putRes = await fetch(presign.data.uploadUrl as string, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        });
        if (!putRes.ok) {
          return { ok: false, error: 'Gagal mengunggah foto ke Object Storage S3.' };
        }

        const saveRes = await apiCall('/api/account/avatar', {
          method: 'PATCH',
          body: { s3Key: presign.data.s3Key },
        });
        if (!saveRes.ok) {
          return { ok: false, error: saveRes.data?.error || 'Gagal menyimpan foto profil.' };
        }
        if (saveRes.data?.profile) {
          setProfile(saveRes.data.profile as UserProfile);
        } else if (saveRes.data?.avatarUrl) {
          setProfile((cur) => (cur ? { ...cur, avatarUrl: saveRes.data.avatarUrl } : cur));
        }
        return { ok: true, avatarUrl: saveRes.data?.avatarUrl as string | undefined };
      } catch {
        return { ok: false, error: 'Gagal menghubungi Object Storage. Coba lagi sebentar.' };
      }
    },
    [apiCall]
  );

  const removeProfileAvatar = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (IS_DEMO_MODE && backendModeRef.current === 'local') {
      setProfile((cur) => (cur ? { ...cur, avatarUrl: '' } : cur));
      return { ok: true };
    }
    try {
      const res = await apiCall('/api/account/avatar', {
        method: 'PATCH',
        body: { s3Key: null },
      });
      if (!res.ok) {
        return { ok: false, error: res.data?.error || 'Gagal menghapus foto profil.' };
      }
      if (res.data?.profile) {
        setProfile(res.data.profile as UserProfile);
      } else {
        setProfile((cur) => (cur ? { ...cur, avatarUrl: '' } : cur));
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal menghubungi server TiMu.' };
    }
  }, [apiCall]);

  const saveEmployerProfile = useCallback(
    async (payload: { businessName: string; industry: string; city: string; timezone: string }) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.saveEmployerProfile(activeSessionKey, payload);
        setEmployerProfile(localRes.employerProfile);
        return { ok: true };
      }
      try {
        const res = await apiCall('/api/employer/profile', {
          method: 'POST',
          body: payload,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.saveEmployerProfile(activeSessionKey, payload);
          setEmployerProfile(localRes.employerProfile);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal menyimpan profil usaha.' };
        setEmployerProfile(res.data.employerProfile);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.saveEmployerProfile(activeSessionKey, payload);
        setEmployerProfile(localRes.employerProfile);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const applyUnlockResult = useCallback((talentId: string, data: any) => {
    setEmployerProfile(data.employerProfile);
    setTokenLedger(data.tokenLedger);
    setBlindTalents((prev) => prev.map((item) => (item.talent.userId === talentId ? data.card : item)));
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === data.conversation.id);
      return exists ? prev : [data.conversation, ...prev];
    });
    setMessagesByConversation((prev) => ({
      ...prev,
      [data.conversation.id]: data.messages,
    }));
  }, []);

  const unlockTalent = useCallback(
    async (talentId: string) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.unlockTalent(activeSessionKey, talentId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyUnlockResult(talentId, localRes);
        return { ok: true, card: localRes.card, conversationId: localRes.conversation.id };
      }
      try {
        const res = await apiCall('/api/employer/unlock-talent', {
          method: 'POST',
          body: { talentId },
          idempotent: true,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.unlockTalent(activeSessionKey, talentId);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyUnlockResult(talentId, localRes);
          return { ok: true, card: localRes.card, conversationId: localRes.conversation.id };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal membuka kontak talenta.' };
        applyUnlockResult(talentId, res.data);
        return { ok: true, card: res.data.card, conversationId: res.data.conversation.id };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.unlockTalent(activeSessionKey, talentId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyUnlockResult(talentId, localRes);
        return { ok: true, card: localRes.card, conversationId: localRes.conversation.id };
      }
    },
    [activeSessionKey, apiCall, applyUnlockResult]
  );

  const refundUnlockNoDeal = useCallback(
    async (
      conversationId: string
    ): Promise<{ ok: boolean; refundedTokens?: number; error?: string }> => {
      try {
        const res = await apiCall(
          `/api/conversations/${encodeURIComponent(conversationId)}/refund-unlock-no-deal`,
          {
            method: 'POST',
            idempotent: true,
          }
        );
        if (!res.isJson) {
          return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        }
        if (!res.ok) {
          return {
            ok: false,
            error: res.data?.error || 'Auto-Refund Token tidak dapat diproses untuk percakapan ini.',
          };
        }
        if (res.data?.employerProfile) setEmployerProfile(res.data.employerProfile);
        if (Array.isArray(res.data?.tokenLedger)) setTokenLedger(res.data.tokenLedger);
        if (res.data?.conversation) {
          const updatedConv = res.data.conversation as Conversation;
          setConversations((prev) =>
            prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
          );
        }
        if (res.data?.message) {
          const msg = res.data.message as ChatMessage;
          setMessagesByConversation((prev) => {
            const existing = prev[msg.conversationId] || [];
            if (existing.some((m) => m.id === msg.id)) return prev;
            return { ...prev, [msg.conversationId]: [...existing, msg] };
          });
        }
        if (typeof res.data?.talentId === 'string' && res.data?.refundedTokens === 0) {
          // Free chat opened by ACC: backend closed the shortlisted application(s).
          const closedTalentId = res.data.talentId as string;
          setApplications((prev) =>
            prev.map((a) =>
              a.talentId === closedTalentId && a.status === 'shortlisted'
                ? { ...a, status: 'closed' }
                : a
            )
          );
        }
        if (typeof res.data?.talentId === 'string') {
          const refundedTalentId = res.data.talentId as string;
          setBlindTalents((prev) =>
            prev.map((card) =>
              card.talent.userId === refundedTalentId
                ? { ...card, isUnlocked: false, revealedIdentity: undefined }
                : card
            )
          );
        }
        return {
          ok: true,
          refundedTokens:
            typeof res.data?.refundedTokens === 'number' ? res.data.refundedTokens : 1,
        };
      } catch {
        return { ok: false, error: 'Gagal memproses Auto-Refund Token.' };
      }
    },
    [apiCall]
  );

  const publishOpportunity = useCallback(
    async (payload: {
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
    }) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.publishOpportunity(activeSessionKey, payload);
        if (!localRes.ok) return { ok: false, error: 'Gagal membuat proyek.' };
        setOpportunities((prev) => [localRes.opportunity, ...prev]);
        setEmployerProfile(localRes.employerProfile);
        setTokenLedger(localRes.tokenLedger);
        return { ok: true, opportunity: localRes.opportunity };
      }
      try {
        const res = await apiCall('/api/employer/opportunities', {
          method: 'POST',
          body: payload,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.publishOpportunity(activeSessionKey, payload);
          setOpportunities((prev) => [localRes.opportunity, ...prev]);
          setEmployerProfile(localRes.employerProfile);
          setTokenLedger(localRes.tokenLedger);
          return { ok: true, opportunity: localRes.opportunity };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal membuat proyek.' };
        setOpportunities((prev) => [res.data.opportunity, ...prev]);
        setEmployerProfile(res.data.employerProfile);
        setTokenLedger(res.data.tokenLedger);
        return { ok: true, opportunity: res.data.opportunity };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.publishOpportunity(activeSessionKey, payload);
        setOpportunities((prev) => [localRes.opportunity, ...prev]);
        setEmployerProfile(localRes.employerProfile);
        setTokenLedger(localRes.tokenLedger);
        return { ok: true, opportunity: localRes.opportunity };
      }
    },
    [activeSessionKey, apiCall]
  );

  const confirmOpportunityEscrow = useCallback(
    async (opportunityId: string) => {
      const applyConfirm = (data: {
        opportunity: Opportunity;
        employerProfile?: EmployerProfile;
        tokenLedger?: TokenLedgerEntry[];
      }) => {
        setOpportunities((prev) => prev.map((o) => (o.id === opportunityId ? data.opportunity : o)));
        if (data.employerProfile) setEmployerProfile(data.employerProfile);
        if (data.tokenLedger) setTokenLedger(data.tokenLedger);
      };
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.confirmOpportunityEscrow(activeSessionKey, opportunityId);
        if (!localRes.ok) {
          return {
            ok: false,
            insufficientTokens: 'insufficientTokens' in localRes ? Boolean(localRes.insufficientTokens) : false,
            error: localRes.error,
          };
        }
        applyConfirm(localRes);
        return { ok: true, opportunity: localRes.opportunity };
      }
      try {
        const res = await apiCall(`/api/employer/opportunities/${opportunityId}/confirm-escrow`, {
          method: 'POST',
          idempotent: true,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) {
            return { ok: false, error: 'Gagal menghubungi server pembayaran TiMu.' };
          }
          const localRes = localEngine.confirmOpportunityEscrow(activeSessionKey, opportunityId);
          if (!localRes.ok) {
            return {
              ok: false,
              insufficientTokens: 'insufficientTokens' in localRes ? Boolean(localRes.insufficientTokens) : false,
              error: localRes.error,
            };
          }
          applyConfirm(localRes);
          return { ok: true, opportunity: localRes.opportunity };
        }
        if (!res.ok) {
          return {
            ok: false,
            insufficientTokens: res.status === 402 || Boolean(res.data?.insufficientTokens),
            error: res.data?.error || 'Gagal mengonfirmasi pembayaran Escrow.',
          };
        }
        applyConfirm(res.data);
        if (
          res.data.opportunity?.status === 'pending_payment' &&
          (res.data.snapToken || res.data.redirectUrl)
        ) {
          const payRes = await completeAsyncMidtransCheckout({
            orderId: res.data.orderId,
            status: 'pending',
            snapToken: res.data.snapToken,
            redirectUrl: res.data.redirectUrl,
          });
          if (payRes.error) {
            return { ok: false, error: payRes.error, opportunity: res.data.opportunity };
          }
          if (payRes.pending) {
            return {
              ok: true,
              opportunity: res.data.opportunity,
              error: 'Pembayaran Escrow menunggu konfirmasi Midtrans.',
            };
          }
        }
        return { ok: true, opportunity: res.data.opportunity };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) {
          return { ok: false, error: 'Gagal menghubungi server pembayaran TiMu.' };
        }
        const localRes = localEngine.confirmOpportunityEscrow(activeSessionKey, opportunityId);
        if (!localRes.ok) {
          return {
            ok: false,
            insufficientTokens: 'insufficientTokens' in localRes ? Boolean(localRes.insufficientTokens) : false,
            error: localRes.error,
          };
        }
        applyConfirm(localRes);
        return { ok: true, opportunity: localRes.opportunity };
      }
    },
    [activeSessionKey, apiCall, completeAsyncMidtransCheckout]
  );

  const cancelOpportunityWithRefund = useCallback(
    async (opportunityId: string) => {
      const applyCancel = (opp: Opportunity, updatedApps?: Application[]) => {
        setOpportunities((prev) => prev.map((o) => (o.id === opportunityId ? opp : o)));
        if (updatedApps) setApplications(updatedApps);
      };
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.cancelOpportunityWithRefund(activeSessionKey, opportunityId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyCancel(localRes.opportunity);
        return { ok: true, refundedMinor: localRes.refundedMinor };
      }
      try {
        const res = await apiCall(`/api/employer/opportunities/${opportunityId}/cancel-refund`, {
          method: 'POST',
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.cancelOpportunityWithRefund(activeSessionKey, opportunityId);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyCancel(localRes.opportunity);
          return { ok: true, refundedMinor: localRes.refundedMinor };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal membatalkan proyek.' };
        applyCancel(res.data.opportunity, res.data.applications);
        return { ok: true, refundedMinor: res.data.refundedMinor || 0 };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.cancelOpportunityWithRefund(activeSessionKey, opportunityId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyCancel(localRes.opportunity);
        return { ok: true, refundedMinor: localRes.refundedMinor };
      }
    },
    [activeSessionKey, apiCall]
  );

  const toggleOpportunityPriority = useCallback(
    async (opportunityId: string, isPriority: boolean) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.toggleOpportunityPriority(
          activeSessionKey,
          opportunityId,
          isPriority
        );
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setOpportunities((prev) =>
          prev.map((o) => (o.id === opportunityId ? localRes.opportunity : o))
        );
        return { ok: true, opportunity: localRes.opportunity };
      }
      try {
        const res = await apiCall(`/api/employer/opportunities/${opportunityId}/priority`, {
          method: 'PATCH',
          body: { isPriority },
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.toggleOpportunityPriority(
            activeSessionKey,
            opportunityId,
            isPriority
          );
          if (!localRes.ok) return { ok: false, error: localRes.error };
          setOpportunities((prev) =>
            prev.map((o) => (o.id === opportunityId ? localRes.opportunity : o))
          );
          return { ok: true, opportunity: localRes.opportunity };
        }
        if (!res.ok) {
          return { ok: false, error: res.data?.error || 'Gagal memperbarui status prioritas.' };
        }
        setOpportunities((prev) =>
          prev.map((o) => (o.id === opportunityId ? res.data.opportunity : o))
        );
        return { ok: true, opportunity: res.data.opportunity };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.toggleOpportunityPriority(
          activeSessionKey,
          opportunityId,
          isPriority
        );
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setOpportunities((prev) =>
          prev.map((o) => (o.id === opportunityId ? localRes.opportunity : o))
        );
        return { ok: true, opportunity: localRes.opportunity };
      }
    },
    [activeSessionKey, apiCall]
  );

  const deleteOpportunity = useCallback(
    async (opportunityId: string) => {
      const applyDelete = () => {
        setOpportunities((prev) => prev.filter((o) => o.id !== opportunityId));
        setApplications((prev) => prev.filter((a) => a.opportunityId !== opportunityId));
      };
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.deleteOpportunity(activeSessionKey, opportunityId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyDelete();
        return { ok: true };
      }
      try {
        const res = await apiCall(`/api/employer/opportunities/${opportunityId}`, {
          method: 'DELETE',
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.deleteOpportunity(activeSessionKey, opportunityId);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyDelete();
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal menghapus proyek.' };
        applyDelete();
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.deleteOpportunity(activeSessionKey, opportunityId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyDelete();
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const applyToOpportunity = useCallback(
    async (opportunityId: string, pitch: string, portfolioLink: string) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.applyToOpportunity(
          activeSessionKey,
          opportunityId,
          pitch,
          portfolioLink
        );
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setApplications((prev) => [localRes.application, ...prev]);
        return { ok: true };
      }
      try {
        const res = await apiCall(`/api/opportunities/${opportunityId}/apply`, {
          method: 'POST',
          body: { pitch, portfolioLink },
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.applyToOpportunity(
            activeSessionKey,
            opportunityId,
            pitch,
            portfolioLink
          );
          if (!localRes.ok) return { ok: false, error: localRes.error };
          setApplications((prev) => [localRes.application, ...prev]);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal mengirim lamaran.' };
        setApplications((prev) => [res.data.application, ...prev]);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.applyToOpportunity(
          activeSessionKey,
          opportunityId,
          pitch,
          portfolioLink
        );
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setApplications((prev) => [localRes.application, ...prev]);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const openApplicantChat = useCallback(
    async (applicationId: string) => {
      const applyConv = (conversation: Conversation, messages: ChatMessage[]) => {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conversation.id);
          return exists ? prev.map((c) => (c.id === conversation.id ? conversation : c)) : [conversation, ...prev];
        });
        setMessagesByConversation((prev) => ({
          ...prev,
          [conversation.id]: messages,
        }));
      };

      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.openApplicantChat(activeSessionKey, applicationId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyConv(localRes.conversation, localRes.messages);
        return { ok: true, conversationId: localRes.conversation.id };
      }
      try {
        const res = await apiCall(`/api/applications/${applicationId}/open-chat`, {
          method: 'POST',
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.openApplicantChat(activeSessionKey, applicationId);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyConv(localRes.conversation, localRes.messages);
          return { ok: true, conversationId: localRes.conversation.id };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal membuka ruang chat pelamar.' };
        applyConv(res.data.conversation, res.data.messages || []);
        return { ok: true, conversationId: res.data.conversation.id };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.openApplicantChat(activeSessionKey, applicationId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyConv(localRes.conversation, localRes.messages);
        return { ok: true, conversationId: localRes.conversation.id };
      }
    },
    [activeSessionKey, apiCall]
  );

  const updateApplicationStatus = useCallback(
    async (applicationId: string, status: ApplicationStatus) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.updateApplicationStatus(activeSessionKey, applicationId, status);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setApplications((prev) => prev.map((a) => (a.id === applicationId ? localRes.application : a)));
        return { ok: true };
      }
      try {
        const res = await apiCall(`/api/applications/${applicationId}/status`, {
          method: 'PATCH',
          body: { status },
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.updateApplicationStatus(activeSessionKey, applicationId, status);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          setApplications((prev) => prev.map((a) => (a.id === applicationId ? localRes.application : a)));
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal memperbarui status lamaran.' };
        setApplications((prev) => prev.map((a) => (a.id === applicationId ? res.data.application : a)));
        let convId: string | undefined;
        if (res.data.conversation) {
          const conv: Conversation = res.data.conversation;
          convId = conv.id;
          setConversations((prev) => {
            const exists = prev.some((c) => c.id === conv.id);
            return exists ? prev.map((c) => (c.id === conv.id ? conv : c)) : [conv, ...prev];
          });
          if (Array.isArray(res.data.messages)) {
            setMessagesByConversation((prev) => ({
              ...prev,
              [conv.id]: res.data.messages,
            }));
          }
          // Mark talent card unlocked for free so Discover/Chat never asks for 1 Token
          setBlindTalents((prev) =>
            prev.map((card) =>
              card.talent.userId === conv.talentId
                ? { ...card, isUnlocked: true, conversationId: conv.id }
                : card
            )
          );
        }
        return { ok: true, conversationId: convId };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.updateApplicationStatus(activeSessionKey, applicationId, status);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setApplications((prev) => prev.map((a) => (a.id === applicationId ? localRes.application : a)));
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const fundContract = useCallback(
    async (payload: {
      conversationId?: string;
      opportunityId?: string;
      talentId: string;
      title: string;
      scopeSummary: string;
      grossAmountMinor: number;
      currency: CurrencyCode;
      clickwrapAccepted?: boolean;
    }) => {
      const apiPayload = {
        ...payload,
        clickwrapAccepted: payload.clickwrapAccepted ?? true,
      };
      const applyFunded = (data: any) => {
        const contract: EscrowContract = data.contract;
        setContracts((prev) => [contract, ...prev]);
        if (data.opportunities) setOpportunities(data.opportunities);
        if (data.applications) setApplications(data.applications);
        if (data.conversations) {
          setConversations(data.conversations);
        } else if (payload.conversationId) {
          setConversations((prev) =>
            prev.map((c) => (c.id === payload.conversationId ? { ...c, contractId: contract.id } : c))
          );
        }
        if (data.messagesByConversation) setMessagesByConversation(data.messagesByConversation);
      };

      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.fundContract(activeSessionKey, payload);
        applyFunded(localRes);
        return { ok: true, contract: localRes.contract };
      }
      try {
        const res = await apiCall('/api/contracts/fund', {
          method: 'POST',
          body: apiPayload,
          idempotent: true,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) {
            return { ok: false, error: 'Gagal menghubungi server kontrak TiMu.' };
          }
          const localRes = localEngine.fundContract(activeSessionKey, payload);
          applyFunded(localRes);
          return { ok: true, contract: localRes.contract };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal membuka kontrak Escrow.' };
        applyFunded(res.data);
        if (res.data.payment?.status === 'pending') {
          const payRes = await completeAsyncMidtransCheckout({
            orderId: res.data.payment.providerIntentId,
            status: res.data.payment.status,
            snapToken: res.data.payment.snapToken,
            redirectUrl: res.data.payment.redirectUrl,
          });
          if (payRes.error) {
            return { ok: false, error: payRes.error, contract: res.data.contract };
          }
        }
        return { ok: true, contract: res.data.contract };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) {
          return { ok: false, error: 'Gagal menghubungi server kontrak TiMu.' };
        }
        const localRes = localEngine.fundContract(activeSessionKey, payload);
        applyFunded(localRes);
        return { ok: true, contract: localRes.contract };
      }
    },
    [activeSessionKey, apiCall, completeAsyncMidtransCheckout]
  );

  const applyContractMutation = useCallback((data: any) => {
    if (data?.contract) {
      setContracts((prev) => prev.map((c) => (c.id === data.contract.id ? data.contract : c)));
    }
    if (data?.opportunities) setOpportunities(data.opportunities);
    if (data?.conversations) setConversations(data.conversations);
    if (data?.messagesByConversation) setMessagesByConversation(data.messagesByConversation);
  }, []);

  const respondToOffer = useCallback(
    async (contractId: string, action: 'accept' | 'decline') => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        return { ok: false, error: 'Alur offer hanya tersedia saat terhubung ke server.' };
      }
      try {
        const res = await apiCall(`/api/contracts/${contractId}/${action}`, {
          method: 'POST',
          body: {},
          idempotent: true,
        });
        if (!res.ok) {
          return { ok: false, error: res.data?.error || 'Offer tidak dapat diproses.' };
        }
        applyContractMutation(res.data);
        const contract = (res.data?.contract as EscrowContract) ?? undefined;
        return { ok: true, contract };
      } catch {
        return { ok: false, error: 'Gagal menghubungi server TiMu.' };
      }
    },
    [apiCall, applyContractMutation]
  );

  const acceptContract = useCallback(
    (contractId: string) => respondToOffer(contractId, 'accept'),
    [respondToOffer]
  );

  const declineContract = useCallback(
    (contractId: string) => respondToOffer(contractId, 'decline'),
    [respondToOffer]
  );

  const payContract = useCallback(
    async (contractId: string) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        return { ok: false, error: 'Pembayaran Escrow hanya tersedia saat terhubung ke server.' };
      }
      try {
        const res = await apiCall(`/api/contracts/${contractId}/pay`, {
          method: 'POST',
          body: {},
          idempotent: true,
        });
        if (!res.ok) {
          return { ok: false, error: res.data?.error || 'Gagal memulai pembayaran Escrow.' };
        }
        applyContractMutation(res.data);
        if (res.data?.payment?.status === 'pending') {
          const payRes = await completeAsyncMidtransCheckout({
            orderId: res.data.payment.providerIntentId,
            status: res.data.payment.status,
            snapToken: res.data.payment.snapToken,
            redirectUrl: res.data.payment.redirectUrl,
          });
          if (payRes.error) {
            return { ok: false, error: payRes.error, contract: res.data.contract };
          }
        }
        return { ok: true, contract: res.data.contract as EscrowContract };
      } catch {
        return { ok: false, error: 'Gagal menghubungi server TiMu.' };
      }
    },
    [apiCall, applyContractMutation, completeAsyncMidtransCheckout]
  );

  const submitDeliverable = useCallback(
    async (
      contractId: string,
      deliverableUrl: string,
      deliverableNote: string,
      deliverableS3Key?: string
    ) => {
      const applySub = (data: any) => {
        setContracts((prev) => prev.map((c) => (c.id === contractId ? data.contract : c)));
        if (data.opportunities) setOpportunities(data.opportunities);
        if (data.conversations) setConversations(data.conversations);
        if (data.messagesByConversation) setMessagesByConversation(data.messagesByConversation);
      };
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.submitDeliverable(
          activeSessionKey,
          contractId,
          deliverableUrl,
          deliverableNote
        );
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applySub(localRes);
        return { ok: true };
      }
      try {
        const res = await apiCall(`/api/contracts/${contractId}/deliverable`, {
          method: 'POST',
          body: { deliverableUrl, deliverableNote, deliverableS3Key },
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.submitDeliverable(
            activeSessionKey,
            contractId,
            deliverableUrl,
            deliverableNote
          );
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applySub(localRes);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal mengirim hasil kerja.' };
        applySub(res.data);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.submitDeliverable(
          activeSessionKey,
          contractId,
          deliverableUrl,
          deliverableNote
        );
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applySub(localRes);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const uploadContractDeliverable = useCallback(
    async (
      contractId: string,
      file: File
    ): Promise<{ ok: boolean; s3Key?: string; error?: string }> => {
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      if (!allowed.includes(file.type)) {
        return { ok: false, error: 'Gunakan format JPG, PNG, WEBP, atau PDF.' };
      }
      if (file.size === 0 || file.size > 10 * 1024 * 1024) {
        return { ok: false, error: 'Ukuran berkas maksimal 10 MB.' };
      }
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        return { ok: true, s3Key: `deliverables/${contractId}/demo_${file.name}` };
      }
      try {
        const presign = await apiCall('/api/uploads/presign', {
          method: 'POST',
          body: {
            folder: 'deliverables',
            referenceId: contractId,
            fileName: file.name || 'deliverable.png',
            contentType: file.type,
            contentLengthBytes: file.size,
          },
        });
        if (!presign.ok || !presign.data?.uploadUrl || !presign.data?.s3Key) {
          return {
            ok: false,
            error: presign.data?.error || 'Gagal menyiapkan upload ke Design Vault S3.',
          };
        }
        const putRes = await fetch(presign.data.uploadUrl as string, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        });
        if (!putRes.ok) {
          return { ok: false, error: 'Gagal mengunggah berkas ke Design Vault S3.' };
        }
        return { ok: true, s3Key: presign.data.s3Key as string };
      } catch {
        return { ok: false, error: 'Gagal menghubungi Object Storage S3.' };
      }
    },
    [apiCall]
  );

  const getDeliverableVaultPreview = useCallback(
    async (contractId: string) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        return { ok: false };
      }
      try {
        const res = await apiCall(`/api/contracts/${encodeURIComponent(contractId)}/deliverable/preview`);
        if (!res.ok || !res.isJson) {
          return { ok: false, error: res.data?.error };
        }
        return {
          ok: true,
          previewUrl: (res.data?.previewUrl as string | null) || null,
          hasMasterFile: Boolean(res.data?.hasMasterFile),
          masterUnlocked: Boolean(res.data?.masterUnlocked),
          isWatermarked: Boolean(res.data?.isWatermarked),
        };
      } catch {
        return { ok: false };
      }
    },
    [apiCall]
  );

  const getDeliverableVaultDownload = useCallback(
    async (contractId: string) => {
      try {
        const res = await apiCall(
          `/api/contracts/${encodeURIComponent(contractId)}/deliverable/download`
        );
        if (!res.ok || !res.isJson || !res.data?.downloadUrl) {
          return {
            ok: false,
            error: res.data?.error || 'File master masih terkunci hingga dana Escrow cair.',
          };
        }
        return { ok: true, downloadUrl: res.data.downloadUrl as string };
      } catch {
        return { ok: false, error: 'Gagal menghubungi Design Vault.' };
      }
    },
    [apiCall]
  );

  const requestRevision = useCallback(
    async (contractId: string, note: string) => {
      const applyRev = (data: any) => {
        setContracts((prev) => prev.map((c) => (c.id === contractId ? data.contract : c)));
        if (data.opportunities) setOpportunities(data.opportunities);
        if (data.conversations) setConversations(data.conversations);
        if (data.messagesByConversation) setMessagesByConversation(data.messagesByConversation);
      };
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.requestRevision(activeSessionKey, contractId, note);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyRev(localRes);
        return { ok: true };
      }
      try {
        const res = await apiCall(`/api/contracts/${contractId}/revision`, {
          method: 'POST',
          body: { note },
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.requestRevision(activeSessionKey, contractId, note);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyRev(localRes);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal mengirim permintaan revisi.' };
        applyRev(res.data);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.requestRevision(activeSessionKey, contractId, note);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyRev(localRes);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const reportDispute = useCallback(
    async (
      contractId: string,
      payload: {
        reportedByRole: 'employer' | 'talent';
        reason: string;
        chronology: string;
        evidenceFileName?: string;
        evidenceUrl?: string;
        evidenceS3Key?: string;
        chatTranscriptAttached: boolean;
        conversationId?: string;
      }
    ) => {
      const applyDispute = (data: any) => {
        setContracts((prev) => prev.map((c) => (c.id === contractId ? data.contract : c)));
        if (data.opportunities) setOpportunities(data.opportunities);
        if (data.conversations) setConversations(data.conversations);
        if (data.messagesByConversation) setMessagesByConversation(data.messagesByConversation);
      };
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.reportDispute(activeSessionKey, contractId, payload);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyDispute(localRes);
        return { ok: true };
      }
      try {
        const res = await apiCall(`/api/contracts/${contractId}/dispute`, {
          method: 'POST',
          body: payload,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.reportDispute(activeSessionKey, contractId, payload);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyDispute(localRes);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal mengirim laporan sengketa.' };
        applyDispute(res.data);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.reportDispute(activeSessionKey, contractId, payload);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyDispute(localRes);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const releaseContract = useCallback(
    async (contractId: string) => {
      const applyRelease = (data: any) => {
        setContracts((prev) => prev.map((c) => (c.id === contractId ? data.contract : c)));
        if (data.opportunities) setOpportunities(data.opportunities);
        if (data.certificate) {
          setCertificates((prev) =>
            prev.some((c) => c.id === data.certificate.id) ? prev : [data.certificate, ...prev]
          );
        }
        if (data.badge) {
          setSkillBadges((prev) => [data.badge, ...prev]);
        }
        if (data.talentProfile) setTalentProfile(data.talentProfile);
        if (data.blindTalents) setBlindTalents(data.blindTalents);
        if (data.walletTransactions) setWalletTransactions(data.walletTransactions);
        if (data.conversations) setConversations(data.conversations);
        if (data.messagesByConversation) setMessagesByConversation(data.messagesByConversation);
      };

      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.releaseContract(activeSessionKey, contractId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyRelease(localRes);
        return { ok: true, certificate: localRes.certificate };
      }
      try {
        const res = await apiCall(`/api/contracts/${contractId}/release`, {
          method: 'POST',
          idempotent: true,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.releaseContract(activeSessionKey, contractId);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyRelease(localRes);
          return { ok: true, certificate: localRes.certificate };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Gagal mencairkan dana Escrow.' };
        applyRelease(res.data);
        return { ok: true, certificate: res.data.certificate };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.releaseContract(activeSessionKey, contractId);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyRelease(localRes);
        return { ok: true, certificate: localRes.certificate };
      }
    },
    [activeSessionKey, apiCall]
  );

  const submitContractReview = useCallback(
    async (contractId: string, rating: number, comment: string) => {
      if (backendModeRef.current === 'local') {
        return { ok: true };
      }
      const res = await apiCall(`/api/contracts/${contractId}/review`, {
        method: 'POST',
        body: { rating, comment },
      });
      if (!res.ok) {
        return { ok: false, error: res.data?.error || 'Gagal mengirim ulasan kontrak.' };
      }
      return { ok: true };
    },
    [apiCall]
  );

  const withdrawWallet = useCallback(
    async (amountMinor: number, currencyCode: CurrencyCode, payoutDestination: string) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.withdrawWallet(
          activeSessionKey,
          amountMinor,
          currencyCode,
          payoutDestination
        );
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setWalletTransactions(localRes.walletTransactions);
        return { ok: true };
      }
      try {
        const res = await apiCall('/api/wallet/withdraw', {
          method: 'POST',
          body: { amountMinor, currency: currencyCode, payoutDestination },
          idempotent: true,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.withdrawWallet(
            activeSessionKey,
            amountMinor,
            currencyCode,
            payoutDestination
          );
          if (!localRes.ok) return { ok: false, error: localRes.error };
          setWalletTransactions(localRes.walletTransactions);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Penarikan dana gagal.' };
        setWalletTransactions(res.data.walletTransactions);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.withdrawWallet(
          activeSessionKey,
          amountMinor,
          currencyCode,
          payoutDestination
        );
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setWalletTransactions(localRes.walletTransactions);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const sandboxTopUpWallet = useCallback(
    async (opts?: { amountMinor?: number; addTokens?: number }) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.sandboxTopUpWallet(activeSessionKey, opts);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setWalletTransactions(localRes.walletTransactions);
        setEmployerProfile(localRes.employerProfile);
        setTokenLedger(localRes.tokenLedger);
        return { ok: true };
      }
      try {
        const res = await apiCall('/api/wallet/sandbox-topup', {
          method: 'POST',
          body: opts ?? { amountMinor: 1_000_000 },
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.sandboxTopUpWallet(activeSessionKey, opts);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          setWalletTransactions(localRes.walletTransactions);
          setEmployerProfile(localRes.employerProfile);
          setTokenLedger(localRes.tokenLedger);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Top-up testing gagal.' };
        setWalletTransactions(res.data.walletTransactions);
        if (res.data.employerProfile) setEmployerProfile(res.data.employerProfile);
        if (res.data.tokenLedger) setTokenLedger(res.data.tokenLedger);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.sandboxTopUpWallet(activeSessionKey, opts);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setWalletTransactions(localRes.walletTransactions);
        setEmployerProfile(localRes.employerProfile);
        setTokenLedger(localRes.tokenLedger);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const buyTokenPack = useCallback(
    async (packId: 'pack_1' | 'pack_5' | 'pack_15', currencyCode: CurrencyCode) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.buyTokenPack(activeSessionKey, packId, currencyCode);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setEmployerProfile(localRes.employerProfile);
        setTokenLedger(localRes.tokenLedger);
        return { ok: true };
      }
      try {
        const res = await apiCall('/api/billing/tokens', {
          method: 'POST',
          body: { packId, currency: currencyCode },
          idempotent: true,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) {
            return { ok: false, error: 'Gagal menghubungi server pembayaran Token.' };
          }
          const localRes = localEngine.buyTokenPack(activeSessionKey, packId, currencyCode);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          setEmployerProfile(localRes.employerProfile);
          setTokenLedger(localRes.tokenLedger);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Pembelian Token gagal.' };
        setEmployerProfile(res.data.employerProfile);
        setTokenLedger(res.data.tokenLedger);
        if (res.data.checkout?.status === 'pending') {
          const payRes = await completeAsyncMidtransCheckout({
            orderId: res.data.checkout.providerIntentId,
            status: res.data.checkout.status,
            snapToken: res.data.checkout.snapToken,
            redirectUrl: res.data.checkout.redirectUrl,
          });
          if (payRes.error) {
            return { ok: false, error: payRes.error };
          }
          if (payRes.pending) {
            return {
              ok: false,
              error: 'Menunggu konfirmasi Midtrans. Saldo Token akan bertambah otomatis setelah pembayaran selesai.',
            };
          }
        }
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) {
          return { ok: false, error: 'Gagal menghubungi server pembayaran Token.' };
        }
        const localRes = localEngine.buyTokenPack(activeSessionKey, packId, currencyCode);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        setEmployerProfile(localRes.employerProfile);
        setTokenLedger(localRes.tokenLedger);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall, completeAsyncMidtransCheckout]
  );

  const activateSubscription = useCallback(
    async (planType: PlanType, currencyCode: CurrencyCode, targetRole: WorkspaceMode) => {
      const applySub = (data: any) => {
        if (data.subscription) {
          setSubscriptions((prev) => [data.subscription, ...prev]);
        }
        setTalentProfile(data.talentProfile);
        setEmployerProfile(data.employerProfile);
        if (data.tokenLedger) setTokenLedger(data.tokenLedger);
      };
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.activateSubscription(
          activeSessionKey,
          planType,
          currencyCode,
          targetRole
        );
        applySub(localRes);
        return { ok: true };
      }
      try {
        const res = await apiCall('/api/billing/subscription', {
          method: 'POST',
          body: { planType, currency: currencyCode, targetRole },
          idempotent: true,
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) {
            return { ok: false, error: 'Gagal menghubungi server pembayaran langganan.' };
          }
          const localRes = localEngine.activateSubscription(
            activeSessionKey,
            planType,
            currencyCode,
            targetRole
          );
          applySub(localRes);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Aktivasi langganan gagal.' };
        applySub(res.data);
        if (res.data.checkout?.status === 'pending') {
          const payRes = await completeAsyncMidtransCheckout({
            orderId: res.data.checkout.providerIntentId,
            status: res.data.checkout.status,
            snapToken: res.data.checkout.snapToken,
            redirectUrl: res.data.checkout.redirectUrl,
          });
          if (payRes.error) {
            return { ok: false, error: payRes.error };
          }
          if (payRes.pending) {
            return {
              ok: false,
              error: 'Menunggu konfirmasi Midtrans. Paket akan aktif otomatis setelah pembayaran selesai.',
            };
          }
        }
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) {
          return { ok: false, error: 'Gagal menghubungi server pembayaran langganan.' };
        }
        const localRes = localEngine.activateSubscription(
          activeSessionKey,
          planType,
          currencyCode,
          targetRole
        );
        applySub(localRes);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall, completeAsyncMidtransCheckout]
  );

  const sendMessage = useCallback(
    async (
      conversationId: string,
      body: string,
      options?: {
        attachmentUrl?: string;
        attachmentS3Key?: string;
        shareContactOptIn?: boolean;
        contactChannel?: 'whatsapp' | 'phone';
      }
    ) => {
      const applyMsg = (message: ChatMessage, conversation: Conversation) => {
        setMessagesByConversation((prev) => {
          const list = prev[conversationId] || [];
          if (list.some((m) => m.id === message.id)) return prev;
          return { ...prev, [conversationId]: [...list, message] };
        });
        setConversations((prev) => prev.map((c) => (c.id === conversationId ? conversation : c)));
      };

      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        const localEngine = await loadLocalEngine();
        if (!localEngine) return { ok: false, error: 'Mode demo lokal tidak tersedia.' };
        const localRes = localEngine.sendMessage(activeSessionKey, conversationId, body, options);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyMsg(localRes.message, localRes.conversation);
        return { ok: true };
      }
      try {
        const res = await apiCall(`/api/conversations/${conversationId}/messages`, {
          method: 'POST',
          body: { body, ...options },
        });
        if (!res.isJson) {
          const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
          if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
          const localRes = localEngine.sendMessage(activeSessionKey, conversationId, body, options);
          if (!localRes.ok) return { ok: false, error: localRes.error };
          applyMsg(localRes.message, localRes.conversation);
          return { ok: true };
        }
        if (!res.ok) return { ok: false, error: res.data?.error || 'Pesan gagal dikirim.' };
        applyMsg(res.data.message, res.data.conversation);
        return { ok: true };
      } catch {
        const localEngine = IS_DEMO_MODE ? await loadLocalEngine() : null;
        if (!localEngine) return { ok: false, error: 'Gagal menghubungi server TiMu.' };
        const localRes = localEngine.sendMessage(activeSessionKey, conversationId, body, options);
        if (!localRes.ok) return { ok: false, error: localRes.error };
        applyMsg(localRes.message, localRes.conversation);
        return { ok: true };
      }
    },
    [activeSessionKey, apiCall]
  );

  const grantContactConsent = useCallback(
    async (conversationId: string, channel: 'whatsapp' | 'phone' = 'whatsapp') => {
      if (backendModeRef.current === 'local') {
        return {
          ok: true,
          consent: {
            conversationId,
            status: 'mutual_unlocked',
            channel,
            employerConsented: true,
            talentConsented: true,
            mutualUnlocked: true,
          },
        };
      }
      const res = await apiCall(`/api/conversations/${conversationId}/contact-consent`, {
        method: 'POST',
        body: { channel },
      });
      if (!res.ok) {
        return { ok: false, error: res.data?.error || 'Gagal menyetujui berbagi kontak.' };
      }
      return { ok: true, consent: res.data as ContactConsentStatusResponse };
    },
    [apiCall]
  );

  const revokeContactConsent = useCallback(
    async (conversationId: string) => {
      if (backendModeRef.current === 'local') {
        return {
          ok: true,
          consent: {
            conversationId,
            status: 'revoked',
            channel: 'whatsapp',
            employerConsented: false,
            talentConsented: false,
            mutualUnlocked: false,
          },
        };
      }
      const res = await apiCall(`/api/conversations/${conversationId}/contact-consent`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        return { ok: false, error: res.data?.error || 'Gagal mencabut izin kontak.' };
      }
      return { ok: true, consent: res.data as ContactConsentStatusResponse };
    },
    [apiCall]
  );

  const fetchSharedContacts = useCallback(
    async (conversationId: string) => {
      if (IS_DEMO_MODE && backendModeRef.current === 'local') {
        return {
          ok: true,
          contacts: {
            conversationId,
            channel: 'whatsapp',
            employerPhone: '+6281210248899',
            talentPhone: '+6281984125500',
            whatsappDeepLink: 'https://wa.me/6281984125500',
          },
        };
      }
      const res = await apiCall(`/api/conversations/${conversationId}/shared-contacts`);
      if (!res.ok) {
        return {
          ok: false,
          error: res.data?.error || 'Kontak WhatsApp baru terbuka setelah kedua pihak menyetujui.',
        };
      }
      return { ok: true, contacts: res.data as SharedContactsResponse };
    },
    [apiCall]
  );

  const presignAndUploadFile = useCallback(
    async (
      file: File,
      folder: 'deliverables' | 'disputes' | 'attachments',
      referenceId?: string
    ) => {
      if (backendModeRef.current === 'local') {
        return { ok: false, error: 'Unggah langsung S3 aktif saat terhubung ke server Rust.' };
      }
      const contentType = file.type || 'application/octet-stream';
      const presignRes = await apiCall('/api/uploads/presign', {
        method: 'POST',
        body: {
          folder,
          referenceId,
          fileName: file.name,
          contentType,
          contentLengthBytes: file.size,
        },
      });
      if (!presignRes.ok || !presignRes.data?.uploadUrl) {
        return {
          ok: false,
          error: presignRes.data?.error || 'Gagal membuat tautan unggah aman S3.',
        };
      }
      try {
        const putRes = await fetch(presignRes.data.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          body: file,
        });
        if (!putRes.ok) {
          return { ok: false, error: `Unggah ke penyimpanan S3 gagal (HTTP ${putRes.status}).` };
        }
        return {
          ok: true,
          s3Key: presignRes.data.s3Key as string,
          uploadUrl: presignRes.data.uploadUrl as string,
        };
      } catch {
        return { ok: false, error: 'Gagal menghubungi server penyimpanan objek S3.' };
      }
    },
    [apiCall]
  );

  const dict = useMemo(() => getDictionary(locale), [locale]);
  const activeMode: WorkspaceMode = profile?.activeMode ?? 'talent';

  const value: WorkspaceContextValue = {
    accountEmail,
    accessToken,
    authReady,
    remoteBackendAvailable,
    isDemoWorkspace: IS_DEMO_MODE && !accountEmail && !accessToken,
    demoBannerDismissed,
    dismissDemoBanner: () => setDemoBannerDismissed(true),
    loading,
    error,
    retryLoad: loadWorkspace,
    locale,
    setLocale,
    dict,
    currency,
    setCurrency,
    distanceUnit,
    setDistanceUnit,
    theme,
    toggleTheme,
    easyMode,
    toggleEasyMode,
    setEasyModeDirect,
    profile,
    talentProfile,
    employerProfile,
    blindTalents,
    opportunities,
    applications,
    tokenLedger,
    subscriptions,
    contracts,
    certificates,
    skillBadges,
    conversations,
    messagesByConversation,
    walletTransactions,
    paymentProviders,
    activeMode,
    switchMode,
    activateRole,
    signInWithAccount,
    verifyEmailOtp,
    resendEmailOtp,
    signInWithGoogle,
    requestPasswordReset,
    resetPasswordWithOtp,
    demoPresets: IS_DEMO_MODE ? DEMO_PRESET_ACCOUNTS : [],
    signInWithDemoPreset,
    enterDemoWorkspace,
    logout,
    deleteAccount,
    completeFirstQuest,
    saveTalentProfile,
    setOpenToWork,
    uploadProfileAvatar,
    removeProfileAvatar,
    saveEmployerProfile,
    unlockTalent,
    refundUnlockNoDeal,
    publishOpportunity,
    confirmOpportunityEscrow,
    cancelOpportunityWithRefund,
    toggleOpportunityPriority,
    deleteOpportunity,
    applyToOpportunity,
    openApplicantChat,
    updateApplicationStatus,
    fundContract,
    acceptContract,
    declineContract,
    payContract,
    submitDeliverable,
    uploadContractDeliverable,
    getDeliverableVaultPreview,
    getDeliverableVaultDownload,
    requestRevision,
    reportDispute,
    releaseContract,
    submitContractReview,
    withdrawWallet,
    sandboxTopUpWallet,
    buyTokenPack,
    activateSubscription,
    sendMessage,
    grantContactConsent,
    revokeContactConsent,
    fetchSharedContacts,
    presignAndUploadFile,
    joinConversationSocket,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
