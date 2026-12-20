import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowCounterClockwise as RefreshCcw,
  ArrowLeft,
  CheckCircle as CheckCircle2,
  Lock,
  PaperPlaneRight as Send,
  Phone,
  ShieldCheck,
  ShieldWarning as ShieldAlert,
  UploadSimple as Upload,
  UserCircle as UserRound,
  Warning as AlertTriangle,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { EscrowBreakdownBox } from '../components/EscrowBreakdownBox';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { EscrowStatusBadge } from '../components/StatusBadge';
import { DisputeReportModal } from '../components/DisputeReportModal';
import {
  canEmployerApproveRelease,
  canFileDispute,
  canTalentSubmitDeliverable,
  formatMoney,
  parseMajorToMinor,
} from '../lib/domain';

interface ChatPageProps {
  role: 'talent' | 'employer';
  embedded?: boolean;
  initialConversationId?: string | null;
}

function formatShortTime(iso: string, isId: boolean): string {
  const date = new Date(iso);
  const diffHours = (Date.now() - date.getTime()) / 3600000;
  if (diffHours < 16) {
    return date.toLocaleTimeString(isId ? 'id-ID' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  if (diffHours < 40) return isId ? 'Kemarin' : 'Yesterday';
  return date.toLocaleDateString(isId ? 'id-ID' : 'en-US', { weekday: 'short' });
}

export const ChatPage: React.FC<ChatPageProps> = ({
  role,
  embedded = false,
  initialConversationId = null,
}) => {
  const navigate = useNavigate();
  const {
    locale,
    currency,
    easyMode,
    loading,
    error,
    retryLoad,
    profile,
    conversations,
    messagesByConversation,
    contracts,
    certificates,
    sendMessage,
    grantContactConsent,
    fetchSharedContacts,
    joinConversationSocket,
    fundContract,
    acceptContract,
    declineContract,
    payContract,
    refundUnlockNoDeal,
    submitDeliverable,
    requestRevision,
    reportDispute,
    releaseContract,
  } = useWorkspace();

  const isId = locale === 'id';
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [draftMsg, setDraftMsg] = useState('');
  const [sending, setSending] = useState(false);

  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [hireConfirmChecked, setHireConfirmChecked] = useState(false);
  const [noDealRefundOpen, setNoDealRefundOpen] = useState(false);
  const [deliverableModalOpen, setDeliverableModalOpen] = useState(false);
  const [releaseConfirmOpen, setReleaseConfirmOpen] = useState(false);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionNote, setRevisionNote] = useState('');
  const [disputeOpen, setDisputeOpen] = useState(false);

  const [hireTitle, setHireTitle] = useState('Desain menu kafe');
  const [hireScope, setHireScope] = useState('File siap cetak PDF dan versi digital QR table tent.');
  const [hireBudgetMajor, setHireBudgetMajor] = useState(currency === 'IDR' ? '250000' : '40');
  const [deliverableUrl, setDeliverableUrl] = useState('');
  const [deliverableNote, setDeliverableNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const roleConversations = useMemo(() => {
    if (!profile) return [];
    if (role === 'employer') {
      return conversations.filter((c) => c.employerId === profile.id);
    }
    return conversations.filter((c) => c.talentId === profile.id);
  }, [conversations, profile, role]);

  const [searchParams] = useSearchParams();
  const queryConvId = searchParams.get('conv');
  const preferredConvId = initialConversationId || queryConvId;

  useEffect(() => {
    if (preferredConvId && roleConversations.some((c) => c.id === preferredConvId)) {
      setSelectedConvId(preferredConvId);
      return;
    }
    if (!selectedConvId && roleConversations.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setSelectedConvId(roleConversations[0].id);
    }
  }, [roleConversations, selectedConvId, preferredConvId]);

  const activeConv = roleConversations.find((c) => c.id === selectedConvId) || null;
  const activeMessages = activeConv ? messagesByConversation[activeConv.id] || [] : [];
  const activeContract = activeConv?.contractId
    ? contracts.find((c) => c.id === activeConv.contractId)
    : undefined;

  // Bug Fix: Dynamically look up the actual certificate minted for activeContract.id
  const activeCertificate = activeContract
    ? certificates.find((c) => c.contractId === activeContract.id)
    : undefined;

  useEffect(() => {
    if (activeConv) {
      joinConversationSocket(activeConv.id);
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeConv, activeMessages.length, joinConversationSocket]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || activeConv.closedAt || !draftMsg.trim()) return;
    setSending(true);
    await sendMessage(activeConv.id, draftMsg.trim());
    setDraftMsg('');
    setSending(false);
  };

  const handleQuickReply = async (text: string) => {
    if (!activeConv || activeConv.closedAt) return;
    setSending(true);
    await sendMessage(activeConv.id, text);
    setSending(false);
  };

  const handleShareWhatsApp = async () => {
    if (!activeConv) return;
    setSending(true);
    const consentRes = await grantContactConsent(activeConv.id, 'whatsapp');
    if (consentRes.ok && consentRes.consent) {
      if (consentRes.consent.mutualUnlocked) {
        const contactsRes = await fetchSharedContacts(activeConv.id);
        setFeedback({
          type: 'success',
          text: contactsRes.ok && contactsRes.contacts
            ? `Kedua pihak menyetujui berbagi kontak WhatsApp: ${contactsRes.contacts.whatsappDeepLink}`
            : 'Berbagi kontak WhatsApp aktif (Mutual Opt-In).',
        });
      } else {
        setFeedback({
          type: 'success',
          text: 'Persetujuan berbagi WhatsApp Anda dicatat. Menunggu persetujuan pihak lawan.',
        });
      }
    } else {
      setFeedback({
        type: 'error',
        text: consentRes.error || 'Gagal mencatat persetujuan berbagi WhatsApp.',
      });
    }
    setSending(false);
  };

  const handleFundEscrow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !hireConfirmChecked) return;
    const grossMinor = parseMajorToMinor(hireBudgetMajor, currency);
    if (!hireTitle.trim() || grossMinor <= 0) return;

    // Close the Radix Dialog first so body pointer-events lock & focus trap cannot block Midtrans Snap
    setHireModalOpen(false);
    setActionBusy(true);
    try {
      const res = await fundContract({
        conversationId: activeConv.id,
        talentId: activeConv.talentId,
        title: hireTitle.trim(),
        scopeSummary: hireScope.trim(),
        grossAmountMinor: grossMinor,
        currency,
        clickwrapAccepted: true,
      });
      if (res.ok) {
        setHireConfirmChecked(false);
        const awaitingOffer = res.contract?.escrowStatus === 'awaiting_acceptance';
        const msg = awaitingOffer
          ? easyMode
            ? 'Offer terkirim. Dana baru dikunci setelah pekerja menyetujui.'
            : 'Offer terkirim. Dana Escrow baru dikunci setelah talenta menyetujui.'
          : easyMode
          ? 'Dana berhasil dikunci di Rekening Bersama Aman. Pekerjaan kini berstatus Aktif.'
          : 'Dana proyek berhasil dikunci di Escrow. Proyek kini berstatus Aktif.';
        setFeedback({ type: 'success', text: msg });
        toast.success(msg);
      } else {
        const msg = res.error || 'Gagal membuka Escrow.';
        setFeedback({ type: 'error', text: msg });
        toast.error(msg);
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContract) return;
    if (deliverableNote.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Mohon isi catatan hasil kerja minimal 5 karakter.' });
      return;
    }
    setActionBusy(true);
    const res = await submitDeliverable(activeContract.id, deliverableUrl.trim(), deliverableNote.trim());
    setActionBusy(false);
    if (res.ok) {
      setDeliverableModalOpen(false);
      setDeliverableNote('');
      setFeedback({
        type: 'success',
        text: 'Hasil kerja terkirim! UMKM memiliki batas 3x24 jam untuk memeriksa dan menyetujui.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim hasil kerja.' });
    }
  };

  const handleConfirmReleaseFunds = async () => {
    if (!activeContract) return;
    setActionBusy(true);
    const res = await releaseContract(activeContract.id);
    setActionBusy(false);
    setReleaseConfirmOpen(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: `Proyek selesai! Dana Escrow cair (+75 EXP) & Sertifikat ${res.certificate?.verificationCode ?? ''} otomatis terbit.`,
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mencairkan Escrow.' });
    }
  };

  const handleOfferDecision = async (accept: boolean) => {
    if (!activeContract) return;
    setActionBusy(true);
    const res = accept
      ? await acceptContract(activeContract.id)
      : await declineContract(activeContract.id);
    setActionBusy(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: accept
          ? `Offer diterima. Menunggu UMKM membayar dana ke ${escrowWord}.`
          : 'Offer ditolak. Kontrak dibatalkan tanpa penarikan dana.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Offer tidak dapat diproses.' });
    }
  };

  const handlePayEscrow = async () => {
    if (!activeContract) return;
    setActionBusy(true);
    const res = await payContract(activeContract.id);
    setActionBusy(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: `Pembayaran dana ${escrowWord} diproses.` });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal membayar Escrow.' });
    }
  };

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContract || revisionNote.trim().length < 5) return;
    setActionBusy(true);
    const res = await requestRevision(activeContract.id, revisionNote.trim());
    setActionBusy(false);
    if (res.ok) {
      setRevisionOpen(false);
      setRevisionNote('');
      setFeedback({
        type: 'success',
        text: 'Permintaan revisi terkirim ke talenta. Dana tetap ditahan aman di Escrow.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim revisi.' });
    }
  };

  const handleConfirmNoDealRefund = async () => {
    if (!activeConv) return;
    setActionBusy(true);
    const res = await refundUnlockNoDeal(activeConv.id);
    setActionBusy(false);
    setNoDealRefundOpen(false);
    if (res.ok) {
      const refunded = res.refundedTokens ?? 1;
      setFeedback({
        type: 'success',
        text:
          refunded > 0
            ? `Berhasil ditandai tidak sepakat. ${refunded} Token telah dikembalikan ke saldo UMKM Anda.`
            : 'Berhasil ditandai tidak sepakat. Chat ini gratis, jadi tidak ada Token yang dikembalikan.',
      });
    } else {
      setFeedback({
        type: 'error',
        text: res.error || 'Gagal menandai tidak sepakat.',
      });
    }
  };

  if (loading && conversations.length === 0) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const escrowWord = easyMode ? 'Rekening Bersama Aman' : 'Escrow';

  if (role === 'employer' && roleConversations.length === 0) {
    return (
      <div className="mx-auto my-8 max-w-md rounded-[var(--radius-lg)] border border-line bg-surface px-8 py-12 text-center space-y-4">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-subtle text-brand">
          <Lock className="h-7 w-7" weight="duotone" aria-hidden="true" />
        </div>
        <h1 className="type-h2 text-ink">Pesan belum terbuka</h1>
        <p className="text-sm leading-relaxed text-muted">
          Pilih pekerja terlebih dahulu untuk membuka ruang pesan aman dan fitur {escrowWord}.
        </p>
        <button
          type="button"
          onClick={() => navigate('/employer/discover')}
          className="min-h-[46px] rounded-[var(--radius-md)] bg-gold px-6 text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
        >
          {easyMode ? 'Cari Pekerja Sekarang' : 'Cari Talenta Tanpa Bias'}
        </button>
      </div>
    );
  }

  const quickReplies =
    role === 'talent'
      ? ['Saya siap mulai hari ini', 'Boleh lihat referensi desainnya?']
      : ['Boleh kirim estimasi waktunya?', `Mari kita kunci dana di ${escrowWord}`];

  return (
    <div className="space-y-4">
      {!embedded && (
        <div className="flex items-baseline justify-between">
          <div>
            <h1 className="type-h1 text-ink">
              {easyMode ? 'Pesan & Rekening Bersama Aman' : 'Chat & Ruang Escrow TiMu'}
            </h1>
            <p className="text-sm text-muted tabular-nums">
              {roleConversations.length} percakapan aktif
            </p>
          </div>
        </div>
      )}

      {/* Prominent Legal Proof & Escrow Protection Banner (Top of Chat) */}
      <div
        data-testid="chat-protection-banner"
        className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-brand/35 bg-subtle px-4 py-3.5 text-xs sm:text-sm font-bold text-ink"
      >
        <ShieldCheck className="h-5 w-5 shrink-0 text-brand mt-0.5" aria-hidden="true" />
        <p>
          {easyMode
            ? 'Transaksi & kesepakatan di dalam pesan TiMu dilindungi Rekening Bersama Aman dan tercatat sebagai bukti resmi.'
            : 'Transaksi & kesepakatan di dalam chat TiMu dilindungi Escrow dan tercatat sebagai bukti resmi.'}
        </p>
      </div>

      {/* Desktop Split-Pane & Mobile List-to-Thread */}
      <div className="grid min-h-[580px] grid-cols-1 overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface lg:grid-cols-12">
        {/* Conversation List Pane */}
        <aside
          className={`border-r border-line lg:col-span-4 ${
            activeConv ? 'hidden lg:flex lg:flex-col' : 'flex flex-col'
          }`}
        >
          <div className="border-b border-line px-4 py-3.5 text-xs font-bold text-muted">
            Daftar Percakapan
          </div>
          <div className="divide-y divide-line flex-1 overflow-y-auto">
            {roleConversations.map((conv, idx) => {
              const title = role === 'employer' ? conv.talentName : conv.businessName;
              const selected = activeConv?.id === conv.id;
              const hasUnread = !selected && idx === 0;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedConvId(conv.id)}
                  className={`flex w-full items-center gap-3.5 px-4 py-4 text-left transition-colors ${
                    selected ? 'bg-subtle' : 'bg-surface hover:bg-canvas'
                  }`}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg">
                    <UserRound className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-ink">{title}</span>
                      <span className="shrink-0 text-xs text-muted tabular-nums">
                        {formatShortTime(conv.lastMessageAt, isId)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className={`truncate text-xs ${hasUnread ? 'font-semibold text-ink' : 'text-muted'}`}>
                        {conv.lastMessagePreview}
                      </p>
                      {hasUnread && (
                        <span aria-label="Belum dibaca" className="h-2 w-2 shrink-0 rounded-full bg-gold" />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Active Thread Pane */}
        <section
          className={`flex flex-col lg:col-span-8 ${activeConv ? 'flex' : 'hidden lg:flex'}`}
        >
          {activeConv ? (
            <>
              {/* Thread Header */}
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedConvId(null)}
                    aria-label="Kembali ke daftar percakapan"
                    className="lg:hidden flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-line text-ink hover:bg-subtle"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-base font-bold text-ink">
                      {role === 'employer' ? activeConv.talentName : activeConv.businessName}
                    </h2>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      {activeContract ? (
                        <EscrowStatusBadge status={activeContract.escrowStatus} easyMode={easyMode} />
                      ) : (
                        <span className="text-xs text-muted">Ruang Chat Terverifikasi</span>
                      )}
                    </div>
                  </div>
                </div>

                {role === 'talent' && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={handleShareWhatsApp}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line bg-canvas px-3 text-xs font-bold text-ink hover:bg-subtle whitespace-nowrap"
                  >
                    <Phone className="h-3.5 w-3.5 text-brand-fresh" aria-hidden="true" />
                    Bagikan WhatsApp
                  </button>
                )}
              </div>

              {/* Pinned Role Quick Action & Escrow Contract Bar */}
              <div className="border-b border-line bg-subtle px-4 py-3">
                {activeContract ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                        <ShieldCheck className="h-4 w-4 text-brand-fresh" aria-hidden="true" />
                        {activeContract.title}
                      </p>
                      <p className="text-xs text-muted tabular-nums">
                        {formatMoney(activeContract.grossAmountMinor, activeContract.currency, locale)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/workspace/${activeContract.id}`}
                        className="inline-flex min-h-[40px] items-center rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-xs font-bold text-ink hover:bg-subtle"
                      >
                        Buka Ruang Kerja
                      </Link>

                      {activeContract.escrowStatus === 'awaiting_acceptance' && role === 'talent' && (
                        <>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleOfferDecision(true)}
                            className="inline-flex min-h-[40px] items-center rounded-xl bg-brand px-4 text-xs font-extrabold text-brand-fg hover:bg-brand-hover disabled:opacity-50"
                          >
                            Terima Offer
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleOfferDecision(false)}
                            className="inline-flex min-h-[40px] items-center rounded-xl border border-line-strong bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle disabled:opacity-50"
                          >
                            Tolak
                          </button>
                        </>
                      )}

                      {activeContract.escrowStatus === 'awaiting_acceptance' && role === 'employer' && (
                        <span className="text-xs font-semibold text-muted">
                          Menunggu persetujuan talenta
                        </span>
                      )}

                      {activeContract.escrowStatus === 'pending_funding' && role === 'employer' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={handlePayEscrow}
                          className="inline-flex min-h-[40px] items-center rounded-xl bg-gold px-4 text-xs font-extrabold text-gold-fg hover:bg-gold-hover disabled:opacity-50"
                        >
                          Bayar Escrow
                        </button>
                      )}

                      {activeContract.escrowStatus === 'cancelled' && (
                        <span className="text-xs font-semibold text-muted">
                          Offer dibatalkan
                        </span>
                      )}

                      {/* Talent quick action: Kirim Hasil Kerja (guarded by Pre-Funded lock) */}
                      {role === 'talent' && canTalentSubmitDeliverable(activeContract.escrowStatus) && (
                        <button
                          type="button"
                          data-testid="chat-submit-deliverable-btn"
                          onClick={() => setDeliverableModalOpen(true)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] bg-gold px-4 text-xs font-extrabold text-gold-fg hover:bg-gold-hover"
                        >
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          {activeContract.escrowStatus === 'revision_requested'
                            ? 'Kirim Hasil Revisi'
                            : 'Kirim Hasil Kerja'}
                        </button>
                      )}

                      {/* Employer quick actions when deliverable submitted: Proyek Selesai + Minta Revisi */}
                      {role === 'employer' && canEmployerApproveRelease(activeContract.escrowStatus) && (
                        <>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => setReleaseConfirmOpen(true)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] bg-emerald-700 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {easyMode ? 'Pekerjaan Selesai' : 'Proyek Selesai'}
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => {
                              setRevisionNote('');
                              setRevisionOpen(true);
                            }}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas"
                          >
                            <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Revisi
                          </button>
                        </>
                      )}

                      {/* Two-Way Dispute quick action */}
                      {canFileDispute(activeContract.escrowStatus) && (
                        <button
                          type="button"
                          onClick={() => setDisputeOpen(true)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-md)] border border-rose-500/50 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-200"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          Laporkan
                        </button>
                      )}

                      {/* Dynamic Certificate Link (Bug Fixed) */}
                      {activeContract.escrowStatus === 'released' && activeCertificate && (
                        <Link
                          to={`/verify/${activeCertificate.verificationCode}`}
                          className="inline-flex min-h-[38px] items-center rounded-[var(--radius-md)] bg-brand px-3.5 text-xs font-bold text-brand-fg"
                        >
                          Lihat Sertifikat ({activeCertificate.verificationCode})
                        </Link>
                      )}
                    </div>
                  </div>
                ) : role === 'employer' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-muted">
                      Sepakati ruang lingkup di chat lalu buka {escrowWord} (biaya admin 10%), atau pilih Tidak Sepakat bila tidak terjadi kesepakatan.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setNoDealRefundOpen(true)}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-xs font-bold text-ink hover:bg-canvas whitespace-nowrap"
                      >
                        <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Tidak Sepakat
                      </button>
                      <button
                        type="button"
                        data-testid="chat-open-escrow-btn"
                        onClick={() => {
                          setHireConfirmChecked(false);
                          setHireModalOpen(true);
                        }}
                        className="min-h-[42px] rounded-[var(--radius-md)] bg-gold px-4 text-xs font-extrabold text-gold-fg hover:bg-gold-hover whitespace-nowrap"
                      >
                        {easyMode ? 'Buka Rekening Bersama' : 'Buka Escrow'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-muted">
                    Tunggu UMKM membuka {escrowWord} sebelum memulai pengerjaan agar pembayaran Anda terjamin.
                  </p>
                )}
              </div>

              {feedback && (
                <div
                  role="status"
                  className={`mx-4 mt-3 rounded-[var(--radius-md)] px-3.5 py-2.5 text-xs font-semibold ${
                    feedback.type === 'success'
                      ? 'bg-status-success-bg text-status-success-text'
                      : 'bg-status-error-bg text-status-error-text'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {/* Messages Stream */}
              <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
                {activeMessages.map((msg) => {
                  const isSystem = msg.senderId === 'system';
                  const isMine = msg.senderId === profile?.id;
                  if (isSystem) {
                    return (
                      <div key={msg.id} className="flex justify-center">
                        <div className="max-w-[90%] rounded-[var(--radius-md)] border border-line bg-canvas px-3.5 py-2 text-center text-xs font-semibold text-muted">
                          {msg.body}
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={msg.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-[var(--radius-lg)] px-4 py-3 text-sm leading-relaxed ${
                          isMine
                            ? 'rounded-br-sm bg-brand text-brand-fg'
                            : 'rounded-bl-sm border border-line bg-subtle text-ink'
                        }`}
                      >
                        <p>{msg.body}</p>
                        {msg.sharedContactPayload && (
                          <p className="mt-2 rounded-lg bg-black/10 px-2.5 py-1.5 text-xs font-bold tabular-nums">
                            WhatsApp: {msg.sharedContactPayload.phone}
                          </p>
                        )}
                        <span
                          className={`mt-1 block text-right text-[11px] tabular-nums ${
                            isMine ? 'opacity-75' : 'text-muted'
                          }`}
                        >
                          {formatShortTime(msg.createdAt, isId)}
                        </span>
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              {/* Quick Reply Chips + Composer */}
              <div className="border-t border-line p-3.5 space-y-2.5">
                {activeConv.closedAt && (
                  <p
                    role="status"
                    className="rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-xs leading-relaxed text-muted"
                  >
                    Diskusi ditutup tanpa kesepakatan. Pesan baru tidak bisa dikirim. Ruang ini
                    terbuka lagi bila UMKM menyetujui lamaran, membuka profil, atau mengirim
                    penawaran baru.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {quickReplies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      disabled={sending || !!activeConv.closedAt}
                      onClick={() => handleQuickReply(reply)}
                      className="rounded-[var(--radius-sm)] border border-line bg-canvas px-3 py-1 text-xs font-medium text-muted hover:border-line-strong hover:text-ink"
                    >
                      {reply}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleSend} className="flex items-center gap-2.5">
                  <input
                    type="text"
                    value={draftMsg}
                    onChange={(e) => setDraftMsg(e.target.value)}
                    placeholder={activeConv.closedAt ? 'Diskusi ditutup' : 'Tulis pesan...'}
                    aria-label="Tulis pesan"
                    disabled={!!activeConv.closedAt}
                    className="min-h-[44px] flex-1 rounded-[var(--radius-md)] border border-line-strong bg-canvas px-4 text-sm text-ink placeholder:text-muted/80 disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={sending || !!activeConv.closedAt || !draftMsg.trim()}
                    aria-label="Kirim pesan"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-gold text-gold-fg hover:bg-gold-hover"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted">
              Pilih percakapan di sebelah kiri untuk membuka ruang Chat & {escrowWord}.
            </div>
          )}
        </section>
      </div>

      {/* Hire & Buka Escrow Drawer with Mandatory Double-Confirmation Checkbox */}
      <Modal
        open={hireModalOpen}
        onClose={() => setHireModalOpen(false)}
        variant="drawer"
        title={`Kirim Offer ${escrowWord} dari Chat`}
        description="Periksa ringkasan proyek. Dana belum ditarik; talenta perlu menyetujui offer lebih dulu."
      >
        <form onSubmit={handleFundEscrow} className="space-y-4">
          {activeConv && (
            <div className="rounded-[var(--radius-md)] bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink">
              Nama Talenta: <strong>{activeConv.talentName}</strong>
            </div>
          )}
          <div>
            <label htmlFor="hire-title" className="block text-xs font-bold text-ink mb-1.5">
              Judul Proyek
            </label>
            <input
              id="hire-title"
              type="text"
              required
              value={hireTitle}
              onChange={(e) => setHireTitle(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="hire-scope" className="block text-xs font-bold text-ink mb-1.5">
              Ruang Lingkup Hasil Kerja
            </label>
            <textarea
              id="hire-scope"
              rows={3}
              required
              value={hireScope}
              onChange={(e) => setHireScope(e.target.value)}
              className="w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="hire-budget" className="block text-xs font-bold text-ink mb-1.5">
              Nominal Dana Proyek ({currency})
            </label>
            <input
              id="hire-budget"
              type="number"
              min={1}
              required
              value={hireBudgetMajor}
              onChange={(e) => setHireBudgetMajor(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink tabular-nums"
            />
          </div>
          <EscrowBreakdownBox
            grossAmountMinor={parseMajorToMinor(hireBudgetMajor, currency)}
            currency={currency}
          />
          <label className="flex items-start gap-3 rounded-[var(--radius-md)] border border-brand/40 bg-canvas p-3.5 text-xs font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={hireConfirmChecked}
              onChange={(e) => setHireConfirmChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-brand"
            />
            <span>
              {easyMode
                ? 'Saya yakin mengirim offer Rekening Bersama Aman untuk pekerjaan ini.'
                : 'Saya yakin mengirim offer Escrow untuk proyek ini.'}
            </span>
          </label>
          <button
            type="submit"
            disabled={actionBusy || !hireConfirmChecked}
            className="w-full min-h-[48px] rounded-[var(--radius-md)] bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {actionBusy ? 'Mengirim Offer...' : `Kirim Offer ${escrowWord}`}
          </button>
        </form>
      </Modal>

      {/* Submit Deliverable Modal */}
      <Modal
        open={deliverableModalOpen}
        onClose={() => setDeliverableModalOpen(false)}
        title="Kirim Hasil Kerja"
      >
        <form onSubmit={handleSubmitDeliverable} className="space-y-4">
          <div>
            <label htmlFor="chat-deliv-url" className="block text-xs font-bold text-ink mb-1.5">
              Tautan Hasil Kerja
            </label>
            <input
              id="chat-deliv-url"
              type="url"
              required
              value={deliverableUrl}
              onChange={(e) => setDeliverableUrl(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="chat-deliv-note" className="block text-xs font-bold text-ink mb-1.5">
              Catatan Ringkas (Min. 5 Karakter)
            </label>
            <textarea
              id="chat-deliv-note"
              rows={3}
              required
              minLength={5}
              value={deliverableNote}
              onChange={(e) => setDeliverableNote(e.target.value)}
              className="w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </div>
          <button
            type="submit"
            disabled={actionBusy}
            className="w-full min-h-[48px] rounded-[var(--radius-md)] bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {actionBusy ? 'Mengirim...' : 'Kirim Hasil Kerja'}
          </button>
        </form>
      </Modal>

      {/* Shopee Double-Verification Release Modal */}
      <Modal
        open={releaseConfirmOpen}
        onClose={() => setReleaseConfirmOpen(false)}
        title="Verifikasi Akhir Pencairan Dana"
      >
        {activeContract && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-line-strong bg-subtle p-4 text-sm text-ink">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="font-semibold leading-relaxed">
                Pastikan hasil kerja sudah sesuai. Dana akan langsung diteruskan ke talenta dan{' '}
                <strong>tidak dapat ditarik kembali</strong>.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setReleaseConfirmOpen(false)}
                className="flex-1 min-h-[46px] rounded-[var(--radius-md)] border border-line bg-surface text-sm font-bold text-ink"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmReleaseFunds}
                className="flex-1 min-h-[46px] rounded-[var(--radius-md)] bg-emerald-700 text-sm font-extrabold text-white hover:bg-emerald-800"
              >
                {actionBusy ? 'Mencairkan...' : 'Ya, Selesai & Cairkan'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Request Revision Modal */}
      <Modal
        open={revisionOpen}
        onClose={() => setRevisionOpen(false)}
        title="Minta Revisi Hasil Kerja"
      >
        <form onSubmit={handleSubmitRevision} className="space-y-4">
          <textarea
            rows={4}
            required
            minLength={5}
            value={revisionNote}
            onChange={(e) => setRevisionNote(e.target.value)}
            placeholder="Jelaskan bagian yang perlu diperbaiki..."
            className="w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
          />
          <button
            type="submit"
            disabled={actionBusy || revisionNote.trim().length < 5}
            className="w-full min-h-[46px] rounded-[var(--radius-md)] bg-brand text-sm font-extrabold text-brand-fg"
          >
            {actionBusy ? 'Mengirim...' : 'Kirim Permintaan Revisi'}
          </button>
        </form>
      </Modal>

      {/* Auto-Refund 1 Token (No Deal) Modal */}
      <Modal
        open={noDealRefundOpen}
        onClose={() => setNoDealRefundOpen(false)}
        maxWidthClass="max-w-[460px]"
        title="Tandai Tidak Sepakat?"
        description="Gunakan opsi ini jika diskusi dengan kandidat tidak mencapai kesepakatan kerja."
      >
        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] border border-line bg-subtle p-3.5 text-xs text-muted space-y-1.5 leading-relaxed">
            <p className="font-bold text-ink">Syarat:</p>
            <p>• Belum ada kontrak Escrow yang dibuka bersama kandidat ini.</p>
            <p>• Kontak WhatsApp/telepon belum saling dibagikan (Mutual Opt-In).</p>
            <p>• Jika chat dibuka lewat buka kontak berbayar, 1 Token kembali ke saldo UMKM (maksimal 7 hari sejak buka kontak).</p>
            <p>• Jika chat dibuka lewat ACC Pelamar (gratis), lamaran ditutup dan tidak ada Token yang bergerak.</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setNoDealRefundOpen(false)}
              className="min-h-[42px] rounded-[var(--radius-md)] border border-line bg-canvas px-4 text-xs font-bold text-ink hover:bg-subtle"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleConfirmNoDealRefund()}
              className="min-h-[42px] rounded-[var(--radius-md)] bg-brand px-4 text-xs font-extrabold text-brand-fg hover:opacity-95"
            >
              {actionBusy ? 'Memproses...' : 'Konfirmasi Tidak Sepakat'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Two-Way Dispute Report Modal */}
      {disputeOpen && activeContract && (
        <DisputeReportModal
          contract={activeContract}
          role={role}
          easyMode={easyMode}
          conversationId={activeConv?.id}
          chatMessageCount={activeMessages.length}
          onClose={() => setDisputeOpen(false)}
          onSubmit={async (payload) => {
            const res = await reportDispute(activeContract.id, payload);
            if (res.ok) {
              setFeedback({
                type: 'success',
                text: 'Laporan diterima! Status berubah menjadi Dalam Peninjauan dan dana Escrow dibekukan.',
              });
            }
            return res;
          }}
        />
      )}
    </div>
  );
};
