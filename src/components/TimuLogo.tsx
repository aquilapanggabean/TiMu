import React from 'react';

interface TimuLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  tone?: 'auto' | 'light' | 'dark';
  className?: string;
}

const SYMBOL_PX: Record<'sm' | 'md' | 'lg', number> = {
  sm: 36,
  md: 36,
  lg: 42,
};

/**
 * Brand / Logo (Figma node 2:193):
 * Uses official `timu-symbol.svg` (36×36px) paired with `TiMu` (Heading/H3 18/25 Bold)
 * and `TITIK TEMU` (Label/Micro 11/15 SemiBold +0.02em).
 */
export const TimuLogo: React.FC<TimuLogoProps> = ({
  size = 'md',
  showTagline = true,
  tone = 'auto',
  className = '',
}) => {
  const px = SYMBOL_PX[size];

  const textToneClass =
    tone === 'dark'
      ? 'text-[#F8FAFC]'
      : tone === 'light'
      ? 'text-[#111827]'
      : 'text-ink';

  const subToneClass =
    tone === 'dark'
      ? 'text-[#94A3B8]'
      : tone === 'light'
      ? 'text-[#6B7280]'
      : 'text-caption';

  return (
    <span
      className={`inline-flex items-center gap-[10px] shrink-0 select-none ${className}`}
    >
      <img
        src="/timu-symbol.svg"
        alt=""
        width={px}
        height={px}
        aria-hidden="true"
        className="shrink-0 object-contain"
        style={{ width: `${px}px`, height: `${px}px` }}
      />

      <span className="flex flex-col items-start justify-center whitespace-nowrap">
        <span
          className={`font-display text-[18px] leading-[25px] font-bold tracking-[-0.01em] ${textToneClass}`}
        >
          TiMu
        </span>
        {showTagline && (
          <span
            className={`font-sans text-[11px] leading-[15px] font-semibold uppercase tracking-[0.02em] ${subToneClass}`}
          >
            TITIK TEMU
          </span>
        )}
      </span>
    </span>
  );
};
