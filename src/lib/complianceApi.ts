import type {
  ComplianceProfile,
  ContractTaxDocuments,
  LegalEntityType,
  PayoutLedgerItem,
} from '../types/timu';

const TOKEN_STORAGE_KEY = 'timu_access_token';
const SESSION_HEADER_KEY = 'timu_active_session_key';
const API_BASE = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || '').replace(/\/$/, '');

async function requestCompliance<T>(path: string, init?: RequestInit): Promise<T> {
  let token = '';
  let sessionKey = '';
  try {
    token = sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
    sessionKey = localStorage.getItem(SESSION_HEADER_KEY) || '';
  } catch {
    token = '';
    sessionKey = '';
  }

  const doFetch = async (tok: string) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (tok) {
      headers.Authorization = `Bearer ${tok}`;
    } else if (sessionKey) {
      headers['x-timu-session'] = sessionKey;
    }
    return fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  };

  let res = await doFetch(token);
  if (res.status === 401 && token) {
    const refreshRes = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshRes.ok) {
      const refreshJson = (await refreshRes.json().catch(() => ({}))) as { token?: string };
      if (refreshJson.token) {
        try {
          sessionStorage.setItem(TOKEN_STORAGE_KEY, refreshJson.token);
        } catch {
          // ignore
        }
        res = await doFetch(refreshJson.token);
      }
    }
  }

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    detail?: string;
  } & T;

  if (!res.ok) {
    throw new Error(payload.error || payload.detail || `Permintaan kepatuhan gagal (${res.status}).`);
  }
  return payload;
}

export function fetchComplianceProfile(): Promise<ComplianceProfile> {
  return requestCompliance<ComplianceProfile>('/api/compliance/profile');
}

export function saveComplianceProfile(body: {
  legalEntityType: LegalEntityType;
  nikNpwp16?: string;
  taxAddress?: string;
  payoutBankCode?: string;
  payoutAccountNumber?: string;
  payoutAccountHolderName?: string;
  pmk37Under500mDeclared?: boolean;
  pmk37DeclarationS3Key?: string;
  pmk37SkbS3Key?: string;
}): Promise<ComplianceProfile> {
  return requestCompliance<ComplianceProfile>('/api/compliance/profile', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function fetchPayoutLedgers(): Promise<PayoutLedgerItem[]> {
  return requestCompliance<PayoutLedgerItem[]>('/api/payout-ledgers');
}

export function fetchContractTaxDocuments(contractId: string): Promise<ContractTaxDocuments> {
  return requestCompliance<ContractTaxDocuments>(
    `/api/contracts/${encodeURIComponent(contractId)}/tax-documents`
  );
}

export function exportMyPersonalData(): Promise<Record<string, unknown>> {
  return requestCompliance<Record<string, unknown>>('/api/compliance/data-export');
}
