import { AlertCircle, Play, X } from 'lucide-react';
import { Button } from '../ui/Button';

export interface DistractionReturnBannerProps {
  breaksCount: number;
  onResume: () => void;
  onDismiss: () => void;
}

export function DistractionReturnBanner({
  breaksCount,
  onResume,
  onDismiss,
}: DistractionReturnBannerProps) {
  return (
    <div
      role="status"
      className="rounded-2xl border border-[#E4BE94] bg-[#FDF6EC] px-4 py-3 text-start shadow-xs"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <AlertCircle className="h-4 w-4 shrink-0 text-[#A65E3E] mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1 break-words">
            <p className="text-sm font-bold text-[#2E241C]">
              חזרת למסך הפוקוס — הטיימר הושהה אוטומטית
            </p>
            <p className="mt-0.5 text-xs text-[#5E5045] leading-relaxed">
              זיהינו יציאה מהטאב ועצרנו את השעון כדי לשמור על דיוק הזמן (יציאות שנרשמו בסשן:{' '}
              <span dir="ltr" className="tabular-nums font-bold">
                {breaksCount}
              </span>
              ).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="סגור התראה"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-[#F4E1D5] hover:text-[#2E241C] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2.5 flex justify-end">
        <Button variant="primary" size="sm" onClick={onResume}>
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          <span>המשך פוקוס</span>
        </Button>
      </div>
    </div>
  );
}
