import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  CloudOff,
  Home,
  Layers,
  Lock,
  Moon,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useNightGuardStatus } from '../../hooks/useNightGuardStatus';
import { useUndoToast } from '../../hooks/useUndoToast';
import { formatCachedEventsFromTimeHebrew, isMidweekDay } from '../../lib/dateUtils';
import { getUpNextMorningTasks } from '../../lib/gatekeeperEngine';
import { getWeekNightSummary } from '../../lib/nightGuardEngine';
import {
  buildReplanFromNow,
  type ReplanFromNowResult,
} from '../../lib/replanFromNow';
import {
  getNowSchoolSuggestion,
  getSchoolTaskBlocksForDate,
  type NowSchoolSuggestion,
} from '../../lib/schoolTimeEngine';
import { getVisibleBankItems } from '../../lib/taskBankEngine';
import { getLocalDateIso, getMsUntilNextMinute } from '../../lib/timelineUtils';
import { buildTodayMidweekViewModel } from '../../lib/todayMidweekView';
import { useSprint } from '../../store/SprintContext';
import type {
  NavigationTarget,
  ParkingLotItem,
  SchoolTaskBlock,
  Task,
} from '../../types';
import { CalendarView } from '../calendar/CalendarView';
import { ClearSampleDataModal } from '../modals/ClearSampleDataModal';
import { ObligationOverrideModal } from '../modals/ObligationOverrideModal';
import { ReplanFromNowModal } from '../modals/ReplanFromNowModal';
import { TaskFormModal } from '../modals/TaskFormModal';
import { NightGuardCard } from '../night/NightGuardCard';
import { NowSchoolHeroCard } from '../school/NowSchoolHeroCard';
import { SchoolTimePlanner } from '../school/SchoolTimePlanner';
import { TodaySchoolTimeCard } from '../school/TodaySchoolTimeCard';
import { TaskBankModal } from '../taskbank/TaskBankModal';
import { ErrorBanner, LoadingSkeleton } from '../ui/AsyncStateView';
import { Button } from '../ui/Button';
import { CalendarSyncNotice } from '../ui/CalendarSyncNotice';
import { Card } from '../ui/Card';
import { CollapsibleSection } from '../ui/CollapsibleSection';
import { SampleBadge } from '../ui/SampleBadge';
import { SprintShoeIcon } from '../ui/SprintShoeIcon';
import { UndoToast } from '../ui/UndoToast';
import { ActiveTaskHeroCard } from './ActiveTaskHeroCard';
import { AddToSprintModal } from './AddToSprintModal';
import { BufferSection } from './BufferSection';
import { CompletedSprintSection } from './CompletedSprintSection';
import { ErrandsChecklist } from './ErrandsChecklist';
import { ObligationGateSection } from './ObligationGateSection';
import { ParkingLotBar } from './ParkingLotBar';
import { TodayMidweekSection } from './TodayMidweekSection';
import { UpNextList } from './UpNextList';

export interface TodayViewProps {
  onNavigateTab: (tab: NavigationTarget) => void;
  onStartFocus: (taskId: string, plannedMinutes?: number) => void;
  onOpenWrapUp: () => void;
  onOpenCalendarSettings?: () => void;
  onOpenNightGuard?: () => void;
  onOpenNightSettings?: () => void;
}

