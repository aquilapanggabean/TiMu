import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  canTalentSubmitDeliverable,
  computeReviewDeadlineIso,
  isSafeExternalUrl,
} from '../../../src/lib/domain';
import type { ChatMessage } from '../../../src/types/timu';
import { getWorkspace, randomId, resolveSessionKey } from '../../_store';

const deliverableSchema = z.object({
  deliverableUrl: z
    .string()
    .trim()
    .min(5)
    .max(400)
    .refine(isSafeExternalUrl, 'Deliverable URL must be http or https'),
  deliverableNote: z.string().trim().min(5).max(1000),
});

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const ws = getWorkspace(resolveSessionKey(req));
  const { id: contractId } = req.query as { id: string };
  const contract = ws.contracts.find((c) => c.id === contractId);
  if (!contract) return res.status(404).json({ error: 'Kontrak Escrow tidak ditemukan.' });
  if (!canTalentSubmitDeliverable(contract.escrowStatus)) {
    return res.status(409).json({
      error:
        contract.escrowStatus === 'pending_funding'
          ? 'Dana Escrow belum masuk. Tunggu UMKM mengunci dana sebelum mengirim hasil kerja.'
          : 'Hasil kerja tidak dapat dikirim pada status kontrak saat ini.',
    });
  }

  const parsed = deliverableSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Masukkan tautan dan catatan hasil kerja.',
    });
  }

  const nowIso = new Date().toISOString();
  contract.deliverableUrl = parsed.data.deliverableUrl;
  contract.deliverableNote = parsed.data.deliverableNote;
  contract.escrowStatus = 'deliverable_submitted';
  contract.deliverableSubmittedAt = nowIso;
  contract.reviewDeadlineAt = computeReviewDeadlineIso(nowIso);
  contract.updatedAt = nowIso;

  if (contract.opportunityId) {
    const opp = ws.opportunities.find((o) => o.id === contract.opportunityId);
    if (opp) opp.status = 'awaiting_approval';
  }

  const conv = ws.conversations.find((c) => c.contractId === contract.id);
  if (conv) {
    const msg: ChatMessage = {
      id: randomId('msg'),
      conversationId: conv.id,
      senderId: 'system',
      senderName: contract.talentName,
      body: `Hasil kerja untuk "${contract.title}" telah diunggah. UMKM memiliki waktu 3x24 jam untuk memeriksa dan menyetujui.`,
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
