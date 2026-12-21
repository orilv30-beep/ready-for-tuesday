import { useState } from 'react';
import { ArrowUpRight, CalendarClock, Check, ChevronDown, ChevronUp, Pencil, Play } from 'lucide-react';
import { WEEKDAY_LABELS } from '../../lib/constants';
import { formatTime24h } from '../../lib/dateUtils';
import { getWeekdayKeyFromDateIso } from '../../lib/scheduleEngine';
import type { Task } from '../../types';
import { CalendarSyncBadge } from '../ui/CalendarSyncBadge';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface UpNextListProps {
  tasks: Task[];
  hasActiveStudioProject: boolean;
  onSetActive: (taskId: string) => void;
  onStartFocus: (taskId: string) => void;
  onToggleDone: (taskId: string) => void;
  onEditTask?: (task: Task) => void;
}

const INITIAL_VISIBLE_COUNT = 4;

export function UpNextList({
  tasks,
  hasActiveStudioProject,
  onSetActive,
  onStartFocus,
  onToggleDone,
  onEditTask,
}: UpNextListProps) {
  const [expanded, setExpanded] = useState(false);

  if (tasks.length === 0) {
    return null;
  }

  const hiddenCount = Math.max(0, tasks.length - INITIAL_VISIBLE_COUNT);
  const visibleTasks =
    expanded || hiddenCount === 0
      ? tasks
      : tasks.slice(0, INITIAL_VISIBLE_COUNT);

  return (
    <section aria-label="הבאים בתור הבוקר" className="space-y-2.5 text-start">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs sm:text-sm font-bold text-[#2E241C]">
          הבאים בתור ({tasks.length}):
        </h2>
      </div>

      <div className="space-y-2">
        {visibleTasks.map((task) => {
          const customLabel =
            task.hat === 'studio' && hasActiveStudioProject
              ? 'אולפן • עדיפות 1'
              : undefined;
          const scheduledBadge =
            task.scheduled_start && task.scheduled_end
              ? {
                  dayLabel: WEEKDAY_LABELS[getWeekdayKeyFromDateIso(task.scheduled_start)],
                  timeRange: `${formatTime24h(task.scheduled_start)}–${formatTime24h(task.scheduled_end)}`,
                }
              : null;

          return (
            <Card
              key={task.id}
              variant="default"
              padding="sm"
              className="transition-all duration-150 hover:border-[#CCA97E] hover:shadow-[0_4px_14px_rgba(74,45,20,0.08)]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleDone(task.id)}
                    aria-label={`סמן את ${task.title} כהושלם`}
                    className="-ms-2 -my-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer group"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-md border border-[#C4B4A2] bg-white text-transparent group-hover:border-[#6B4423] group-hover:text-[#6B4423] transition-colors">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium text-[#2E241C] leading-snug break-words">
                      {task.title}
                      <span className="text-[#8C7D70] font-normal whitespace-nowrap">
                        {' '}
                        •{' '}
                        <span dir="ltr" className="tabular-nums">
                          {task.estimated_minutes}
                        </span>{' '}
                        דק&apos;
                      </span>
                    </p>
                    {scheduledBadge && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#DFCDBA] bg-[#FAF5EC] px-2 py-0.5 text-xs font-medium text-[#6B4423]">
                          <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{scheduledBadge.dayLabel}</span>
                          <span aria-hidden="true">•</span>
                          <span dir="ltr" className="tabular-nums whitespace-nowrap">
                            {scheduledBadge.timeRange}
                          </span>
                        </span>
                        <CalendarSyncBadge
                          scheduledStart={task.scheduled_start}
                          scheduledEnd={task.scheduled_end}
                          googleEventId={task.google_event_id}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 max-w-full sm:shrink-0">
                  {task.is_sample && <SampleBadge />}
                  <HatBadge hat={task.hat} tier={task.tier} label={customLabel} />
                  {onEditTask && (
                    <button
                      type="button"
                      onClick={() => onEditTask(task)}
                      title="ערוך משימה"
                      aria-label="ערוך משימה"
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSetActive(task.id)}
                    title="קבע כמשימה פעילה"
                    aria-label={`קבע את ${task.title} כמשימה פעילה`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#6B4423] transition-colors cursor-pointer"
                  >
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartFocus(task.id)}
                    title="התחל פוקוס"
                    aria-label={`התחל פוקוס על ${task.title}`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F4EFE6] text-[#6B4423] hover:bg-[#E7DAC7] transition-colors cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex w-full min-h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#DFCDBA] bg-[#FFFDF9]/70 px-3 py-2 text-xs font-semibold text-[#6B4423] hover:bg-[#F3EBDC]/60 transition-colors cursor-pointer"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
              <span>הצג פחות</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
              <span>הצג עוד {hiddenCount} משימות</span>
            </>
          )}
        </button>
      )}
    </section>
  );
}
