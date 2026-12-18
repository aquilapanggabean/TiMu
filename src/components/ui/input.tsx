import * as React from 'react';
import { cn } from '../../lib/utils';

/**
 * UI / Input Field (Figma node 9:14)
 * Surface: bg/canvas (#FAF9F6), border/strong (#CBD5E1), radius/md (12px), px-[14px] py-[12px], Body/Base 15/23
 */
export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = 'text', ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(
      'flex min-h-[47px] w-full rounded-[var(--radius-md)] border border-line-strong bg-canvas px-[14px] py-[12px] font-sans text-[15px] leading-[23px] text-ink placeholder:text-caption transition-colors hover:border-ink/40 focus-visible:border-brand disabled:cursor-not-allowed disabled:opacity-48',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[96px] w-full rounded-[var(--radius-md)] border border-line-strong bg-canvas px-[14px] py-[12px] font-sans text-[15px] leading-[23px] text-ink placeholder:text-caption transition-colors hover:border-ink/40 focus-visible:border-brand disabled:cursor-not-allowed disabled:opacity-48',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  containerClassName?: string;
  rightSlot?: React.ReactNode;
}

export const InputField = React.forwardRef<HTMLInputElement, InputFieldProps>(
  ({ id, label, containerClassName, rightSlot, className, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    return (
      <div className={cn('flex w-full flex-col gap-[6px]', containerClassName)}>
        <label
          htmlFor={inputId}
          className="font-sans text-[13px] leading-[18px] font-semibold text-ink"
        >
          {label}
        </label>
        {rightSlot ? (
          <div className="relative w-full">
            <Input ref={ref} id={inputId} className={cn('pr-12', className)} {...props} />
            {rightSlot}
          </div>
        ) : (
          <Input ref={ref} id={inputId} className={className} {...props} />
        )}
      </div>
    );
  }
);
InputField.displayName = 'InputField';
