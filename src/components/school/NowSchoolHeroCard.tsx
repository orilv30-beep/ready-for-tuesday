import { useState } from 'react';
import {
  BookMarked,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  GraduationCap,
  Play,
} from 'lucide-react';
import type { SchoolTaskBlock } from '../../types';
import { SCHOOL_TASK_BLOCK_STYLE } from '../../lib/constants';
import type { NowSchoolSuggestion } from '../../lib/schoolTimeEngine';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export interface NowSchoolHeroCardProps {
  nowSuggestion: NowSchoolSuggestion;
  onStartTask: (taskId: string) => void;
  onAcceptAndStart: (nowSuggestion: NowSchoolSuggestion) => Promise<void>;
  onOpenPlanner: (block: SchoolTaskBlock) => void;
}

export function NowSchoolHeroCard({
  nowSuggestion,
  onStartTask,
  onAcceptAndStart,
  onOpenPlanner,
}: NowSchoolHeroCardProps) {
  const [starting, setStarting] = useState(false);
  const { block, hasPlan, suggestion, plannedTaskCount, completedTaskCount } =
    nowSuggestion;

  const handlePrimaryStart = async () => {
    if (!suggestion) {
      onOpenPlanner(block);
      return;
    }
    if (hasPlan && suggestion.kind === 'task') {
      onStartTask(suggestion.id);
      return;
    }
    setStarting(true);
    try {
      await onAcceptAndStart(nowSuggestion);
    } finally {
      setStarting(false);
    }
  };

  return (
    <section aria-label="מה עושים עכשיו" className="text-start">
      <Card
        variant="default"
        padding="md"
        className={`space-y-3.5 border-2 ${SCHOOL_TASK_BLOCK_STYLE.borderClass} bg-[#ECF6F6] shadow-xs`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-2xl border bg-white ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
          >
            <GraduationCap className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <p className={`text-xs font-bold ${SCHOOL_TASK_BLOCK_STYLE.mutedTextClass} min-w-0 break-words`}>
                מה עושים עכשיו? • {block.title}
              </p>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border bg-white px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  עד{' '}
                  <bdi dir="ltr" className="tabular-nums font-bold">
                    {block.end_time}
                  </bdi>
                </span>
              </span>
            </div>
            <h2 className="mt-1 text-base sm:text-lg font-bold text-[#2E241C] leading-snug break-words">
              שהייה: משימת בית ספר
            </h2>
          </div>
        </div>

        {suggestion ? (
          <div className="rounded-xl border border-[#C6DFDF] bg-white p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  suggestion.fits
                    ? `${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`
                    : 'bg-[#FDF2F0] text-[#B44332]'
                }`}
              >
                {suggestion.reason}
              </span>
              {suggestion.kind === 'bank' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E2D6C5] bg-[#FAF6F0] px-2 py-0.5 text-xs text-[#6B4423]">
                  <BookMarked className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>מבנק המשימות</span>
                </span>
              )}
              {suggestion.class_tag && (
                <span className="rounded-full bg-[#E6ECE1] px-2 py-0.5 text-xs font-medium text-[#5A6E4D]">
                  {suggestion.class_tag}
                </span>
              )}
            </div>

            <h3 className="text-base font-bold text-[#2E241C] leading-snug break-words">
              {suggestion.title}
            </h3>

            <p className="text-xs text-[#5E5045]">
              משך משוער:{' '}
              <span dir="ltr" className="tabular-nums font-semibold">
                {suggestion.minutes}
              </span>{' '}
              דק&apos; • סיום השהייה ב-
              <span dir="ltr" className="tabular-nums font-semibold">
                {block.end_time}
              </span>
              {hasPlan && plannedTaskCount > 0 && (
                <>
                  {' '}
                  • תוכנית:{' '}
                  <span dir="ltr" className="tabular-nums font-semibold">
                    {completedTaskCount}/{plannedTaskCount}
                  </span>{' '}
                  הושלמו
                </>
              )}
            </p>
          </div>
        ) : hasPlan ? (
          <div className="flex items-start gap-2 rounded-xl border border-[#C5D4BC] bg-[#F2F6EE] p-3 text-xs sm:text-sm text-[#3E5C37]">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">
              כל המשימות שתוכננו לבלוק השהייה הזה הושלמו! אפשר להוסיף משימה נוספת עד{' '}
              <span dir="ltr" className="tabular-nums font-bold">
                {block.end_time}
              </span>
              .
            </span>
          </div>
        ) : (
          <div className="rounded-xl border border-[#C6DFDF] bg-white p-3 text-xs sm:text-sm text-[#5E5045]">
            אין כרגע משימות בית ספר מוצעות לבלוק זה. אפשר לפתוח את מתכנן השהייה ולבחור משימה.
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {suggestion && (
            <Button
              type="button"
              variant="primary"
              size="lg"
              loading={starting}
              onClick={() => void handlePrimaryStart()}
              className="w-full sm:w-auto sm:flex-1"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>
                {hasPlan ? 'התחל' : 'קבל והתחל'} (
                <span dir="ltr" className="tabular-nums">
                  {suggestion.minutes}
                </span>{' '}
                דק&apos;)
              </span>
            </Button>
          )}

          <button
            type="button"
            onClick={() => onOpenPlanner(block)}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border bg-white px-4 py-2 text-xs sm:text-sm font-semibold transition-colors hover:bg-[#E1F0F0] cursor-pointer ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
          >
            <CalendarCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>תכנן את השהייה</span>
          </button>
        </div>
      </Card>
    </section>
  );
}
