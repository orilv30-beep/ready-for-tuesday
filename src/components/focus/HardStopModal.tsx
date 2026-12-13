import { Check, Clock, PauseCircle } from 'lucide-react';
import { FOCUS_EXTENSION_MINUTES } from '../../lib/constants';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface HardStopModalProps {
  isOpen: boolean;
  taskTitle: string;
  canExtend: boolean;
  elapsedMinutes: number;
  onComplete: () => void;
  onExtend15: () => void;
  onStopAtLimit: () => void;
}

export function HardStopModal({
  isOpen,
  taskTitle,
  canExtend,
  elapsedMinutes,
  onComplete,
  onExtend15,
  onStopAtLimit,
}: HardStopModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onStopAtLimit}
      title="הזמן הגיע לעצירה קשיחה"
      subtitle={taskTitle}
      size="sm"
      preventBackdropClose
    >
      <div className="space-y-4 text-start">
        <div className="rounded-xl border border-[#E2D6C5] bg-white p-3.5 text-sm text-[#5E5045] leading-relaxed">
          <p>
            בלוק הפוקוס הגיע לסיומו (
            <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
              {elapsedMinutes}
            </span>{' '}
            דק&apos; בפועל). כדי לעצור פרפקציוניזם ומריחת זמן, בחר את הצעד הבא במודע:
          </p>
        </div>

        <div className="space-y-2.5">
          <Button variant="primary" size="lg" fullWidth onClick={onComplete}>
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>סיימתי! (מספיק טוב 80%)</span>
          </Button>

          {canExtend ? (
            <Button variant="caramel" size="lg" fullWidth onClick={onExtend15}>
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>
                הארכה חד-פעמית של{' '}
                <span dir="ltr" className="tabular-nums">
                  {FOCUS_EXTENSION_MINUTES}
                </span>{' '}
                דקות
              </span>
            </Button>
          ) : (
            <p className="rounded-xl border border-[#E2D6C5] bg-[#F4EFE6] px-3 py-2 text-center text-xs text-[#8C7D70]">
              ההארכה החד-פעמית של {FOCUS_EXTENSION_MINUTES} דקות כבר נוצלה בסשן זה.
            </p>
          )}

          <Button variant="outline" size="md" fullWidth onClick={onStopAtLimit}>
            <PauseCircle className="h-4 w-4" aria-hidden="true" />
            <span>עצירה והעברה הלאה</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
