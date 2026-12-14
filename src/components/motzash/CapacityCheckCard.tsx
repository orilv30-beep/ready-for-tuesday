import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { CapacitySummary } from '../../types';
import { Card } from '../ui/Card';

interface CapacityCheckCardProps {
  capacity: CapacitySummary;
  hasActiveStudioProject: boolean;
}

function formatHoursShort(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours}`;
}

export function CapacityCheckCard({
  capacity,
  hasActiveStudioProject,
}: CapacityCheckCardProps) {
  const isOverloaded = capacity.is_morning_overloaded;
  const remainingAbs = Math.abs(capacity.remaining_morning_minutes);

  return (
    <Card
      variant={isOverloaded ? 'default' : 'muted'}
      padding="md"
      className={
        isOverloaded
          ? 'border-[#E5B8B0] bg-[#FDF2F0]'
          : 'border-[#C5D4BC] bg-[#F2F6EE]'
      }
    >
      <div className="space-y-2.5 text-start">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-bold text-[#2E241C]">
            סך הכל שעות מתוכננות:{' '}
            <span dir="ltr" className="tabular-nums">
              {formatHoursShort(capacity.planned_morning_minutes)}
            </span>{' '}
            שעות
          </span>
          <span className="text-xs font-medium text-[#5E5045]">
            קיבולת בוקר פנויה (ראשון–שני):{' '}
            <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
              {formatHoursShort(capacity.morning_peak_available_minutes)}
            </span>{' '}
            שעות
          </span>
        </div>

        {isOverloaded ? (
          <div className="flex items-start gap-2 text-xs sm:text-sm font-medium text-[#B44332]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">
              חריגה של{' '}
              <span dir="ltr" className="tabular-nums font-bold">
                {remainingAbs}
              </span>{' '}
              דק&apos; מקיבולת הבוקר — מומלץ להוריד משימת בופר כדי לשמור על לו&quot;ז ריאלי.
            </span>
          </div>
        ) : (
          <div className="flex items-start gap-2 text-xs sm:text-sm font-medium text-[#4A6B42]">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">
              לו&quot;ז ריאלי ומאוזן!{' '}
              {capacity.remaining_morning_minutes > 0 ? (
                <>
                  נשארו{' '}
                  <span dir="ltr" className="tabular-nums font-bold">
                    {capacity.remaining_morning_minutes}
                  </span>{' '}
                  דק&apos; מרווח בבוקר.
                </>
              ) : (
                'קיבולת הבוקר מנוצלת במלואה.'
              )}
            </span>
          </div>
        )}

        {capacity.is_errands_over_cap && (
          <div className="flex items-start gap-2 rounded-xl border border-[#E5B8B0] bg-white/80 px-3 py-2 text-xs font-medium text-[#B44332]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">
              חריגה בתקרת הסידורים:{' '}
              <span dir="ltr" className="tabular-nums font-bold">
                {capacity.errands_planned_minutes}
              </span>{' '}
              מתוך{' '}
              <span dir="ltr" className="tabular-nums font-bold">
                {capacity.errands_cap_minutes}
              </span>{' '}
              דק&apos; מומלצות.
            </span>
          </div>
        )}

        <p className="text-xs text-[#5E5045]">
          יעד בופר מומלץ לספרינט הנוכחי:{' '}
          <span dir="ltr" className="tabular-nums font-semibold">
            {capacity.recommended_buffer_minutes}
          </span>{' '}
          דק&apos;
          {hasActiveStudioProject ? ' (מעודכן למצב פרויקט אולפן פתוח)' : ''}
        </p>
      </div>
    </Card>
  );
}
