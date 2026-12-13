import type { HTMLAttributes } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'muted' | 'wood' | 'accent';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const VARIANT_CLASSES: Record<NonNullable<CardProps['variant']>, string> = {
  default: 'bg-white border border-[#E2D6C5] shadow-[0_1px_3px_rgba(46,36,28,0.04)]',
  muted: 'bg-[#F4EFE6] border border-[#E2D6C5]',
  wood: 'bg-wood-card border border-[#D4BC9E] shadow-[0_2px_10px_rgba(107,68,35,0.10)]',
  accent: 'bg-[#FAF6F0] border border-[#C49A6C]/55',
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
        'rounded-2xl transition-colors duration-150',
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
