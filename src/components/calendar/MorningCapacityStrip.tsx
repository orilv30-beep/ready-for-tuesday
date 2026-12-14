import { GraduationCap } from 'lucide-react';
import { SCHOOL_TASK_BLOCK_STYLE } from '../../lib/constants';
import { formatMinutesAsHoursHebrew } from '../../lib/dateUtils';
import { Card } from '../ui/Card';

interface MorningCapacityStripProps {
  availableMinutes: number;
  plannedMinutes: number;
  remainingMinutes: number;
  schoolTaskMinutes?: number;
}

function formatAbsHours(minutes: number): string {
  return String(Math.round((Math.abs(minutes) / 60) * 10) / 10);
}

export function MorningCapacityStrip({
  availableMinutes,
  plannedMinutes,
  remainingMinutes,
  schoolTaskMinutes = 0,
}: MorningCapacityStripProps) {
  const isOver = remainingMinutes < 0;

  return (
    <Card variant="default" padding="sm">
      <div className="grid grid-cols-3 text-center">
        <div className="flex flex-col justify-between min-w-0 px-2 py-1 border-e border-[#E2D6C5]">
          <p className="text-xs font-medium text-[#8C7D70] leading-tight">
            קיבולת בוקר (שיא הריכוז)
          </p>
          <p className="mt-1 text-sm sm:text-base font-bold text-[#2E241C]">
            <span dir="ltr" className="tabular-nums">
              {formatAbsHours(availableMinutes)}
            </span>{' '}
            שעות פנויות
          </p>
        </div>

        <div className="flex flex-col justify-between min-w-0 px-2 py-1 border-e border-[#E2D6C5]">
          <p className="text-xs font-medium text-[#8C7D70] leading-tight">
            מתוכנן בספרינט
          </p>
          <p className="mt-1 text-sm sm:text-base font-bold text-[#6B4423]">
            <span dir="ltr" className="tabular-nums">
              {formatAbsHours(plannedMinutes)}
            </span>{' '}
            שעות
          </p>
        </div>

        <div className="flex flex-col justify-between min-w-0 px-2 py-1">
          <p className="text-xs font-medium text-[#8C7D70] leading-tight">
            {isOver ? 'חריגת עומס בבוקר' : 'זמן פנוי שנותר'}
          </p>
          <p
            className={[
              'mt-1 text-sm sm:text-base font-bold',
              isOver ? 'text-[#B44332]' : 'text-[#4A6B42]',
            ].join(' ')}
          >
            {isOver ? (
              <>
                חריגה של{' '}
                <span dir="ltr" className="tabular-nums">
                  {formatAbsHours(remainingMinutes)}
                </span>{' '}
                שעות
              </>
            ) : (
              <>
                <span dir="ltr" className="tabular-nums">
                  {formatAbsHours(remainingMinutes)}
                </span>{' '}
                שעות
              </>
            )}
          </p>
        </div>
      </div>

      {schoolTaskMinutes > 0 && (
        <div
          className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>שהייה (משימות בית ספר — נספר בנפרד משעות פנויות)</span>
          </span>
          <span className="font-bold">
            {formatMinutesAsHoursHebrew(schoolTaskMinutes)}
          </span>
        </div>
      )}
    </Card>
  );
}
