import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

/**
 * UI / Button (Figma node 2:212)
 * Variants: Primary (#3730A3), Dark (#0F172A), Emerald (#059669), Outline (#FFFFFF + #CBD5E1), Soft (#EEF2FF)
 * Minimum touch target >= 44px across all standard variants.
 */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] font-sans text-[13px] leading-[18px] font-semibold transition-[color,background-color,border-color,transform,opacity] duration-150 ease-out active:scale-[0.985] disabled:pointer-events-none disabled:opacity-48 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default:
          'bg-brand text-brand-fg hover:bg-brand-hover active:opacity-95',
        brand:
          'bg-brand text-brand-fg hover:bg-brand-hover active:opacity-95',
        dark:
          'bg-navy text-white hover:opacity-92 dark:bg-[#F8FAFC] dark:text-[#0B0F19]',
        emerald:
          'bg-emerald-accent text-white hover:opacity-92 dark:text-[#0B0F19]',
        outline:
          'border border-line-strong bg-surface text-ink hover:bg-subtle hover:border-ink/35',
        soft:
          'bg-brand-soft text-brand hover:opacity-90',
        secondary:
          'bg-subtle text-ink hover:bg-line-subtle/60',
        ghost:
          'text-muted hover:bg-subtle hover:text-ink',
        destructive:
          'bg-[#DC2626] text-white hover:bg-[#B91C1C] dark:bg-[#F87171] dark:text-[#0B0F19]',
        gold:
          'bg-gold text-gold-fg hover:bg-gold-hover',
      },
      size: {
        sm: 'min-h-[44px] px-3.5 py-2 text-[13px]',
        default: 'min-h-[44px] px-5 py-3 text-[13px]',
        lg: 'min-h-[48px] px-6 py-3.5 text-[14px]',
        icon: 'h-11 w-11 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { buttonVariants };
