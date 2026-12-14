import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Moon,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useNightGuardStatus } from '../../hooks/useNightGuardStatus';
import { isMidweekDay } from '../../lib/dateUtils';
import { getUpNextMorningTasks } from '../../lib/gatekeeperEngine';
import { getWeekNightSummary } from '../../lib/nightGuardEngine';
import { useSprint } from '../../store/SprintContext';
import type { AppTab, Task } from '../../types';
import { CalendarView } from '../calendar/CalendarView';
import { ObligationOverrideModal } from '../modals/ObligationOverrideModal';
import { NightGuardCard } from '../night/NightGuardCard';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../ui/AsyncStateView';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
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
    nightLogs,
    progress,
    activeTask,
    obligationOverrideActive,
    actionError,
    clearActionError,
    reload,
    toggleTaskDone,
    setActiveAnchorTask,
    addParkingLotItem,
    toggleParkingLotProcessed,
    deleteParkingLotItem,
    grantObligationOverride,
    revokeObligationOverride,
    cancelNightGuardOverride,
    loadExampleSprint,
    resetAllData,
  } = useSprint();

  const nightGuard = useNightGuardStatus();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);

  const nightSummary = useMemo(
    () =>
      getWeekNightSummary(nightLogs, settings.night_guard.active_days),
    [nightLogs, settings.night_guard.active_days],
  );
  const midweek = useMemo(() => isMidweekDay(), []);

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

  if (!activeSprint) {
    const openParkingItems = parkingLot.filter((item) => !item.processed);
    return (
      <div className="space-y-5">
        {actionError && (
          <ErrorBanner message={actionError} onDismiss={clearActionError} />
        )}

        {midweek && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#C49A6C]/50 bg-[#FBF4EA] px-4 py-2.5 text-xs sm:text-sm text-[#5E5045]">
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
              <span>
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
                    className="min-w-0 flex-1 text-start hover:underline cursor-pointer"
                  >
                    {item.text}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteParkingLotItem(item.id)}
                    aria-label={`מחק ${item.text}`}
                    className="rounded-lg p-1 text-[#8C7D70] hover:text-[#B44332] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <EmptyState
          icon={<SprintShoeIcon className="h-6 w-6" />}
          title="עדיין לא נבנה ספרינט לשבוע הזה"
          description="התחל את אשף תכנון מוצ״ש כדי לבדוק זמינות ביומן, לבחור את סל המשימות ולנעול את משימת ההזנקה — או טען ספרינט לדוגמה להתנסות מיידית."
          primaryAction={{
            label: 'התחל תכנון מוצ"ש',
            icon: <ClipboardList className="h-4 w-4" aria-hidden="true" />,
            onClick: () => onNavigateTab('motzash'),
          }}
          secondaryAction={{
            label: 'טען ספרינט לדוגמה',
            icon: <Sparkles className="h-4 w-4" aria-hidden="true" />,
            onClick: () => void loadExampleSprint(),
          }}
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
  const showMidweekBanner = allSprintTasksDone || isMidweekDay();
  const remainingMustCount = Math.max(0, progress.must_total - progress.must_done);

  const mainContent = (
    <div className="space-y-5">
      {nightGuard.status.phase === 'warning' && !nightGuard.todayLog && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4A77A] bg-[#FBF4EA] px-4 py-3 text-start">
          <div className="flex items-start gap-2.5 min-w-0">
            <Moon className="h-4.5 w-4.5 shrink-0 text-[#6B4423] mt-0.5" aria-hidden="true" />
            <div className="text-xs sm:text-sm text-[#2E241C]">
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
          <div className="flex items-start gap-2 text-xs text-[#5E5045]">
            <CalendarClock className="h-4 w-4 text-[#6B4423] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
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

      {activeTask ? (
        <ActiveTaskHeroCard
          task={activeTask}
          morningPeakStart={settings.morning_peak_start}
          onStartFocus={onStartFocus}
          onToggleDone={(id) => void toggleTaskDone(id)}
        />
      ) : allSprintTasksDone ? (
        <Card variant="muted" padding="md" className="border-[#C5D4BC] bg-[#F2F6EE] text-start">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[#4A6B42] mt-0.5" aria-hidden="true" />
              <div>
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
        <EmptyState
          icon={<SprintShoeIcon className="h-6 w-6" />}
          title="אין משימה פעילה בספרינט"
          description="בחר משימות מהמחסן או מאשף מוצ״ש כדי לקבוע משימת עוגן לשיא הריכוז."
          primaryAction={{
            label: 'עבור לתכנון מוצ"ש',
            onClick: () => onNavigateTab('motzash'),
          }}
        />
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
    </div>
  );
}
