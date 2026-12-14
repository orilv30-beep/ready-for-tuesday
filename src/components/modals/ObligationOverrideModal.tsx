import { ShieldAlert, Unlock } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface ObligationOverrideModalProps {
  isOpen: boolean;
  remainingMustCount: number;
  onConfirmOverride: () => void;
  onClose: () => void;
}

export function ObligationOverrideModal({
  isOpen,
  remainingMustCount,
  onConfirmOverride,
  onClose,
}: ObligationOverrideModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="פתיחת שער החובה במעקף מודע"
      subtitle="שמירה על סגירת החובות לפני משימות בונוס"
      size="sm"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button variant="primary" size="md" onClick={onClose}>
            חזור לחובות השבוע
          </Button>
          <Button variant="outline" size="md" onClick={onConfirmOverride}>
            <Unlock className="h-4 w-4" aria-hidden="true" />
            <span>פתח במעקף מודע</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-start">
        <div className="flex items-start gap-2.5 rounded-xl border border-[#E7C6B3] bg-[#FDF6EC] p-3.5 text-sm text-[#5E5045]">
          <ShieldAlert className="h-5 w-5 shrink-0 text-[#A65E3E] mt-0.5" aria-hidden="true" />
          <p className="min-w-0 flex-1 leading-relaxed break-words">
            {remainingMustCount === 1 ? (
              <>
                נותרה עדיין משימת חובה{' '}
                <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
                  1
                </span>{' '}
                לשבוע הקרוב. שער החובה מונע בריחה מוקדמת לפרויקטים אישיים עד שהבסיס סגור.
              </>
            ) : (
              <>
                נותרו עדיין{' '}
                <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
                  {remainingMustCount}
                </span>{' '}
                משימות חובה לשבוע הקרוב. שער החובה מונע בריחה מוקדמת לפרויקטים אישיים עד שהבסיס סגור.
              </>
            )}
          </p>
        </div>

        <p className="text-xs sm:text-sm text-[#5E5045] leading-relaxed">
          אם יש סיבה מכוונת לעבוד כעת על פרויקט אישי, תוכל לפתוח את האזור זמנית ולנעול אותו מחדש בכל רגע.
        </p>
      </div>
    </Modal>
  );
}
