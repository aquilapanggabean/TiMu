import http from 'k6/http';
import { check, sleep } from 'k6';
import { uuidv4 } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

export const options = {
  scenarios: {
    read_discovery: {
      executor: 'ramping-vus',
      exec: 'browseWorkspaceAndTalents',
      stages: [
        { duration: '1m', target: 30 },
        { duration: '5m', target: 50 },
        { duration: '1m', target: 0 },
      ],
    },
    financial_idempotent: {
      executor: 'constant-vus',
      exec: 'idempotentTokenBuy',
      vus: 10,
      duration: '5m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.005'],
    'http_req_duration{endpoint:workspace}': ['p(95)<150', 'p(99)<350'],
    'http_req_duration{endpoint:blind_talents}': ['p(95)<100', 'p(99)<250'],
    'http_req_duration{endpoint:financial}': ['p(95)<300', 'p(99)<600'],
  },
};

const BASE = __ENV.API_BASE_URL || 'http://127.0.0.1:8080';
const JWT = __ENV.TEST_JWT;

export function browseWorkspaceAndTalents() {
  const headers = {
    Authorization: `Bearer ${JWT}`,
    'Accept-Encoding': 'br, gzip',
  };
  const ws = http.get(`${BASE}/api/workspace`, { headers, tags: { endpoint: 'workspace' } });
  check(ws, {
    'workspace 200': (r) => r.status === 200,
    'compressed br/gzip': (r) => ['br', 'gzip'].includes(r.headers['Content-Encoding']),
  });

  const bt = http.get(`${BASE}/api/blind-talents?limit=20`, { headers, tags: { endpoint: 'blind_talents' } });
  check(bt, { 'blind-talents 200': (r) => r.status === 200 });
  sleep(0.5);
}

export function idempotentTokenBuy() {
  const key = uuidv4();
  const headers = {
    Authorization: `Bearer ${JWT}`,
    'Content-Type': 'application/json',
    'Idempotency-Key': key,
  };
  const body = JSON.stringify({ packId: 'pack_1', currency: 'IDR' });
  const r1 = http.post(`${BASE}/api/billing/tokens`, body, { headers, tags: { endpoint: 'financial' } });
  const r2 = http.post(`${BASE}/api/billing/tokens`, body, { headers, tags: { endpoint: 'financial' } });
  check(r1, { 'first 200/201': (r) => r.status === 200 || r.status === 201 });
  check(r2, { 'replay header true': (r) => r.headers['Idempotent-Replayed'] === 'true' });
  sleep(1);
}
