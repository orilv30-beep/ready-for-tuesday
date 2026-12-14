import { useState } from 'react';
import { CalendarClock, GraduationCap, Plus, Trash2 } from 'lucide-react';
import type {
  DaySchedule,
  FixedRecurringEvent,
  WeekdayKey,
  WeeklySchedule,
} from '../../types';
import {
  PICKUP_BLOCK_DURATION_MINUTES,
  SCHOOL_TASK_BLOCK_STYLE,
  WEEKDAY_FULL_LABELS,
  WORK_WEEKDAY_ORDER,
} from '../../lib/constants';
import { parseTimeToMinutes } from '../../lib/dateUtils';
import { Button } from '../ui/Button';

export interface WeeklyScheduleEditorProps {
  schedule: WeeklySchedule;
  onChange: (next: WeeklySchedule) => void;
  minPocketMinutes?: number;
  onMinPocketMinutesChange?: (minutes: number) => void;
}

interface DraftFixedEvent {
  title: string;
  start: string;
  end: string;
  is_school_task_time: boolean;
}

function createFixedEventId(dayKey: WeekdayKey): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `fixed-${dayKey}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `fixed-${dayKey}-${Date.now()}`;
}

export function WeeklyScheduleEditor({
  schedule,
  onChange,
  minPocketMinutes,
  onMinPocketMinutesChange,
}: WeeklyScheduleEditorProps) {
  const [addingForDay, setAddingForDay] = useState<WeekdayKey | null>(null);
  const [draftEvent, setDraftEvent] = useState<DraftFixedEvent>({
    title: '',
    start: '16:30',
    end: '18:00',
    is_school_task_time: false,
  });
  const [eventError, setEventError] = useState<string | null>(null);

  const updateDay = (
    dayKey: WeekdayKey,
    updater: (prev: DaySchedule) => DaySchedule,
  ) => {
    onChange({
      ...schedule,
      [dayKey]: updater(schedule[dayKey]),
    });
  };

  const handleOpenAddEvent = (dayKey: WeekdayKey) => {
    if (addingForDay === dayKey) {
      setAddingForDay(null);
      setEventError(null);
      return;
    }
    setAddingForDay(dayKey);
    setDraftEvent({
      title: '',
      start: '16:30',
      end: '18:00',
      is_school_task_time: false,
    });
    setEventError(null);
  };

  const handleConfirmAddEvent = (dayKey: WeekdayKey) => {
    const title = draftEvent.title.trim();
    if (!title) {
      setEventError('יש להזין שם לאירוע הקבוע.');
      return;
    }
    if (parseTimeToMinutes(draftEvent.end) <= parseTimeToMinutes(draftEvent.start)) {
      setEventError('שעת הסיום חייבת להיות מאוחרת משעת ההתחלה.');
      return;
    }

    const newEvent: FixedRecurringEvent = {
      id: createFixedEventId(dayKey),
      title,
      start: draftEvent.start,
      end: draftEvent.end,
      ...(draftEvent.is_school_task_time ? { is_school_task_time: true } : {}),
    };

    updateDay(dayKey, (prev) => ({
      ...prev,
      fixed_events: [...prev.fixed_events, newEvent].sort(
        (a, b) => parseTimeToMinutes(a.start) - parseTimeToMinutes(b.start),
      ),
    }));

    setAddingForDay(null);
    setDraftEvent({
      title: '',
      start: '16:30',
      end: '18:00',
      is_school_task_time: false,
    });
    setEventError(null);
  };

  const handleToggleFixedEventSchoolTime = (
    dayKey: WeekdayKey,
    eventId: string,
    checked: boolean,
  ) => {
    updateDay(dayKey, (prev) => ({
      ...prev,
      fixed_events: prev.fixed_events.map((ev) => {
        if (ev.id !== eventId) return ev;
        if (checked) {
          return { ...ev, is_school_task_time: true };
        }
        const { is_school_task_time: _removed, ...rest } = ev;
        return rest;
      }),
    }));
  };

  const handleRemoveFixedEvent = (dayKey: WeekdayKey, eventId: string) => {
    updateDay(dayKey, (prev) => ({
      ...prev,
      fixed_events: prev.fixed_events.filter((ev) => ev.id !== eventId),
    }));
  };

  return (
    <div className="space-y-3 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#2E241C]">
            <CalendarClock className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
            <span className="min-w-0 break-words">לו&quot;ז שבועי קבוע לפי יום (ראשון–שישי)</span>
          </div>
          <p className="text-xs text-[#78685A] leading-relaxed">
            שעות בית ספר, איסוף מהגן (+
            <span dir="ltr" className="tabular-nums">
              {PICKUP_BLOCK_DURATION_MINUTES}
            </span>{' '}
            דק&apos; חסימה) ואירועים קבועים מופחתים אוטומטית מהזמן הפנוי.
          </p>
        </div>

        {minPocketMinutes !== undefined && onMinPocketMinutesChange && (
          <label className="flex w-full sm:w-auto min-w-0 flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 text-xs text-[#5E5045]">
            <span className="font-medium whitespace-nowrap">חלון מינימלי:</span>
            <select
              value={minPocketMinutes}
              onChange={(e) => onMinPocketMinutesChange(Number(e.target.value))}
              aria-label="אורך חלון מינימלי בדקות"
              className="w-full sm:w-auto min-w-0 max-w-full h-10 rounded-lg border border-[#DECBB4] bg-white ps-2.5 pe-8 text-xs font-semibold text-[#2E241C]"
            >
              <option value={15}>15 דק&apos;</option>
              <option value={20}>20 דק&apos;</option>
              <option value={30}>30 דק&apos;</option>
              <option value={45}>45 דק&apos;</option>
            </select>
          </label>
        )}
      </div>

      <div className="space-y-2.5">
        {WORK_WEEKDAY_ORDER.map((dayKey) => {
          const day = schedule[dayKey];
          const dayLabel = WEEKDAY_FULL_LABELS[dayKey];
          const isAdding = addingForDay === dayKey;

          return (
            <div
              key={dayKey}
              className="min-w-0 rounded-xl border border-[#DFCDBA] bg-white p-2.5 sm:p-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0E6D8] pb-2">
                <span className="text-sm font-bold text-[#2E241C]">
                  {dayLabel}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${
                      day.school.enabled
                        ? 'bg-[#E6ECE1] text-[#4A6B42]'
                        : 'bg-[#F4EFE6] text-[#8C7D70]'
                    }`}
                  >
                    {day.school.enabled ? (
                      <>
                        בית ספר{' '}
                        <span dir="ltr" className="tabular-nums">
                          {day.school.start}–{day.school.end}
                        </span>
                      </>
                    ) : (
                      'יום פנוי מבית ספר'
                    )}
                  </span>
                  {day.pickup.enabled && (
                    <span className="rounded-full bg-[#FAF5EC] border border-[#E2D6C5] px-2 py-0.5 font-medium text-[#6B4423]">
                      איסוף{' '}
                      <span dir="ltr" className="tabular-nums">
                        {day.pickup.time}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* School block toggle + times */}
                <div className="min-w-0 rounded-lg border border-[#EAE0D2] bg-[#FAF6F0]/70 p-2 sm:p-2.5 space-y-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={day.school.enabled}
                    onClick={() =>
                      updateDay(dayKey, (prev) => ({
                        ...prev,
                        school: { ...prev.school, enabled: !prev.school.enabled },
                      }))
                    }
                    className="flex w-full min-h-11 items-center justify-between gap-2 text-start cursor-pointer"
                  >
                    <span className="text-xs font-bold text-[#2E241C]">
                      בית ספר
                    </span>
                    <span
                      className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        day.school.enabled ? 'bg-[#5A6E4D]' : 'bg-[#D6C7B4]'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          day.school.enabled
                            ? 'ltr:translate-x-5 rtl:-translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>

                  {day.school.enabled && (
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2">
                      <label className="block space-y-1 min-w-0">
                        <span className="block text-xs font-medium text-[#5E5045]">
                          התחלה
                        </span>
                        <input
                          type="time"
                          dir="ltr"
                          aria-label={`תחילת בית ספר ב${dayLabel}`}
                          value={day.school.start}
                          onChange={(e) =>
                            updateDay(dayKey, (prev) => ({
                              ...prev,
                              school: { ...prev.school, start: e.target.value },
                            }))
                          }
                          className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-lg border border-[#DECBB4] bg-white px-2.5 text-sm text-[#2E241C] tabular-nums"
                        />
                      </label>
                      <label className="block space-y-1 min-w-0">
                        <span className="block text-xs font-medium text-[#5E5045]">
                          סיום
                        </span>
                        <input
                          type="time"
                          dir="ltr"
                          aria-label={`סיום בית ספר ב${dayLabel}`}
                          value={day.school.end}
                          onChange={(e) =>
                            updateDay(dayKey, (prev) => ({
                              ...prev,
                              school: { ...prev.school, end: e.target.value },
                            }))
                          }
                          className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-lg border border-[#DECBB4] bg-white px-2.5 text-sm text-[#2E241C] tabular-nums"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Pickup block toggle + time */}
                <div className="min-w-0 rounded-lg border border-[#EAE0D2] bg-[#FAF6F0]/70 p-2 sm:p-2.5 space-y-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={day.pickup.enabled}
                    onClick={() =>
                      updateDay(dayKey, (prev) => ({
                        ...prev,
                        pickup: { ...prev.pickup, enabled: !prev.pickup.enabled },
                      }))
                    }
                    className="flex w-full min-h-11 items-center justify-between gap-2 text-start cursor-pointer"
                  >
                    <span className="text-xs font-bold text-[#2E241C]">
                      איסוף מהגן
                    </span>
                    <span
                      className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        day.pickup.enabled ? 'bg-[#6B4423]' : 'bg-[#D6C7B4]'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          day.pickup.enabled
                            ? 'ltr:translate-x-5 rtl:-translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>

                  {day.pickup.enabled && (
                    <label className="block space-y-1 min-w-0">
                      <span className="block text-xs font-medium text-[#5E5045]">
                        שעת איסוף (חוסם {PICKUP_BLOCK_DURATION_MINUTES} דק&apos;)
                      </span>
                      <input
                        type="time"
                        dir="ltr"
                        aria-label={`שעת איסוף ב${dayLabel}`}
                        value={day.pickup.time}
                        onChange={(e) =>
                          updateDay(dayKey, (prev) => ({
                            ...prev,
                            pickup: { ...prev.pickup, time: e.target.value },
                          }))
                        }
                        className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-lg border border-[#DECBB4] bg-white px-2.5 text-sm text-[#2E241C] tabular-nums"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Fixed recurring events */}
              <div className="space-y-2 pt-1">
                {day.fixed_events.length > 0 && (
                  <div className="space-y-1.5">
                    {day.fixed_events.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-3 py-2 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                            <span className="font-semibold text-[#2E241C] min-w-0 break-words">
                              {ev.title}
                            </span>
                            <span
                              dir="ltr"
                              className="tabular-nums text-[#5E5045] whitespace-nowrap"
                            >
                              ({ev.start}–{ev.end})
                            </span>
                            {ev.is_school_task_time && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
                              >
                                <GraduationCap className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>שהייה</span>
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveFixedEvent(dayKey, ev.id)}
                            aria-label={`הסר אירוע קבוע ${ev.title} מ${dayLabel}`}
                            className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-white hover:text-[#B44332] transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <label className="inline-flex min-h-11 items-center gap-2 text-xs text-[#5E5045] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(ev.is_school_task_time)}
                            onChange={(e) =>
                              handleToggleFixedEventSchoolTime(
                                dayKey,
                                ev.id,
                                e.target.checked,
                              )
                            }
                            className="h-4 w-4 rounded accent-[#2B6E70] shrink-0"
                          />
                          <span>שהייה (זמן משימות בבית הספר)</span>
                        </label>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => handleOpenAddEvent(dayKey)}
                    className="inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#6B4423] hover:bg-[#FAF6F0] transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isAdding ? 'סגור טופס אירוע' : 'הוסף אירוע קבוע'}
                    </span>
                  </button>
                </div>

                {isAdding && (
                  <div className="min-w-0 rounded-xl border border-[#DFCDBA] bg-[#FAF6F0] p-2.5 sm:p-3 space-y-2.5">
                    {eventError && (
                      <p
                        role="alert"
                        className="text-xs font-medium text-[#B44332]"
                      >
                        {eventError}
                      </p>
                    )}
                    <input
                      type="text"
                      value={draftEvent.title}
                      onChange={(e) =>
                        setDraftEvent((prev) => ({
                          ...prev,
                          title: e.target.value,
                        }))
                      }
                      placeholder="למשל: לימודים / חוג / פגישה קבועה..."
                      aria-label={`שם אירוע קבוע ב${dayLabel}`}
                      className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-lg border border-[#DECBB4] bg-white px-3 text-sm text-[#2E241C]"
                    />
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2">
                      <label className="block space-y-1 min-w-0">
                        <span className="block text-xs font-medium text-[#5E5045]">
                          משעה
                        </span>
                        <input
                          type="time"
                          dir="ltr"
                          aria-label={`שעת התחלה לאירוע ב${dayLabel}`}
                          value={draftEvent.start}
                          onChange={(e) =>
                            setDraftEvent((prev) => ({
                              ...prev,
                              start: e.target.value,
                            }))
                          }
                          className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-lg border border-[#DECBB4] bg-white px-2.5 text-sm text-[#2E241C] tabular-nums"
                        />
                      </label>
                      <label className="block space-y-1 min-w-0">
                        <span className="block text-xs font-medium text-[#5E5045]">
                          עד שעה
                        </span>
                        <input
                          type="time"
                          dir="ltr"
                          aria-label={`שעת סיום לאירוע ב${dayLabel}`}
                          value={draftEvent.end}
                          onChange={(e) =>
                            setDraftEvent((prev) => ({
                              ...prev,
                              end: e.target.value,
                            }))
                          }
                          className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-lg border border-[#DECBB4] bg-white px-2.5 text-sm text-[#2E241C] tabular-nums"
                        />
                      </label>
                    </div>
                    <label className="flex min-h-11 items-center gap-2 rounded-lg border border-[#EAE0D2] bg-white px-2.5 py-1.5 text-xs font-medium text-[#2E241C] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draftEvent.is_school_task_time}
                        onChange={(e) =>
                          setDraftEvent((prev) => ({
                            ...prev,
                            is_school_task_time: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded accent-[#2B6E70] shrink-0"
                      />
                      <span>שהייה (זמן משימות בבית הספר)</span>
                    </label>
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAddingForDay(null);
                          setEventError(null);
                        }}
                      >
                        ביטול
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleConfirmAddEvent(dayKey)}
                      >
                        הוסף אירוע
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
