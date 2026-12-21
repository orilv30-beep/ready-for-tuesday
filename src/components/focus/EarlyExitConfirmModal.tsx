import { useEffect, useRef } from 'react';
import { LogOut, Play } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface EarlyExitConfirmModalProps {
  isOpen: boolean;
  taskTitle: string;
  elapsedMinutes: number;
  onContinueFocus: () => void;
  onConfirmExit: () => void;
}

export function EarlyExitConfirmModal({
  isOpen,
  taskTitle,
  elapsedMinutes,
  onContinueFocus,
  onConfirmExit,
}: EarlyExitConfirmModalProps) {
  const continueBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const frameId = window.requestAnimationFrame(() => {
      continueBtnRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [isOpen]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onContinueFocus}
      title="לסיים את הסשן עכשיו?"
      subtitle={taskTitle}
      size="sm"
    >
      <div className="space-y-4 text-start">
        <div className="rounded-xl border border-[#E2D6C5] bg-white p-3.5 text-sm text-[#5E5045] leading-relaxed">
          <p>
            הזמן שכבר עבר בסשן הזה (
            <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
              {elapsedMinutes}
            </span>{' '}
            דק&apos;) יישמר, ותוכל לחזור למשימה בהמשך.
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            ref={continueBtnRef}
            type="button"
            autoFocus
            onClick={onContinueFocus}
            className="w-full min-h-12 inline-flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-b from-[#7C502B] to-[#5D381B] hover:from-[#6D4423] hover:to-[#4D2D14] active:from-[#523319] active:to-[#422813] px-5 py-2.5 text-base font-semibold text-[#FFFDF9] border border-[#4D2D14]/20 shadow-[inset_0_1px_0_rgba(255,236,210,0.24),0_3px_10px_rgba(93,56,27,0.24)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B4423] transition-all duration-150 cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            <span>המשך בפוקוס</span>
          </button>

          <Button
            variant="outline"
            size="md"
            fullWidth
            onClick={onConfirmExit}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>סיים וחזור</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
