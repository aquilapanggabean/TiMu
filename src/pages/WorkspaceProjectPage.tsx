import React, { useEffect, useMemo, useState } from 'react';
import { useEntrance } from '../lib/motion';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowSquareOut,
  ArrowsOut,
  ChatCircleText,
  CheckCircle,
  FileText,
  ListChecks,
  Package,
  Phone,
  ShieldCheck,
  ShieldWarning,
  Star,
  UploadSimple,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  canEmployerApproveRelease,
  canFileDispute,
  canTalentSubmitDeliverable,
  formatMoney,
  isSafeExternalUrl,
} from '../lib/domain';
import { fetchContractTaxDocuments } from '../lib/complianceApi';
import type {
  ContactConsentStatusResponse,
  ContractTaxDocuments,
  SharedContactsResponse,
} from '../types/timu';
import { EscrowVaultCard } from '../components/EscrowVaultCard';
import { WorkspaceTaskBoard } from '../components/WorkspaceTaskBoard';
import { Modal } from '../components/Modal';
import { EmptyState, PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { EscrowStatusBadge } from '../components/StatusBadge';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input, InputField, Textarea } from '../components/ui/input';
import { ScrollArea } from '../components/ui/scroll-area';

function formatCountdown(reviewDeadlineAt?: string): string | null {
  if (!reviewDeadlineAt) return null;
  const diffMs = new Date(reviewDeadlineAt).getTime() - Date.now();
  if (!Number.isFinite(diffMs)) return null;
  if (diffMs <= 0) return 'Batas waktu tercapai (siap rilis otomatis)';
  const totalMins = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `Sisa review: ${hours} jam ${mins} mnt`;
}

/**
 * P7 · Ruang Kerja Escrow (/workspace/:id) + M2 · Modal Konfirmasi Ganda Pencairan
 * Figma nodes 13:461 & 10:566:
 * - Split-pane: Left Domain / Escrow Vault Card + Deliverable & Emerald "Setujui & Cairkan" button
 * - Right: Integrated Workspace Chat + Mutual Opt-In WhatsApp Contact Sharing
 * - M2 Double Confirmation Modal with Gross / 90% Talent / 10% Platform breakdown
 */
