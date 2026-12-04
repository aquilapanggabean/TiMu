import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getWorkspace, randomId, resolveSessionKey } from '../../../_store';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const ws = getWorkspace(resolveSessionKey(req));
  const { id } = req.query as { id: string };
  const opp = ws.opportunities.find((o) => o.id === id);
  if (!opp) return res.status(404).json({ error: 'Proyek tidak ditemukan.' });
  if (opp.status !== 'pending_payment') {
    return res.status(409).json({ error: 'Escrow untuk proyek ini sudah dibayar.' });
  }

  const nowIso = new Date().toISOString();
  opp.status = 'open';
  opp.escrowFundedMinor = opp.budgetMinor;
  opp.escrowPaymentRef = randomId('escrow_pre');
  opp.escrowPaidAt = nowIso;

  return res.json({ opportunity: opp });
}
