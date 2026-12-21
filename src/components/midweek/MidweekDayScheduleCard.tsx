import { useState, type FormEvent } from 'react';
import {
  CalendarCheck2,
  Check,
  GraduationCap,
  Lock,
  Moon,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { MidweekDayPlan, SchoolTaskBlock, Task } from '../../types';
import { SCHOOL_TASK_BLOCK_STYLE } from '../../lib/constants';
import {
  combineDateAndTimeIso,
  formatHebrewFullDate,
  formatMinutesAsHoursHebrew,
  formatTime24h,
  parseTimeToMinutes,
} from '../../lib/dateUtils';
import {
  findSchoolTaskBlockForEvent,
  getSchoolPlanKey,
  isSchoolTaskBlock,
} from '../../lib/schoolTimeEngine';
import { Button } from '../ui/Button';
import { CalendarSyncBadge } from '../ui/CalendarSyncBadge';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface MidweekDayScheduleCardProps {
  dayPlan: MidweekDayPlan;
  schoolBlocks?: readonly SchoolTaskBlock[];
  schoolPlans?: Record<string, string[]>;
  tasks?: readonly Task[];
  schoolTaskKeywords?: readonly string[];
  onOpenSchoolPlanner?: (block: SchoolTaskBlock) => void;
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
  schoolBlocks = [],
  schoolPlans = {},
  tasks = [],
  schoolTaskKeywords,
  onOpenSchoolPlanner,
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

      {/* Separate counts: personal free time vs school task time */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 rounded-full border border-[#DFCDBA] bg-[#FAF6F0] px-2.5 py-1 font-semibold text-[#2E241C]">
          <span>פנוי:</span>
          <span>{formatMinutesAsHoursHebrew(dayPlan.total_free_minutes)}</span>
        </span>
        {dayPlan.school_task_minutes > 0 && (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
          >
            <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              שהייה: {formatMinutesAsHoursHebrew(dayPlan.school_task_minutes)}
            </span>
          </span>
        )}
      </div>

      {schoolBlocks.length > 0 && (
        <div
          className={`space-y-2 rounded-xl border p-3 ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1F5658]">
              <GraduationCap className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>שהייה – משימות בית ספר ({schoolBlocks.length})</span>
            </div>
          </div>

          <div className="space-y-1.5">
            {schoolBlocks.map((block) => {
              const planKey = getSchoolPlanKey(block.date_iso, block.id);
              const plannedIds = schoolPlans[planKey] ?? [];
              const plannedMins = plannedIds.reduce((sum, id) => {
                const found = tasks.find((t) => t.id === id);
                return sum + (found ? found.estimated_minutes : 0);
              }, 0);

              return (
                <div
                  key={block.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-[#A5CCCC] bg-white px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#1A3F41] break-words">
                        {block.title}
                      </span>
                      <span
                        dir="ltr"
                        className="tabular-nums text-[#396B6D] whitespace-nowrap"
                      >
                        ({block.start_time}–{block.end_time})
                      </span>
                    </div>
                    <p className="text-[#5E5045]">
                      <span dir="ltr" className="tabular-nums font-semibold">
                        {block.minutes}
                      </span>{' '}
                      דק&apos; •{' '}
                      {plannedIds.length > 0 ? (
                        <span className="font-semibold text-[#1F5658]">
                          תוכננו{' '}
                          <span dir="ltr" className="tabular-nums">
                            {plannedMins}/{block.minutes}
                          </span>{' '}
                          דק&apos;
                        </span>
                      ) : (
                        <span className="text-[#8C7D70]">טרם תוכנן</span>
                      )}
                    </p>
                  </div>

                  {onOpenSchoolPlanner && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenSchoolPlanner(block)}
                      className="w-full sm:w-auto shrink-0 border-[#7FB2B3] text-[#1F5658] hover:bg-[#E1F0F0]"
                    >
                      <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>תכנן שהייה</span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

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
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5E5045]">
                        <span>
                          <span dir="ltr" className="tabular-nums font-semibold">
                            {startStr}–{endStr}
                          </span>{' '}
                          •{' '}
                          <span dir="ltr" className="tabular-nums">
                            {blockDuration}
                          </span>{' '}
                          דק&apos;
                        </span>
                        <CalendarSyncBadge
                          scheduledStart={task.scheduled_start}
                          scheduledEnd={task.scheduled_end}
                          googleEventId={task.google_event_id}
                        />
                      </div>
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
            {dayPlan.busy_events.map((ev) => {
              const isSchool = isSchoolTaskBlock(ev, schoolTaskKeywords);
              const matchedSchoolBlock = isSchool
                ? findSchoolTaskBlockForEvent(ev, schoolBlocks)
                : null;
              return (
                <div
                  key={ev.id}
                  className={[
                    'flex items-start justify-between gap-2 rounded-lg px-3 py-2 text-xs',
                    isSchool
                      ? `border ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`
                      : 'bg-[#EAE7E1] text-[#5E5045]',
                  ].join(' ')}
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1 leading-snug">
                    {isSchool ? (
                      <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-medium text-[#2E241C] min-w-0 break-words">
                      {ev.title}
                    </span>
                    <span
                      dir="ltr"
                      className="tabular-nums text-[#6E6862] whitespace-nowrap"
                    >
                      ({formatTime24h(ev.start)}–{formatTime24h(ev.end)})
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-xs ${
                        isSchool
                          ? `${SCHOOL_TASK_BLOCK_STYLE.badgeBgClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass} font-semibold`
                          : 'bg-white/75 text-[#6E6862]'
                      }`}
                    >
                      {isSchool
                        ? 'שהייה'
                        : ev.source === 'schedule_fixed'
                          ? 'לו"ז קבוע'
                          : ev.calendar_id === 'manual'
                            ? 'ידני'
                            : 'יומן'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isSchool && matchedSchoolBlock && onOpenSchoolPlanner && (
                      <button
                        type="button"
                        onClick={() => onOpenSchoolPlanner(matchedSchoolBlock)}
                        aria-label={`תכנן שהייה ${ev.title}`}
                        className="inline-flex min-h-11 items-center rounded-lg bg-white/80 px-2.5 text-xs font-semibold text-[#1F5658] hover:bg-white cursor-pointer"
                      >
                        תכנן
                      </button>
                    )}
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
                </div>
              );
            })}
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
