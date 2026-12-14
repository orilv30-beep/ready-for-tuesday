import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Moon,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useNightGuardStatus } from '../../hooks/useNightGuardStatus';
import { formatLastUpdatedHebrew, isMidweekDay } from '../../lib/dateUtils';
import { getUpNextMorningTasks } from '../../lib/gatekeeperEngine';
import { getWeekNightSummary } from '../../lib/nightGuardEngine';
import {
  getNowSchoolSuggestion,
  getSchoolTaskBlocksForDate,
  type NowSchoolSuggestion,
} from '../../lib/schoolTimeEngine';
import { getVisibleBankItems } from '../../lib/taskBankEngine';
import { getLocalDateIso, getMsUntilNextMinute } from '../../lib/timelineUtils';
import { useSprint } from '../../store/SprintContext';
import type { AppTab, SchoolTaskBlock, Task } from '../../types';
import { CalendarView } from '../calendar/CalendarView';
import { ClearSampleDataModal } from '../modals/ClearSampleDataModal';
import { ObligationOverrideModal } from '../modals/ObligationOverrideModal';
import { TaskFormModal } from '../modals/TaskFormModal';
import { NightGuardCard } from '../night/NightGuardCard';
import { NowSchoolHeroCard } from '../school/NowSchoolHeroCard';
import { SchoolTimePlanner } from '../school/SchoolTimePlanner';
import { TodaySchoolTimeCard } from '../school/TodaySchoolTimeCard';
import { ErrorBanner, LoadingSkeleton } from '../ui/AsyncStateView';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { SampleBadge } from '../ui/SampleBadge';
import { SprintShoeIcon } from '../ui/SprintShoeIcon';
import { ActiveTaskHeroCard } from './ActiveTaskHeroCard';
import { BufferSection } from './BufferSection';
import { ErrandsChecklist } from './ErrandsChecklist';
import { ObligationGateSection } from './ObligationGateSection';
import { ParkingLotBar } from './ParkingLotBar';
import { SprintProgressPair } from './SprintProgressPair';
import { UpNextList } from './UpNextList';

export interface TodayViewProps {
  onNavigateTab: (tab: AppTab) => void;
  onStartFocus: (taskId: string) => void;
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
    progress,
    activeTask,
    hasSampleData,
    obligationOverrideActive,
    actionError,
    clearActionError,
    reload,
    reconnectGoogleCalendar,
    toggleTaskDone,
    setActiveAnchorTask,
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
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [addTaskModalOpen, setAddTaskModalOpen] = useState(false);
  const [clearSampleModalOpen, setClearSampleModalOpen] = useState(false);
  const [reconnectingCalendar, setReconnectingCalendar] = useState(false);
  const [plannerBlock, setPlannerBlock] = useState<SchoolTaskBlock | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let timeoutId: number | undefined;
    const tick = () => {
      const current = new Date();
      setNow(current);
      timeoutId = window.setTimeout(tick, getMsUntilNextMinute(current));
    };
    timeoutId = window.setTimeout(tick, getMsUntilNextMinute(new Date()));

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const nightSummary = useMemo(
    () => getWeekNightSummary(nightLogs, settings.night_guard.active_days),
    [nightLogs, settings.night_guard.active_days],
  );
  const midweek = useMemo(() => isMidweekDay(now), [now]);

