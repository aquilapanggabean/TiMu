import React from 'react';
import type { EscrowStatus } from '../types/timu';
import { Badge } from './ui/badge';
import { cn } from '../lib/utils';

export interface EscrowVaultCardProps {
  projectCode?: string;
  title: string;
  grossFormatted: string;
  netTalentFormatted: string;
  reviewStatusText?: string;
  badgeText?: string;
  escrowStatus?: EscrowStatus;
  activeStage?: 1 | 2 | 3 | 4;
  compact?: boolean;
  className?: string;
}

function resolveStageFromStatus(status?: EscrowStatus): 1 | 2 | 3 | 4 {
  if (!status) return 3;
  switch (status) {
    case 'pending_funding':
      return 1;
    case 'funded':
    case 'revision_requested':
      return 2;
    case 'deliverable_submitted':
    case 'disputed':
      return 3;
    case 'released':
    case 'refunded':
      return 4;
    default:
      return 3;
  }
}

function resolveBadgeFromStatus(status?: EscrowStatus, fallback = 'Escrow Terkunci'): string {
  if (!status) return fallback;
  switch (status) {
    case 'pending_funding':
      return 'Menunggu Setoran';
    case 'funded':
      return 'Escrow Terkunci';
    case 'deliverable_submitted':
      return 'Menunggu Review 3×24j';
    case 'revision_requested':
      return 'Revisi Dikerjakan';
    case 'released':
      return 'Dana Cair 90%';
    case 'disputed':
      return 'Dana Dibekukan';
    case 'refunded':
      return 'Dana Dikembalikan';
    default:
      return fallback;
  }
}

/**
 * Domain / Escrow Vault Card (Figma node 9:88)
 * Deep Navy (#0F172A) focal card with Elevation/Focal shadow, tabular JetBrains Mono amounts,
 * and 4-stage Escrow milestone tracker (1. Setor Dana, 2. Pengerjaan, 3. Review 3×24j, 4. Cair 90%).
 */
export const EscrowVaultCard: React.FC<EscrowVaultCardProps> = ({
  projectCode = '#1042',
  title,
  grossFormatted,
  netTalentFormatted,
  reviewStatusText = 'Sisa review: 71 jam 12 mnt',
  badgeText,
  escrowStatus,
  activeStage,
  compact = false,
  className,
}) => {
  const stage = activeStage ?? resolveStageFromStatus(escrowStatus);
  const resolvedBadge = badgeText ?? resolveBadgeFromStatus(escrowStatus);

  const milestones = [
    { step: 1, label: '1. Setor Dana' },
    { step: 2, label: '2. Pengerjaan' },
    { step: 3, label: '3. Review 3×24j' },
    { step: 4, label: '4. Cair 90%' },
  ] as const;

  return (
    <section
      aria-label={`Kartu Rekening Bersama Proyek ${projectCode}`}
      className={cn(
        'w-full rounded-[var(--radius-xl)] bg-[#0F172A] text-white shadow-focal',
        compact ? 'p-5 space-y-4' : 'p-6 sm:p-7 space-y-5',
        className
      )}
    >
      {/* Top Eyebrow + Status Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-sans text-[11px] leading-[15px] font-semibold uppercase tracking-[0.02em] text-[#34D399]">
          REKENING BERSAMA · PROYEK <span className="font-mono-num">{projectCode}</span>
        </p>
        <Badge className="bg-[#ECFDF5] text-[#065F46]">
          {resolvedBadge}
        </Badge>
      </div>

      {/* Main Title, Gross Value, and 90% Talent Entitlement */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h3 className="font-display text-[18px] leading-[25px] font-bold tracking-[-0.01em] text-white sm:max-w-[320px]">
            {title}
          </h3>
          <p className="type-mono-metric text-white">
            {grossFormatted}
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-0.5 shrink-0">
          <p className="type-mono-num text-[#34D399]">
            Hak Talenta 90%: {netTalentFormatted}
          </p>
          {reviewStatusText && (
            <p className="font-sans text-[13px] sm:text-[15px] leading-[21px] text-[#94A3B8]">
              {reviewStatusText}
            </p>
          )}
        </div>
      </div>

      {/* 4-Stage Milestone Progress */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-0.5">
        {milestones.map((m) => {
          const reached = m.step <= stage;
          return (
            <div key={m.step} className="space-y-1.5 min-w-0">
              <div
                className={cn(
                  'h-[6px] w-full rounded-[var(--radius-sm)] transition-colors',
                  reached ? 'bg-[#059669]' : 'bg-[#475569]'
                )}
              />
              <p
                className={cn(
                  'font-sans text-[11px] leading-[15px] font-semibold tracking-[0.02em] truncate',
                  reached ? 'text-white' : 'text-[#94A3B8]'
                )}
              >
                {m.label}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
};
