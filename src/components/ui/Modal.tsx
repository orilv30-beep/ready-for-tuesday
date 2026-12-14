import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  preventBackdropClose?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
};

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
  preventBackdropClose = false,
}: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !preventBackdropClose) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, preventBackdropClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2E241C]/45 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => {
        if (!preventBackdropClose) {
          onClose();
        }
      }}
    >
      <div
        className={[
          'w-full min-w-0 max-w-full max-h-[90dvh] flex flex-col bg-[#FAF6F0] border border-[#E2D6C5]',
          'rounded-t-3xl sm:rounded-2xl shadow-xl overflow-hidden',
          SIZE_CLASSES[size],
        ].join(' ')}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="bg-white border-b border-[#E2D6C5]">
          <div className="sm:hidden mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#D6C7B4]" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4">
            <div className="min-w-0 flex-1 text-start">
              <h2 className="text-base sm:text-lg font-bold text-[#2E241C] leading-snug break-words">{title}</h2>
              {subtitle && (
                <p className="mt-0.5 text-xs sm:text-sm text-[#8C7D70] leading-relaxed break-words">{subtitle}</p>
              )}
            </div>
            {!preventBackdropClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="סגור חלון"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>

        <div
          className={[
            'flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-5 pt-4',
            footer ? 'pb-4' : 'pb-[max(1rem,env(safe-area-inset-bottom))]',
          ].join(' ')}
        >
          {children}
        </div>

        {footer && (
          <div className="px-4 sm:px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-white border-t border-[#E2D6C5]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
