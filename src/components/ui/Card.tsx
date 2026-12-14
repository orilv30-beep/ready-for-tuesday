import type { HTMLAttributes } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'muted' | 'wood' | 'accent';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const VARIANT_CLASSES: Record<NonNullable<CardProps['variant']>, string> = {
  default: 'card-paper border border-[#DFCDBA]',
  muted: 'bg-[#F3EBDC]/90 border border-[#DFCDBA]',
  wood: 'bg-wood-card border border-[#C7A67D]',
  accent: 'bg-gradient-to-br from-[#FAF5EB] to-[#F3E7D4] border border-[#CCA87B]/70',
};

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  none: 'p-0',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5 sm:p-6',
};

export function Card({
  variant = 'default',
  padding = 'md',
  className = '',
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={[
        'rounded-2xl transition-colors duration-150 min-w-0 max-w-full [overflow-wrap:anywhere]',
        VARIANT_CLASSES[variant],
        PADDING_CLASSES[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}
