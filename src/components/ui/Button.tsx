import type { ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'caramel' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary:
    'bg-[#6B4423] text-white hover:bg-[#523319] active:bg-[#422813] border border-transparent shadow-xs',
  caramel:
    'bg-[#C49A6C] text-white hover:bg-[#B28758] active:bg-[#9E7548] border border-transparent shadow-xs',
  outline:
    'bg-white text-[#2E241C] border border-[#E2D6C5] hover:bg-[#F4EFE6] active:bg-[#EBE2D3]',
  ghost:
    'bg-transparent text-[#5E5045] border border-transparent hover:bg-[#F4EFE6] hover:text-[#2E241C]',
  danger:
    'bg-[#B44332] text-white hover:bg-[#993627] active:bg-[#822B1E] border border-transparent shadow-xs',
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm rounded-xl gap-2',
  lg: 'h-12 px-5 text-base rounded-xl gap-2.5 font-semibold',
};

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled,
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={[
        'inline-flex items-center justify-center font-medium transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B4423]',
        'disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer select-none',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
