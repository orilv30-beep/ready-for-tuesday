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
    'bg-gradient-to-b from-[#7C502B] to-[#5D381B] hover:from-[#6D4423] hover:to-[#4D2D14] active:from-[#523319] active:to-[#422813] text-[#FFFDF9] border border-[#4D2D14]/20 shadow-[inset_0_1px_0_rgba(255,236,210,0.24),0_3px_10px_rgba(93,56,27,0.24)] hover:-translate-y-[1px] active:translate-y-0',
  caramel:
    'bg-gradient-to-b from-[#CFA472] to-[#B68550] hover:from-[#C29460] hover:to-[#A67643] active:from-[#9E7548] active:to-[#8B6439] text-white border border-[#9E7548]/30 shadow-[inset_0_1px_0_rgba(255,248,236,0.3),0_2px_8px_rgba(162,114,62,0.25)] hover:-translate-y-[1px] active:translate-y-0',
  outline:
    'card-paper text-[#2E241C] border border-[#DECBB4] hover:border-[#C49A6C]/70 hover:bg-[#F4EFE6] active:bg-[#EBE2D3]',
  ghost:
    'bg-transparent text-[#5E5045] border border-transparent hover:bg-[#F3EBDC]/80 hover:text-[#2E241C]',
  danger:
    'bg-[#B44332] text-white hover:bg-[#993627] active:bg-[#822B1E] border border-transparent shadow-xs',
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 px-3 py-2 sm:py-1.5 text-xs rounded-lg gap-1.5',
  md: 'min-h-11 min-w-11 sm:min-h-10 px-4 py-2 text-sm rounded-xl gap-2',
  lg: 'min-h-12 min-w-11 px-5 py-2.5 text-base rounded-xl gap-2.5 font-semibold',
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
        'inline-flex items-center justify-center font-medium leading-snug text-center transition-all duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B4423]',
        'disabled:opacity-55 disabled:cursor-not-allowed disabled:transform-none cursor-pointer select-none',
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
