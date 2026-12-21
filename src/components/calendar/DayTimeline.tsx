import { useEffect, useRef, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import type { CalendarEvent, SchoolTaskBlock, Task } from '../../types';
import { formatTime24h, parseTimeToMinutes } from '../../lib/dateUtils';
import {
  findSchoolTaskBlockForEvent,
  getSchoolPlanKey,
  isSchoolTaskBlock,
} from '../../lib/schoolTimeEngine';
import {
  computeTimelineHours,
  getMsUntilNextMinute,
  getTimelineNowIndicator,
} from '../../lib/timelineUtils';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/AsyncStateView';
import { TimelineBlockCard } from './TimelineBlockCard';

interface DayTimelineProps {
  events: CalendarEvent[];
  selectedDateIso: string;
  morningPeakStart: string;
  morningPeakEnd: string;
  afternoonEnd: string;
  autoScrollToNow?: boolean;
  schoolTaskKeywords?: readonly string[];
  schoolBlocks?: readonly SchoolTaskBlock[];
  schoolPlans?: Record<string, string[]>;
  tasks?: readonly Task[];
  onAddBlock: () => void;
  onStartFocus?: (taskId: string) => void;
  onUnscheduleTask?: (taskId: string) => void;
  onDeleteManualEvent?: (eventId: string) => void;
  onOpenSchoolPlanner?: (block: SchoolTaskBlock) => void;
}

function getHourFromIso(iso: string): number {
  const date = new Date(iso);
  return date.getHours();
}

export function DayTimeline({
  events,
  selectedDateIso,
  morningPeakStart,
  morningPeakEnd,
  afternoonEnd,
  autoScrollToNow = true,
  schoolTaskKeywords,
  schoolBlocks = [],
  schoolPlans = {},
  tasks = [],
  onAddBlock,
  onStartFocus,
  onUnscheduleTask,
  onDeleteManualEvent,
  onOpenSchoolPlanner,
}: DayTimelineProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const nowLineRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledDateRef = useRef<string | null>(null);

  useEffect(() => {
    let timeoutId: number | undefined;

    const scheduleNextTick = () => {
      const current = new Date();
      setNow(current);
      timeoutId = window.setTimeout(scheduleNextTick, getMsUntilNextMinute(current));
    };

    const initialDelay = getMsUntilNextMinute(new Date());
    timeoutId = window.setTimeout(scheduleNextTick, initialDelay);

    const refreshOnWake = () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      scheduleNextTick();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshOnWake();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('resume', refreshOnWake);
    window.addEventListener('pageshow', refreshOnWake);
    return () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('resume', refreshOnWake);
      window.removeEventListener('pageshow', refreshOnWake);
    };
  }, []);

  const nowIndicator = getTimelineNowIndicator(selectedDateIso, now);
  const hasEvents = events.length > 0;

  useEffect(() => {
    if (!nowIndicator) {
      lastScrolledDateRef.current = null;
      return;
    }
    if (!autoScrollToNow || !hasEvents) {
      return;
    }
    if (lastScrolledDateRef.current === selectedDateIso) {
      return;
    }
    const el = nowLineRef.current;
    if (!el || typeof el.scrollIntoView !== 'function') {
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const frameId = window.requestAnimationFrame(() => {
      el.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
      lastScrolledDateRef.current = selectedDateIso;
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [autoScrollToNow, hasEvents, nowIndicator, selectedDateIso]);

  if (!hasEvents) {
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
  const eventHours = sortedEvents.map((ev) => getHourFromIso(ev.start));
  const hours = computeTimelineHours({
    eventHours,
    afternoonEnd,
    nowHour: nowIndicator?.hour ?? null,
  });
  const peakStartHour = Math.floor(parseTimeToMinutes(morningPeakStart) / 60);
  const peakEndHour = Math.ceil(parseTimeToMinutes(morningPeakEnd) / 60);

  return (
    <Card variant="default" padding="sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#8C7D70]">
        <span>ציר זמן יומי</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF6F0] border border-[#E2D6C5] px-2.5 py-0.5 text-xs font-medium text-[#6B4423]">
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
          const isNowHour = nowIndicator !== null && nowIndicator.hour === hour;

          return (
            <div
              key={hour}
              className={[
                'relative flex items-stretch gap-3 py-2 ps-2',
                isMorningPeak ? 'border-s-2 border-[#C49A6C] bg-[#FAF6F0]/45' : '',
              ].join(' ')}
            >
              {isNowHour && (
                <div
                  ref={nowLineRef}
                  data-testid="timeline-now-indicator"
                  aria-label={`השעה כעת ${nowIndicator.timeLabel}`}
                  style={{ top: `${nowIndicator.minutePercent}%` }}
                  className="pointer-events-none absolute inset-x-0 z-10 flex items-center gap-3 ps-2 -translate-y-1/2"
                >
                  <div className="w-12 shrink-0 flex justify-end">
                    <span
                      dir="ltr"
                      className="inline-flex items-center rounded-full bg-[#B44332] px-1.5 py-0.5 text-xs font-bold leading-none text-white tabular-nums shadow-xs"
                    >
                      {nowIndicator.timeLabel}
                    </span>
                  </div>
                  <div className="flex flex-1 min-w-0 items-center">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#B44332] ring-2 ring-white shadow-xs"
                      aria-hidden="true"
                    />
                    <span
                      className="h-[2px] flex-1 rounded-full bg-[#B44332]/85"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              )}

              <div className="w-12 shrink-0 pt-1 text-end">
                <span dir="ltr" className="text-xs font-medium text-[#8C7D70] tabular-nums">
                  {hourLabel}
                </span>
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                {hourEvents.length > 0 ? (
                  hourEvents.map((ev) => {
                    const isSchool = isSchoolTaskBlock(ev, schoolTaskKeywords);
                    const matchedBlock: SchoolTaskBlock | null = isSchool
                      ? (findSchoolTaskBlockForEvent(ev, schoolBlocks) ?? {
                          id: ev.id,
                          date_iso: selectedDateIso,
                          start: ev.start,
                          end: ev.end,
                          start_time: formatTime24h(ev.start),
                          end_time: formatTime24h(ev.end),
                          title: ev.title,
                          minutes: Math.max(
                            5,
                            Math.round(
                              (new Date(ev.end).getTime() -
                                new Date(ev.start).getTime()) /
                                60_000,
                            ),
                          ),
                          source: ev.source,
                        })
                      : null;

                    let planSummary: string | undefined;
                    if (matchedBlock) {
                      const planKey = getSchoolPlanKey(
                        matchedBlock.date_iso,
                        matchedBlock.id,
                      );
                      const ids = schoolPlans[planKey] ?? [];
                      if (ids.length > 0) {
                        const mins = ids.reduce((sum, id) => {
                          const found = tasks.find((t) => t.id === id);
                          return sum + (found ? found.estimated_minutes : 0);
                        }, 0);
                        planSummary = `תוכננו ${mins}/${matchedBlock.minutes} דק'`;
                      }
                    }

                    return (
                      <TimelineBlockCard
                        key={ev.id}
                        event={ev}
                        isSchoolTask={isSchool}
                        schoolPlanSummary={planSummary}
                        onOpenSchoolPlanner={
                          matchedBlock && onOpenSchoolPlanner
                            ? () => onOpenSchoolPlanner(matchedBlock)
                            : undefined
                        }
                        onStartFocus={onStartFocus}
                        onUnschedule={onUnscheduleTask}
                        onDeleteManualEvent={onDeleteManualEvent}
                      />
                    );
                  })
                ) : (
                  <div className="min-h-6 flex items-center">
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
