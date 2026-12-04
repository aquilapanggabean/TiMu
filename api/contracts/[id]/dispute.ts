import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { canFileDispute, isSafeExternalUrl } from '../../../src/lib/domain';
import type { ChatMessage, DisputeReport } from '../../../src/types/timu';
import { getWorkspace, randomId, resolveSessionKey } from '../../_store';

const disputeSchema = z.object({
  reportedByRole: z.enum(['employer', 'talent']),
  reason: z.string().trim().min(3).max(200),
  chronology: z.string().trim().min(10).max(2000),
  evidenceFileName: z.string().trim().max(200).optional(),
  evidenceUrl: z
    .string()
    .trim()
    .max(400)
    .optional()
    .refine((val) => !val || isSafeExternalUrl(val), 'Tautan bukti harus berupa URL http/https'),
  chatTranscriptAttached: z.boolean().default(true),
  conversationId: z.string().trim().max(128).optional(),
});

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const ws = getWorkspace(resolveSessionKey(req));
  const { id } = req.query as { id: string };
  const contract = ws.contracts.find((c) => c.id === id);
  if (!contract) return res.status(404).json({ error: 'Kontrak Escrow tidak ditemukan.' });
  if (!canFileDispute(contract.escrowStatus)) {
    return res.status(409).json({
      error: 'Laporan sengketa hanya bisa diajukan pada proyek aktif atau menunggu persetujuan.',
    });
  }

  const parsed = disputeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Lengkapi alasan dan kronologi laporan.',
    });
  }

  const d = parsed.data;
  const nowIso = new Date().toISOString();
  const conv = d.conversationId
    ? ws.conversations.find((c) => c.id === d.conversationId)
    : ws.conversations.find((c) => c.contractId === contract.id);

  const dispute: DisputeReport = {
    id: randomId('dsp'),
    contractId: contract.id,
    opportunityId: contract.opportunityId,
    reportedByRole: d.reportedByRole,
    reason: d.reason,
    chronology: d.chronology,
    evidenceFileName: d.evidenceFileName || undefined,
    evidenceUrl: d.evidenceUrl || undefined,
    chatTranscriptAttached: d.chatTranscriptAttached,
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
    const reporterLabel = d.reportedByRole === 'employer' ? contract.businessName : contract.talentName;
    const msg: ChatMessage = {
      id: randomId('msg'),
      conversationId: conv.id,
      senderId: 'system',
      senderName: 'Mediasi TiMu',
      body: `Laporan sengketa diajukan oleh ${reporterLabel} (${d.reason}). Dana Escrow dibekukan sementara dalam status Dalam Peninjauan.${
        d.chatTranscriptAttached ? ' Riwayat Chat TiMu dilampirkan sebagai bukti resmi.' : ''
      }`,
      createdAt: nowIso,
    };
    ws.messagesByConversation[conv.id] = [...(ws.messagesByConversation[conv.id] || []), msg];
    conv.lastMessagePreview = msg.body.slice(0, 120);
    conv.lastMessageAt = nowIso;
  }

  return res.json({
    contract,
    dispute,
    opportunities: ws.opportunities,
    conversations: ws.conversations,
    messagesByConversation: ws.messagesByConversation,
  });
}