function dedupeById(list: Task[]): Task[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function TodayView({
  onNavigateTab,
  onStartFocus,
  onOpenWrapUp,
  onOpenCalendarSettings,
  onOpenNightGuard,
  onOpenNightSettings,
}: TodayViewProps) {
  const {
    asyncState,
    settings,
    activeSprint,
    tasks,
    parkingLot,
    activeFocusSession,
    externalEvents,
    nightLogs,
    taskBank,
    schoolPlans,
    calendarSync,
    cloudSync,
    progress,
    activeTask,
    hasSampleData,
    obligationOverrideActive,
    actionError,
    clearActionError,
    reload,
    reconnectGoogleCalendar,
    createTask,
    toggleTaskDone,
    setActiveAnchorTask,
    applySmartSprintPlan,
    addParkingLotItem,
    toggleParkingLotProcessed,
    deleteParkingLotItem,
    grantObligationOverride,
    revokeObligationOverride,
    cancelNightGuardOverride,
    loadExampleSprint,
    clearSampleData,
    resetAllData,
    addBankItemToTasks,
    addToSchoolPlan,
  } = useSprint();

  const nightGuard = useNightGuardStatus();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const {
    toast,
    showUndoDone,
    showMessage,
    dismiss: dismissToast,
    triggerUndo,
  } = useUndoToast();
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [addTaskModalOpen, setAddTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [addToSprintModalOpen, setAddToSprintModalOpen] = useState(false);
  const [taskBankOpen, setTaskBankOpen] = useState(false);
  const [clearSampleModalOpen, setClearSampleModalOpen] = useState(false);
  const [reconnectingCalendar, setReconnectingCalendar] = useState(false);
  const [plannerBlock, setPlannerBlock] = useState<SchoolTaskBlock | null>(null);
  const [replanPreview, setReplanPreview] = useState<ReplanFromNowResult | null>(null);
  const [applyingReplan, setApplyingReplan] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let timeoutId: number | undefined;
    const tick = () => {
      const current = new Date();
      setNow(current);
      timeoutId = window.setTimeout(tick, getMsUntilNextMinute(current));
    };
    timeoutId = window.setTimeout(tick, getMsUntilNextMinute(new Date()));

    const refreshOnWake = () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      tick();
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
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('resume', refreshOnWake);
      window.removeEventListener('pageshow', refreshOnWake);
    };
  }, []);

  const nightSummary = useMemo(
    () => getWeekNightSummary(nightLogs, settings.night_guard.active_days),
    [nightLogs, settings.night_guard.active_days],
  );
  const midweek = useMemo(() => isMidweekDay(now), [now]);
  const showNightGuardCard =
    nightGuard.status.phase !== 'daytime' || now.getHours() >= 20;

  const todayLocalDateIso = getLocalDateIso(now);
  const todaySchoolBlocks = useMemo(
    () => getSchoolTaskBlocksForDate(todayLocalDateIso, settings, externalEvents),
    [todayLocalDateIso, settings, externalEvents],
  );
  const todayMidweekModel = useMemo(
    () =>
      buildTodayMidweekViewModel({
        now,
        settings,
        tasks,
        externalEvents,
        schoolPlans,
      }),
    [now, settings, tasks, externalEvents, schoolPlans],
  );
  const visibleSchoolBankItems = useMemo(
    () => getVisibleBankItems(taskBank, { category: 'school' }),
    [taskBank],
  );
  const nowSchoolSuggestion = useMemo(
    () =>
      getNowSchoolSuggestion({
        now,
        settings,
        externalEvents,
        tasks,
        bankItems: visibleSchoolBankItems,
        schoolPlans,
        activeFocusSession,
      }),
    [
      now,
      settings,
      externalEvents,
      tasks,
      visibleSchoolBankItems,
      schoolPlans,
      activeFocusSession,
    ],
  );

  const handleAcceptAndStartSchoolSuggestion = async (
    current: NowSchoolSuggestion,
  ) => {
    const suggestion = current.suggestion;
    if (!suggestion) {
      setPlannerBlock(current.block);
      return;
    }
    let taskId = suggestion.id;
    if (suggestion.kind === 'bank' && suggestion.bankItem) {
      const created = await addBankItemToTasks(
        suggestion.bankItem,
        suggestion.minutes,
      );
      taskId = created.id;
    }
    await addToSchoolPlan(current.planKey, taskId);
    onStartFocus(taskId);
  };

  const handleToggleTaskDoneWithUndo = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    const willMarkDone = Boolean(target && target.status !== 'done');
    void toggleTaskDone(taskId);
    if (willMarkDone) {
      showUndoDone(taskId);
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

  const handlePromoteParkingItem = async (item: ParkingLotItem) => {
    if (!activeSprint) return;
    await createTask({
      title: item.text,
      hat: 'teaching',
      tier: 'must_this_week',
      energy_slot: 'morning_peak',
      estimated_minutes: 25,
      first_micro_step: 'לפתוח ולהתחיל בצעד קטן (2 דקות)',
      done_definition: 'תוצר ראשוני מוכן (80%)',
      sprint_id: activeSprint.id,
    });
    await toggleParkingLotProcessed(item.id);
  };

  if (asyncState.status === 'loading' || asyncState.status === 'idle') {
    return <LoadingSkeleton variant="today" />;
  }

  if (asyncState.status === 'error') {
    return (
      <ErrorBanner
        message={asyncState.error ?? 'לא הצלחנו לטעון את נתוני הספרינט'}
        onRetry={() => void reload()}
        secondaryAction={{
          label: 'אפס נתונים',
          onClick: () => void resetAllData(),
        }}
      />
    );
  }

  const handleOpenNightScreen = () => {
    if (onOpenNightGuard) {
      onOpenNightGuard();
    } else {
      window.location.hash = 'night-guard';
    }
  };

  const handleOpenNightSettings = () => {
    if (onOpenNightSettings) {
      onOpenNightSettings();
    } else if (onOpenCalendarSettings) {
      onOpenCalendarSettings();
    }
  };

  const handleReconnectCalendar = () => {
    setReconnectingCalendar(true);
    void reconnectGoogleCalendar().finally(() => {
      setReconnectingCalendar(false);
    });
  };

  const cachedFromTimeLabel = formatCachedEventsFromTimeHebrew(
    calendarSync.last_synced_at,
  );

  const calendarReconnectBanner =
    calendarSync.status === 'needs_reconnect' ? (
      <div
        role="status"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#D4A77A] bg-[#FBF4EA] p-3.5 text-start shadow-xs"
      >
        <div className="space-y-0.5 min-w-0">
          <p className="text-sm font-bold text-[#2E241C]">
            החיבור ליומן פג, לחץ להתחבר מחדש
          </p>
          {cachedFromTimeLabel && (
            <p className="text-xs text-[#5E5045]">{cachedFromTimeLabel}</p>
          )}
        </div>
        <Button
          variant="primary"
          size="md"
          loading={reconnectingCalendar}
          onClick={handleReconnectCalendar}
          className="w-full sm:w-auto shrink-0"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>התחבר מחדש</span>
        </Button>
      </div>
    ) : null;

  const cloudSyncBanner =
    cloudSync.status === 'needs_drive_api' || cloudSync.status === 'needs_scope' ? (
      <div
        role="status"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#C49A6C]/60 bg-[#FDF6EC] px-4 py-3 text-start shadow-xs"
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <CloudOff className="h-4 w-4 text-[#9E5A1E] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs sm:text-sm text-[#2E241C] leading-snug break-words">
            {cloudSync.status === 'needs_drive_api'
              ? 'כדי לסנכרן ספרינטים בין מחשב לטלפון, הפעל את Google Drive API בהגדרות הסנכרון.'
              : 'כדי לגבות ולסנכרן את הספרינטים בין המכשירים, אשר את הרשאת הסנכרון.'}
          </p>
        </div>
        {onOpenCalendarSettings && (
          <Button
            variant="outline"
            size="sm"
            onClick={onOpenCalendarSettings}
            className="shrink-0"
          >
            <span>הפעל סנכרון</span>
          </Button>
        )}
      </div>
    ) : null;

  const sampleDataBanner = hasSampleData ? (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#D4B483] bg-[#FDF6E7] px-4 py-2.5 text-start">
      <div className="flex items-center gap-2 min-w-0 sm:flex-1">
        <SampleBadge />
        <span className="text-xs text-[#5E5045] min-w-0 break-words">
          מוצגים נתוני דוגמה להתנסות.
        </span>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setClearSampleModalOpen(true)}
        className="shrink-0"
      >
        <Trash2 className="h-3.5 w-3.5 text-[#7A541F]" aria-hidden="true" />
        <span>נקה נתוני דוגמה</span>
      </Button>
    </div>
  ) : null;

  if (!activeSprint) {
    const openParkingItems = parkingLot.filter((item) => !item.processed);
    const openBacklogCount = tasks.filter((t) => t.status !== 'done').length;

    return (
      <div className="space-y-4">
        {calendarReconnectBanner}
        {cloudSyncBanner}
        <CalendarSyncNotice onOpenCalendarSettings={onOpenCalendarSettings} />
        {actionError && (
          <ErrorBanner message={actionError} onDismiss={clearActionError} />
        )}

        {midweek ? (
          <>
            {nowSchoolSuggestion && (
              <NowSchoolHeroCard
                nowSuggestion={nowSchoolSuggestion}
                onStartTask={onStartFocus}
                onAcceptAndStart={handleAcceptAndStartSchoolSuggestion}
                onOpenPlanner={setPlannerBlock}
              />
            )}

            <TodayMidweekSection
              viewModel={todayMidweekModel}
              onStartFocus={onStartFocus}
              onToggleDone={handleToggleTaskDoneWithUndo}
              onEditTask={setEditingTask}
              onOpenSchoolPlanner={setPlannerBlock}
              onNavigateMidweek={() => onNavigateTab('midweek')}
              onOpenReplan={handleOpenReplanFromNow}
              canReplan={openBacklogCount > 0}
            />

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAddTaskModalOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>הוסף משימה</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onNavigateTab('motzash')}
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>תכנון מוצ&quot;ש</span>
              </Button>
              {!hasSampleData && tasks.length === 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void loadExampleSprint()}
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>טען דוגמה</span>
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            {nowSchoolSuggestion ? (
              <NowSchoolHeroCard
                nowSuggestion={nowSchoolSuggestion}
                onStartTask={onStartFocus}
                onAcceptAndStart={handleAcceptAndStartSchoolSuggestion}
                onOpenPlanner={setPlannerBlock}
              />
            ) : (
              <section aria-label="מה עושים עכשיו" className="text-start">
                <Card variant="wood" padding="md" className="space-y-3.5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFFDF9]/90 border border-[#CEB08A] text-[#6B4423]">
                      <SprintShoeIcon className="h-6 w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#6B4423]">מה עושים עכשיו?</p>
                      <h2 className="mt-0.5 text-base sm:text-lg font-bold text-[#2E241C] leading-snug">
                        עדיין לא נבנה ספרינט לשבוע הזה
                      </h2>
                      <p className="mt-1 text-xs sm:text-sm text-[#5E5045] leading-relaxed">
                        {openBacklogCount > 0
                          ? `יש לך ${openBacklogCount} משימות פתוחות. פתח את תכנון מוצ״ש כדי לבחור משימות ולהתחיל.`
                          : 'התחל בתכנון מוצ״ש או הוסף משימה ראשונה עכשיו.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => onNavigateTab('motzash')}
                    >
                      <ClipboardList className="h-4 w-4" aria-hidden="true" />
                      <span>תכנון מוצ&quot;ש</span>
                    </Button>

                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => setAddTaskModalOpen(true)}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>הוסף משימה</span>
                    </Button>

                    {!hasSampleData && tasks.length === 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void loadExampleSprint()}
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        <span>טען דוגמה</span>
                      </Button>
                    )}
                  </div>
                </Card>
              </section>
            )}

            {todaySchoolBlocks.length > 0 && (
              <TodaySchoolTimeCard
                blocks={todaySchoolBlocks}
                schoolPlans={schoolPlans}
                tasks={tasks}
                onOpenPlanner={setPlannerBlock}
              />
            )}
          </>
        )}

        {sampleDataBanner}

        <CollapsibleSection
          title="הערות לאחר כך"
          icon={<Home className="h-4 w-4 text-[#7D6548]" aria-hidden="true" />}
          badge={
            openParkingItems.length > 0 ? (
              <span
                dir="ltr"
                className="rounded-full bg-[#EFE6D5] px-2 py-0.5 text-xs font-semibold text-[#7D6548] tabular-nums"
              >
                {openParkingItems.length}
              </span>
            ) : undefined
          }
          defaultOpen={openParkingItems.length > 0}
        >
          <ParkingLotBar onAddItem={(text) => addParkingLotItem(text)} />
          {openParkingItems.length > 0 && (
            <ul className="space-y-1.5">
              {openParkingItems.slice(0, 6).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E2D6C5]/70 bg-[#FAF6F0] px-3 py-1.5 text-xs text-[#2E241C]"
                >
                  <button
                    type="button"
                    onClick={() => void toggleParkingLotProcessed(item.id)}
                    className="flex min-h-11 items-center gap-1.5 min-w-0 flex-1 py-1 text-start hover:underline cursor-pointer"
                  >
                    <span className="min-w-0 break-words">{item.text}</span>
                    {item.is_sample && <SampleBadge />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteParkingLotItem(item.id)}
                    aria-label={`מחק ${item.text}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-white hover:text-[#B44332] transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CollapsibleSection>

        {showNightGuardCard && (
          <NightGuardCard
            status={nightGuard.status}
            config={settings.night_guard}
            summary={nightSummary}
            todayLog={nightGuard.todayLog}
            onOpenNightScreen={handleOpenNightScreen}
            onOpenNightSettings={handleOpenNightSettings}
            onCancelOverride={cancelNightGuardOverride}
          />
        )}

        <TaskFormModal
          isOpen={addTaskModalOpen}
          onClose={() => setAddTaskModalOpen(false)}
          addToSprintByDefault={false}
        />

        <TaskFormModal
          isOpen={Boolean(editingTask)}
          onClose={() => setEditingTask(null)}
          initialTask={editingTask}
        />

        <ReplanFromNowModal
          isOpen={Boolean(replanPreview)}
          replanResult={replanPreview}
          tasks={tasks}
          applying={applyingReplan}
          onConfirm={() => void handleConfirmReplan()}
          onClose={() => setReplanPreview(null)}
        />

        <ClearSampleDataModal
          isOpen={clearSampleModalOpen}
          onClose={() => setClearSampleModalOpen(false)}
          onConfirm={clearSampleData}
        />

        <SchoolTimePlanner
          block={plannerBlock}
          onClose={() => setPlannerBlock(null)}
          onStartFocus={onStartFocus}
        />

        <UndoToast
          toast={toast}
          onUndo={
            toast?.taskId
              ? () => triggerUndo(tasks, toggleTaskDone)
              : undefined
          }
          onDismiss={dismissToast}
        />
      </div>
    );
  }

  const sprintTasks = tasks.filter((t) => t.sprint_id === activeSprint.id);
  const completedSprintTasks = sprintTasks.filter((t) => t.status === 'done');
  const upNextTasks = getUpNextMorningTasks(
    tasks,
    activeSprint,
    activeTask?.id ?? null,
    50,
  );
  const bufferTasks = sprintTasks.filter(
    (t) => t.tier === 'buffer_next_week' && t.id !== activeTask?.id,
  );
  const errands = dedupeById(
    sprintTasks.filter((t) => t.tier === 'errand' || t.hat === 'home_errands'),
  );
  const bonusTasks = dedupeById(
    sprintTasks.filter(
      (t) => t.tier === 'bonus_project' || t.hat === 'personal_projects',
    ),
  );
  const allSprintTasksDone =
    sprintTasks.length > 0 && sprintTasks.every((t) => t.status === 'done');
  const showMidweekBanner = allSprintTasksDone || midweek;
  const remainingMustCount = Math.max(0, progress.must_total - progress.must_done);
  const openErrandsCount = errands.filter((t) => t.status !== 'done').length;
  const openParkingCount = parkingLot.filter((item) => !item.processed).length;
  const openErrandsOrParkingCount = openErrandsCount + openParkingCount;

  const compactProgressStrip = (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#DFCDBA] bg-[#FFFDF9] px-3.5 py-2.5 shadow-[0_1px_4px_rgba(68,42,20,0.05)]">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-bold text-[#2E241C]">
            חובות השבוע:{' '}
            <span dir="ltr" className="tabular-nums text-[#6B4423]">
              {progress.must_done}/{progress.must_total}
            </span>{' '}
            <span dir="ltr" className="tabular-nums text-[#8C7D70] font-medium">
              ({progress.must_percent}%)
            </span>
          </span>
          {progress.buffer_total > 0 && (
            <span className="text-[#8C7D70]">
              מקדמה:{' '}
              <span dir="ltr" className="tabular-nums font-semibold text-[#9E7623]">
                {progress.buffer_done}/{progress.buffer_total}
              </span>
            </span>
          )}
        </div>
        <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-[#EFE6D5]">
          <div
            className="h-full rounded-full bg-[#6B4423] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, progress.must_percent))}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <Button
          variant="outline"
          size="sm"
          onClick={handleOpenReplanFromNow}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>סדר מחדש מהשעה הזו</span>
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => setAddToSprintModalOpen(true)}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>הוסף לספרינט</span>
        </Button>
      </div>
    </div>
  );

  const mainContent = (
    <div className="space-y-4">
      {midweek && (
        <>
          {nowSchoolSuggestion && (
            <NowSchoolHeroCard
              nowSuggestion={nowSchoolSuggestion}
              onStartTask={onStartFocus}
              onAcceptAndStart={handleAcceptAndStartSchoolSuggestion}
              onOpenPlanner={setPlannerBlock}
            />
          )}
          <TodayMidweekSection
            viewModel={todayMidweekModel}
            onStartFocus={onStartFocus}
            onToggleDone={handleToggleTaskDoneWithUndo}
            onEditTask={setEditingTask}
            onOpenSchoolPlanner={setPlannerBlock}
            onNavigateMidweek={() => onNavigateTab('midweek')}
          />
        </>
      )}

      {compactProgressStrip}

      {!midweek && nowSchoolSuggestion ? (
        <NowSchoolHeroCard
          nowSuggestion={nowSchoolSuggestion}
          onStartTask={onStartFocus}
          onAcceptAndStart={handleAcceptAndStartSchoolSuggestion}
          onOpenPlanner={setPlannerBlock}
        />
      ) : activeTask ? (
        <ActiveTaskHeroCard
          task={activeTask}
          morningPeakStart={settings.morning_peak_start}
          onStartFocus={onStartFocus}
          onToggleDone={handleToggleTaskDoneWithUndo}
          onEditTask={setEditingTask}
        />
      ) : allSprintTasksDone ? (
        <Card variant="muted" padding="md" className="border-[#C5D4BC] bg-[#F2F6EE] text-start">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[#4A6B42] mt-0.5" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-[#2E241C]">
                  כל משימות היום הושלמו — מוכן לשלישי!
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm text-[#5E5045]">
                  אפשר לבצע סיכום קצר או להוסיף עוד משימה לספרינט.
                </p>
              </div>
            </div>
            <Button variant="primary" size="sm" onClick={onOpenWrapUp} className="shrink-0">
              <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
              <span>סיכום ספרינט</span>
            </Button>
          </div>
        </Card>
      ) : (
        <section aria-label="מה עושים עכשיו" className="text-start">
          <Card variant="wood" padding="md" className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFFDF9]/90 border border-[#CEB08A] text-[#6B4423]">
                <SprintShoeIcon className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[#6B4423]">מה עושים עכשיו?</p>
                <h2 className="mt-0.5 text-base font-bold text-[#2E241C]">
                  הספרינט ריק כרגע — הוסף משימה להתחלה
                </h2>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="md"
                onClick={() => setAddToSprintModalOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>הוסף לספרינט</span>
              </Button>
              <Button
                variant="outline"
                size="md"
                onClick={() => onNavigateTab('motzash')}
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>תכנון מוצ&quot;ש</span>
              </Button>
            </div>
          </Card>
        </section>
      )}

      {sampleDataBanner}

      {!midweek && todaySchoolBlocks.length > 0 && (
        <TodaySchoolTimeCard
          blocks={todaySchoolBlocks}
          schoolPlans={schoolPlans}
          tasks={tasks}
          onOpenPlanner={setPlannerBlock}
        />
      )}

      {nightGuard.status.phase === 'warning' && !nightGuard.todayLog && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4A77A] bg-[#FBF4EA] px-4 py-3 text-start">
          <div className="flex items-start gap-2.5 min-w-0 sm:flex-1">
            <Moon className="h-4.5 w-4.5 shrink-0 text-[#6B4423] mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-xs sm:text-sm text-[#2E241C] break-words">
              <span className="font-bold">
                שלב נחיתה פעיל (
                <span dir="ltr" className="tabular-nums">
                  {settings.night_guard.warning_time}
                </span>
                ):
              </span>{' '}
              בעוד זמן קצר Safari ונגני הווידאו יינעלו.
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={handleOpenNightScreen}>
            פתח טקס כיבוי
          </Button>
        </div>
      )}

      <UpNextList
        tasks={upNextTasks}
        hasActiveStudioProject={activeSprint.has_active_studio_project}
        onSetActive={(id) => void setActiveAnchorTask(id)}
        onStartFocus={onStartFocus}
        onToggleDone={handleToggleTaskDoneWithUndo}
        onEditTask={setEditingTask}
      />

      {showMidweekBanner && (
        <Card
          variant="accent"
          padding="sm"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-start"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1 text-xs text-[#5E5045]">
            <CalendarClock className="h-4 w-4 text-[#6B4423] shrink-0 mt-0.5" aria-hidden="true" />
            <span className="min-w-0 break-words">
              {allSprintTasksDone
                ? 'משימות הספרינט הושלמו — אפשר להמשיך לחלונות של שלישי–שישי.'
                : 'נמצא באמצע השבוע? עבור לחלונות העבודה של שלישי–שישי.'}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onNavigateTab('midweek')}
            className="shrink-0"
          >
            חלונות שלישי–שישי
          </Button>
        </Card>
      )}

      {bufferTasks.length > 0 && (
        <CollapsibleSection
          title="מקדמה לשבוע הבא"
          icon={<Layers className="h-4 w-4 text-[#9E7623]" aria-hidden="true" />}
          badge={
            <span
              dir="ltr"
              className="rounded-full bg-[#F5E8C7] px-2 py-0.5 text-xs font-semibold text-[#9E7623] tabular-nums"
            >
              {bufferTasks.filter((t) => t.status === 'done').length}/{bufferTasks.length}
            </span>
          }
          defaultOpen={progress.obligation_gate_unlocked}
        >
          <BufferSection
            tasks={bufferTasks}
            mustCompleted={progress.obligation_gate_unlocked}
            onToggleDone={handleToggleTaskDoneWithUndo}
            onStartFocus={onStartFocus}
            onEditTask={setEditingTask}
          />
        </CollapsibleSection>
      )}

      {(bonusTasks.length > 0 || progress.obligation_gate_unlocked) && (
        <CollapsibleSection
          title="פרויקטים אישיים"
          icon={<Lock className="h-4 w-4 text-[#5C5266]" aria-hidden="true" />}
          badge={
            <span
              dir="ltr"
              className="rounded-full bg-[#EAE6EE] px-2 py-0.5 text-xs font-semibold text-[#5C5266] tabular-nums"
            >
              {progress.obligation_gate_unlocked || obligationOverrideActive
                ? 'פתוח'
                : `${remainingMustCount} חובות נותרו`}
            </span>
          }
          defaultOpen={progress.obligation_gate_unlocked || obligationOverrideActive}
        >
          <ObligationGateSection
            progress={progress}
            bonusTasks={bonusTasks}
            overrideActive={obligationOverrideActive}
            onRequestOverride={() => setOverrideModalOpen(true)}
            onRevokeOverride={revokeObligationOverride}
            onToggleDone={handleToggleTaskDoneWithUndo}
            onStartFocus={onStartFocus}
            onEditTask={setEditingTask}
          />
        </CollapsibleSection>
      )}

      <CollapsibleSection
        title="סידורים והערות להמשך היום"
        subtitle={`עד ${settings.daily_home_errands_cap_minutes} דק' סידורים`}
        icon={<Home className="h-4 w-4 text-[#7D6548]" aria-hidden="true" />}
        badge={
          openErrandsOrParkingCount > 0 ? (
            <span
              dir="ltr"
              className="rounded-full bg-[#EFE6D5] px-2 py-0.5 text-xs font-semibold text-[#7D6548] tabular-nums"
            >
              {openErrandsOrParkingCount}
            </span>
          ) : undefined
        }
        defaultOpen={false}
      >
        <ParkingLotBar onAddItem={(text) => addParkingLotItem(text)} />
        <ErrandsChecklist
          embedded
          errands={errands}
          parkingLotItems={parkingLot}
          dailyCapMinutes={settings.daily_home_errands_cap_minutes}
          onToggleTaskDone={handleToggleTaskDoneWithUndo}
          onEditTask={setEditingTask}
          onToggleParkingProcessed={(id) => void toggleParkingLotProcessed(id)}
          onDeleteParkingItem={(id) => void deleteParkingLotItem(id)}
          onPromoteParkingItem={(item) => void handlePromoteParkingItem(item)}
        />
      </CollapsibleSection>

      <CompletedSprintSection
        tasks={completedSprintTasks}
        onUndoComplete={(id) => void toggleTaskDone(id)}
        onEditTask={setEditingTask}
      />

      {showNightGuardCard && (
        <NightGuardCard
          status={nightGuard.status}
          config={settings.night_guard}
          summary={nightSummary}
          todayLog={nightGuard.todayLog}
          onOpenNightScreen={handleOpenNightScreen}
          onOpenNightSettings={handleOpenNightSettings}
          onCancelOverride={cancelNightGuardOverride}
        />
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {calendarReconnectBanner}
      {cloudSyncBanner}
      <CalendarSyncNotice onOpenCalendarSettings={onOpenCalendarSettings} />
      {actionError && (
        <ErrorBanner message={actionError} onDismiss={clearActionError} />
      )}

      {isDesktop ? (
        <div className="grid grid-cols-12 gap-6 items-start">
          <div className="col-span-7 min-w-0">{mainContent}</div>
          <div className="col-span-5 min-w-0 sticky top-20">
            <CalendarView
              embedded
              onStartFocus={onStartFocus}
              onOpenCalendarSettings={onOpenCalendarSettings}
            />
          </div>
        </div>
      ) : (
        mainContent
      )}

      <ObligationOverrideModal
        isOpen={overrideModalOpen}
        remainingMustCount={remainingMustCount}
        onConfirmOverride={() => {
          grantObligationOverride();
          setOverrideModalOpen(false);
        }}
        onClose={() => setOverrideModalOpen(false)}
      />

      <AddToSprintModal
        isOpen={addToSprintModalOpen}
        onClose={() => setAddToSprintModalOpen(false)}
        onOpenTaskBank={() => setTaskBankOpen(true)}
      />

      <TaskBankModal
        isOpen={taskBankOpen}
        onClose={() => setTaskBankOpen(false)}
        addToSprintByDefault={Boolean(activeSprint)}
      />

      <TaskFormModal
        isOpen={addTaskModalOpen}
        onClose={() => setAddTaskModalOpen(false)}
        addToSprintByDefault
      />

      <TaskFormModal
        isOpen={Boolean(editingTask)}
        onClose={() => setEditingTask(null)}
        initialTask={editingTask}
      />

      <ReplanFromNowModal
        isOpen={Boolean(replanPreview)}
        replanResult={replanPreview}
        tasks={tasks}
        applying={applyingReplan}
        onConfirm={() => void handleConfirmReplan()}
        onClose={() => setReplanPreview(null)}
      />

      <ClearSampleDataModal
        isOpen={clearSampleModalOpen}
        onClose={() => setClearSampleModalOpen(false)}
        onConfirm={clearSampleData}
      />

      <SchoolTimePlanner
        block={plannerBlock}
        onClose={() => setPlannerBlock(null)}
        onStartFocus={onStartFocus}
      />

      <UndoToast
        toast={toast}
        onUndo={
          toast?.taskId
            ? () => triggerUndo(tasks, toggleTaskDone)
            : undefined
        }
        onDismiss={dismissToast}
      />
    </div>
  );
}
