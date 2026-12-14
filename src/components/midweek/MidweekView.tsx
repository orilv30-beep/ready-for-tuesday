import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { AppTab, MidweekDayKey } from '../../types';
import {
  DEFAULT_SETTINGS,
  MIDWEEK_DAY_SHORT_LABELS,
} from '../../lib/constants';
import {
  formatMinutesAsHoursHebrew,
  getCurrentWeekSundayIso,
  getDefaultMidweekDayKey,
  getEventLocalDateIso,
  getMidweekDayDateIso,
} from '../../lib/dateUtils';
import {
  calculateMidweekSummary,
  detectMidweekDayPlans,
  recommendTasksForPocket,
} from '../../lib/midweekEngine';
import { useSprint } from '../../store/SprintContext';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../ui/AsyncStateView';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { MidweekDayScheduleCard } from './MidweekDayScheduleCard';
import { MidweekPocketCard } from './MidweekPocketCard';

export interface MidweekViewProps {
  onStartFocus: (taskId: string, plannedMinutes?: number) => void;
  onOpenCalendarSettings?: () => void;
  onNavigateTab?: (tab: AppTab) => void;
}

export function MidweekView({
  onStartFocus,
  onOpenCalendarSettings,
  onNavigateTab,
}: MidweekViewProps) {
  const {
    asyncState,
    settings,
    activeSprint,
    tasks,
    externalEvents,
    calendarSync,
    isGoogleCalendarConfigured,
    actionError,
    clearActionError,
    reload,
    resetAllData,
    syncGoogleCalendar,
    connectGoogleCalendar,
    scheduleTaskBlock,
    unscheduleTaskBlock,
    toggleTaskDone,
    addManualExternalEvent,
    deleteManualExternalEvent,
    updateSettings,
  } = useSprint();

  const [selectedDay, setSelectedDay] = useState<MidweekDayKey>(() =>
    getDefaultMidweekDayKey(),
  );
  const [hoursOpen, setHoursOpen] = useState(false);

  const workStartDefault =
    settings.midweek_work_start ?? DEFAULT_SETTINGS.midweek_work_start ?? '08:00';
  const pickupDefault =
    settings.midweek_pickup_time ?? DEFAULT_SETTINGS.midweek_pickup_time ?? '15:30';
  const fridayDefault =
    settings.midweek_friday_end ?? DEFAULT_SETTINGS.midweek_friday_end ?? '12:30';
  const minPocketDefault =
    settings.midweek_min_pocket_minutes ??
    DEFAULT_SETTINGS.midweek_min_pocket_minutes ??
    20;

  const [workStartInput, setWorkStartInput] = useState(workStartDefault);
  const [pickupInput, setPickupInput] = useState(pickupDefault);
  const [fridayInput, setFridayInput] = useState(fridayDefault);
  const [minPocketInput, setMinPocketInput] = useState(minPocketDefault);
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [savingHours, setSavingHours] = useState(false);

  useEffect(() => {
    setWorkStartInput(workStartDefault);
    setPickupInput(pickupDefault);
    setFridayInput(fridayDefault);
    setMinPocketInput(minPocketDefault);
  }, [workStartDefault, pickupDefault, fridayDefault, minPocketDefault]);

  const weekStartDate = activeSprint?.week_start_date ?? getCurrentWeekSundayIso();

  const dayPlans = useMemo(
    () =>
      detectMidweekDayPlans({
        weekStartDate,
        settings,
        tasks,
        externalEvents,
      }),
    [weekStartDate, settings, tasks, externalEvents],
  );

  const summary = useMemo(
    () => calculateMidweekSummary(dayPlans, tasks),
    [dayPlans, tasks],
  );

  const activeDayPlan =
    dayPlans.find((d) => d.day_key === selectedDay) ?? dayPlans[0];

  const openUnscheduledTasks = useMemo(() => {
    const midweekDates = new Set(
      dayPlans.map((d) => getMidweekDayDateIso(weekStartDate, d.day_key)),
    );
    return tasks.filter(
      (t) =>
        t.status !== 'done' &&
        (!t.scheduled_start ||
          !midweekDates.has(getEventLocalDateIso(t.scheduled_start))),
    );
  }, [tasks, dayPlans, weekStartDate]);

  if (asyncState.status === 'loading' || asyncState.status === 'idle') {
    return <LoadingSkeleton variant="today" />;
  }

  if (asyncState.status === 'error') {
    return (
      <ErrorBanner
        message={asyncState.error ?? 'לא הצלחנו לטעון את נתוני המשך השבוע'}
        onRetry={() => void reload()}
        secondaryAction={{
          label: 'אפס נתונים',
          onClick: () => void resetAllData(),
        }}
      />
    );
  }

  const handleCalendarAction = () => {
    if (calendarSync.status === 'synced') {
      const sundayStart = `${weekStartDate}T00:00:00`;
      const fridayEnd = `${getMidweekDayDateIso(weekStartDate, 'friday')}T23:59:59`;
      void syncGoogleCalendar(sundayStart, fridayEnd);
      return;
    }
    if (!isGoogleCalendarConfigured && onOpenCalendarSettings) {
      onOpenCalendarSettings();
      return;
    }
    void connectGoogleCalendar();
  };

  const handleSaveHours = async () => {
    if (workStartInput >= pickupInput) {
      setHoursError('שעת סיום היום / איסוף חייבת להיות מאוחרת משעת תחילת היום.');
      return;
    }
    if (workStartInput >= fridayInput) {
      setHoursError('שעת סיום יום שישי חייבת להיות מאוחרת משעת תחילת היום.');
      return;
    }
    setHoursError(null);
    setSavingHours(true);
    try {
      await updateSettings({
        midweek_work_start: workStartInput,
        midweek_pickup_time: pickupInput,
        midweek_friday_end: fridayInput,
        midweek_min_pocket_minutes: Math.max(10, Math.min(90, minPocketInput)),
      });
      setHoursOpen(false);
    } finally {
      setSavingHours(false);
    }
  };

  return (
    <section aria-label="שאר השבוע (שלישי–שישי)" className="space-y-4 text-start">
      {actionError && (
        <ErrorBanner
          message={actionError}
          onDismiss={clearActionError}
          onRetry={() => void reload()}
        />
      )}

      <Card
        variant="accent"
        padding="md"
        className="border-t-2 border-t-[#C49A6C] space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-[#6B4423]" aria-hidden="true" />
              <h1 className="text-base sm:text-lg font-bold text-[#2E241C]">
                המשך השבוע (שלישי–שישי) • ניצול חלונות יום
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-[#5E5045] leading-relaxed">
              מזהה חלונות פנויים בעבודה ולפני האיסוף, שומר על הערבים פנויים ועוזר להגיע לראשון הבא רגוע.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              loading={calendarSync.status === 'syncing'}
              onClick={handleCalendarAction}
            >
              {calendarSync.status === 'synced' ? (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {calendarSync.status === 'synced' ? 'סנכרן יומן השבוע' : 'חבר יומן גוגל'}
              </span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setHoursOpen((p) => !p)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>הגדרות שעות יום ואיסוף</span>
            </Button>
          </div>
        </div>

        {hoursOpen && (
          <div className="rounded-xl border border-[#DFCDBA] bg-[#FFFDF9] p-3.5 space-y-3">
            {hoursError && (
              <p
                role="alert"
                className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-1.5 text-xs font-medium text-[#8E2F21]"
              >
                {hoursError}
              </p>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 items-end">
              <label className="block space-y-1 min-w-0">
                <span className="block text-[11px] font-medium text-[#5E5045] leading-snug">
                  תחילת יום (ג׳–ו׳)
                </span>
                <input
                  type="time"
                  dir="ltr"
                  value={workStartInput}
                  onChange={(e) => setWorkStartInput(e.target.value)}
                  className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#DECBB4] bg-[#FAF6F0] px-2.5 text-xs sm:text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1 min-w-0">
                <span className="block text-[11px] font-medium text-[#5E5045] leading-snug">
                  שעת איסוף / סוף יום
                </span>
                <input
                  type="time"
                  dir="ltr"
                  value={pickupInput}
                  onChange={(e) => setPickupInput(e.target.value)}
                  className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#DECBB4] bg-[#FAF6F0] px-2.5 text-xs sm:text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1 min-w-0">
                <span className="block text-[11px] font-medium text-[#5E5045] leading-snug">
                  יום שישי עד
                </span>
                <input
                  type="time"
                  dir="ltr"
                  value={fridayInput}
                  onChange={(e) => setFridayInput(e.target.value)}
                  className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#DECBB4] bg-[#FAF6F0] px-2.5 text-xs sm:text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1 min-w-0">
                <span className="block text-[11px] font-medium text-[#5E5045] leading-snug">
                  חלון מינימלי (דק&apos;)
                </span>
                <select
                  value={minPocketInput}
                  onChange={(e) => setMinPocketInput(Number(e.target.value))}
                  className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#DECBB4] bg-[#FAF6F0] px-2 text-xs"
                >
                  <option value={15}>15 דק&apos;</option>
                  <option value={20}>20 דק&apos;</option>
                  <option value={30}>30 דק&apos;</option>
                  <option value={45}>45 דק&apos;</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setHoursOpen(false)}>
                סגור
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={savingHours}
                onClick={() => void handleSaveHours()}
              >
                שמור שעות יום
              </Button>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card variant="default" padding="sm">
          <p className="text-[11px] font-medium text-[#8C7D70]">
            זמן פנוי ביום (ג׳–ו׳)
          </p>
          <p className="mt-1 text-base sm:text-lg font-bold text-[#2E241C]">
            {formatMinutesAsHoursHebrew(summary.total_free_minutes)}
          </p>
          <p className="text-[11px] text-[#5E5045]">
            <span dir="ltr" className="tabular-nums font-semibold">
              {summary.pockets_count}
            </span>{' '}
            חלונות יום זוהו
          </p>
        </Card>

        <Card variant="default" padding="sm">
          <p className="text-[11px] font-medium text-[#8C7D70]">
            שובצו להקלה על שבוע הבא
          </p>
          <p className="mt-1 text-base sm:text-lg font-bold text-[#4A6B42]">
            <span dir="ltr" className="tabular-nums">
              {summary.scheduled_tasks_count}
            </span>{' '}
            משימות
          </p>
          <p className="text-[11px] text-[#5E5045]">
            <span dir="ltr" className="tabular-nums">
              {summary.scheduled_minutes}
            </span>{' '}
            דק&apos; משובצות •{' '}
            <span dir="ltr" className="tabular-nums">
              {summary.open_next_week_tasks_count}
            </span>{' '}
            פתוחות לשבוע הבא
          </p>
        </Card>

        <Card variant="default" padding="sm">
          <p className="text-[11px] font-medium text-[#8C7D70]">הגנת ערב</p>
          <p className="mt-1 text-base sm:text-lg font-bold text-[#6B4423]">
            אחרי{' '}
            <span dir="ltr" className="tabular-nums">
              {pickupDefault}
            </span>
          </p>
          <p className="text-[11px] text-[#5E5045]">
            שעות האיסוף והערב שמורות למשפחה
          </p>
        </Card>
      </div>

      <div
        role="tablist"
        aria-label="ימי המשך השבוע"
        className="grid grid-cols-4 gap-1.5 sm:gap-2"
      >
        {dayPlans.map((plan) => {
          const isSelected = plan.day_key === activeDayPlan?.day_key;
          return (
            <button
              key={plan.day_key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedDay(plan.day_key)}
              className={[
                'min-w-0 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl border px-2 sm:px-2.5 py-2 text-xs font-medium transition-all cursor-pointer',
                isSelected
                  ? 'border-[#C49A6C] bg-[#FAF5EC] text-[#3E2412] font-bold shadow-xs'
                  : 'border-[#DFCDBA] bg-[#FFFDF9] text-[#5E5045] hover:bg-[#F3EBDC]',
              ].join(' ')}
            >
              <span>{MIDWEEK_DAY_SHORT_LABELS[plan.day_key]}</span>
              <span
                className={[
                  'rounded-full px-1.5 py-0.5 text-[10px] tabular-nums',
                  plan.free_pockets.length > 0
                    ? isSelected
                      ? 'bg-[#6B4423] text-white'
                      : 'bg-[#EEF4E8] text-[#4A6B42]'
                    : 'bg-[#F3EBDC] text-[#8C7D70]',
                ].join(' ')}
              >
                {plan.free_pockets.length}
              </span>
            </button>
          );
        })}
      </div>

      {activeDayPlan && (
        <div className="lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start space-y-4 lg:space-y-0">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#2E241C]">
                חלונות פנויים ב{activeDayPlan.day_label}
              </h2>
              <span className="text-xs text-[#8C7D70]">
                סה&quot;כ {formatMinutesAsHoursHebrew(activeDayPlan.total_free_minutes)}
              </span>
            </div>

            {activeDayPlan.free_pockets.length === 0 ? (
              <EmptyState
                icon={<Sparkles className="h-5 w-5" aria-hidden="true" />}
                title={`אין חלונות פנויים ב${activeDayPlan.day_label}`}
                description="היום מלא באירועים — הערב נשאר פנוי, בדוק את החלונות של שאר הימים או הסר חסימה ידנית."
                primaryAction={
                  onNavigateTab
                    ? {
                        label: 'עבור למחסן המשימות',
                        onClick: () => onNavigateTab('backlog'),
                      }
                    : undefined
                }
              />
            ) : (
              <div className="space-y-3">
                {activeDayPlan.free_pockets.map((pocket) => {
                  const suggestions = recommendTasksForPocket({
                    pocket,
                    tasks,
                    weekStartDate,
                    limit: 3,
                  });
                  const suggestedIds = new Set(
                    suggestions.map((s) => s.task.id),
                  );
                  const otherOpenTasks = openUnscheduledTasks.filter(
                    (t) => !suggestedIds.has(t.id),
                  );
                  return (
                    <MidweekPocketCard
                      key={pocket.id}
                      pocket={pocket}
                      suggestions={suggestions}
                      otherOpenTasks={otherOpenTasks}
                      onScheduleTask={(taskId, startIso, endIso) =>
                        void scheduleTaskBlock(taskId, startIso, endIso)
                      }
                      onStartPocketFocus={(taskId, plannedMinutes) =>
                        onStartFocus(taskId, plannedMinutes)
                      }
                    />
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 lg:sticky lg:top-20">
            <MidweekDayScheduleCard
              dayPlan={activeDayPlan}
              onStartFocus={onStartFocus}
              onToggleDone={(taskId) => void toggleTaskDone(taskId)}
              onUnscheduleTask={(taskId) => void unscheduleTaskBlock(taskId)}
              onAddManualBlock={addManualExternalEvent}
              onDeleteManualBlock={deleteManualExternalEvent}
            />
          </div>
        </div>
      )}
    </section>
  );
}
