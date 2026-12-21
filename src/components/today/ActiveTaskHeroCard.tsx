import { CalendarClock, Check, Pencil, Play } from 'lucide-react';
import { WEEKDAY_LABELS } from '../../lib/constants';
import { formatTime24h } from '../../lib/dateUtils';
import { getWeekdayKeyFromDateIso } from '../../lib/scheduleEngine';
import type { Task } from '../../types';
import { Button } from '../ui/Button';
import { CalendarSyncBadge } from '../ui/CalendarSyncBadge';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface ActiveTaskHeroCardProps {
  task: Task;
  morningPeakStart: string;
  onStartFocus: (taskId: string) => void;
  onToggleDone: (taskId: string) => void;
  onEditTask?: (task: Task) => void;
}

export function ActiveTaskHeroCard({
  task,
  morningPeakStart,
  onStartFocus,
  onToggleDone,
  onEditTask,
}: ActiveTaskHeroCardProps) {
  const scheduledBadge =
    task.scheduled_start && task.scheduled_end
      ? {
          dayLabel: WEEKDAY_LABELS[getWeekdayKeyFromDateIso(task.scheduled_start)],
          timeRange: `${formatTime24h(task.scheduled_start)}–${formatTime24h(task.scheduled_end)}`,
        }
      : null;

  return (
    <section aria-label="המשימה הפעילה כעת" className="space-y-2 text-start">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs sm:text-sm font-bold text-[#2E241C]">
          המשימה הפעילה כעת • שיא הריכוז (
          <span dir="ltr" className="tabular-nums">
            {morningPeakStart}
          </span>
          )
        </h2>
      </div>

      <Card variant="wood" padding="md" className="space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <HatBadge hat={task.hat} tier={task.tier} size="md" />
            {scheduledBadge && (
              <>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#CEB08A] bg-[#FFFDF9]/90 px-2.5 py-0.5 text-xs font-semibold text-[#523319]">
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
              </>
            )}
            {task.is_sample && <SampleBadge />}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onEditTask && (
              <button
                type="button"
                onClick={() => onEditTask(task)}
                title="ערוך משימה"
                aria-label="ערוך משימה"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#C4A886] bg-[#FFFDF9]/85 text-[#523319] shadow-2xs hover:bg-white transition-colors cursor-pointer"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleDone(task.id)}
              title="סמן משימה כהושלמה"
              aria-label="סמן משימה כהושלמה"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#C4A886] bg-[#FFFDF9]/85 px-3 py-2 text-xs font-medium text-[#523319] shadow-2xs hover:bg-white transition-colors cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>סמן כהושלם</span>
            </button>
          </div>
        </div>

        <h3 className="text-base sm:text-lg font-bold text-[#2E241C] leading-snug break-words">
          {task.title}
        </h3>

        <div className="space-y-1.5 rounded-xl bg-[#FFFDF9]/85 backdrop-blur-[2px] border border-[#CEB08A] px-3 py-2.5 text-xs sm:text-sm text-[#2E241C] shadow-2xs">
          <p className="leading-relaxed break-words">
            <span className="font-bold text-[#523319]">צעד ראשון | 2 דק&apos;: </span>
            <span className="text-[#5E5045]">
              {task.first_micro_step || 'פתח את סביבת העבודה והתחל בצעד הראשון הקטן'}
            </span>
          </p>
          <p className="leading-relaxed break-words">
            <span className="font-bold text-[#523319]">מספיק טוב (80%): </span>
            <span className="text-[#5E5045]">
              {task.done_definition || 'תוצר עובד וברור שעונה על מטרת הספרינט'}
            </span>
          </p>
        </div>

        <Button
          variant="primary"
          size="lg"
          fullWidth
          onClick={() => onStartFocus(task.id)}
        >
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          <span>
            התחל פוקוס (
            <span dir="ltr" className="tabular-nums">
              {task.estimated_minutes}
            </span>{' '}
            דק&apos;)
          </span>
        </Button>
      </Card>
    </section>
  );
}
