const TOKEN_STORAGE_KEY = 'timu_access_token';
const SESSION_HEADER_KEY = 'timu_active_session_key';
const API_BASE = (
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || ''
).replace(/\/$/, '');

export interface ContractBoardApiResponse<TBoard = unknown> {
  contractId: string;
  board?: TBoard | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

function buildAuthHeaders(): Record<string, string> {
  let token = '';
  let sessionKey = '';
  try {
    token = sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
    sessionKey = localStorage.getItem(SESSION_HEADER_KEY) || '';
  } catch {
    token = '';
    sessionKey = '';
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else if (sessionKey) {
    headers['x-timu-session'] = sessionKey;
  }
  return headers;
}

export async function fetchContractBoardApi<TBoard>(
  contractId: string
): Promise<{ ok: boolean; data?: ContractBoardApiResponse<TBoard> }> {
  try {
    const res = await fetch(`${API_BASE}/api/contracts/${encodeURIComponent(contractId)}/board`, {
      method: 'GET',
      headers: buildAuthHeaders(),
      credentials: 'include',
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as ContractBoardApiResponse<TBoard>;
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

export async function saveContractBoardApi<TBoard>(
  contractId: string,
  board: TBoard
): Promise<{ ok: boolean; updatedAt?: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/contracts/${encodeURIComponent(contractId)}/board`, {
      method: 'PUT',
      headers: buildAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ board }),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as ContractBoardApiResponse<TBoard>;
    return { ok: true, updatedAt: data.updatedAt || undefined };
  } catch {
    return { ok: false };
  }
}
