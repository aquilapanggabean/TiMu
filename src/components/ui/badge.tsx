import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

/**
 * UI / Badge (Figma node 2:221)
 * Tones: Brand, Emerald, Gold, Neutral (flat surface contrast without box-in-box borders)
 * Label/Micro: Inter SemiBold 11px / 15px, tracking +0.02em, radius/sm (8px), px-2.5 py-[5px]
 */
const badgeVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-[5px] font-sans text-[11px] leading-[15px] font-semibold tracking-[0.02em] whitespace-nowrap transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-subtle text-muted',
        neutral: 'bg-subtle text-muted',
        brand: 'bg-brand-soft text-brand',
        emerald: 'bg-emerald-soft text-emerald-ink',
        success: 'bg-emerald-soft text-emerald-ink',
        gold: 'bg-gold-soft text-gold-ink',
        warning: 'bg-gold-soft text-gold-ink',
        info: 'bg-info-soft text-info',
        danger: 'bg-status-error-bg text-status-error-text',
        outline: 'bg-surface text-ink border border-line-subtle',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
