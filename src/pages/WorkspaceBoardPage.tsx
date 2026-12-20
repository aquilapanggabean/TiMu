import React, { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowSquareOut,
  ChatCircleText,
  Eye,
  Kanban,
  PaperPlaneTilt,
  ShieldCheck,
  SidebarSimple,
  X,
} from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatMoney, isSafeExternalUrl } from '../lib/domain';
import { useEntrance } from '../lib/motion';
import { TimuLogo } from '../components/TimuLogo';
import { WorkspaceTaskBoard } from '../components/WorkspaceTaskBoard';
import { EmptyState, PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { EscrowStatusBadge } from '../components/StatusBadge';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { ScrollArea } from '../components/ui/scroll-area';

/**
 * Full-Screen Workspace Monitoring Mode (/workspace/:id/board)
 * Renders outside the marketplace AppShell so UMKM & Talent get a distraction-free,
 * full-viewport Jira/Linear-style project management & monitoring interface with:
 * - Full-width 4-column Kanban, List, Monitoring Analytics & Activity Log (backed by PostgreSQL)
 * - Quick Project Switcher in the top bar
 * - Collapsible docked right-hand Chat & Escrow panel (chat & check deliverable without leaving)
 */
export const WorkspaceBoardPage: React.FC = () => {
  useEntrance('[data-testid="workspace-board-page"] > *', [], { staggerMs: 70, translateY: 12 });
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const {
    accountEmail,
    authReady,
    locale,
    easyMode,
    toggleEasyMode,
    loading,
    error,
    retryLoad,
    profile,
    contracts,
    conversations,
    messagesByConversation,
    joinConversationSocket,
    sendMessage,
  } = useWorkspace();

  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const contract = useMemo(
    () =>
      contracts.find((c) => c.id === id || c.opportunityId === id) ||
      contracts.find((c) => conversations.find((conv) => conv.id === id)?.contractId === c.id),
    [contracts, conversations, id]
  );

  const myContracts = useMemo(() => {
    if (!profile) return [];
    return contracts.filter((c) => c.employerId === profile.id || c.talentId === profile.id);
  }, [contracts, profile]);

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

  useEffect(() => {
    if (conversation?.id) {
      joinConversationSocket(conversation.id);
    }
  }, [conversation?.id, joinConversationSocket]);

  if (authReady && !accountEmail) {
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(`/workspace/${id}/board`)}`}
        replace
      />
    );
  }

  if (loading && !contract) {
    return (
      <div className="min-h-screen bg-canvas p-6">
        <PageSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-canvas p-6">
        <PageErrorState message={error} onRetry={() => void retryLoad()} />
      </div>
    );
  }

  if (!contract) {
    return (
      <div className="min-h-screen bg-canvas p-6 flex items-center justify-center">
        <div className="max-w-lg w-full">
          <EmptyState
            icon={<Kanban className="h-6 w-6" weight="duotone" aria-hidden="true" />}
            title="Mode Workspace tidak ditemukan"
            description="Kontrak Escrow tidak ditemukan atau akun saat ini belum terdaftar sebagai peserta proyek ini."
            actionLabel="Kembali ke Ruang Kerja"
            onAction={() => navigate('/workspace')}
          />
        </div>
      </div>
    );
  }

  const isEmployer = Boolean(profile && contract.employerId === profile.id);
  const isTalent = Boolean(profile && contract.talentId === profile.id);
  const grossFormatted = formatMoney(contract.grossAmountMinor, contract.currency, locale);
  const netTalentFormatted = formatMoney(contract.netTalentMinor, contract.currency, locale);
  const counterpartyName = isEmployer ? contract.talentName : contract.businessName;

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversation || !chatInput.trim()) return;
    setSendingChat(true);
    const res = await sendMessage(conversation.id, chatInput.trim());
    setSendingChat(false);
    if (res.ok) {
      setChatInput('');
    }
  };

  return (
    <div
      className="min-h-screen w-full bg-canvas text-ink flex flex-col"
      data-testid="workspace-board-page"
    >
      {/* Dedicated Full-Screen Workspace Mode Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-line bg-surface/95 backdrop-blur-sm px-3 sm:px-6 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Exit Mode + Logo + Project Switcher */}
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Link
              to={`/workspace/${contract.id}`}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-md)] border border-line bg-canvas px-3 text-xs font-extrabold text-ink hover:border-brand hover:text-brand transition-colors shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
              <span>Keluar Mode Workspace</span>
            </Link>

            <span className="hidden sm:inline-block h-5 w-px bg-line" aria-hidden="true" />

            <div className="hidden md:flex items-center gap-2 shrink-0">
              <TimuLogo size="sm" showTagline={false} />
              <Badge variant="brand" className="text-[10px]">
                Workspace Mode
              </Badge>
            </div>

            {myContracts.length > 1 ? (
              <select
                aria-label="Pindah proyek workspace"
                value={contract.id}
                onChange={(e) => navigate(`/workspace/${e.target.value}/board`)}
                className="h-9 max-w-[260px] truncate rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3 text-xs font-extrabold text-ink"
              >
                {myContracts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            ) : (
              <span className="truncate max-w-[260px] font-display text-sm font-extrabold text-ink">
                {contract.title}
              </span>
            )}

            <EscrowStatusBadge status={contract.escrowStatus} easyMode={easyMode} />
          </div>

          {/* Right: Escrow Chip + Mode Sederhana Toggle + Docked Chat/Escrow Panel Button */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="hidden xl:flex items-center gap-2 rounded-[var(--radius-md)] border border-line bg-canvas px-3 py-1.5 text-xs">
              <ShieldCheck className="h-4 w-4 text-emerald-accent" weight="fill" />
              <span className="text-muted">Escrow:</span>
              <span className="tabular-nums font-extrabold text-brand">{grossFormatted}</span>
              <span className="text-caption">·</span>
              <span className="text-muted">Mitra:</span>
              <span className="font-bold text-ink">{counterpartyName}</span>
            </div>

            <button
              type="button"
              onClick={toggleEasyMode}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-md)] border px-3 text-xs font-bold transition-colors ${
                easyMode
                  ? 'border-brand bg-brand text-brand-fg'
                  : 'border-line bg-canvas text-muted hover:text-ink'
              }`}
            >
              <Eye className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
              <span>{easyMode ? 'Mode Sederhana: ON' : 'Mode Sederhana'}</span>
            </button>

            <Button
              type="button"
              variant={sidePanelOpen ? 'brand' : 'outline'}
              size="sm"
              onClick={() => setSidePanelOpen((v) => !v)}
            >
              <SidebarSimple className="h-4 w-4" weight="duotone" aria-hidden="true" />
              <span>
                Chat &amp; Escrow{messages.length > 0 ? ` (${messages.length})` : ''}
              </span>
            </Button>
          </div>
        </div>
      </header>

      {/* Full-Viewport Workspace Canvas + Optional Docked Chat/Escrow Side Panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Main Full-Width Monitoring & Kanban Canvas */}
        <main className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-5 lg:p-6">
          <div className={easyMode ? 'mx-auto max-w-3xl' : 'w-full'}>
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
              fullPage
              onPostChatUpdate={
                conversation
                  ? async (msg) => {
                      await sendMessage(conversation.id, msg);
                    }
                  : undefined
              }
            />
          </div>
        </main>

        {/* Collapsible Right Docked Panel: Live Chat & Escrow Summary */}
        {sidePanelOpen && (
          <aside className="w-full lg:w-[360px] xl:w-[400px] shrink-0 border-t lg:border-t-0 lg:border-l border-line bg-surface flex flex-col animate-fade-slide">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <ChatCircleText className="h-4 w-4 text-brand shrink-0" weight="duotone" />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-ink truncate">
                    Diskusi &amp; Escrow · {counterpartyName}
                  </p>
                  <p className="text-[11px] text-muted truncate">
                    {grossFormatted} · Hak Talenta {netTalentFormatted}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup panel samping"
                onClick={() => setSidePanelOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" weight="bold" />
              </button>
            </div>

            {/* Deliverable / Escrow Quick Link Box */}
            <div className="border-b border-line bg-canvas/70 px-4 py-3 space-y-2">
              {contract.deliverableUrl && isSafeExternalUrl(contract.deliverableUrl) ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-emerald-ink">Deliverable sudah dikirim</span>
                  <a
                    href={contract.deliverableUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-brand hover:underline"
                  >
                    <span>Buka File</span>
                    <ArrowSquareOut className="h-3.5 w-3.5" weight="bold" />
                  </a>
                </div>
              ) : (
                <p className="text-[11px] text-muted leading-relaxed line-clamp-2">
                  Brief: {contract.scopeSummary}
                </p>
              )}
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link to={`/workspace/${contract.id}`}>
                  <ShieldCheck className="h-4 w-4 text-brand" weight="duotone" />
                  <span>Kelola Serah Terima &amp; Pencairan Escrow</span>
                </Link>
              </Button>
            </div>

            {/* Live Chat Messages */}
            <ScrollArea className="flex-1 min-h-[260px] max-h-[55vh] lg:max-h-none p-4">
              <div className="space-y-2.5">
                {messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-caption">
                    Belum ada pesan. Setiap approval atau komentar yang diteruskan dari papan tugas
                    akan otomatis muncul di sini.
                  </p>
                ) : (
                  messages.map((m) => {
                    const mine = m.senderId === profile?.id;
                    return (
                      <div
                        key={m.id}
                        className={`rounded-[var(--radius-md)] px-3 py-2 space-y-0.5 text-xs ${
                          mine ? 'bg-brand-soft text-ink' : 'bg-canvas border border-line text-ink'
                        }`}
                      >
                        <p className={`text-[10px] font-bold ${mine ? 'text-brand' : 'text-caption'}`}>
                          {m.senderName}
                        </p>
                        <p className="leading-relaxed">{m.body}</p>
                      </div>
                    );
                  })
                )}
              </div>
            </ScrollArea>

            {/* Quick Chat Composer */}
            {conversation && (
              <form
                onSubmit={handleSendChat}
                className="flex items-center gap-2 border-t border-line bg-surface p-3"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={`Kirim pesan ke ${counterpartyName}...`}
                  className="h-10 flex-1 rounded-[var(--radius-md)] border border-line-strong bg-canvas px-3 text-xs text-ink focus:outline-none focus:border-brand"
                />
                <Button
                  type="submit"
                  variant="brand"
                  size="sm"
                  disabled={sendingChat || !chatInput.trim()}
                >
                  <PaperPlaneTilt className="h-4 w-4" weight="bold" />
                </Button>
              </form>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
