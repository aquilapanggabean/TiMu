import React from 'react';
import { Briefcase, PlusCircle, UserCircle } from '@phosphor-icons/react';
import type { WorkspaceMode } from '../types/timu';
import { useWorkspace } from '../context/WorkspaceContext';
import { getMissingWorkspaceMode, isDualModeAccount } from '../lib/domain';

interface DualModeSwitcherProps {
  mode: WorkspaceMode;
  onChange: (mode: WorkspaceMode) => void;
  onRequestAddRole?: (role: WorkspaceMode) => void;
  compact?: boolean;
}

export const DualModeSwitcher: React.FC<DualModeSwitcherProps> = ({
  mode,
  onChange,
  onRequestAddRole,
  compact = false,
}) => {
  const { locale, dict, profile } = useWorkspace();
  const isId = locale === 'id';

  const dualMode = isDualModeAccount(profile);
  const missingRole = getMissingWorkspaceMode(profile);

  const talentLabel = isId ? 'Talenta' : 'Talent';
  const employerLabel = isId ? 'UMKM' : compact ? 'SME' : 'Employer';

  // Single-mode account: show active mode indicator + opt-in button to add the other mode
  if (!dualMode && missingRole) {
    const activeIsEmployer = mode === 'employer' || (!profile?.hasTalentProfile && profile?.hasEmployerProfile);
    const activeLabel = activeIsEmployer
      ? isId
        ? 'Mode UMKM'
        : 'SME Mode'
      : isId
      ? 'Mode Talenta'
      : 'Talent Mode';
    const addLabel =
      missingRole === 'employer'
        ? isId
          ? 'Tambah Mode UMKM'
          : 'Add SME Mode'
        : isId
        ? compact
          ? 'Tambah Mode Talenta'
          : 'Tambah Mode Pencari Kerja'
        : 'Add Job Seeker Mode';

    return (
      <div
        data-testid="single-mode-panel"
        className={`space-y-2 rounded-[var(--radius-md)] border border-line bg-subtle p-2 ${
          compact ? 'text-xs' : 'w-full text-sm'
        }`}
      >
        <div className="flex min-h-[36px] items-center justify-between gap-2 rounded-lg bg-brand px-3 py-1.5 font-bold text-brand-fg shadow-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {activeIsEmployer ? (
              <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <UserCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{activeLabel}</span>
          </span>
          <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-bold tracking-normal shrink-0">
            {isId ? 'Aktif' : 'Active'}
          </span>
        </div>

        <button
          type="button"
          data-testid={missingRole === 'employer' ? 'add-employer-mode-btn' : 'add-talent-mode-btn'}
          onClick={() => onRequestAddRole?.(missingRole)}
          className="flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong bg-surface px-3 py-1.5 font-bold text-brand hover:border-brand hover:bg-gold-soft hover:text-gold-soft-fg transition-colors"
        >
          <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{addLabel}</span>
        </button>
      </div>
    );
  }

  // Dual-mode account: render instant 2-column switcher
  return (
    <div
      role="radiogroup"
      data-testid="dual-mode-switcher"
      aria-label={dict.modes.switchWorkspace}
      className={`grid grid-cols-2 gap-1 rounded-[var(--radius-md)] border border-line bg-subtle p-1 ${
        compact ? 'text-xs' : 'w-full text-sm'
      }`}
    >
      <button
        type="button"
        role="radio"
        aria-checked={mode === 'talent'}
        onClick={() => onChange('talent')}
        className={`flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-lg px-3 font-semibold whitespace-nowrap ${
          mode === 'talent'
            ? 'bg-brand text-brand-fg shadow-xs'
            : 'bg-transparent text-muted hover:text-ink'
        }`}
      >
        <UserCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{talentLabel}</span>
      </button>

      <button
        type="button"
        role="radio"
        aria-checked={mode === 'employer'}
        onClick={() => onChange('employer')}
        className={`flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-lg px-3 font-semibold whitespace-nowrap ${
          mode === 'employer'
            ? 'bg-brand text-brand-fg shadow-xs'
            : 'bg-transparent text-muted hover:text-ink'
        }`}
      >
        <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{employerLabel}</span>
      </button>
    </div>
  );
};
