import type { SprintProgress } from '../../types';
import { Card } from '../ui/Card';
import { ProgressRing } from '../ui/ProgressRing';

export interface SprintProgressPairProps {
  progress: SprintProgress;
}

export function SprintProgressPair({ progress }: SprintProgressPairProps) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Card
        variant="default"
        padding="sm"
        className="flex flex-col justify-between text-start border-t-2 border-t-[#7C502B]/70 transition-shadow hover:shadow-[0_6px_16px_rgba(74,45,20,0.09)]"
      >
        <p className="text-xs sm:text-sm font-bold text-[#2E241C] leading-snug">
          חובות השבוע (שלישי–שישי)
        </p>
        <div className="mt-2.5 flex items-center gap-2 sm:gap-2.5">
          <ProgressRing
            percent={progress.must_percent}
            size={52}
            strokeWidth={5}
            progressColor="#6B4423"
            trackColor="#EFE6D5"
          />
          <div className="min-w-0">
            <p className="text-lg sm:text-xl font-bold text-[#2E241C] leading-tight text-start">
              <span dir="ltr" className="tabular-nums">
                {progress.must_percent}%
              </span>
            </p>
            <p className="text-[11px] sm:text-xs text-[#8C7D70] leading-tight mt-0.5">
              (<span dir="ltr" className="tabular-nums">{progress.must_done}/{progress.must_total}</span> משימות)
            </p>
          </div>
        </div>
      </Card>

      <Card
        variant="default"
        padding="sm"
        className="flex flex-col justify-between text-start border-t-2 border-t-[#C49A6C]/80 transition-shadow hover:shadow-[0_6px_16px_rgba(74,45,20,0.09)]"
      >
        <p className="text-xs sm:text-sm font-bold text-[#2E241C] leading-snug">
          מקדמה לשבוע הבא (בופר)
        </p>
        <div className="mt-2.5 flex items-center gap-2 sm:gap-2.5">
          <ProgressRing
            percent={progress.buffer_percent}
            size={52}
            strokeWidth={5}
            progressColor="#C49A6C"
            trackColor="#F5E8C7"
          />
          <div className="min-w-0">
            <p className="text-lg sm:text-xl font-bold text-[#2E241C] leading-tight text-start">
              <span dir="ltr" className="tabular-nums">
                {progress.buffer_percent}%
              </span>
            </p>
            <p className="text-[11px] sm:text-xs text-[#8C7D70] leading-tight mt-0.5">
              (<span dir="ltr" className="tabular-nums">{progress.buffer_done}/{progress.buffer_total}</span> משימות)
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