export const WorkspaceProjectPage: React.FC = () => {
  useEntrance('[class*="lg:grid-cols-12"] > *', [], { staggerMs: 120, translateY: 20 });
  const { id = '' } = useParams();
  const {
    locale,
    easyMode,
    loading,
    error,
    retryLoad,
    profile,
    contracts,
    conversations,
    messagesByConversation,
    certificates,
    joinConversationSocket,
    sendMessage,
    submitDeliverable,
    requestRevision,
    releaseContract,
    acceptContract,
    declineContract,
    payContract,
    submitContractReview,
    grantContactConsent,
    revokeContactConsent,
    fetchSharedContacts,
    presignAndUploadFile,
  } = useWorkspace();

  const contract = useMemo(
    () =>
      contracts.find((c) => c.id === id || c.opportunityId === id) ||
      contracts.find((c) => conversations.find((conv) => conv.id === id)?.contractId === c.id),
    [contracts, conversations, id]
  );

  const conversation = useMemo(() => {
    if (!contract) return conversations.find((c) => c.id === id);
    return (
      conversations.find((c) => c.contractId === contract.id) ||
      conversations.find(
        (c) => c.employerId === contract.employerId && c.talentId === contract.talentId
      )
    );
  }, [contract, conversations, id]);

  const messages = conversation ? messagesByConversation[conversation.id] || [] : [];
  const issuedCertificate = useMemo(
    () => (contract ? certificates.find((cert) => cert.contractId === contract.id) : undefined),
    [certificates, contract]
  );

  const isEmployer = Boolean(contract && profile && contract.employerId === profile.id);
  const isTalent = Boolean(contract && profile && contract.talentId === profile.id);

  // Deliverable state
  const [deliverableUrl, setDeliverableUrl] = useState(contract?.deliverableUrl || '');
  const [deliverableNote, setDeliverableNote] = useState(contract?.deliverableNote || '');
  const [uploadedS3Key, setUploadedS3Key] = useState<string | undefined>(undefined);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Revision & Double Confirmation Release Modal (M2) state
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [taxDocsOpen, setTaxDocsOpen] = useState(false);
  const [taxDocs, setTaxDocs] = useState<ContractTaxDocuments | null>(null);
  const [taxDocsLoading, setTaxDocsLoading] = useState(false);
  const [taxDocsError, setTaxDocsError] = useState<string | null>(null);

  const handleOpenTaxDocs = async () => {
    if (!contract) return;
    setTaxDocsOpen(true);
    setTaxDocsLoading(true);
    setTaxDocsError(null);
    try {
      setTaxDocs(await fetchContractTaxDocuments(contract.id));
    } catch (err) {
      setTaxDocsError(err instanceof Error ? err.message : 'Gagal memuat dokumen pajak kontrak.');
    } finally {
      setTaxDocsLoading(false);
    }
  };
  const [revisionNote, setRevisionNote] = useState('');
  const [releaseConfirmOpen, setReleaseConfirmOpen] = useState(false);
  const [releaseChecked, setReleaseChecked] = useState(true);

  // Rating & Review state (post-release)
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewDone, setReviewDone] = useState(false);

  // Mutual Opt-In WhatsApp Contact Sharing state
  const [consentStatus, setConsentStatus] = useState<ContactConsentStatusResponse | null>(null);
  const [sharedContacts, setSharedContacts] = useState<SharedContactsResponse | null>(null);
  const [consentBusy, setConsentBusy] = useState(false);

  // Chat state
  const [chatInput, setChatInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  // Focused single-column tab state exclusively for Mode Sederhana
  const [easyTab, setEasyTab] = useState<'tasks' | 'chat' | 'deliverable'>('tasks');

  useEffect(() => {
    if (conversation?.id) {
      joinConversationSocket(conversation.id);
    }
  }, [conversation?.id, joinConversationSocket]);

  if (loading) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={() => void retryLoad()} />;

  if (!contract) {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-6 w-6" weight="duotone" aria-hidden="true" />}
        title="Ruang kerja proyek tidak ditemukan"
        description="Kontrak Escrow yang Anda cari tidak ditemukan atau akun saat ini belum terdaftar sebagai peserta kontrak tersebut."
        actionLabel="Kembali ke Beranda"
        onAction={() =>
          (window.location.href =
            profile?.activeMode === 'employer' ? '/umkm/dashboard' : '/talent/dashboard')
        }
      />
    );
  }

  const countdownLabel =
    contract.escrowStatus === 'deliverable_submitted'
      ? formatCountdown(contract.reviewDeadlineAt)
      : contract.escrowStatus === 'released'
      ? 'Selesai · Dana 90% telah cair'
      : contract.escrowStatus === 'disputed'
      ? 'Dana dibekukan selama mediasi'
      : contract.escrowStatus === 'awaiting_acceptance'
      ? 'Menunggu jawaban talenta atas offer'
      : contract.escrowStatus === 'pending_funding'
      ? 'Menunggu pembayaran Escrow dari UMKM'
      : contract.escrowStatus === 'cancelled'
      ? 'Offer/kontrak dibatalkan · tidak ada dana ditarik'
      : 'Jendela review 3×24 jam setelah kirim';

  const revisionsUsed = contract.revisionNotes?.length ?? 0;
  const canRequestRev =
    isEmployer && canEmployerApproveRelease(contract.escrowStatus) && revisionsUsed < 2;

  const grossFormatted = formatMoney(contract.grossAmountMinor, contract.currency, locale);
  const netTalentFormatted = formatMoney(contract.netTalentMinor, contract.currency, locale);
  const platformFeeFormatted = formatMoney(contract.platformFeeMinor, contract.currency, locale);

  const counterpartyName = isEmployer ? contract.talentName : contract.businessName;

  const handleDeliverableFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setFeedback(null);
    const res = await presignAndUploadFile(file, 'deliverables', contract.id);
    setUploadingFile(false);
    if (res.ok && res.s3Key) {
      setUploadedS3Key(res.s3Key);
      setFeedback({
        type: 'success',
        text: `File "${file.name}" berhasil diunggah aman ke vault privat TiMu.`,
      });
    } else if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await submitDeliverable(
      contract.id,
      deliverableUrl.trim(),
      deliverableNote.trim(),
      uploadedS3Key
    );
    setBusy(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: 'Hasil kerja berhasil dikirim. UMKM memiliki batas 3×24 jam untuk memeriksa.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim hasil kerja.' });
    }
  };

  const handleRequestRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (revisionNote.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Tuliskan catatan revisi minimal 5 karakter.' });
      return;
    }
    setBusy(true);
    const res = await requestRevision(contract.id, revisionNote.trim());
    setBusy(false);
    if (res.ok) {
      setRevisionOpen(false);
      setRevisionNote('');
      setFeedback({ type: 'success', text: 'Permintaan revisi terkirim ke talenta.' });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal meminta revisi.' });
    }
  };

  const handleConfirmRelease = async () => {
    if (!releaseChecked) return;
    setBusy(true);
    const res = await releaseContract(contract.id);
    setBusy(false);
    if (res.ok) {
      setReleaseConfirmOpen(false);
      setFeedback({
        type: 'success',
        text: 'Dana Escrow 90% cair ke dompet talenta dan sertifikat QR publik telah diterbitkan.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mencairkan dana.' });
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await submitContractReview(contract.id, reviewRating, reviewComment.trim());
    setBusy(false);
    if (res.ok) {
      setReviewDone(true);
      setFeedback({ type: 'success', text: 'Ulasan kolaborasi tersimpan.' });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan ulasan.' });
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversation || !chatInput.trim()) return;
    setBusy(true);
    const res = await sendMessage(conversation.id, chatInput.trim());
    setBusy(false);
    if (res.ok) {
      setChatInput('');
    } else if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleGrantConsent = async () => {
    if (!conversation) return;
    setConsentBusy(true);
    const res = await grantContactConsent(conversation.id, 'whatsapp');
    if (res.ok && res.consent) {
      setConsentStatus(res.consent);
      if (res.consent.mutualUnlocked) {
        const contactsRes = await fetchSharedContacts(conversation.id);
        if (contactsRes.ok && contactsRes.contacts) {
          setSharedContacts(contactsRes.contacts);
        }
      }
    } else if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    }
    setConsentBusy(false);
  };

  const handleRevokeConsent = async () => {
    if (!conversation) return;
    setConsentBusy(true);
    const res = await revokeContactConsent(conversation.id);
    if (res.ok && res.consent) {
      setConsentStatus(res.consent);
      setSharedContacts(null);
    }
    setConsentBusy(false);
  };

  const handleOfferDecision = async (accept: boolean) => {
    if (!contract) return;
    setBusy(true);
    setFeedback(null);
    const res = accept ? await acceptContract(contract.id) : await declineContract(contract.id);
    setBusy(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: accept
          ? 'Offer diterima. Menunggu UMKM membayar dana ke Escrow.'
          : 'Offer ditolak. Kontrak dibatalkan tanpa penarikan dana.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Offer tidak dapat diproses.' });
    }
  };

  const handlePayEscrow = async () => {
    if (!contract) return;
    setBusy(true);
    setFeedback(null);
    const res = await payContract(contract.id);
    setBusy(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: 'Pembayaran dana Escrow diproses.' });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal membayar Escrow.' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Utility Back & Two-Way Dispute Bar (Simplified in Mode Sederhana) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={isEmployer ? '/umkm/dashboard' : '/talent/dashboard'}
          className="inline-flex min-h-[44px] items-center gap-1.5 type-label-ui text-muted hover:text-ink transition-colors"
        >
          <ArrowLeft className="h-4 w-4" weight="bold" aria-hidden="true" />
          <span>{isEmployer ? 'Kembali ke Beranda' : 'Kembali ke Beranda'}</span>
        </Link>

        {!easyMode && (
          <div className="flex flex-wrap items-center gap-2.5">
            <EscrowStatusBadge status={contract.escrowStatus} easyMode={false} />
            <Button asChild variant="brand" size="sm">
              <Link to={`/workspace/${contract.id}/board`}>
                <ArrowsOut className="h-4 w-4" weight="bold" aria-hidden="true" />
                <span>Masuk Mode Workspace Penuh</span>
              </Link>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void handleOpenTaxDocs()}>
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>Dokumen Invoice &amp; Pajak</span>
            </Button>
            {canFileDispute(contract.escrowStatus) && (
              <Link
                to={`/workspace/${contract.id}/dispute`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-md)] bg-status-error-bg px-3.5 py-2 type-label-ui text-status-error-text hover:opacity-90 transition-opacity"
              >
                <ShieldWarning className="h-4 w-4" weight="bold" aria-hidden="true" />
                <span>Ajukan Sengketa Dua Arah</span>
              </Link>
            )}
          </div>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-[var(--radius-md)] px-4 py-3 type-body-sm font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-soft text-emerald-ink'
              : 'bg-status-error-bg text-status-error-text'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* MODE SEDERHANA: Total Single-Column Guided Workspace Transformation */}
      {easyMode ? (
        <div className="mx-auto max-w-3xl space-y-6 animate-fade-slide" data-testid="easy-workspace-view">
          {/* Friendly Safe-Money Card (replaces technical dark Escrow Vault) */}
          <Card className="p-6 sm:p-7 space-y-5 border-2 border-brand/30 bg-surface shadow-card">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-emerald-soft px-3.5 py-1 text-xs font-extrabold text-emerald-ink">
                  <ShieldCheck className="h-4 w-4 text-emerald-accent" weight="fill" />
                  Uang Aman Ditahan TiMu
                </span>
                <span className="text-xs font-bold text-muted">
                  Mitra: {counterpartyName}
                </span>
              </div>
              <h1 className="type-h1 text-ink leading-tight">{contract.title}</h1>
              <p className="text-base font-bold text-brand">
                {isEmployer
                  ? `Uang proyek Anda (${grossFormatted}) aman disimpan TiMu sampai Anda setuju.`
                  : `Uang proyek aman. Hak Anda yang akan cair: ${netTalentFormatted}.`}
              </p>
            </div>

            {/* 3 Big Visual Steps */}
            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {[
                {
                  num: '1',
                  label: 'Uang Aman',
                  done: true,
                  active: contract.escrowStatus === 'pending_funding',
                },
                {
                  num: '2',
                  label: 'Dikerjakan',
                  done:
                    contract.escrowStatus === 'deliverable_submitted' ||
                    contract.escrowStatus === 'released',
                  active:
                    contract.escrowStatus === 'funded' ||
                    contract.escrowStatus === 'revision_requested',
                },
                {
                  num: '3',
                  label: 'Setujui & Selesai',
                  done: contract.escrowStatus === 'released',
                  active: contract.escrowStatus === 'deliverable_submitted',
                },
              ].map((st) => (
                <div
                  key={st.num}
                  className={`rounded-[var(--radius-lg)] border-2 p-3 text-center transition-colors ${
                    st.done
                      ? 'border-emerald-accent/40 bg-emerald-soft/60 text-emerald-ink'
                      : st.active
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-line bg-canvas text-muted'
                  }`}
                >
                  <p className="tabular-nums text-lg font-extrabold">
                    {st.done ? '✓' : st.num}
                  </p>
                  <p className="text-xs font-extrabold mt-0.5">{st.label}</p>
                </div>
              ))}
            </div>

            {/* Big Primary Decision CTA when Deliverable is Ready */}
            {isEmployer && canEmployerApproveRelease(contract.escrowStatus) && (
              <div className="rounded-[var(--radius-lg)] border-2 border-emerald-accent bg-emerald-soft/70 p-4 space-y-3 animate-pop-in">
                <p className="text-sm font-extrabold text-emerald-ink">
                  Hasil akhir sudah dikirim oleh {contract.talentName}! Silakan cek dan setujui jika
                  sudah cocok.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <Button
                    type="button"
                    variant="emerald"
                    size="lg"
                    className="flex-1 font-extrabold"
                    onClick={() => {
                      setReleaseChecked(true);
                      setReleaseConfirmOpen(true);
                    }}
                  >
                    <CheckCircle className="h-5 w-5" weight="fill" />
                    <span>Setujui &amp; Cairkan {netTalentFormatted}</span>
                  </Button>
                  {canRequestRev && (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => setRevisionOpen(true)}
                    >
                      Minta Perbaiki ({revisionsUsed}/2)
                    </Button>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* 3 Big Focus Tabs — No Cramped Split Pane */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="tablist">
            {[
              { id: 'tasks' as const, label: '1. Ceklis Pekerjaan', icon: ListChecks },
              {
                id: 'chat' as const,
                label: `2. Kirim Pesan (${messages.length})`,
                icon: ChatCircleText,
              },
              { id: 'deliverable' as const, label: '3. Hasil Akhir & Bantuan', icon: Package },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = easyTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setEasyTab(tab.id)}
                  className={`timu-card-interactive flex min-h-[56px] items-center justify-center gap-2 rounded-[var(--radius-lg)] border-2 px-4 py-3 text-sm font-extrabold transition-colors ${
                    active
                      ? 'border-brand bg-brand text-brand-fg shadow-card'
                      : 'border-line-strong bg-surface text-ink hover:border-brand/50'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" weight={active ? 'fill' : 'duotone'} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Focused Tab Content */}
          {easyTab === 'tasks' && (
            <div className="animate-fade-slide">
              <WorkspaceTaskBoard
                contractId={contract.id}
                projectTitle={contract.title}
                scopeSummary={contract.scopeSummary}
                employerName={contract.businessName}
                talentName={contract.talentName}
                isEmployer={isEmployer}
                isTalent={isTalent}
                easyMode
                actorName={isEmployer ? contract.businessName : contract.talentName}
                onPostChatUpdate={
                  conversation
                    ? async (msg) => {
                        await sendMessage(conversation.id, msg);
                      }
                    : undefined
                }
              />
            </div>
          )}

          {easyTab === 'chat' && (
            <Card className="p-6 space-y-5 shadow-card border-2 border-line animate-fade-slide">
              <div className="flex items-center justify-between gap-2">
                <h2 className="type-h2 text-ink">Pesan dengan {counterpartyName}</h2>
                <Badge variant="emerald">Terekam Aman</Badge>
              </div>

              <ScrollArea className="h-[320px] pr-3">
                <div className="space-y-3">
                  {messages.length === 0 ? (
                    <p className="py-12 text-center text-base text-muted">
                      Belum ada pesan. Klik salah satu tombol balas cepat di bawah untuk mulai
                      menyapa.
                    </p>
                  ) : (
                    messages.map((m) => {
                      const mine = m.senderId === profile?.id;
                      return (
                        <div
                          key={m.id}
                          className={`rounded-[var(--radius-lg)] px-4 py-3 space-y-1 ${
                            mine
                              ? 'bg-brand-soft border border-brand/25 text-ink'
                              : 'bg-canvas border border-line text-ink'
                          }`}
                        >
                          <p className={`text-xs font-extrabold ${mine ? 'text-brand' : 'text-muted'}`}>
                            {m.senderName}
                          </p>
                          <p className="text-base text-ink leading-relaxed">{m.body}</p>
                        </div>
                      );
                    })
                  )}
                </div>
              </ScrollArea>

              {conversation && (
                <div className="space-y-3 pt-2 border-t border-line">
                  <p className="text-xs font-extrabold text-brand">Balas Cepat 1-Klik:</p>
                  <div className="flex flex-wrap gap-2">
                    {(isEmployer
                      ? [
                          'Sudah bagus, silakan lanjutkan ya!',
                          'Kapan perkiraan selesai?',
                          'Boleh minta perbaiki sedikit bagian ini?',
                        ]
                      : [
                          'Siap, sedang saya kerjakan hari ini!',
                          'Draft sudah siap dicek di ceklis ya.',
                          'Baik, saya perbaiki segera.',
                        ]
                    ).map((quickText) => (
                      <button
                        key={quickText}
                        type="button"
                        disabled={busy}
                        onClick={() => void sendMessage(conversation.id, quickText)}
                        className="rounded-[var(--radius-md)] border-2 border-brand/35 bg-brand-soft/60 px-3.5 py-2 text-xs font-extrabold text-brand hover:bg-brand hover:text-brand-fg transition-colors"
                      >
                        {quickText}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleSendChat} className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={
                        isEmployer ? 'Ketik pesan untuk pekerja...' : 'Ketik pesan untuk UMKM...'
                      }
                      className="flex-1 rounded-[var(--radius-md)] border-2 border-line-strong bg-canvas px-4 py-3 text-base text-ink"
                    />
                    <Button
                      type="submit"
                      variant="brand"
                      size="lg"
                      disabled={busy || !chatInput.trim()}
                    >
                      Kirim Pesan
                    </Button>
                  </form>
                </div>
              )}
            </Card>
          )}

          {easyTab === 'deliverable' && (
            <Card className="p-6 space-y-5 shadow-card border-2 border-line animate-fade-slide">
              <div className="space-y-2">
                <h2 className="type-h2 text-ink">Hasil Akhir &amp; Kesepakatan Kerja</h2>
                <p className="text-sm text-muted leading-relaxed">{contract.scopeSummary}</p>
              </div>

              {contract.deliverableUrl ? (
                <div className="rounded-[var(--radius-lg)] border-2 border-brand/30 bg-brand-soft/50 p-4 space-y-2">
                  <p className="text-sm font-extrabold text-ink">Hasil Kerja Sudah Dikirim:</p>
                  <p className="text-sm text-muted">{contract.deliverableNote}</p>
                  {isSafeExternalUrl(contract.deliverableUrl) && (
                    <Button asChild variant="brand" size="lg">
                      <a href={contract.deliverableUrl} target="_blank" rel="noopener noreferrer">
                        <span>Buka File Hasil Kerja</span>
                        <ArrowSquareOut className="h-5 w-5" weight="bold" />
                      </a>
                    </Button>
                  )}
                </div>
              ) : isTalent && canTalentSubmitDeliverable(contract.escrowStatus) ? (
                <form onSubmit={handleSubmitDeliverable} className="space-y-4 border-t border-line pt-4">
                  <h3 className="type-h3 text-ink">Kirim Hasil Akhir ke UMKM</h3>
                  <InputField
                    id="easy-deliverable-url"
                    label="Tautan File Hasil (Google Drive / Canva / Figma)"
                    type="url"
                    required
                    value={deliverableUrl}
                    onChange={(e) => setDeliverableUrl(e.target.value)}
                    placeholder="https://..."
                  />
                  <Textarea
                    rows={2}
                    required
                    value={deliverableNote}
                    onChange={(e) => setDeliverableNote(e.target.value)}
                    placeholder="Tulis catatan singkat hasil kerja Anda..."
                  />
                  <Button type="submit" variant="brand" size="lg" disabled={busy}>
                    {busy ? 'Mengirim...' : 'Kirim Hasil Akhir Sekarang'}
                  </Button>
                </form>
              ) : (
                <p className="rounded-[var(--radius-lg)] bg-canvas p-4 text-sm font-semibold text-muted">
                  Hasil akhir belum dikirim. Anda bisa memantau progres pekerjaan kecil di tab{' '}
                  <strong>1. Ceklis Pekerjaan</strong>.
                </p>
              )}

              {/* Mutual WhatsApp Contact in Plain Language */}
              {conversation && (
                <div className="rounded-[var(--radius-lg)] border border-line bg-canvas p-4 space-y-2.5">
                  <p className="text-sm font-extrabold text-ink inline-flex items-center gap-2">
                    <Phone className="h-5 w-5 text-emerald-accent" weight="duotone" />
                    Hubungi lewat WhatsApp (Jika Sama-Sama Setuju)
                  </p>
                  {sharedContacts && isSafeExternalUrl(sharedContacts.whatsappDeepLink) ? (
                    <Button asChild variant="emerald" size="lg">
                      <a href={sharedContacts.whatsappDeepLink} target="_blank" rel="noopener noreferrer">
                        Buka WhatsApp ({isEmployer ? sharedContacts.talentPhone : sharedContacts.employerPhone})
                      </a>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      disabled={consentBusy}
                      onClick={() => void handleGrantConsent()}
                    >
                      {consentStatus?.status === 'pending_counterparty'
                        ? 'Menunggu Mitra Menyetujui...'
                        : 'Setuju Tampilkan Nomor WhatsApp'}
                    </Button>
                  )}
                </div>
              )}

              {/* Tucked-away Advanced / Admin Help */}
              <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <Button type="button" variant="outline" onClick={() => void handleOpenTaxDocs()}>
                  <FileText className="h-4 w-4" />
                  <span>Lihat Kwitansi / Invoice</span>
                </Button>
                {canFileDispute(contract.escrowStatus) && (
                  <Button asChild variant="outline" className="text-status-error-text">
                    <Link to={`/workspace/${contract.id}/dispute`}>
                      <ShieldWarning className="h-4 w-4" weight="bold" />
                      <span>Butuh Bantuan Admin TiMu</span>
                    </Link>
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>
      ) : (
      /* Split-Pane Escrow Workspace (Standard Mode — Figma P7 node 13:493) */
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Pane (7/12): Domain / Escrow Vault Card + Deliverable & Actions */}
        <section className="lg:col-span-7 space-y-5">
          <EscrowVaultCard
            projectCode={`#${contract.id}`}
            title={contract.title}
            grossFormatted={grossFormatted}
            netTalentFormatted={netTalentFormatted}
            reviewStatusText={countdownLabel || undefined}
            escrowStatus={contract.escrowStatus}
          />

          <Card className="p-5 sm:p-6 space-y-5 shadow-card">
            {/* Deliverable & Scope Section (Figma P7 node 13:520) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="type-h3 text-ink">
                  {contract.deliverableUrl
                    ? 'Deliverable Dikirim Talenta'
                    : 'Ruang Lingkup & Serah Terima'}
                </h2>
                <span className="type-body-sm text-caption">
                  {contract.businessName} · {contract.talentName}
                </span>
              </div>

              {contract.deliverableUrl ? (
                <div className="space-y-2.5">
                  <p className="type-body text-muted">
                    {contract.deliverableNote ||
                      'Berkas hasil kerja telah diunggah talenta dan siap diperiksa dalam jendela 3×24 jam.'}
                  </p>
                  {isSafeExternalUrl(contract.deliverableUrl) && (
                    <a
                      href={contract.deliverableUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 type-label-ui text-brand hover:underline"
                    >
                      <span>Buka Tautan Deliverable</span>
                      <ArrowSquareOut className="h-4 w-4" weight="bold" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ) : (
                <p className="type-body text-muted">{contract.scopeSummary}</p>
              )}
            </div>

            {/* Scope Reference Block on Warm Stone Canvas (surface contrast, no double border) */}
            {contract.deliverableUrl && contract.scopeSummary && (
              <div className="rounded-[var(--radius-md)] bg-canvas px-4 py-3.5 space-y-1">
                <p className="type-label-micro uppercase text-caption">KESEPAKATAN BRIEF AWAL</p>
                <p className="type-body-sm text-muted">{contract.scopeSummary}</p>
              </div>
            )}

            {/* Offer consent + employer payment gate */}
            {contract.escrowStatus === 'awaiting_acceptance' && (
              <div className="rounded-[var(--radius-md)] border border-brand/25 bg-brand-soft px-4 py-3.5 space-y-2">
                {isTalent ? (
                  <>
                    <p className="type-body-sm font-semibold text-brand">
                      UMKM mengirim offer untuk proyek ini. Setujui untuk membuka pembayaran Escrow,
                      atau tolak jika tidak berminat. Dana belum ditarik.
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Button
                        type="button"
                        variant="brand"
                        onClick={() => void handleOfferDecision(true)}
                        disabled={busy}
                      >
                        Terima Offer
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleOfferDecision(false)}
                        disabled={busy}
                      >
                        Tolak
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="type-body-sm font-semibold text-brand">
                    Menunggu persetujuan talenta atas offer sebelum pembayaran dibuka.
                  </p>
                )}
              </div>
            )}

            {contract.escrowStatus === 'pending_funding' && isEmployer && (
              <div className="rounded-[var(--radius-md)] border border-gold/30 bg-gold-soft px-4 py-3.5 space-y-2">
                <p className="type-body-sm font-semibold text-gold-ink">
                  Talenta sudah menerima offer. Bayar dana Escrow agar pengerjaan dapat dimulai.
                </p>
                <Button
                  type="button"
                  variant="gold"
                  onClick={() => void handlePayEscrow()}
                  disabled={busy}
                >
                  Bayar Escrow
                </Button>
              </div>
            )}

            {/* Employer Actions during awaiting_approval (ST-04 -> M2 Double Confirmation) */}
            {isEmployer && canEmployerApproveRelease(contract.escrowStatus) && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  variant="emerald"
                  onClick={() => {
                    setReleaseChecked(true);
                    setReleaseConfirmOpen(true);
                  }}
                >
                  Setujui &amp; Cairkan{' '}
                  <span className="tabular-nums">{netTalentFormatted}</span>
                </Button>

                {canRequestRev && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRevisionOpen(true)}
                  >
                    Ajukan Revisi (<span className="tabular-nums">{revisionsUsed}/2</span>)
                  </Button>
                )}
              </div>
            )}

            {/* Talent Deliverable Upload Form (ST-03 / ST-04b) */}
            {isTalent && canTalentSubmitDeliverable(contract.escrowStatus) && (
              <form
                onSubmit={handleSubmitDeliverable}
                className="space-y-4 pt-4 border-t border-line-subtle"
              >
                <h3 className="type-h3 text-ink">Kirim Hasil Kerja (Serah Terima)</h3>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ws-deliverable-file"
                    className="block type-label-ui text-ink"
                  >
                    Unggah File ke Vault Privat TiMu (Opsional)
                  </label>
                  <label
                    htmlFor="ws-deliverable-file"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-line-strong bg-canvas px-4 type-label-ui text-ink hover:border-brand transition-colors"
                  >
                    <UploadSimple className="h-4 w-4 text-brand" weight="bold" aria-hidden="true" />
                    <span>{uploadingFile ? 'Mengunggah...' : 'Pilih File Hasil Kerja'}</span>
                  </label>
                  <input
                    id="ws-deliverable-file"
                    type="file"
                    onChange={(e) => void handleDeliverableFileChange(e)}
                    className="sr-only"
                  />
                  {uploadedS3Key && (
                    <p className="tabular-nums text-[11px] font-semibold text-emerald-ink">
                      Tersimpan aman: {uploadedS3Key}
                    </p>
                  )}
                </div>

                <InputField
                  id="ws-deliverable-url"
                  label="Tautan Deliverable (Google Drive / Figma / Portofolio)"
                  type="url"
                  required
                  value={deliverableUrl}
                  onChange={(e) => setDeliverableUrl(e.target.value)}
                  placeholder="https://..."
                />

                <div className="space-y-1.5">
                  <label
                    htmlFor="ws-deliverable-note"
                    className="block type-label-ui text-ink"
                  >
                    Catatan Serah Terima
                  </label>
                  <Textarea
                    id="ws-deliverable-note"
                    rows={2}
                    required
                    value={deliverableNote}
                    onChange={(e) => setDeliverableNote(e.target.value)}
                    placeholder="Jelaskan berkas yang diserahkan sesuai brief awal..."
                  />
                </div>

                <Button type="submit" variant="brand" disabled={busy}>
                  {busy ? 'Mengirim...' : 'Kirim Hasil Kerja'}
                </Button>
              </form>
            )}

            {/* Post-Release Certificate & Collaboration Rating (ST-06) */}
            {contract.escrowStatus === 'released' && (
              <div className="space-y-4 pt-4 border-t border-line-subtle">
                {issuedCertificate && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] bg-emerald-soft p-4">
                    <div>
                      <p className="type-label-micro uppercase text-emerald-ink">
                        SERTIFIKAT PENYELESAIAN TERBIT
                      </p>
                      <p className="type-mono-num mt-0.5 text-ink">
                        {issuedCertificate.verificationCode}
                      </p>
                    </div>
                    <Button asChild variant="emerald" size="sm">
                      <Link
                        to={`/verify/${encodeURIComponent(issuedCertificate.verificationCode)}`}
                      >
                        Lihat Sertifikat &amp; QR
                      </Link>
                    </Button>
                  </div>
                )}

                {!reviewDone && (
                  <form
                    onSubmit={handleSubmitReview}
                    className="space-y-3 rounded-[var(--radius-md)] bg-canvas p-4"
                  >
                    <p className="type-label-ui text-ink">Beri Ulasan Kolaborasi</p>
                    <div
                      className="flex items-center gap-1"
                      role="radiogroup"
                      aria-label="Rating bintang"
                    >
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          aria-label={`${star} bintang`}
                          className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-sm)] hover:bg-subtle"
                        >
                          <Star
                            className={`h-5 w-5 ${
                              star <= reviewRating ? 'text-gold' : 'text-caption'
                            }`}
                            weight={star <= reviewRating ? 'fill' : 'regular'}
                            aria-hidden="true"
                          />
                        </button>
                      ))}
                    </div>
                    <label htmlFor="ws-review-comment" className="sr-only">
                      Komentar Ulasan
                    </label>
                    <Input
                      id="ws-review-comment"
                      type="text"
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Tulis pengalaman kerja sama Anda (opsional)"
                    />
                    <Button type="submit" variant="brand" size="sm" disabled={busy}>
                      Kirim Ulasan
                    </Button>
                  </form>
                )}
              </div>
            )}
          </Card>

          {/* Jira-Style Mini Project Management & Sub-Task Approval Board */}
          <WorkspaceTaskBoard
            contractId={contract.id}
            projectTitle={contract.title}
            scopeSummary={contract.scopeSummary}
            employerName={contract.businessName}
            talentName={contract.talentName}
            isEmployer={isEmployer}
            isTalent={isTalent}
            easyMode={easyMode}
            actorName={isEmployer ? contract.businessName : contract.talentName}
            onPostChatUpdate={
              conversation
                ? async (msg) => {
                    await sendMessage(conversation.id, msg);
                  }
                : undefined
            }
          />
        </section>

        {/* Right Pane (5/12): Integrated Workspace Discussion + Mutual Opt-In WA */}
        <section className="lg:col-span-5">
          <Card className="flex flex-col justify-between gap-4 p-5 sm:p-[22px] shadow-card">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="type-h3 text-ink">
                  Diskusi Ruang Kerja · {counterpartyName}
                </h2>
                <Badge variant="neutral">Terekam</Badge>
              </div>

              {/* Mutual Opt-In WhatsApp Contact Sharing (surface contrast, no double border) */}
              {conversation && (
                <div className="rounded-[var(--radius-md)] bg-canvas p-3.5 space-y-2">
                  <span className="inline-flex items-center gap-1.5 type-label-ui text-ink">
                    <Phone className="h-4 w-4 text-emerald-accent" weight="duotone" aria-hidden="true" />
                    Berbagi Kontak WhatsApp (Mutual Opt-In)
                  </span>

                  {sharedContacts ? (
                    <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                      {isSafeExternalUrl(sharedContacts.whatsappDeepLink) && (
                        <Button asChild variant="emerald" size="sm">
                          <a
                            href={sharedContacts.whatsappDeepLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tabular-nums"
                          >
                            WhatsApp (
                            {isEmployer
                              ? sharedContacts.talentPhone
                              : sharedContacts.employerPhone}
                            )
                          </a>
                        </Button>
                      )}
                      <button
                        type="button"
                        disabled={consentBusy}
                        onClick={() => void handleRevokeConsent()}
                        className="min-h-[44px] px-2 type-label-ui text-status-error-text hover:underline"
                      >
                        Cabut Izin
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="type-body-sm text-caption">
                        {consentStatus?.status === 'pending_counterparty'
                          ? 'Persetujuan Anda tercatat. Menunggu pihak lawan menyetujui.'
                          : 'Nomor WhatsApp hanya terbuka setelah UMKM dan Talenta sama-sama menyetujui.'}
                      </p>
                      <Button
                        type="button"
                        variant="soft"
                        size="sm"
                        disabled={consentBusy}
                        onClick={() => void handleGrantConsent()}
                      >
                        {consentBusy ? 'Memproses...' : 'Setujui Berbagi Kontak WhatsApp'}
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Chat Message Thread via shadcn ScrollArea */}
              <ScrollArea className="h-[300px] pr-3">
                <div className="space-y-2.5">
                  {messages.length === 0 ? (
                    <p className="py-10 text-center type-body-sm text-caption">
                      Belum ada pesan diskusi. Seluruh percakapan di ruang kerja ini tercatat otomatis
                      sebagai bukti resmi perlindungan Escrow.
                    </p>
                  ) : (
                    messages.map((m) => {
                      const mine = m.senderId === profile?.id;
                      return (
                        <div
                          key={m.id}
                          className={`rounded-[var(--radius-md)] px-3.5 py-2.5 space-y-1 ${
                            mine ? 'bg-brand-soft text-ink' : 'bg-subtle text-ink'
                          }`}
                        >
                          <p
                            className={`type-label-micro ${
                              mine ? 'text-brand' : 'text-caption'
                            }`}
                          >
                            {m.senderName}
                          </p>
                          <p className="type-body-sm text-ink">{m.body}</p>
                        </div>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </div>

            {/* Easy Mode 1-Click Quick Reply Chips */}
            {conversation && easyMode && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-brand">Balas Cepat 1-Klik:</p>
                <div className="flex flex-wrap gap-1.5">
                  {(isEmployer
                    ? [
                        'Sudah bagus, silakan lanjutkan ya!',
                        'Kapan perkiraan selesai?',
                        'Boleh minta perbaiki sedikit bagian ini?',
                      ]
                    : [
                        'Siap, sedang saya kerjakan hari ini!',
                        'Draft sudah siap dicek di papan tugas ya.',
                        'Baik, saya perbaiki segera.',
                      ]
                  ).map((quickText) => (
                    <button
                      key={quickText}
                      type="button"
                      disabled={busy}
                      onClick={() => void sendMessage(conversation.id, quickText)}
                      className="rounded-[var(--radius-md)] border border-brand/30 bg-brand-soft/60 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand-soft transition-colors"
                    >
                      {quickText}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Composer Bar (Figma P7 node 13:537) */}
            {conversation && (
              <form
                onSubmit={handleSendChat}
                className="flex items-center gap-2 rounded-[var(--radius-md)] border border-line-strong bg-canvas pl-3.5 pr-2 py-2"
              >
                <label htmlFor="ws-chat-input" className="sr-only">
                  Tulis pesan ke mitra ruang kerja
                </label>
                <input
                  id="ws-chat-input"
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    isEmployer ? 'Tulis pesan ke talenta...' : 'Tulis pesan ke UMKM...'
                  }
                  className="min-h-[40px] flex-1 bg-transparent type-body-sm text-ink placeholder:text-caption focus:outline-none"
                />
                <Button
                  type="submit"
                  variant="brand"
                  size="sm"
                  disabled={busy || !chatInput.trim()}
                >
                  Kirim
                </Button>
              </form>
            )}
          </Card>
        </section>
      </div>
      )}

      {/* M2 · Modal Konfirmasi Ganda Pencairan (Figma node 10:566) */}
      <Modal
        open={releaseConfirmOpen}
        onClose={() => setReleaseConfirmOpen(false)}
        maxWidthClass="max-w-[520px]"
        badge={<Badge variant="emerald">Konfirmasi Ganda Permanen</Badge>}
        title="Setujui Hasil & Cairkan Dana Escrow?"
        description="Tindakan ini mencairkan dana dari Rekening Bersama dan menerbitkan Sertifikat Penyelesaian QR publik."
      >
        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] border border-line-subtle bg-canvas px-4 py-3.5 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="type-body-sm text-muted">Nilai Bruto Kontrak</span>
              <span className="type-mono-num text-ink">{grossFormatted}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="type-body-sm text-muted">Hak Bersih Talenta (90%)</span>
              <span className="type-mono-num text-emerald-ink">{netTalentFormatted}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="type-body-sm text-muted">
                Biaya Platform &amp; Mediasi (10%)
              </span>
              <span className="type-mono-num text-muted">{platformFeeFormatted}</span>
            </div>
          </div>

          <label className="flex items-start gap-3 type-body-sm text-ink">
            <input
              type="checkbox"
              checked={releaseChecked}
              onChange={(e) => setReleaseChecked(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#059669]"
            />
            <span>
              Saya telah memeriksa hasil kerja talenta dan menyetujui pencairan permanen{' '}
              <strong className="tabular-nums">{netTalentFormatted}</strong> kepada{' '}
              {contract.talentName}.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReleaseConfirmOpen(false)}
            >
              Periksa Ulang
            </Button>
            <Button
              type="button"
              variant="emerald"
              disabled={!releaseChecked || busy}
              onClick={() => void handleConfirmRelease()}
            >
              {busy ? (
                'Mencairkan...'
              ) : (
                <>
                  Ya, Cairkan <span className="tabular-nums">{netTalentFormatted}</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Request Revision Modal */}
      <Modal
        open={revisionOpen}
        onClose={() => setRevisionOpen(false)}
        badge={
          <Badge variant="brand">
            Revisi <span className="tabular-nums">{revisionsUsed + 1}/2</span>
          </Badge>
        }
        title="Ajukan Revisi Hasil Kerja"
        description="Tuliskan bagian spesifik yang perlu disesuaikan talenta mengacu pada kesepakatan brief awal."
      >
        <form onSubmit={handleRequestRevision} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="ws-rev-note" className="block type-label-ui text-ink">
              Catatan Revisi untuk Talenta
            </label>
            <Textarea
              id="ws-rev-note"
              rows={3}
              required
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              placeholder="Tuliskan poin revisi secara spesifik sesuai brief awal..."
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRevisionOpen(false)}
            >
              Batalkan
            </Button>
            <Button type="submit" variant="brand" disabled={busy}>
              Kirim Permintaan Revisi
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={taxDocsOpen}
        onClose={() => setTaxDocsOpen(false)}
        title="Dokumen Invoice Jasa & Kuitansi Biaya Platform"
        description="Pemisahan dokumen sesuai PSAK 115 (Agen vs Prinsipal), PMK 168/2023, PMK 131/2024, dan PMK 37/2025."
      >
        {taxDocsLoading ? (
          <p className="py-6 text-center text-sm text-muted">Memuat dokumen pajak kontrak...</p>
        ) : taxDocsError ? (
          <p className="rounded-[var(--radius-md)] bg-status-error-bg p-3 text-xs font-semibold text-status-error-text">
            {taxDocsError}
          </p>
        ) : taxDocs ? (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="rounded-[var(--radius-md)] border border-line bg-canvas p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-ink">1. Invoice Jasa Proyek (atas nama Talenta)</p>
                <Badge variant="brand" className="tabular-nums">
                  {taxDocs.talentServiceInvoice.documentNumber}
                </Badge>
              </div>
              <p className="text-muted">
                Penerbit: <strong className="text-ink">{taxDocs.talentServiceInvoice.issuerName}</strong>{' '}
                ({taxDocs.talentServiceInvoice.issuerEntityType}
                {taxDocs.talentServiceInvoice.issuerTaxIdMasked
                  ? ` · ${taxDocs.talentServiceInvoice.issuerTaxIdMasked}`
                  : ''}
                )
              </p>
              <p className="text-muted">
                Ditujukan ke: <strong className="text-ink">{taxDocs.talentServiceInvoice.recipientName}</strong>{' '}
                ({taxDocs.talentServiceInvoice.recipientEntityType})
              </p>
              <div className="grid grid-cols-3 gap-2 border-t border-line pt-2 tabular-nums">
                <div>
                  <p className="text-[11px] text-muted">Nilai Bruto Jasa</p>
                  <p className="font-bold text-ink">
                    {formatMoney(taxDocs.talentServiceInvoice.grossServiceMinor, taxDocs.currency, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted">PPh 22 Platform</p>
                  <p className="font-bold text-ink">
                    {formatMoney(taxDocs.talentServiceInvoice.pph22WithheldMinor, taxDocs.currency, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted">Net Setelah PPh</p>
                  <p className="font-bold text-emerald-ink">
                    {formatMoney(taxDocs.talentServiceInvoice.netAfterTaxMinor, taxDocs.currency, locale)}
                  </p>
                </div>
              </div>
              <p className="text-xs text-muted">{taxDocs.talentServiceInvoice.taxGuidanceNote}</p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-line bg-canvas p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-ink">2. Kuitansi Biaya Layanan Platform (10%)</p>
                <Badge variant="gold" className="tabular-nums">
                  {taxDocs.platformFeeReceipt.documentNumber}
                </Badge>
              </div>
              <p className="text-muted">
                Penerbit: <strong className="text-ink">{taxDocs.platformFeeReceipt.issuerName}</strong> ·
                Penerima: <strong className="text-ink">{taxDocs.platformFeeReceipt.recipientName}</strong>
              </p>
              <div className="grid grid-cols-3 gap-2 border-t border-line pt-2 tabular-nums">
                <div>
                  <p className="text-[11px] text-muted">Biaya Layanan 10%</p>
                  <p className="font-bold text-ink">
                    {formatMoney(taxDocs.platformFeeReceipt.feeBaseMinor, taxDocs.currency, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted">DPP Nilai Lain (11/12)</p>
                  <p className="font-bold text-ink">
                    {formatMoney(taxDocs.platformFeeReceipt.dppNilaiLainMinor, taxDocs.currency, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted">PPN (Efektif 11%)</p>
                  <p className="font-bold text-ink">
                    {formatMoney(taxDocs.platformFeeReceipt.ppnMinor, taxDocs.currency, locale)}
                  </p>
                </div>
              </div>
              <p className="text-xs text-muted">{taxDocs.platformFeeReceipt.vatNote}</p>
            </div>

            <p className="rounded-[var(--radius-md)] bg-subtle p-3 text-xs text-muted">{taxDocs.psak115Note}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => window.print()}>
                Cetak / Simpan PDF
              </Button>
              <Button type="button" variant="brand" onClick={() => setTaxDocsOpen(false)}>
                Tutup
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};
