import { CalendarCheck2, Clock, GraduationCap } from 'lucide-react';
import type { SchoolTaskBlock, Task } from '../../types';
import { SCHOOL_TASK_BLOCK_STYLE } from '../../lib/constants';
import { formatMinutesAsHoursHebrew } from '../../lib/dateUtils';
import { getSchoolPlanKey } from '../../lib/schoolTimeEngine';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export interface TodaySchoolTimeCardProps {
  blocks: readonly SchoolTaskBlock[];
  schoolPlans: Record<string, string[]>;
  tasks: readonly Task[];
  onOpenPlanner: (block: SchoolTaskBlock) => void;
}

export function TodaySchoolTimeCard({
  blocks,
  schoolPlans,
  tasks,
  onOpenPlanner,
}: TodaySchoolTimeCardProps) {
  if (blocks.length === 0) {
    return null;
  }

  const taskById = new Map<string, Task>();
  for (const t of tasks) {
    taskById.set(t.id, t);
  }

  const totalMinutes = blocks.reduce((sum, b) => sum + b.minutes, 0);

  return (
    <section aria-label="שהייה היום" className="text-start">
      <Card
        variant="default"
        padding="md"
        className={`space-y-3 border ${SCHOOL_TASK_BLOCK_STYLE.borderClass} bg-[#F5FAFA]`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
            >
              <GraduationCap className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#2E241C] break-words">
                שהייה היום
              </h2>
              <p className={`text-xs font-medium ${SCHOOL_TASK_BLOCK_STYLE.mutedTextClass}`}>
                זמן משימות בבית הספר • {formatMinutesAsHoursHebrew(totalMinutes)}
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
          >
            <span dir="ltr" className="tabular-nums">
              {blocks.length}
            </span>{' '}
            {blocks.length === 1 ? 'בלוק' : 'בלוקים'}
          </span>
        </div>

        <div className="space-y-2">
          {blocks.map((block) => {
            const planKey = getSchoolPlanKey(block.date_iso, block.id);
            const plannedIds = schoolPlans[planKey] ?? [];
            const plannedTasks = plannedIds
              .map((id) => taskById.get(id))
              .filter((t): t is Task => Boolean(t));
            const plannedMinutes = plannedTasks.reduce(
              (sum, t) => sum + Math.max(0, Math.round(t.estimated_minutes)),
              0,
            );
            const completedCount = plannedTasks.filter(
              (t) => t.status === 'done',
            ).length;

            return (
              <div
                key={block.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-[#C6DFDF] bg-white px-3 py-2.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-bold text-[#2E241C] break-words">
                      {block.title}
                    </p>
                    <span
                      dir="ltr"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#5E5045] tabular-nums whitespace-nowrap"
                    >
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {block.start_time}–{block.end_time}
                    </span>
                  </div>

                  <p className="text-xs text-[#5E5045]">
                    משך:{' '}
                    <span dir="ltr" className="tabular-nums font-semibold">
                      {block.minutes}
                    </span>{' '}
                    דק&apos; •{' '}
                    {plannedTasks.length > 0 ? (
                      <span className={`font-semibold ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}>
                        תוכננו{' '}
                        <span dir="ltr" className="tabular-nums">
                          {plannedMinutes}
                        </span>{' '}
                        מתוך{' '}
                        <span dir="ltr" className="tabular-nums">
                          {block.minutes}
                        </span>{' '}
                        דק&apos;
                        {completedCount > 0 && (
                          <>
                            {' '}
                            (הושלמו{' '}
                            <span dir="ltr" className="tabular-nums">
                              {completedCount}/{plannedTasks.length}
                            </span>
                            )
                          </>
                        )}
                      </span>
                    ) : (
                      <span className="text-[#8C7D70]">טרם תוכננו משימות</span>
                    )}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenPlanner(block)}
                  className="w-full sm:w-auto shrink-0 border-[#7FB2B3] text-[#1F5658] hover:bg-[#E1F0F0]"
                >
                  <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>תכנן</span>
                </Button>
              </div>
            );
          })}
        </div>
      </Card>
    </section>
  );
}
