import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { canEmployerRequestRevision } from '../../../src/lib/domain';
import type { ChatMessage } from '../../../src/types/timu';
import { getWorkspace, randomId, resolveSessionKey } from '../../_store';

const revisionSchema = z.object({
  note: z.string().trim().min(5, 'Catatan revisi minimal 5 karakter.').max(1000),
});

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const ws = getWorkspace(resolveSessionKey(req));
  const { id } = req.query as { id: string };
  const contract = ws.contracts.find((c) => c.id === id);
  if (!contract) return res.status(404).json({ error: 'Kontrak Escrow tidak ditemukan.' });
  if (!canEmployerRequestRevision(contract.escrowStatus)) {
    return res.status(409).json({
      error: 'Revisi hanya dapat diminta saat hasil kerja sedang menunggu persetujuan.',
    });
  }

  const parsed = revisionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Catatan revisi minimal 5 karakter.',
    });
  }

  const nowIso = new Date().toISOString();
  contract.escrowStatus = 'revision_requested';
  contract.revisionNotes = [
    ...(contract.revisionNotes || []),
    { note: parsed.data.note, requestedAt: nowIso },
  ];
  contract.updatedAt = nowIso;

  if (contract.opportunityId) {
    const opp = ws.opportunities.find((o) => o.id === contract.opportunityId);
    if (opp) opp.status = 'active';
  }

  const conv = ws.conversations.find((c) => c.contractId === contract.id);
  if (conv) {
    const msg: ChatMessage = {
      id: randomId('msg'),
      conversationId: conv.id,
      senderId: 'system',
      senderName: contract.businessName,
      body: `UMKM meminta revisi untuk "${contract.title}": ${parsed.data.note}`,
      createdAt: nowIso,
    };
    ws.messagesByConversation[conv.id] = [...(ws.messagesByConversation[conv.id] || []), msg];
    conv.lastMessagePreview = msg.body.slice(0, 120);
    conv.lastMessageAt = nowIso;
  }

  return res.json({
    contract,
    opportunities: ws.opportunities,
    conversations: ws.conversations,
    messagesByConversation: ws.messagesByConversation,
  });
}
