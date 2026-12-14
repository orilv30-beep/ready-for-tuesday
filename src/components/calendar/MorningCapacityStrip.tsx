import { Card } from '../ui/Card';

interface MorningCapacityStripProps {
  availableMinutes: number;
  plannedMinutes: number;
  remainingMinutes: number;
}

function formatAbsHours(minutes: number): string {
  return String(Math.round((Math.abs(minutes) / 60) * 10) / 10);
}

export function MorningCapacityStrip({
  availableMinutes,
  plannedMinutes,
  remainingMinutes,
}: MorningCapacityStripProps) {
  const isOver = remainingMinutes < 0;

  return (
    <Card variant="default" padding="sm">
      <div className="grid grid-cols-3 text-center">
        <div className="flex flex-col justify-between min-w-0 px-2 py-1 border-e border-[#E2D6C5]">
          <p className="text-[11px] font-medium text-[#8C7D70] leading-tight">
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
          <p className="text-[11px] font-medium text-[#8C7D70] leading-tight">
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
          <p className="text-[11px] font-medium text-[#8C7D70] leading-tight">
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
    </Card>
  );
}