  const todayLocalDateIso = getLocalDateIso(now);
  const todaySchoolBlocks = useMemo(
    () => getSchoolTaskBlocksForDate(todayLocalDateIso, settings, externalEvents),
    [todayLocalDateIso, settings, externalEvents],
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

  const cachedLastUpdatedLabel = formatLastUpdatedHebrew(
    calendarSync.last_synced_at,
  );

  const calendarReconnectBanner =
    calendarSync.status === 'needs_reconnect' ? (
      <div
        role="status"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#D4A77A] bg-[#FBF4EA] p-4 text-start shadow-xs"
      >
        <div className="space-y-1 min-w-0">
          <p className="text-sm sm:text-base font-bold text-[#2E241C]">
            החיבור ליומן פג, לחץ להתחבר מחדש
          </p>
          {cachedLastUpdatedLabel && (
            <p className="text-xs text-[#5E5045]">
              מוצגים אירועים שמורים • {cachedLastUpdatedLabel}
            </p>
          )}
        </div>
        <Button
          variant="primary"
          size="lg"
          loading={reconnectingCalendar}
          onClick={handleReconnectCalendar}
          className="w-full sm:w-auto shrink-0"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>התחבר מחדש ליומן</span>
        </Button>
      </div>
    ) : null;

  const sampleDataBanner = hasSampleData ? (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#D4B483] bg-[#FDF6E7] px-4 py-2.5 text-start">
      <div className="flex items-center gap-2 min-w-0 sm:flex-1">
        <SampleBadge />
        <span className="text-xs text-[#5E5045] min-w-0 break-words">
          מוצגים נתוני דוגמה להתנסות. ניתן להסיר אותם בלחיצה אחת בלי לפגוע במשימות שלך.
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
      <div className="space-y-5">
        {calendarReconnectBanner}
        {actionError && (
          <ErrorBanner message={actionError} onDismiss={clearActionError} />
        )}

        {/* FIRST ON SCREEN: What to do now / Clear CTA above Night Guard, streak, and parking lot */}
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
                  {midweek
                    ? 'אין ספרינט פעיל כרגע — אפשר לתכנן חלונות יום או להכין את מוצ״ש'
                    : 'עדיין לא נבנה ספרינט לשבוע הזה'}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#5E5045] leading-relaxed">
                  {openBacklogCount > 0
                    ? `יש לך ${openBacklogCount} משימות פתוחות במחסן. פתח את אשף מוצ״ש כדי לבחור סל ולנעול משימת הזנקה, או הוסף משימה חדשה.`
                    : 'התחל את אשף תכנון מוצ״ש כדי לבחור את סל המשימות ולנעול משימת הזנקה, או הוסף משימה ראשונה עכשיו.'}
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
                <span>התחל תכנון מוצ&quot;ש</span>
              </Button>

              <Button
                variant="outline"
                size="md"
                onClick={() => setAddTaskModalOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>הוסף משימה</span>
              </Button>

              {midweek && (
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => onNavigateTab('midweek')}
                >
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  <span>חלונות העבודה (שלישי–שישי)</span>
                </Button>
              )}

              {!hasSampleData && tasks.length === 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void loadExampleSprint()}
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>טען ספרינט לדוגמה</span>
                </Button>
              )}
            </div>
          </Card>
        </section>
        )}

        <TodaySchoolTimeCard
          blocks={todaySchoolBlocks}
          schoolPlans={schoolPlans}
          tasks={tasks}
          onOpenPlanner={setPlannerBlock}
        />

        {sampleDataBanner}

        {midweek && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#C49A6C]/50 bg-[#FBF4EA] px-4 py-2.5 text-xs sm:text-sm text-[#5E5045]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Moon className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
              <span className="min-w-0 break-words">
                <strong className="text-[#2E241C]">מצב אמצע שבוע:</strong> שומר הלילה ומגרסת ההסחות פעילים ושומרים מחשבות למוצ&quot;ש.
              </span>
            </div>
          </div>
        )}

        <NightGuardCard
          status={nightGuard.status}
          config={settings.night_guard}
          summary={nightSummary}
          todayLog={nightGuard.todayLog}
          onOpenNightScreen={handleOpenNightScreen}
          onOpenNightSettings={handleOpenNightSettings}
          onCancelOverride={cancelNightGuardOverride}
        />

        <ParkingLotBar onAddItem={(text) => addParkingLotItem(text)} />

        {openParkingItems.length > 0 && (
          <Card variant="default" padding="md" className="space-y-2.5 text-start">
            <h3 className="text-xs sm:text-sm font-bold text-[#2E241C]">
              פריטים שמחכים לספרינט מוצ&quot;ש ({openParkingItems.length})
            </h3>
            <ul className="space-y-1.5">
              {openParkingItems.slice(0, 6).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E2D6C5]/70 bg-[#FAF6F0] px-3 py-2 text-xs text-[#2E241C]"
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
          </Card>
        )}

        <TaskFormModal
          isOpen={addTaskModalOpen}
          onClose={() => setAddTaskModalOpen(false)}
          addToSprintByDefault={false}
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
      </div>
    );
  }

  const sprintTasks = tasks.filter((t) => t.sprint_id === activeSprint.id);
  const upNextTasks = getUpNextMorningTasks(
    tasks,
    activeSprint,
    activeTask?.id ?? null,
    3,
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

  const mainContent = (
    <div className="space-y-5">
      {/* FIRST ON SCREEN: Active task hero card OR clear "what to do now" CTA */}
      {nowSchoolSuggestion ? (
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
          onToggleDone={(id) => void toggleTaskDone(id)}
        />
      ) : allSprintTasksDone ? (
        <Card variant="muted" padding="md" className="border-[#C5D4BC] bg-[#F2F6EE] text-start">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[#4A6B42] mt-0.5" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-[#2E241C]">
                  כל משימות היום הושלמו – מוכן לשלישי!
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm text-[#5E5045]">
                  אפשר לבצע סיכום ספרינט קצר ולהתכונן לשבוע החדש בראש שקט.
                </p>
              </div>
            </div>
            <Button variant="primary" size="sm" onClick={onOpenWrapUp} className="shrink-0">
              <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
              <span>סיכום שני בערב</span>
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
                  תוכנית היום ריקה — בחר או הוסף משימה להתחלה
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#5E5045] leading-relaxed">
                  הוסף משימה לספרינט או פתח את אשף תכנון מוצ&quot;ש כדי לקבוע משימת עוגן לשיא הריכוז.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="md"
                onClick={() => setAddTaskModalOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>הוסף משימה לספרינט</span>
              </Button>
              <Button
                variant="outline"
                size="md"
                onClick={() => onNavigateTab('motzash')}
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>עבור לתכנון מוצ&quot;ש</span>
              </Button>
            </div>
          </Card>
        </section>
      )}

      {sampleDataBanner}

      <TodaySchoolTimeCard
        blocks={todaySchoolBlocks}
        schoolPlans={schoolPlans}
        tasks={tasks}
        onOpenPlanner={setPlannerBlock}
      />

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

      <SprintProgressPair progress={progress} />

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
                ? 'משימות הספרינט הושלמו — אפשר לנצל חלונות פנויים בהמשך השבוע בלי להעמיס על הערב.'
                : 'נמצא באמצע השבוע? אפשר לעבור לחלונות העבודה הרגועים של שלישי–שישי.'}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onNavigateTab('midweek')}
            className="shrink-0"
          >
            מעבר לחלונות העבודה של שלישי–שישי
          </Button>
        </Card>
      )}

      <UpNextList
        tasks={upNextTasks}
        hasActiveStudioProject={activeSprint.has_active_studio_project}
        onSetActive={(id) => void setActiveAnchorTask(id)}
        onStartFocus={onStartFocus}
        onToggleDone={(id) => void toggleTaskDone(id)}
      />

      <BufferSection
        tasks={bufferTasks}
        mustCompleted={progress.obligation_gate_unlocked}
        onToggleDone={(id) => void toggleTaskDone(id)}
        onStartFocus={onStartFocus}
      />

      <ObligationGateSection
        progress={progress}
        bonusTasks={bonusTasks}
        overrideActive={obligationOverrideActive}
        onRequestOverride={() => setOverrideModalOpen(true)}
        onRevokeOverride={revokeObligationOverride}
        onToggleDone={(id) => void toggleTaskDone(id)}
        onStartFocus={onStartFocus}
      />

      <ErrandsChecklist
        errands={errands}
        parkingLotItems={parkingLot}
        dailyCapMinutes={settings.daily_home_errands_cap_minutes}
        onToggleTaskDone={(id) => void toggleTaskDone(id)}
        onToggleParkingProcessed={(id) => void toggleParkingLotProcessed(id)}
        onDeleteParkingItem={(id) => void deleteParkingLotItem(id)}
      />

      <ParkingLotBar onAddItem={(text) => addParkingLotItem(text)} />

      <NightGuardCard
        status={nightGuard.status}
        config={settings.night_guard}
        summary={nightSummary}
        todayLog={nightGuard.todayLog}
        onOpenNightScreen={handleOpenNightScreen}
        onOpenNightSettings={handleOpenNightSettings}
        onCancelOverride={cancelNightGuardOverride}
      />
    </div>
  );

  return (
    <div className="space-y-4">
      {calendarReconnectBanner}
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

      <TaskFormModal
        isOpen={addTaskModalOpen}
        onClose={() => setAddTaskModalOpen(false)}
        addToSprintByDefault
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
    </div>
  );
}
