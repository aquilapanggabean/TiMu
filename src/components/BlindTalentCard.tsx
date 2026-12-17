import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowSquareOut, Lock, LockOpen } from '@phosphor-icons/react';
import type { BlindTalentCardData } from '../types/timu';
import { formatDistance, formatWorkModeAvailability, isSafeExternalUrl } from '../lib/domain';
import { useWorkspace } from '../context/WorkspaceContext';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { cn } from '../lib/utils';
import { animate } from 'animejs';
import { animateHoverElevation, prefersReducedMotion } from '../lib/motion';

export interface BlindTalentCardProps {
  card: BlindTalentCardData;
  previewMode?: boolean;
  onUnlockClick?: (card: BlindTalentCardData) => void;
  onInviteClick?: (card: BlindTalentCardData) => void;
  ctaHref?: string;
  ctaLabel?: string;
  badgeOverride?: string;
  className?: string;
}

/**
 * Domain / Blind Talent Card (Figma node 2:222)
 * Clean flat white surface (#FFFFFF), subtle warm border (#E6E2DA), Elevation/Card shadow,
 * zero dark gradient banner, zero box-in-box borders, and strict PII protection before 1 Token unlock.
 */
export const BlindTalentCard: React.FC<BlindTalentCardProps> = ({
  card,
  previewMode = false,
  onUnlockClick,
  onInviteClick,
  ctaHref,
  ctaLabel,
  badgeOverride,
  className,
}) => {
  const { locale } = useWorkspace();
  const { talent, isUnlocked, revealedIdentity, distanceKm, isRookieSpotlight } = card;
  const isId = locale === 'id';

  const availabilityLabel = formatWorkModeAvailability(talent.workModes, isId);
  const distancePart =
    typeof distanceKm === 'number' && Number.isFinite(distanceKm)
      ? formatDistance(distanceKm, 'km')
      : null;

  const verificationPart = talent.isVerified
    ? isId
      ? 'Terverifikasi'
      : 'Verified'
    : talent.completedGigsCount > 0
    ? `${talent.completedGigsCount} ${isId ? 'Proyek Selesai' : 'Projects'}`
    : isId
    ? 'Siap Proyek'
    : 'Project Ready';

  const metaLine = [talent.city, distancePart, availabilityLabel, verificationPart]
    .filter(Boolean)
    .join(' · ');

  const statusBadgeText =
    badgeOverride ??
    (isUnlocked
      ? isId
        ? 'Identitas Terbuka'
        : 'Identity Revealed'
      : isRookieSpotlight || talent.completedGigsCount === 0
      ? isId
        ? 'Rotasi Pemula'
        : 'Rookie Rotation'
      : talent.completedGigsCount >= 5
      ? 'Top Talenta'
      : talent.isVerified
      ? isId
        ? 'Terverifikasi'
        : 'Verified'
      : `Lv ${talent.tierLevel}`);

  const roleHeadline = talent.careerField || talent.category;

  return (
    <article
      onMouseEnter={(e) => {
        animateHoverElevation(e.currentTarget, true);
        const lock = e.currentTarget.querySelector<HTMLElement>('[data-lock-icon]');
        if (lock && !prefersReducedMotion()) {
          animate(lock, { rotate: [0, -12, 8, 0], duration: 480, ease: 'outQuad' });
        }
      }}
      onMouseLeave={(e) => animateHoverElevation(e.currentTarget, false)}
      className={cn(
        'flex w-full flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5 text-ink shadow-card',
        className
      )}
    >
      <div className="space-y-4">
        {/* Top Row: Lock + Candidate Code (or Revealed Name) + Emerald Badge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {isUnlocked && revealedIdentity ? (
              <>
                <LockOpen
                  className="h-5 w-5 shrink-0 text-emerald-accent"
                  weight="bold"
                  aria-hidden="true"
                />
                <span className="truncate font-display text-[15px] font-bold text-ink">
                  {revealedIdentity.fullName}
                </span>
              </>
            ) : (
              <>
                <Lock
                  data-lock-icon
                  className="h-5 w-5 shrink-0 text-brand"
                  weight="bold"
                  aria-hidden="true"
                />
                <span className="truncate text-[14px] leading-[20px] font-bold text-ink">
                  Kandidat <span className="font-mono-num">{talent.candidateCode}</span>
                </span>
              </>
            )}
          </div>

          <Badge variant="emerald" className="shrink-0">
            {statusBadgeText}
          </Badge>
        </div>

        {/* Role Title & Meta Summary */}
        <div className="space-y-1.5">
          <h3 className="type-h3 text-ink">
            {roleHeadline}
          </h3>
          <p className="type-body-sm text-caption">
            {metaLine}
          </p>
          {talent.educationDetail && !previewMode && (
            <p className="type-body-sm text-muted line-clamp-2">
              {talent.educationDetail}
            </p>
          )}
        </div>

        {/* Top 3 Skill Chips (flat bg-subtle without borders to prevent box-in-box) */}
        <div className="flex flex-wrap gap-1.5">
          {talent.topSkills.slice(0, 3).map((skill) => (
            <span
              key={skill}
              className="inline-flex items-center rounded-[var(--radius-sm)] bg-subtle px-2.5 py-[5px] font-sans text-[11px] leading-[15px] font-semibold tracking-[0.02em] text-muted"
            >
              {skill}
            </span>
          ))}
        </div>
      </div>

      {/* Footer Row: 1 Token Cost / Portfolio Link + Primary CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
        <div className="flex flex-col gap-0.5">
          {isUnlocked ? (
            <span className="type-body-sm font-medium text-emerald-ink">
              {isId ? 'Kontak & Chat Terbuka' : 'Contact & Chat Unlocked'}
            </span>
          ) : (
            <span className="type-body-sm text-muted">
              {isId ? 'Buka kontak: ' : 'Unlock: '}
              <span className="font-mono-num font-bold text-ink">1 Token</span>
            </span>
          )}

          {!previewMode && talent.portfolioUrl && isSafeExternalUrl(talent.portfolioUrl) && (
            <a
              href={talent.portfolioUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:underline"
            >
              <span>{isId ? 'Pratinjau Portofolio' : 'Preview Portfolio'}</span>
              <ArrowSquareOut className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            </a>
          )}
        </div>

        {ctaHref ? (
          <Button asChild variant="brand">
            <Link to={ctaHref}>{ctaLabel || 'Buka Kontak'}</Link>
          </Button>
        ) : isUnlocked ? (
          onInviteClick ? (
            <Button
              type="button"
              variant="brand"
              data-testid="talent-select-btn"
              onClick={() => onInviteClick(card)}
            >
              {ctaLabel || (isId ? 'Buka Chat & Undang' : 'Chat & Invite')}
            </Button>
          ) : null
        ) : onUnlockClick ? (
          <Button
            type="button"
            variant="brand"
            data-testid="talent-select-btn"
            onClick={() => onUnlockClick(card)}
          >
            {ctaLabel || (isId ? 'Buka Kontak & Undang (1 Token)' : 'Unlock & Invite (1 Token)')}
          </Button>
        ) : previewMode ? (
          <span className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-md)] bg-brand px-5 py-3 font-sans text-[13px] leading-[18px] font-semibold text-brand-fg">
            {ctaLabel || 'Buka Kontak'}
          </span>
        ) : null}
      </div>
    </article>
  );
};
