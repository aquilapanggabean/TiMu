import type {
  AdminAuditLogItem,
  AdminDisputeItem,
  AdminOverviewStats,
  AdminUserItem,
  AdminWithdrawalItem,
  VerifiableCertificate,
} from '../types/timu';

const TOKEN_STORAGE_KEY = 'timu_access_token';
const API_BASE = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || '').replace(/\/$/, '');

async function requestAdmin<T>(path: string, init?: RequestInit): Promise<T> {
  let token = '';
  try {
    token = sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    token = '';
  }

  const doFetch = async (tok: string) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (tok) {
      headers.Authorization = `Bearer ${tok}`;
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
    throw new Error(payload.error || payload.detail || `Permintaan admin gagal (${res.status}).`);
  }
  return payload;
}

export async function fetchAdminOverview(): Promise<AdminOverviewStats> {
  return requestAdmin<AdminOverviewStats>('/api/admin/overview');
}

export async function fetchAdminDisputes(): Promise<AdminDisputeItem[]> {
  const res = await requestAdmin<{ disputes: AdminDisputeItem[] }>('/api/admin/disputes');
  return res.disputes;
}

export async function resolveAdminDispute(
  disputeId: string,
  body: {
    outcome: 'release_to_talent' | 'refund_to_employer' | 'split_settlement';
    note: string;
    talentPayoutMinor?: number;
  }
): Promise<AdminDisputeItem> {
  const res = await requestAdmin<{ dispute: AdminDisputeItem }>(
    `/api/admin/disputes/${encodeURIComponent(disputeId)}/resolve`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  return res.dispute;
}

export async function fetchAdminWithdrawals(): Promise<AdminWithdrawalItem[]> {
  const res = await requestAdmin<{ withdrawals: AdminWithdrawalItem[] }>('/api/admin/withdrawals');
  return res.withdrawals;
}

export async function processAdminWithdrawal(
  txId: string,
  body: { action: 'approve' | 'reject'; note?: string }
): Promise<AdminWithdrawalItem> {
  const res = await requestAdmin<{ withdrawal: AdminWithdrawalItem }>(
    `/api/admin/withdrawals/${encodeURIComponent(txId)}/process`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  return res.withdrawal;
}

export async function fetchAdminUsers(): Promise<AdminUserItem[]> {
  const res = await requestAdmin<{ users: AdminUserItem[] }>('/api/admin/users');
  return res.users;
}

export async function fetchAdminAuditLogs(limit = 100): Promise<AdminAuditLogItem[]> {
  const res = await requestAdmin<{ logs: AdminAuditLogItem[] }>(
    `/api/admin/audit-logs?limit=${limit}`
  );
  return res.logs;
}

export async function fetchAdminCertificates(): Promise<VerifiableCertificate[]> {
  const res = await requestAdmin<{ certificates: VerifiableCertificate[] }>(
    '/api/admin/certificates'
  );
  return res.certificates;
}

export async function revokeAdminCertificate(
  certId: string,
  reason: string
): Promise<VerifiableCertificate> {
  const res = await requestAdmin<{ certificate: VerifiableCertificate }>(
    `/api/admin/certificates/${encodeURIComponent(certId)}/revoke`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
  return res.certificate;
}

export async function fetchPresignedEvidenceUrl(key: string): Promise<string> {
  const res = await requestAdmin<{ url?: string; downloadUrl?: string }>(
    `/api/uploads/presign?s3Key=${encodeURIComponent(key)}`
  );
  return res.downloadUrl || res.url || '';
}
