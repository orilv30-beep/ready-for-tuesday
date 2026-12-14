import { CalendarPlus } from 'lucide-react';
import type { CalendarEvent } from '../../types';
import { parseTimeToMinutes } from '../../lib/dateUtils';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/AsyncStateView';
import { TimelineBlockCard } from './TimelineBlockCard';

interface DayTimelineProps {
  events: CalendarEvent[];
  morningPeakStart: string;
  morningPeakEnd: string;
  afternoonEnd: string;
  onAddBlock: () => void;
  onStartFocus?: (taskId: string) => void;
  onUnscheduleTask?: (taskId: string) => void;
  onDeleteManualEvent?: (eventId: string) => void;
}

function getHourFromIso(iso: string): number {
  const date = new Date(iso);
  return date.getHours();
}

export function DayTimeline({
  events,
  morningPeakStart,
  morningPeakEnd,
  afternoonEnd,
  onAddBlock,
  onStartFocus,
  onUnscheduleTask,
  onDeleteManualEvent,
}: DayTimelineProps) {
  if (events.length === 0) {
    return (
      <EmptyState
        icon={<CalendarPlus className="h-6 w-6" aria-hidden="true" />}
        title="היום הזה פנוי לחלוטין"
        description="אפשר לשבץ את בלוק הבוקר הראשון או לסנכרן אירועים מ-Google Calendar."
        primaryAction={{
          label: '+ הוסף בלוק ליומן',
          onClick: onAddBlock,
        }}
      />
    );
  }

  const sortedEvents = [...events].sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime(),
  );
  const endMinute = Math.max(17 * 60, parseTimeToMinutes(afternoonEnd));
  const eventHours = sortedEvents.map((ev) => getHourFromIso(ev.start));
  const firstHour = Math.max(0, Math.min(8, ...eventHours));
  const lastHour = Math.min(
    23,
    Math.max(Math.min(22, Math.ceil(endMinute / 60)), ...eventHours),
  );
  const peakStartHour = Math.floor(parseTimeToMinutes(morningPeakStart) / 60);
  const peakEndHour = Math.ceil(parseTimeToMinutes(morningPeakEnd) / 60);

  const hours: number[] = [];
  for (let h = firstHour; h <= lastHour; h += 1) {
    hours.push(h);
  }

  return (
    <Card variant="default" padding="sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#8C7D70]">
        <span>ציר זמן יומי</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF6F0] border border-[#E2D6C5] px-2.5 py-0.5 text-[11px] font-medium text-[#6B4423]">
          שיא הריכוז:{' '}
          <span dir="ltr" className="tabular-nums font-bold">
            {morningPeakStart}–{morningPeakEnd}
          </span>
        </span>
      </div>

      <div className="divide-y divide-[#F4EFE6]">
        {hours.map((hour) => {
          const hourLabel = `${String(hour).padStart(2, '0')}:00`;
          const hourEvents = sortedEvents.filter((ev) => getHourFromIso(ev.start) === hour);
          const isMorningPeak = hour >= peakStartHour && hour < peakEndHour;

          return (
            <div
              key={hour}
              className={[
                'flex items-stretch gap-3 py-2 ps-2',
                isMorningPeak ? 'border-s-2 border-[#C49A6C] bg-[#FAF6F0]/45' : '',
              ].join(' ')}
            >
              <div className="w-12 shrink-0 pt-1 text-end">
                <span dir="ltr" className="text-xs font-medium text-[#8C7D70] tabular-nums">
                  {hourLabel}
                </span>
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                {hourEvents.length > 0 ? (
                  hourEvents.map((ev) => (
                    <TimelineBlockCard
                      key={ev.id}
                      event={ev}
                      onStartFocus={onStartFocus}
                      onUnschedule={onUnscheduleTask}
                      onDeleteManualEvent={onDeleteManualEvent}
                    />
                  ))
                ) : (
                  <div className="h-5 flex items-center">
                    <div className="w-full border-b border-dashed border-[#E2D6C5]/75" />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
