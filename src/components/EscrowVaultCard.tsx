import React, { useEffect, useRef } from 'react';
import { animate, createTimeline, stagger } from 'animejs';
import { prefersReducedMotion } from '../lib/motion';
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
    case 'awaiting_acceptance':
      return 1;
    case 'pending_funding':
      return 1;
    case 'funded':
    case 'revision_requested':
      return 2;
    case 'deliverable_submitted':
    case 'disputed':
      return 3;
    case 'cancelled':
      return 1;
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
    case 'awaiting_acceptance':
      return 'Menunggu Persetujuan';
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
    case 'cancelled':
      return 'Dibatalkan';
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
  const cardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const root = cardRef.current;
    if (!root || prefersReducedMotion()) return;
    const head = Array.from(root.querySelectorAll<HTMLElement>('[data-vault-head]'));
    const bars = Array.from(root.querySelectorAll<HTMLElement>('[data-vault-bar="reached"]'));
    const labels = Array.from(root.querySelectorAll<HTMLElement>('[data-vault-label]'));
    const sheen = root.querySelector<HTMLElement>('[data-vault-sheen]');

    const tl = createTimeline({ defaults: { ease: 'outExpo' } });
    tl.add(root, { opacity: [0, 1], translateY: [16, 0], duration: 600 }, 0)
      .add(head, { opacity: [0, 1], translateY: [10, 0], duration: 500, delay: stagger(80) }, 120)
      .add(bars, { scaleX: [0, 1], duration: 700, delay: stagger(140) }, 300)
      .add(labels, { opacity: [0, 1], duration: 400, delay: stagger(70) }, 360);
    if (sheen) {
      tl.add(sheen, { translateX: ['-120%', '220%'], opacity: [0.7, 0], duration: 1100, ease: 'inOutQuad' }, 900);
    }
    return () => {
      tl.revert();
      animate(root, { opacity: 1, duration: 0 });
    };
  }, [stage]);

  const milestones = [
    { step: 1, label: '1. Setor Dana' },
    { step: 2, label: '2. Pengerjaan' },
    { step: 3, label: '3. Review 3×24j' },
    { step: 4, label: '4. Cair 90%' },
  ] as const;

  return (
    <section
      ref={cardRef}
      aria-label={`Kartu Rekening Bersama Proyek ${projectCode}`}
      className={cn(
        'relative w-full overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-surface text-ink',
        compact ? 'p-5 space-y-4' : 'p-6 space-y-5',
        className
      )}
    >
      {/* Top Meta + Status */}
      <div data-vault-head className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted">
          Rekening Bersama · <span className="tabular-nums">{projectCode}</span>
        </p>
        <Badge variant="emerald">{resolvedBadge}</Badge>
      </div>

      {/* Main Title, Gross Value, and 90% Talent Entitlement */}
      <div data-vault-head className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h3 className="font-display text-lg font-bold tracking-tight text-ink sm:max-w-[360px]">
            {title}
          </h3>
          <p className="text-2xl font-bold tabular-nums text-ink">
            {grossFormatted}
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-0.5 shrink-0">
          <p className="text-sm font-semibold tabular-nums text-emerald-ink">
            Hak Talenta 90%: {netTalentFormatted}
          </p>
          {reviewStatusText && (
            <p className="text-xs text-muted">
              {reviewStatusText}
            </p>
          )}
        </div>
      </div>

      {/* 4-Stage Milestone Progress */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 border-t border-line-subtle">
        {milestones.map((m) => {
          const reached = m.step <= stage;
          return (
            <div key={m.step} className="space-y-1.5 min-w-0 pt-2">
              <div
                data-vault-bar={reached ? 'reached' : 'idle'}
                className={cn(
                  'h-[4px] w-full origin-left rounded-[var(--radius-sm)] transition-colors',
                  reached ? 'bg-ink' : 'bg-line-subtle'
                )}
              />
              <p
                data-vault-label
                className={cn(
                  'text-[11px] font-medium truncate',
                  reached ? 'text-ink' : 'text-caption'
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
