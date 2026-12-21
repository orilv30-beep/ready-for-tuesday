import { CheckCircle2, RotateCcw, X } from 'lucide-react';
import type { UndoToastItem } from '../../lib/undoToastState';

export interface UndoToastProps {
  toast: UndoToastItem | null;
  onUndo?: () => void;
  onDismiss: () => void;
}

export function UndoToast({ toast, onUndo, onDismiss }: UndoToastProps) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-3 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] lg:bottom-5 z-40 flex justify-center"
    >
      {toast && (
        <div
          role="status"
          dir="rtl"
          className="pointer-events-auto flex max-w-full sm:max-w-md items-center justify-between gap-2 rounded-2xl border border-[#C49A6C] bg-[#3E2412]/95 px-3.5 py-1.5 text-sm text-[#FAF5EC] shadow-[0_10px_28px_rgba(42,24,10,0.32)] backdrop-blur-md"
        >
          <div className="flex min-w-0 items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[#94C973]"
              aria-hidden="true"
            />
            <span className="font-medium leading-snug break-words">
              {toast.message}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {toast.actionLabel && onUndo && (
              <>
                <span aria-hidden="true" className="text-[#C49A6C] px-0.5">
                  •
                </span>
                <button
                  type="button"
                  onClick={onUndo}
                  aria-label="בטל סימון בוצע"
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-[#F5E8C7] hover:bg-white/12 active:bg-white/20 transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{toast.actionLabel}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="סגור הודעה"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#DFCDBA] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
