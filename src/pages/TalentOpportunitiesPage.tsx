import React, { useEffect, useMemo, useState } from 'react';
import { Crown, MagnifyingGlass, MapPin, Users } from '@phosphor-icons/react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Opportunity } from '../types/timu';
import {
  calculateDistanceKm,
  formatMoney,
  formatQuotaLabel,
  isOpportunityVisibleToTalent,
} from '../lib/domain';
import { Modal } from '../components/Modal';
import { PageErrorState, PageSkeleton } from '../components/StateBlocks';
import { OpportunityStatusBadge, WorkTypeBadge } from '../components/StatusBadge';

type FilterChip = 'all' | 'priority' | 'mine' | 'escrow_gig' | 'part_time' | 'full_time' | 'remote';

export const TalentOpportunitiesPage: React.FC = () => {
  const {
    locale,
    easyMode,
    loading,
    error,
    retryLoad,
    profile,
    talentProfile,
    opportunities,
    applications,
    applyToOpportunity,
  } = useWorkspace();

  const isId = locale === 'id';
  const [query, setQuery] = useState('');
  const [activeChip, setActiveChip] = useState<FilterChip>('all');
  const [applyOpp, setApplyOpp] = useState<Opportunity | null>(null);
  const [pitch, setPitch] = useState('');
  const [portfolioLink, setPortfolioLink] = useState(
    talentProfile?.portfolioUrl || ''
  );
  const [applyBusy, setApplyBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (talentProfile?.portfolioUrl) {
      setPortfolioLink(talentProfile.portfolioUrl);
    }
  }, [talentProfile?.portfolioUrl]);

  const myCareerField = talentProfile?.careerField || 'Art, Desain & Kreatif';

  const appliedOppIds = useMemo(
    () => new Set(applications.filter((a) => a.talentId === profile?.id).map((a) => a.opportunityId)),
    [applications, profile?.id]
  );

  // Only show opportunities that have completed Pre-Publish Escrow (status === 'open')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return opportunities
      .filter((o) => isOpportunityVisibleToTalent(o.status))
      .filter((o) => {
        if (activeChip === 'priority') return o.isPriority;
        if (activeChip === 'mine') return o.careerField === myCareerField;
        if (activeChip === 'escrow_gig') return o.opportunityType === 'escrow_gig';
        if (activeChip === 'part_time') return o.opportunityType === 'part_time';
        if (activeChip === 'full_time') return o.opportunityType === 'full_time';
        if (activeChip === 'remote') return o.workMode === 'remote';
        return true;
      })
      .filter((o) =>
        q
          ? o.title.toLowerCase().includes(q) ||
            o.businessName.toLowerCase().includes(q) ||
            o.careerField.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => Number(b.isPriority) - Number(a.isPriority));
  }, [opportunities, activeChip, myCareerField, query]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyOpp || !pitch.trim()) return;
    setApplyBusy(true);
    const res = await applyToOpportunity(applyOpp.id, pitch.trim(), portfolioLink.trim());
    setApplyBusy(false);
    if (res.ok) {
      setApplyOpp(null);
      setPitch('');
      setFeedback({
        type: 'success',
        text: isId
          ? `Lamaran terkirim ke ${applyOpp.businessName}.`
          : `Application submitted to ${applyOpp.businessName}.`,
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Gagal mengirim lamaran.' });
    }
  };

  if (loading && opportunities.length === 0) return <PageSkeleton />;
  if (error) return <PageErrorState message={error} onRetry={retryLoad} />;

  const chips: { id: FilterChip; label: string }[] = [
    { id: 'all', label: 'Semua' },
    { id: 'priority', label: 'Prioritas' },
    { id: 'mine', label: `Bidang Saya (${myCareerField})` },
    { id: 'escrow_gig', label: 'Proyek' },
    { id: 'part_time', label: 'Part-Time' },
    { id: 'full_time', label: 'Full-Time' },
    { id: 'remote', label: 'Remote' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="type-h1 text-ink">
          {easyMode ? 'Cari Pekerjaan Aman' : isId ? 'Cari Proyek & Lowongan' : 'Find Projects'}
        </h1>
        <p className="mt-1 text-sm text-muted">
          Semua peluang yang tampil di sini sudah mengamankan dana di{' '}
          {easyMode ? 'Rekening Bersama Aman' : 'Dompet Escrow TiMu'}.
        </p>
      </div>

      {/* Prominent Search + Unified Work Type Filter Chips */}
      <div className="space-y-3.5">
        <div className="relative max-w-xl">
          <MagnifyingGlass
            className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul proyek, bidang, atau nama UMKM..."
            aria-label="Cari proyek atau UMKM"
            className="w-full min-h-[48px] rounded-xl border border-line bg-surface pr-4 pl-11 text-sm text-ink placeholder:text-muted/80 shadow-xs focus:border-line-strong"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setActiveChip(chip.id)}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-bold transition-colors whitespace-nowrap ${
                activeChip === chip.id
                  ? 'bg-brand text-brand-fg'
                  : 'border border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl px-4 py-3 text-sm font-semibold ${
            feedback.type === 'success'
              ? 'bg-status-success-bg text-status-success-text'
              : 'bg-status-error-bg text-status-error-text'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Responsive Card Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-[20px] border border-line bg-surface p-10 text-center space-y-3">
          <h2 className="type-h2 text-ink">Tidak ada peluang yang cocok</h2>
          <p className="text-sm text-muted">
            Coba kata kunci lain atau tampilkan semua proyek & lowongan yang terbuka.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setActiveChip('all');
            }}
            className="min-h-[44px] rounded-xl bg-brand px-5 text-sm font-bold text-brand-fg"
          >
            Tampilkan Semua
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filtered.map((opp) => {
            const dist = profile
              ? calculateDistanceKm(profile.lat, profile.lng, opp.lat, opp.lng)
              : 1.0;
            const alreadyApplied = appliedOppIds.has(opp.id);
            return (
              <article
                key={opp.id}
                className={`flex flex-col justify-between rounded-[20px] border bg-surface p-5 sm:p-6 transition-all hover:border-line-strong hover:shadow-card ${
                  opp.isPriority ? 'border-brand/40 ring-1 ring-brand/10' : 'border-line'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <OpportunityStatusBadge status={opp.status} easyMode={easyMode} />
                      <WorkTypeBadge type={opp.opportunityType} easyMode={easyMode} />
                      {opp.isPriority && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          <Crown className="h-3 w-3" weight="fill" aria-hidden="true" />
                          Prioritas
                        </span>
                      )}
                    </div>
                    <span className="font-display text-lg font-extrabold text-brand tabular-nums">
                      {formatMoney(opp.budgetMinor, opp.currency, locale)}
                    </span>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-muted">{opp.businessName}</p>
                    <h2 className="mt-1 font-display text-lg font-bold text-ink leading-snug">
                      {opp.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="tabular-nums">
                        {opp.workMode === 'remote'
                          ? `Remote · ${opp.timezone}`
                          : `${opp.city} · ${dist} km`}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-ink">
                      <Users className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                      {formatQuotaLabel(opp.quotaTotal || 1, opp.quotaFilled || 0)}
                    </span>
                  </div>

                  <p className="line-clamp-2 text-sm text-muted leading-relaxed">
                    {opp.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
                  <span className="rounded-lg bg-subtle px-2.5 py-1 text-xs font-bold text-ink">
                    {opp.careerField}
                  </span>
                  <button
                    type="button"
                    disabled={alreadyApplied}
                    onClick={() => setApplyOpp(opp)}
                    className={`min-h-[42px] rounded-xl px-4 text-xs font-extrabold transition-colors whitespace-nowrap ${
                      alreadyApplied
                        ? 'bg-subtle text-muted'
                        : 'bg-gold text-gold-fg hover:bg-gold-hover'
                    }`}
                  >
                    {alreadyApplied ? 'Sudah Dilamar' : easyMode ? 'Lamar Pekerjaan' : 'Lamar Proyek'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Apply Modal */}
      <Modal
        open={Boolean(applyOpp)}
        onClose={() => setApplyOpp(null)}
        title={applyOpp ? `Lamar: ${applyOpp.title}` : ''}
        description={
          applyOpp
            ? `${applyOpp.businessName} · ${formatMoney(applyOpp.budgetMinor, applyOpp.currency, locale)} · ${formatQuotaLabel(
                applyOpp.quotaTotal || 1,
                applyOpp.quotaFilled || 0
              )}`
            : undefined
        }
      >
        <form onSubmit={handleApply} className="space-y-4">
          <div>
            <label htmlFor="opp-pitch" className="block text-xs font-bold text-ink mb-1.5">
              Pesan Lamaran (Min. 10 Karakter)
            </label>
            <textarea
              id="opp-pitch"
              rows={3}
              required
              minLength={10}
              placeholder="Jelaskan pengalaman relevan dan estimasi waktu penyelesaian..."
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="opp-port" className="block text-xs font-bold text-ink mb-1.5">
              Tautan Portofolio
            </label>
            <input
              id="opp-port"
              type="url"
              value={portfolioLink}
              onChange={(e) => setPortfolioLink(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink"
            />
          </div>
          <button
            type="submit"
            disabled={applyBusy}
            className="w-full min-h-[48px] rounded-xl bg-gold text-sm font-extrabold text-gold-fg hover:bg-gold-hover"
          >
            {applyBusy ? 'Mengirim...' : 'Kirim Lamaran'}
          </button>
        </form>
      </Modal>
    </div>
  );
};
