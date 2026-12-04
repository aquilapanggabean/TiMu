import type { VercelRequest, VercelResponse } from '@vercel/node';
import { canCancelOpportunityWithRefund } from '../../../../src/lib/domain';
import { getWorkspace, resolveSessionKey } from '../../../_store';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const ws = getWorkspace(resolveSessionKey(req));
  const { id } = req.query as { id: string };
  const opp = ws.opportunities.find((o) => o.id === id);
  if (!opp) return res.status(404).json({ error: 'Proyek tidak ditemukan.' });
  if (!canCancelOpportunityWithRefund(opp)) {
    return res.status(409).json({
      error: 'Proyek yang sudah memiliki talenta aktif tidak dapat dibatalkan langsung.',
    });
  }

  const wasPaid = opp.status === 'open' && (opp.escrowFundedMinor ?? 0) > 0;
  opp.status = 'closed';
  for (const appRec of ws.applications) {
    if (appRec.opportunityId === opp.id && appRec.status !== 'hired') {
      appRec.status = 'closed';
    }
  }

  return res.json({
    opportunity: opp,
    applications: ws.applications,
    refundedMinor: wasPaid ? opp.escrowFundedMinor || opp.budgetMinor : 0,
  });
}
