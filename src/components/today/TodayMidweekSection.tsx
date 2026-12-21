import {
  CalendarCheck2,
  CalendarClock,
  Check,
  Clock,
  GraduationCap,
  Pencil,
  Play,
  Sparkles,
} from 'lucide-react';
import { SCHOOL_TASK_BLOCK_STYLE } from '../../lib/constants';
import { formatMinutesAsHoursHebrew } from '../../lib/dateUtils';
import type { TodayMidweekViewModel } from '../../lib/todayMidweekView';
import type { SchoolTaskBlock, Task } from '../../types';
import { Button } from '../ui/Button';
import { CalendarSyncBadge } from '../ui/CalendarSyncBadge';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface TodayMidweekSectionProps {
  viewModel: TodayMidweekViewModel;
  onStartFocus: (taskId: string, plannedMinutes?: number) => void;
  onToggleDone: (taskId: string) => void;
  onEditTask: (task: Task) => void;
  onOpenSchoolPlanner: (block: SchoolTaskBlock) => void;
  onNavigateMidweek: () => void;
  onOpenReplan?: () => void;
  canReplan?: boolean;
}

export function TodayMidweekSection({
  viewModel,
  onStartFocus,
  onToggleDone,
  onEditTask,
  onOpenSchoolPlanner,
  onNavigateMidweek,
  onOpenReplan,
  canReplan = false,
}: TodayMidweekSectionProps) {
  if (!viewModel.isMidweek) {
    return null;
  }

  return (
    <section aria-label="היום בשבוע" className="space-y-3 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#2E241C]">
              היום בשבוע
              {viewModel.dayLabel ? ` • ${viewModel.dayLabel}` : ''}
            </h2>
            {viewModel.openTasksCount > 0 && (
              <span
                dir="ltr"
                className="rounded-full bg-[#EFE6D5] px-2 py-0.5 text-xs font-semibold text-[#6B4423] tabular-nums"
              >
                {viewModel.openTasksCount} משימות
              </span>
            )}
          </div>
          {(viewModel.totalFreeMinutes > 0 || viewModel.totalSchoolMinutes > 0) && (
            <p className="text-xs text-[#5E5045]">
              {viewModel.totalSchoolMinutes > 0 && (
                <>שהייה: {formatMinutesAsHoursHebrew(viewModel.totalSchoolMinutes)}</>
              )}
              {viewModel.totalSchoolMinutes > 0 && viewModel.totalFreeMinutes > 0 && ' • '}
              {viewModel.totalFreeMinutes > 0 && (
                <>חלונות פנויים: {formatMinutesAsHoursHebrew(viewModel.totalFreeMinutes)}</>
              )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onOpenReplan && canReplan && (
            <Button variant="outline" size="sm" onClick={onOpenReplan}>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>סדר מחדש מהשעה הזו</span>
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onNavigateMidweek}>
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>חלונות השבוע</span>
          </Button>
        </div>
      </div>

      {!viewModel.hasAnyContent ? (
        <Card variant="accent" padding="md" className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-bold text-[#2E241C]">
              אין חלונות עבודה או משימות משובצות להיום
            </p>
            <p className="text-xs sm:text-sm text-[#5E5045] leading-relaxed">
              אפשר לבדוק את שאר ימי השבוע, לעדכן שעות עבודה או לשבץ משימות לחלונות שלישי–שישי.
            </p>
          </div>
          <div>
            <Button variant="primary" size="md" onClick={onNavigateMidweek}>
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              <span>עבור לחלונות אמצע שבוע</span>
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {viewModel.timelineItems.map((item) => {
            if (item.kind === 'school') {
              const completedCount = item.tasks.filter(
                (t) => t.status === 'done',
              ).length;

              return (
                <Card
                  key={item.id}
                  variant="default"
                  padding="sm"
                  className={`space-y-2.5 border ${SCHOOL_TASK_BLOCK_STYLE.borderClass} bg-[#F5FAFA]`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
                      >
                        <GraduationCap className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#1A3F41] break-words">
                            {item.block.title}
                          </span>
                          <span
                            dir="ltr"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#396B6D] tabular-nums whitespace-nowrap"
                          >
                            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            {item.startTime}–{item.endTime}
                          </span>
                        </div>
                        <p className="text-xs text-[#5E5045]">
                          שהייה •{' '}
                          <span dir="ltr" className="tabular-nums font-semibold">
                            {item.minutes}
                          </span>{' '}
                          דק&apos;
                          {item.tasks.length > 0 && (
                            <>
                              {' '}
                              •{' '}
                              <span dir="ltr" className="tabular-nums">
                                {completedCount}/{item.tasks.length}
                              </span>{' '}
                              הושלמו
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenSchoolPlanner(item.block)}
                      className="shrink-0 border-[#7FB2B3] text-[#1F5658] hover:bg-[#E1F0F0]"
                    >
                      <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>תכנן</span>
                    </Button>
                  </div>

                  {item.tasks.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#A5CCCC] bg-white/75 px-3 py-2 text-xs text-[#5E5045]">
                      טרם תוכננו משימות לבלוק השהייה הזה. לחץ על &quot;תכנן&quot; לבחירת משימות.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {item.tasks.map((task) => {
                        const isDone = task.status === 'done';
                        return (
                          <li
                            key={task.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[#C6DFDF] bg-white px-2.5 py-2"
                          >
                            <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => onToggleDone(task.id)}
                                aria-label={
                                  isDone
                                    ? `בטל סימון של ${task.title}`
                                    : `סמן את ${task.title} כהושלם`
                                }
                                className="-ms-1.5 -my-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl cursor-pointer group"
                              >
                                <span
                                  className={[
                                    'flex h-5 w-5 items-center justify-center rounded-md border transition-colors',
                                    isDone
                                      ? 'border-[#1F5658] bg-[#1F5658] text-white'
                                      : 'border-[#7FB2B3] bg-white text-transparent group-hover:border-[#1F5658]',
                                  ].join(' ')}
                                >
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                </span>
                              </button>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={[
                                    'text-sm font-medium leading-snug break-words',
                                    isDone
                                      ? 'line-through text-[#8C7D70]'
                                      : 'text-[#2E241C]',
                                  ].join(' ')}
                                >
                                  {task.title}
                                  <span className="text-xs font-normal text-[#8C7D70] whitespace-nowrap">
                                    {' '}
                                    •{' '}
                                    <span dir="ltr" className="tabular-nums">
                                      {task.estimated_minutes}
                                    </span>{' '}
                                    דק&apos;
                                  </span>
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onEditTask(task)}
                                title="ערוך משימה"
                                aria-label="ערוך משימה"
                                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              {!isDone && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() =>
                                    onStartFocus(task.id, task.estimated_minutes)
                                  }
                                >
                                  <Play
                                    className="h-3.5 w-3.5 fill-current"
                                    aria-hidden="true"
                                  />
                                  <span>התחל פוקוס</span>
                                </Button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>
              );
            }

            if (item.kind === 'scheduled_task') {
              const { task } = item;
              return (
                <Card
                  key={item.id}
                  variant="default"
                  padding="sm"
                  className="transition-all duration-150 hover:border-[#CCA97E]"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleDone(task.id)}
                        aria-label={`סמן את ${task.title} כהושלם`}
                        className="-ms-2 -my-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl cursor-pointer group"
                      >
                        <span className="flex h-5 w-5 items-center justify-center rounded-md border border-[#C4B4A2] bg-white text-transparent group-hover:border-[#6B4423] group-hover:text-[#6B4423] transition-colors">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#DFCDBA] bg-[#FAF5EC] px-2 py-0.5 text-xs font-semibold text-[#6B4423]">
                            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span dir="ltr" className="tabular-nums whitespace-nowrap">
                              {item.startTime}–{item.endTime}
                            </span>
                          </span>
                          <HatBadge hat={task.hat} tier={task.tier} size="sm" />
                          <CalendarSyncBadge
                            scheduledStart={task.scheduled_start}
                            scheduledEnd={task.scheduled_end}
                            googleEventId={task.google_event_id}
                          />
                          {task.is_sample && <SampleBadge />}
                        </div>
                        <p className="text-sm font-bold text-[#2E241C] leading-snug break-words">
                          {task.title}
                          <span className="text-xs font-normal text-[#8C7D70] whitespace-nowrap">
                            {' '}
                            •{' '}
                            <span dir="ltr" className="tabular-nums">
                              {item.minutes}
                            </span>{' '}
                            דק&apos;
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        title="ערוך משימה"
                        aria-label="ערוך משימה"
                        className="flex h-11 w-11 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => onStartFocus(task.id, item.minutes)}
                      >
                        <Play
                          className="h-3.5 w-3.5 fill-current"
                          aria-hidden="true"
                        />
                        <span>התחל פוקוס</span>
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            }

            // Free pocket window
            return (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-dashed border-[#CCA97E] bg-[#FAF6F0]/85 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#EEF4E8] px-2 py-0.5 text-xs font-semibold text-[#4A6B42]">
                      חלון פנוי
                    </span>
                    <span className="text-xs font-medium text-[#5E5045]">
                      {item.pocket.period_label}
                    </span>
                    <span
                      dir="ltr"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E241C] tabular-nums whitespace-nowrap"
                    >
                      <Clock className="h-3 w-3 shrink-0 text-[#6B4423]" aria-hidden="true" />
                      {item.startTime}–{item.endTime}
                    </span>
                  </div>
                  <p className="text-xs text-[#8C7D70]">
                    <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
                      {item.minutes}
                    </span>{' '}
                    דק&apos; פנויות לשיבוץ משימה
                  </p>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={onNavigateMidweek}
                  className="w-full sm:w-auto shrink-0"
                >
                  <span>שבץ משימה</span>
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
