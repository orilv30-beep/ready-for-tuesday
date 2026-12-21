import { CalendarClock, CheckCircle2, Pencil, RotateCcw } from 'lucide-react';
import { WEEKDAY_LABELS } from '../../lib/constants';
import { formatTime24h } from '../../lib/dateUtils';
import { getWeekdayKeyFromDateIso } from '../../lib/scheduleEngine';
import type { Task } from '../../types';
import { CollapsibleSection } from '../ui/CollapsibleSection';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface CompletedSprintSectionProps {
  tasks: Task[];
  onUndoComplete: (taskId: string) => void;
  onEditTask: (task: Task) => void;
}

export function CompletedSprintSection({
  tasks,
  onUndoComplete,
  onEditTask,
}: CompletedSprintSectionProps) {
  if (tasks.length === 0) {
    return null;
  }

  return (
    <CollapsibleSection
      title={`הושלמו בספרינט (${tasks.length})`}
      icon={
        <CheckCircle2
          className="h-4 w-4 text-[#4A6B42]"
          aria-hidden="true"
        />
      }
      defaultOpen={false}
    >
      <ul className="space-y-2">
        {tasks.map((task) => {
          const scheduledLabel =
            task.scheduled_start && task.scheduled_end
              ? `${WEEKDAY_LABELS[getWeekdayKeyFromDateIso(task.scheduled_start)]} • ${formatTime24h(task.scheduled_start)}–${formatTime24h(task.scheduled_end)}`
              : task.scheduled_start
                ? `${WEEKDAY_LABELS[getWeekdayKeyFromDateIso(task.scheduled_start)]} • ${formatTime24h(task.scheduled_start)}`
                : null;

          return (
            <li
              key={task.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0]/80 px-3 py-2 text-start"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium text-[#5E5045] line-through leading-snug break-words">
                  {task.title}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <HatBadge hat={task.hat} size="sm" />
                  {scheduledLabel && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#DFCDBA] bg-white px-2 py-0.5 text-xs text-[#6B4423]">
                      <CalendarClock
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span dir="ltr" className="tabular-nums whitespace-nowrap">
                        {scheduledLabel}
                      </span>
                    </span>
                  )}
                  {task.is_sample && <SampleBadge />}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onUndoComplete(task.id)}
                  aria-label={`בטל השלמה של ${task.title}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#DFCDBA] bg-white px-3 text-xs font-semibold text-[#6B4423] hover:bg-[#F3EBDC] transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>בטל השלמה</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEditTask(task)}
                  title="ערוך משימה"
                  aria-label="ערוך משימה"
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-white hover:text-[#2E241C] transition-colors cursor-pointer"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </CollapsibleSection>
  );
}
