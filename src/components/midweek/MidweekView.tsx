import { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Calendar,
  CalendarCheck2,
  CalendarClock,
  GraduationCap,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type {
  MidweekDayKey,
  NavigationTarget,
  SchoolTaskBlock,
  WeeklySchedule,
} from '../../types';
import { useUndoToast } from '../../hooks/useUndoToast';
import {
  cloneWeeklySchedule,
  DEFAULT_SETTINGS,
  MIDWEEK_DAY_SHORT_LABELS,
  SCHOOL_TASK_BLOCK_STYLE,
} from '../../lib/constants';
import {
  formatLastUpdatedHebrew,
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
import {
  buildReplanFromNow,
  type ReplanFromNowResult,
} from '../../lib/replanFromNow';
import {
  getMidweekDefaultPickupLabel,
  validateWeeklySchedule,
} from '../../lib/scheduleEngine';
import { getSchoolTaskBlocksForDate } from '../../lib/schoolTimeEngine';
import { useSprint } from '../../store/SprintContext';
import { ReplanFromNowModal } from '../modals/ReplanFromNowModal';
import { SchoolTimePlanner } from '../school/SchoolTimePlanner';
import { WeeklyScheduleEditor } from '../settings/WeeklyScheduleEditor';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../ui/AsyncStateView';
import { Button } from '../ui/Button';
import { CalendarSyncNotice } from '../ui/CalendarSyncNotice';
import { Card } from '../ui/Card';
import { UndoToast } from '../ui/UndoToast';
import { TaskBankModal } from '../taskbank/TaskBankModal';
import { MidweekDayScheduleCard } from './MidweekDayScheduleCard';
import { MidweekPocketCard } from './MidweekPocketCard';

export interface MidweekViewProps {
  onStartFocus: (taskId: string, plannedMinutes?: number) => void;
  onOpenCalendarSettings?: () => void;
  onNavigateTab?: (tab: NavigationTarget) => void;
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
    activeFocusSession,
    externalEvents,
    schoolPlans,
    calendarSync,
    isGoogleCalendarConfigured,
    actionError,
    clearActionError,
    reload,
    resetAllData,
    syncGoogleCalendar,
    connectGoogleCalendar,
    reconnectGoogleCalendar,
    scheduleTaskBlock,
    unscheduleTaskBlock,
    applySmartSprintPlan,
    toggleTaskDone,
    addManualExternalEvent,
    deleteManualExternalEvent,
    updateSettings,
  } = useSprint();

  const [selectedDay, setSelectedDay] = useState<MidweekDayKey>(() =>
    getDefaultMidweekDayKey(),
  );
  const [hoursOpen, setHoursOpen] = useState(false);
  const [taskBankOpen, setTaskBankOpen] = useState(false);
  const [plannerBlock, setPlannerBlock] = useState<SchoolTaskBlock | null>(null);
  const [replanPreview, setReplanPreview] = useState<ReplanFromNowResult | null>(null);
  const [applyingReplan, setApplyingReplan] = useState(false);
  const { toast, showMessage, dismiss: dismissToast } = useUndoToast();

  const minPocketDefault =
    settings.midweek_min_pocket_minutes ??
    DEFAULT_SETTINGS.midweek_min_pocket_minutes ??
    20;

  const [scheduleDraft, setScheduleDraft] = useState<WeeklySchedule>(() =>
    cloneWeeklySchedule(settings.weekly_schedule),
  );
  const [minPocketInput, setMinPocketInput] = useState(minPocketDefault);
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [savingHours, setSavingHours] = useState(false);

  useEffect(() => {
    setScheduleDraft(cloneWeeklySchedule(settings.weekly_schedule));
    setMinPocketInput(minPocketDefault);
  }, [settings.weekly_schedule, minPocketDefault]);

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

  const schoolBlocksByDay = useMemo(() => {
    const map: Record<string, SchoolTaskBlock[]> = {};
    for (const plan of dayPlans) {
      map[plan.day_key] = getSchoolTaskBlocksForDate(
        plan.date_iso,
        settings,
        externalEvents,
      );
    }
    return map;
  }, [dayPlans, settings, externalEvents]);

  const totalSchoolBlocksCount = useMemo(
    () =>
      Object.values(schoolBlocksByDay).reduce((sum, list) => sum + list.length, 0),
    [schoolBlocksByDay],
  );

  const activeDaySchoolBlocks = activeDayPlan
    ? (schoolBlocksByDay[activeDayPlan.day_key] ?? [])
    : [];

  const schoolPlannedTaskIds = useMemo(() => {
    const set = new Set<string>();
    for (const ids of Object.values(schoolPlans)) {
      for (const id of ids) {
        set.add(id);
      }
    }
    return set;
  }, [schoolPlans]);

  const openUnscheduledTasks = useMemo(() => {
    const midweekDates = new Set(
      dayPlans.map((d) => getMidweekDayDateIso(weekStartDate, d.day_key)),
    );
    return tasks.filter(
      (t) =>
        t.status !== 'done' &&
        !schoolPlannedTaskIds.has(t.id) &&
        (!t.scheduled_start ||
          !midweekDates.has(getEventLocalDateIso(t.scheduled_start))),
    );
  }, [tasks, dayPlans, weekStartDate, schoolPlannedTaskIds]);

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
    if (calendarSync.status === 'needs_reconnect') {
      void reconnectGoogleCalendar();
      return;
    }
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

  const cachedUpdatedLabel =
    (calendarSync.status === 'needs_reconnect' || calendarSync.is_using_cache) &&
    calendarSync.last_synced_at
      ? formatLastUpdatedHebrew(calendarSync.last_synced_at)
      : '';

  const handleSaveHours = async () => {
    const scheduleError = validateWeeklySchedule(scheduleDraft);
    if (scheduleError) {
      setHoursError(scheduleError);
      return;
    }
    setHoursError(null);
    setSavingHours(true);
    try {
      await updateSettings({
        weekly_schedule: scheduleDraft,
        midweek_min_pocket_minutes: Math.max(10, Math.min(90, minPocketInput)),
      });
      setHoursOpen(false);
    } finally {
      setSavingHours(false);
    }
  };

  const handleOpenReplanFromNow = () => {
    const result = buildReplanFromNow({
      snapshot: {
        settings,
        activeSprint,
        tasks,
        externalEvents,
        activeFocusSession,
        schoolPlans,
      },
      now: new Date(),
    });
    if (result.movedCount === 0) {
      showMessage(`אין משימות פתוחות לסידור מחדש מהשעה ${result.nowTimeLabel}`);
      return;
    }
    setReplanPreview(result);
  };

  const handleConfirmReplan = async () => {
    if (!replanPreview) return;
    setApplyingReplan(true);
    try {
      await applySmartSprintPlan(replanPreview.payload);
      const moved = replanPreview.movedCount;
      setReplanPreview(null);
      showMessage(
        moved === 1
          ? 'משימה אחת סודרה מחדש בהצלחה'
          : `${moved} משימות סודרו מחדש בהצלחה`,
      );
    } finally {
      setApplyingReplan(false);
    }
  };

  const eveningProtectionLabel =
    activeDayPlan?.window_end ?? getMidweekDefaultPickupLabel(settings);

  return (
    <section aria-label="שאר השבוע (שלישי–שישי)" className="space-y-4 text-start">
      {actionError && (
        <ErrorBanner
          message={actionError}
          onDismiss={clearActionError}
          onRetry={() => void reload()}
        />
      )}

      <CalendarSyncNotice onOpenCalendarSettings={onOpenCalendarSettings} />

      <Card
        variant="accent"
        padding="md"
        className="border-t-2 border-t-[#C49A6C] space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 shrink-0 text-[#6B4423]" aria-hidden="true" />
              <h1 className="text-base sm:text-lg font-bold text-[#2E241C] min-w-0 break-words">
                המשך השבוע (שלישי–שישי) • ניצול חלונות יום
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-[#5E5045] leading-relaxed">
              מזהה חלונות פנויים בעבודה ולפני האיסוף, שומר על הערבים פנויים ועוזר להגיע לראשון הבא רגוע.
            </p>
            {cachedUpdatedLabel && (
              <p className="text-xs font-medium text-[#8C6239]">
                מוצגים אירועים שמורים • {cachedUpdatedLabel}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenReplanFromNow}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>סדר מחדש מהשעה הזו</span>
            </Button>

            <Button
              variant={calendarSync.status === 'needs_reconnect' ? 'primary' : 'outline'}
              size="sm"
              loading={calendarSync.status === 'syncing'}
              onClick={handleCalendarAction}
            >
              {calendarSync.status === 'synced' ||
              calendarSync.status === 'needs_reconnect' ? (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {calendarSync.status === 'needs_reconnect'
                  ? 'התחבר מחדש ליומן'
                  : calendarSync.status === 'synced'
                    ? 'סנכרן יומן השבוע'
                    : 'חבר יומן גוגל'}
              </span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (!hoursOpen) {
                  setScheduleDraft(cloneWeeklySchedule(settings.weekly_schedule));
                  setMinPocketInput(minPocketDefault);
                  setHoursError(null);
                }
                setHoursOpen((p) => !p);
              }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>עריכת לו&quot;ז שבועי לפי יום</span>
            </Button>
          </div>
        </div>

        {hoursOpen && (
          <div className="min-w-0 rounded-xl border border-[#DFCDBA] bg-[#FFFDF9] p-2.5 sm:p-3.5 space-y-3">
            {hoursError && (
              <p
                role="alert"
                className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-1.5 text-xs font-medium text-[#8E2F21]"
              >
                {hoursError}
              </p>
            )}
            <WeeklyScheduleEditor
              schedule={scheduleDraft}
              onChange={setScheduleDraft}
              minPocketMinutes={minPocketInput}
              onMinPocketMinutesChange={setMinPocketInput}
            />
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={() => setHoursOpen(false)}>
                סגור
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={savingHours}
                onClick={() => void handleSaveHours()}
              >
                שמור לו&quot;ז שבועי
              </Button>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card variant="default" padding="sm">
          <p className="text-xs font-medium text-[#8C7D70]">
            זמן פנוי ביום (ג׳–ו׳)
          </p>
          <p className="mt-1 text-base sm:text-lg font-bold text-[#2E241C]">
            {formatMinutesAsHoursHebrew(summary.total_free_minutes)}
          </p>
          <p className="text-xs text-[#5E5045]">
            <span dir="ltr" className="tabular-nums font-semibold">
              {summary.pockets_count}
            </span>{' '}
            חלונות יום זוהו
          </p>
        </Card>

        <Card
          variant="default"
          padding="sm"
          className={
            summary.total_school_task_minutes > 0
              ? `border ${SCHOOL_TASK_BLOCK_STYLE.borderClass} bg-[#F2FAFA]`
              : ''
          }
        >
          <div className="flex items-center gap-1.5">
            <GraduationCap
              className={`h-3.5 w-3.5 shrink-0 ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
              aria-hidden="true"
            />
            <p className={`text-xs font-medium ${SCHOOL_TASK_BLOCK_STYLE.mutedTextClass}`}>
              שהייה – משימות בית ספר (ג׳–ו׳)
            </p>
          </div>
          <p className={`mt-1 text-base sm:text-lg font-bold ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}>
            {formatMinutesAsHoursHebrew(summary.total_school_task_minutes)}
          </p>
          <p className="text-xs text-[#5E5045]">
            {totalSchoolBlocksCount > 0 ? (
              <>
                <span dir="ltr" className="tabular-nums font-semibold">
                  {totalSchoolBlocksCount}
                </span>{' '}
                {totalSchoolBlocksCount === 1 ? 'בלוק שהייה' : 'בלוקי שהייה'} (נספר בנפרד מפנוי)
              </>
            ) : (
              'לא זוהו שעות שהייה השבוע'
            )}
          </p>
        </Card>

        <Card variant="default" padding="sm">
          <p className="text-xs font-medium text-[#8C7D70]">
            שובצו להקלה על שבוע הבא
          </p>
          <p className="mt-1 text-base sm:text-lg font-bold text-[#4A6B42]">
            <span dir="ltr" className="tabular-nums">
              {summary.scheduled_tasks_count}
            </span>{' '}
            משימות
          </p>
          <p className="text-xs text-[#5E5045]">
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
          <p className="text-xs font-medium text-[#8C7D70]">הגנת ערב</p>
          <p className="mt-1 text-base sm:text-lg font-bold text-[#6B4423]">
            אחרי{' '}
            <span dir="ltr" className="tabular-nums">
              {eveningProtectionLabel}
            </span>
          </p>
          <p className="text-xs text-[#5E5045]">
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
                'min-w-0 min-h-11 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl border px-2 sm:px-2.5 py-2 text-xs font-medium transition-all cursor-pointer',
                isSelected
                  ? 'border-[#C49A6C] bg-[#FAF5EC] text-[#3E2412] font-bold shadow-xs'
                  : 'border-[#DFCDBA] bg-[#FFFDF9] text-[#5E5045] hover:bg-[#F3EBDC]',
              ].join(' ')}
            >
              <span>{MIDWEEK_DAY_SHORT_LABELS[plan.day_key]}</span>
              <span
                className={[
                  'rounded-full px-1.5 py-0.5 text-xs leading-none tabular-nums',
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
          <div className="lg:col-span-7 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-bold text-[#2E241C] min-w-0 break-words">
                  חלונות פנויים ב{activeDayPlan.day_label}
                </h2>
                <span className="text-xs text-[#8C7D70] whitespace-nowrap">
                  סה&quot;כ {formatMinutesAsHoursHebrew(activeDayPlan.total_free_minutes)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {activeDaySchoolBlocks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPlannerBlock(activeDaySchoolBlocks[0]!)}
                    className={`min-h-11 sm:min-h-9 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass} hover:bg-[#D2E8E8]`}
                  >
                    <CalendarCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>תכנן שהייה</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTaskBankOpen(true)}
                  className="min-h-11 sm:min-h-9 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#6B4423] hover:bg-[#F3EBDC] underline-offset-4 hover:underline cursor-pointer shrink-0"
                >
                  <BookMarked className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>מבנק המשימות</span>
                </button>
              </div>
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
                    schoolPlans,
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

          <div className="lg:col-span-5 min-w-0 lg:sticky lg:top-20">
            <MidweekDayScheduleCard
              dayPlan={activeDayPlan}
              schoolBlocks={activeDaySchoolBlocks}
              schoolPlans={schoolPlans}
              tasks={tasks}
              schoolTaskKeywords={settings.school_task_keywords}
              onOpenSchoolPlanner={setPlannerBlock}
              onStartFocus={onStartFocus}
              onToggleDone={(taskId) => void toggleTaskDone(taskId)}
              onUnscheduleTask={(taskId) => void unscheduleTaskBlock(taskId)}
              onAddManualBlock={addManualExternalEvent}
              onDeleteManualBlock={deleteManualExternalEvent}
            />
          </div>
        </div>
      )}

      <TaskBankModal
        isOpen={taskBankOpen}
        onClose={() => setTaskBankOpen(false)}
      />

      <SchoolTimePlanner
        block={plannerBlock}
        onClose={() => setPlannerBlock(null)}
        onStartFocus={onStartFocus}
      />

      <ReplanFromNowModal
        isOpen={Boolean(replanPreview)}
        replanResult={replanPreview}
        tasks={tasks}
        applying={applyingReplan}
        onConfirm={() => void handleConfirmReplan()}
        onClose={() => setReplanPreview(null)}
      />

      <UndoToast toast={toast} onDismiss={dismissToast} />
    </section>
  );
}
