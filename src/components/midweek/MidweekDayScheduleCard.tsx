import { useState, type FormEvent } from 'react';
import {
  Check,
  Lock,
  Moon,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { MidweekDayPlan } from '../../types';
import {
  combineDateAndTimeIso,
  formatHebrewFullDate,
  formatTime24h,
  parseTimeToMinutes,
} from '../../lib/dateUtils';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface MidweekDayScheduleCardProps {
  dayPlan: MidweekDayPlan;
  onStartFocus: (taskId: string, plannedMinutes?: number) => void;
  onToggleDone: (taskId: string) => void;
  onUnscheduleTask: (taskId: string) => void;
  onAddManualBlock: (input: {
    title: string;
    start: string;
    end: string;
  }) => Promise<void>;
  onDeleteManualBlock: (id: string) => Promise<void>;
}

export function MidweekDayScheduleCard({
  dayPlan,
  onStartFocus,
  onToggleDone,
  onUnscheduleTask,
  onAddManualBlock,
  onDeleteManualBlock,
}: MidweekDayScheduleCardProps) {
  const [showManualForm, setShowManualForm] = useState(false);
  const [blockTitle, setBlockTitle] = useState('');
  const [blockStart, setBlockStart] = useState('11:00');
  const [blockEnd, setBlockEnd] = useState('12:00');
  const [manualError, setManualError] = useState<string | null>(null);

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!blockTitle.trim()) {
      setManualError('יש להזין כותרת לחסימה.');
      return;
    }
    if (parseTimeToMinutes(blockEnd) <= parseTimeToMinutes(blockStart)) {
      setManualError('שעת הסיום חייבת להיות מאוחרת משעת ההתחלה.');
      return;
    }
    setManualError(null);
    await onAddManualBlock({
      title: blockTitle.trim(),
      start: combineDateAndTimeIso(dayPlan.date_iso, blockStart),
      end: combineDateAndTimeIso(dayPlan.date_iso, blockEnd),
    });
    setBlockTitle('');
    setShowManualForm(false);
  };

  return (
    <Card variant="default" padding="md" className="space-y-4 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D6C5] pb-3">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-[#2E241C] break-words">
            {formatHebrewFullDate(dayPlan.date_iso)}
          </h3>
          <p className="text-xs text-[#8C7D70]">
            חלון עבודה יומי:{' '}
            <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
              {dayPlan.window_start}–{dayPlan.window_end}
            </span>
          </p>
        </div>
        <span className="rounded-full bg-[#F3EBDC] px-2.5 py-0.5 text-xs font-medium text-[#5E5045]">
          {dayPlan.day_label}
        </span>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-bold text-[#2E241C]">
          משימות משובצות ליום זה (<span dir="ltr" className="tabular-nums">{dayPlan.scheduled_tasks.length}</span>):
        </p>

        {dayPlan.scheduled_tasks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#DFCDBA] bg-[#FAF6F0]/70 px-3 py-2.5 text-xs text-[#8C7D70]">
            עדיין לא שובצו משימות לחלונות של {dayPlan.day_label}. אפשר לבחור מתוך ההמלצות שמימין.
          </p>
        ) : (
          <div className="space-y-2">
            {dayPlan.scheduled_tasks.map((task) => {
              const startStr = task.scheduled_start
                ? formatTime24h(task.scheduled_start)
                : '';
              const endStr = task.scheduled_end
                ? formatTime24h(task.scheduled_end)
                : '';
              const blockDuration =
                task.scheduled_start && task.scheduled_end
                  ? Math.max(
                      5,
                      Math.round(
                        (new Date(task.scheduled_end).getTime() -
                          new Date(task.scheduled_start).getTime()) /
                          60_000,
                      ),
                    )
                  : task.estimated_minutes;

              return (
                <div
                  key={task.id}
                  className="rounded-xl border border-[#DFCDBA] bg-[#FAF6F0] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <HatBadge hat={task.hat} tier={task.tier} />
                        {task.is_sample && <SampleBadge />}
                      </div>
                      <p className="text-sm font-bold text-[#2E241C] leading-snug break-words">
                        {task.title}
                      </p>
                      <p className="text-xs text-[#5E5045]">
                        <span dir="ltr" className="tabular-nums font-semibold">
                          {startStr}–{endStr}
                        </span>{' '}
                        •{' '}
                        <span dir="ltr" className="tabular-nums">
                          {blockDuration}
                        </span>{' '}
                        דק&apos;
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onUnscheduleTask(task.id)}
                      aria-label={`הסר את ${task.title} מהיום`}
                      title="הסר משיבוץ היום"
                      className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-white hover:text-[#B44332] cursor-pointer shrink-0"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onStartFocus(task.id, blockDuration)}
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>פוקוס</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onToggleDone(task.id)}
                    >
                      <Check className="h-3.5 w-3.5 text-[#4A6B42]" aria-hidden="true" />
                      <span>סמן כהושלם</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-[#E2D6C5]/70 pt-3">
        <p className="text-xs font-bold text-[#5E5045]">
          אילוצים ואירועים ביומן ({dayPlan.busy_events.length}):
        </p>

        {dayPlan.busy_events.length === 0 ? (
          <p className="text-xs text-[#8C7D70]">
            לא מופיעים אירועים חסומים ביום זה — כל חלון היום פנוי.
          </p>
        ) : (
          <div className="space-y-1.5">
            {dayPlan.busy_events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-start justify-between gap-2 rounded-lg bg-[#EAE7E1] px-3 py-2 text-xs text-[#5E5045]"
              >
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1 leading-snug">
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="font-medium text-[#2E241C] min-w-0 break-words">{ev.title}</span>
                  <span
                    dir="ltr"
                    className="tabular-nums text-[#6E6862] whitespace-nowrap"
                  >
                    ({formatTime24h(ev.start)}–{formatTime24h(ev.end)})
                  </span>
                  <span className="rounded-full bg-white/75 px-1.5 py-0.5 text-xs text-[#6E6862]">
                    {ev.source === 'schedule_fixed'
                      ? 'לו"ז קבוע'
                      : ev.calendar_id === 'manual'
                        ? 'ידני'
                        : 'יומן'}
                  </span>
                </div>
                {ev.calendar_id === 'manual' && (
                  <button
                    type="button"
                    onClick={() => void onDeleteManualBlock(ev.id)}
                    aria-label={`מחק חסימה ${ev.title}`}
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-[#6E6862] hover:bg-white/70 hover:text-[#B44332] cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowManualForm((p) => !p)}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>הוסף חסימה ליום זה</span>
          </Button>
          {showManualForm && (
            <form
              onSubmit={handleManualSubmit}
              className="mt-2 space-y-2.5 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-2 sm:p-2.5"
            >
              {manualError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-[#B44332]"
                >
                  {manualError}
                </p>
              )}
              <input
                type="text"
                value={blockTitle}
                onChange={(e) => setBlockTitle(e.target.value)}
                placeholder="למשל: שיעור כיתה י׳ / ישיבה..."
                aria-label="כותרת החסימה"
                className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs"
              />
              <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2 items-end">
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-[#5E5045]">
                    משעה
                  </span>
                  <input
                    type="time"
                    dir="ltr"
                    value={blockStart}
                    onChange={(e) => setBlockStart(e.target.value)}
                    className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs tabular-nums"
                  />
                </label>
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-[#5E5045]">
                    עד שעה
                  </span>
                  <input
                    type="time"
                    dir="ltr"
                    value={blockEnd}
                    onChange={(e) => setBlockEnd(e.target.value)}
                    className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs tabular-nums"
                  />
                </label>
              </div>
              <div className="flex justify-end">
                <Button type="submit" variant="primary" size="sm" className="w-full sm:w-auto">
                  שמור חסימה
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-[#DFCDBA] bg-[#FAF5EC] px-3 py-2.5 text-xs text-[#5E5045]">
        <Moon className="h-4 w-4 text-[#6B4423] shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 break-words">
          החל מ-
          <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
            {dayPlan.window_end}
          </span>{' '}
          — שעות הערב שמורות למשפחה ומנוחה
        </span>
      </div>
    </Card>
  );
}
