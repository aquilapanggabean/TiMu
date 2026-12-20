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
        'relative w-full overflow-hidden rounded-[var(--radius-xl)] bg-[#0F172A] text-white shadow-focal',
        compact ? 'p-5 space-y-4' : 'p-6 sm:p-7 space-y-5',
        className
      )}
    >
      <div
        aria-hidden="true"
        data-vault-sheen
        className="pointer-events-none absolute inset-y-0 left-0 w-1/3 opacity-0 bg-gradient-to-r from-transparent via-white/10 to-transparent"
      />
      {/* Top Eyebrow + Status Badge */}
      <div data-vault-head className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-sans text-[11px] leading-[15px] font-semibold uppercase tracking-[0.02em] text-[#34D399]">
          REKENING BERSAMA · PROYEK <span className="font-mono-num">{projectCode}</span>
        </p>
        <Badge className="bg-[#ECFDF5] text-[#065F46]">
          {resolvedBadge}
        </Badge>
      </div>

      {/* Main Title, Gross Value, and 90% Talent Entitlement */}
      <div data-vault-head className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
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
                data-vault-bar={reached ? 'reached' : 'idle'}
                className={cn(
                  'h-[6px] w-full origin-left rounded-[var(--radius-sm)] transition-colors',
                  reached ? 'bg-[#059669]' : 'bg-[#475569]'
                )}
              />
              <p
                data-vault-label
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
