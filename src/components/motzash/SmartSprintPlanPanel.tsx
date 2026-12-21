import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  GraduationCap,
  Home,
  RotateCcw,
  Sparkles,
  Star,
} from 'lucide-react';
import { SCHOOL_TASK_BLOCK_STYLE } from '../../lib/constants';
import { formatHebrewFullDate, formatMinutesAsHoursHebrew, getSprintDayDateIso } from '../../lib/dateUtils';
import type {
  SmartSprintPlanResult,
  SprintDayPlacement,
} from '../../lib/sprintAutoPlanner';
import type { SprintDayKey } from '../../types';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface SmartSprintPlanPanelProps {
  plan: SmartSprintPlanResult;
  anchorTaskId: string | null;
  hasOverrides: boolean;
  onSelectAnchor?: (taskId: string) => void;
  onMoveTaskToDay: (taskId: string, dayKey: SprintDayKey) => void;
  onMoveTaskToMidweek: (taskId: string) => void;
  onKeepTaskInSprint: (taskId: string) => void;
  onResetOverrides: () => void;
  compact?: boolean;
}

export function SmartSprintPlanPanel({
  plan,
  anchorTaskId,
  hasOverrides,
  onSelectAnchor,
  onMoveTaskToDay,
  onMoveTaskToMidweek,
  onKeepTaskInSprint,
  onResetOverrides,
  compact = false,
}: SmartSprintPlanPanelProps) {
  const sundayDateIso = getSprintDayDateIso(plan.weekStartDate, 'sunday');
  const mondayDateIso = getSprintDayDateIso(plan.weekStartDate, 'monday');

  const renderSprintDayColumn = (
    dayKey: SprintDayKey,
    dateIso: string,
    title: string,
    placements: SprintDayPlacement[],
    totalMinutes: number,
  ) => {
    const otherDayKey: SprintDayKey = dayKey === 'sunday' ? 'monday' : 'sunday';
    const otherDayLabel = dayKey === 'sunday' ? 'לשני' : 'לראשון';

    return (
      <div className="min-w-0 rounded-2xl border border-[#DFCDBA] bg-[#FFFDF9] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE6D5] pb-2">
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-[#2E241C]">{title}</h4>
            <p className="text-xs text-[#8C7D70]">{formatHebrewFullDate(dateIso)}</p>
          </div>
          <span className="rounded-full bg-[#F3EBDC] px-2.5 py-0.5 text-xs font-semibold text-[#5E5045] whitespace-nowrap">
            {formatMinutesAsHoursHebrew(totalMinutes)}
          </span>
        </div>

        {placements.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#DFCDBA] bg-[#FAF6F0]/70 px-3 py-3 text-xs text-[#8C7D70]">
            אין משימות משובצות ליום זה — אפשר להעביר משימה מהיום השני או מהמשך השבוע.
          </p>
        ) : (
          <div className="space-y-2">
            {placements.map((item) => {
              const isAnchor = anchorTaskId === item.taskId;
              const isHome = item.analysis.inferredLocation === 'home';
              const isAfternoon = item.energySlot === 'afternoon_light';
              return (
                <div
                  key={item.taskId}
                  className={[
                    'rounded-xl border p-2.5 space-y-2 transition-colors',
                    isAnchor
                      ? 'border-[#6B4423] bg-[#FAF5EC] ring-1 ring-[#6B4423]/15'
                      : 'border-[#E2D6C5] bg-white',
                  ].join(' ')}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span
                          dir="ltr"
                          className="rounded-md bg-[#F3EBDC] px-1.5 py-0.5 font-bold text-[#523319] tabular-nums whitespace-nowrap"
                        >
                          {item.startTime}–{item.endTime}
                        </span>
                        <span className="text-[#8C7D70] whitespace-nowrap">
                          (<span dir="ltr" className="tabular-nums">{item.task.estimated_minutes}</span> דק&apos;)
                        </span>
                        {isHome && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#C49A6C]/50 bg-[#FBF4EA] px-2 py-0.5 text-xs font-semibold text-[#6B4423]">
                            <Home className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>בבית</span>
                          </span>
                        )}
                        {isAfternoon && (
                          <span className="rounded-full bg-[#EFE6D5] px-2 py-0.5 text-xs text-[#7D6548]">
                            צהריים
                          </span>
                        )}
                        {item.task.is_sample && <SampleBadge />}
                      </div>

                      <p className="text-xs sm:text-sm font-bold text-[#2E241C] leading-snug break-words">
                        <span className="text-[#8C7D70] font-semibold me-1 tabular-nums">
                          {item.orderIndex}.
                        </span>
                        {item.task.title}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <HatBadge hat={item.task.hat} size="sm" showIcon={false} />
                        <span className="text-xs text-[#5E5045] leading-snug break-words">
                          {item.reason}
                        </span>
                      </div>
                    </div>

                    {onSelectAnchor && (
                      <button
                        type="button"
                        onClick={() => onSelectAnchor(item.taskId)}
                        title={isAnchor ? 'משימת ההזנקה לבוקר' : 'בחר כמשימת הזנקה'}
                        aria-label={
                          isAnchor
                            ? `${item.task.title} נבחרה כמשימת הזנקה`
                            : `בחר את ${item.task.title} כמשימת הזנקה`
                        }
                        className={[
                          'flex h-11 w-11 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer',
                          isAnchor
                            ? 'border-[#6B4423] bg-[#6B4423] text-white'
                            : 'border-[#E2D6C5] bg-[#FAF6F0] text-[#8C7D70] hover:border-[#C49A6C] hover:text-[#6B4423]',
                        ].join(' ')}
                      >
                        <Star
                          className={`h-4 w-4 ${isAnchor ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onMoveTaskToDay(item.taskId, otherDayKey)}
                      className="inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-lg border border-[#DFCDBA] bg-[#FAF6F0] px-2.5 py-1 text-xs font-medium text-[#5E5045] hover:bg-[#EFE6D5] transition-colors cursor-pointer"
                    >
                      <ArrowLeftRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{otherDayLabel}</span>
                    </button>

                    {!isHome && (
                      <button
                        type="button"
                        onClick={() => onMoveTaskToMidweek(item.taskId)}
                        className="inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-lg border border-[#7FB2B3] bg-[#E1F0F0]/60 px-2.5 py-1 text-xs font-medium text-[#1F5658] hover:bg-[#E1F0F0] transition-colors cursor-pointer"
                      >
                        <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>להמשך השבוע</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3.5 text-start">
      <Card variant="accent" padding="sm" className="space-y-2 border-[#D4B483]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <Sparkles className="h-4 w-4 text-[#6B4423] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-xs sm:text-sm font-bold text-[#2E241C] leading-snug break-words">
                {plan.summaryHeadline}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5E5045]">
                <span>
                  ראשון–שני:{' '}
                  <span dir="ltr" className="tabular-nums font-semibold text-[#2E241C]">
                    {plan.sunday.length + plan.monday.length}
                  </span>{' '}
                  ({formatMinutesAsHoursHebrew(plan.stats.sprintMinutes)})
                </span>
                {plan.stats.homeTaskMinutes > 0 && (
                  <span>
                    משימות בית:{' '}
                    <span className="font-semibold text-[#6B4423]">
                      {formatMinutesAsHoursHebrew(plan.stats.homeTaskMinutes)}
                    </span>
                  </span>
                )}
                {plan.stats.offloadedCount > 0 && (
                  <span>
                    לג׳–ו׳:{' '}
                    <span dir="ltr" className="tabular-nums font-semibold text-[#1F5658]">
                      {plan.stats.offloadedCount}
                    </span>{' '}
                    ({formatMinutesAsHoursHebrew(plan.stats.offloadedMinutes)})
                  </span>
                )}
              </div>
            </div>
          </div>

          {hasOverrides && (
            <Button variant="ghost" size="sm" onClick={onResetOverrides} className="shrink-0">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>אפס להמלצה</span>
            </Button>
          )}
        </div>
      </Card>

      <div
        className={[
          'grid grid-cols-1 gap-3',
          compact ? '' : 'lg:grid-cols-2',
        ].join(' ')}
      >
        {renderSprintDayColumn(
          'sunday',
          sundayDateIso,
          'יום ראשון',
          plan.sunday,
          plan.stats.sundayMinutes,
        )}
        {renderSprintDayColumn(
          'monday',
          mondayDateIso,
          'יום שני',
          plan.monday,
          plan.stats.mondayMinutes,
        )}
      </div>

      {plan.midweek.length > 0 && (
        <Card
          variant="default"
          padding="sm"
          className="space-y-2.5 border-[#A5CCCC] bg-[#F2FAFA]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#1F5658]">
              <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                הועברו לחלונות שלישי–שישי (
                <span dir="ltr" className="tabular-nums">
                  {plan.midweek.length}
                </span>
                )
              </span>
            </div>
            <span className="text-xs text-[#396B6D]">
              מפנה את ראשון–שני למשימות שדורשות בית
            </span>
          </div>

          <div className="space-y-2">
            {plan.midweek.map((item) => {
              const isSchoolBlock = item.destination === 'school_block';
              return (
                <div
                  key={item.taskId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-[#C6DFDF] bg-white p-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span
                        className={
                          isSchoolBlock
                            ? `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`
                            : 'inline-flex items-center gap-1 rounded-full border border-[#C49A6C]/50 bg-[#FBF4EA] px-2 py-0.5 font-semibold text-[#6B4423]'
                        }
                      >
                        {isSchoolBlock ? (
                          <GraduationCap className="h-3 w-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>{isSchoolBlock ? 'שעת שהייה' : 'חלון פנוי'}</span>
                      </span>

                      <span className="font-semibold text-[#2E241C]">{item.dayLabel}</span>
                      <span dir="ltr" className="tabular-nums text-[#5E5045] whitespace-nowrap">
                        {item.startTime}–{item.endTime}
                      </span>
                      {item.schoolBlockTitle && (
                        <span className="text-[#396B6D] break-words">
                          • {item.schoolBlockTitle}
                        </span>
                      )}
                      {item.task.is_sample && <SampleBadge />}
                    </div>

                    <p className="text-xs sm:text-sm font-bold text-[#2E241C] leading-snug break-words">
                      {item.task.title}
                      <span className="font-normal text-[#8C7D70] ms-1 whitespace-nowrap">
                        (<span dir="ltr" className="tabular-nums">{item.task.estimated_minutes}</span> דק&apos;)
                      </span>
                    </p>
                    <p className="text-xs text-[#5E5045] leading-snug break-words">
                      {item.reason}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onKeepTaskInSprint(item.taskId)}
                    className="inline-flex min-h-11 sm:min-h-9 shrink-0 items-center justify-center rounded-lg border border-[#DFCDBA] bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#5E5045] hover:bg-[#EFE6D5] transition-colors cursor-pointer"
                  >
                    השאר בראשון–שני
                  </button>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {plan.overflow.length > 0 && (
        <Card
          variant="default"
          padding="sm"
          className="space-y-2 border-[#E5B8B0] bg-[#FDF2F0]"
        >
          <div className="flex items-center gap-1.5 text-sm font-bold text-[#B44332]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              עודף / לא שובץ השבוע (
              <span dir="ltr" className="tabular-nums">
                {plan.overflow.length}
              </span>
              )
            </span>
          </div>
          <div className="space-y-1.5">
            {plan.overflow.map((item) => (
              <div
                key={item.taskId}
                className="rounded-lg border border-[#E5B8B0]/80 bg-white/90 px-3 py-2 text-xs space-y-0.5"
              >
                <p className="font-bold text-[#2E241C] break-words">
                  {item.task.title}
                  <span className="font-normal text-[#8C7D70] ms-1 whitespace-nowrap">
                    (<span dir="ltr" className="tabular-nums">{item.task.estimated_minutes}</span> דק&apos;)
                  </span>
                </p>
                <p className="text-[#8E2F21] break-words">{item.reason}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
