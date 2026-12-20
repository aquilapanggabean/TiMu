import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from '@phosphor-icons/react';
import { cn } from '../lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
  variant?: 'dialog' | 'drawer';
  maxWidthClass?: string;
}

/**
 * Overlay Modal (Figma M1 node 10:556 & M2 node 10:566)
 * Uses Elevation/Focal (0 20px 48px -10px rgba(15, 23, 42, 0.16)), radius/xl (24px),
 * border/strong (#CBD5E1), p-7 (28px), and Escape / Close affordance.
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  description,
  badge,
  children,
  variant = 'dialog',
  maxWidthClass = 'max-w-[520px]',
}) => {
  const isDrawer = variant === 'drawer';

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#0B0F19]/60 backdrop-blur-[2px]" />
        <div
          className={cn(
            'fixed inset-0 z-50 flex',
            isDrawer
              ? 'justify-end items-stretch'
              : 'items-end sm:items-center justify-center sm:p-4 overflow-y-auto'
          )}
        >
          <DialogPrimitive.Content
            className={cn(
              'relative flex flex-col border border-line-strong bg-surface text-ink shadow-focal focus:outline-none',
              isDrawer
                ? `h-full w-full ${maxWidthClass} border-l`
                : `w-full ${maxWidthClass} max-h-[92vh] overflow-y-auto rounded-t-[24px] sm:rounded-[var(--radius-lg)] safe-bottom`
            )}
          >
            <div className="flex items-start justify-between gap-4 px-6 pt-6 sm:px-7 sm:pt-7">
              <div className="min-w-0 space-y-2.5">
                {badge && <div>{badge}</div>}
                <DialogPrimitive.Title className="type-h2 text-ink">
                  {title}
                </DialogPrimitive.Title>
                {description && (
                  <DialogPrimitive.Description className="type-body text-muted">
                    {description}
                  </DialogPrimitive.Description>
                )}
              </div>
              <DialogPrimitive.Close
                type="button"
                aria-label="Tutup dialog"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-subtle text-muted hover:text-ink transition-colors"
              >
                <X className="h-5 w-5" weight="bold" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
            <div className="flex-1 overflow-y-auto px-6 pb-6 pt-5 sm:px-7 sm:pb-7">{children}</div>
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};
