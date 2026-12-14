import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { useFocusTimer } from '../../hooks/useFocusTimer';
import { useVisibilityGuard } from '../../hooks/useVisibilityGuard';
import { useSprint } from '../../store/SprintContext';
import { EmptyState, ErrorBanner } from '../ui/AsyncStateView';
import { SprintShoeIcon } from '../ui/SprintShoeIcon';
import { DistractionReturnBanner } from './DistractionReturnBanner';
import { FocusParkingLot } from './FocusParkingLot';
import { FocusTaskCard } from './FocusTaskCard';
import { FocusTopBar } from './FocusTopBar';
import { HardStopModal } from './HardStopModal';
import { WoodTimerRing } from './WoodTimerRing';

export function FocusModeScreen() {
  const {
    activeSprint,
    activeFocusSession,
    tasks,
    parkingLot,
    settings,
    actionError,
    clearActionError,
    pauseFocusSession,
    resumeFocusSession,
    extendFocusSession,
    recordFocusBreak,
    toggleFocusFirstStepDone,
    finishFocusSession,
    exitFocusTemporarily,
    addParkingLotItem,
  } = useSprint();

  const timer = useFocusTimer(activeFocusSession);
  const leftWhileRunningRef = useRef(false);
  const isPausedRef = useRef(timer.isPaused);
  isPausedRef.current = timer.isPaused;
  const [showDistractionBanner, setShowDistractionBanner] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleLeaveTab = useCallback(() => {
    if (isPausedRef.current) {
      return;
    }
    leftWhileRunningRef.current = true;
    void pauseFocusSession();
    void recordFocusBreak();
  }, [pauseFocusSession, recordFocusBreak]);

  const handleReturnTab = useCallback(() => {
    if (leftWhileRunningRef.current) {
      leftWhileRunningRef.current = false;
      setShowDistractionBanner(true);
    }
  }, []);

  useVisibilityGuard({
    enabled: Boolean(activeFocusSession && !timer.isHardStopReached),
    onLeave: handleLeaveTab,
    onReturn: handleReturnTab,
  });

  const focusTask = activeFocusSession
    ? tasks.find((t) => t.id === activeFocusSession.task_id) ?? null
    : null;

  if (!activeFocusSession || !focusTask) {
    return (
      <div className="min-h-dvh bg-focus-studio flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Lock className="h-6 w-6" aria-hidden="true" />}
            title="לא נבחרה משימה למיקוד"
            description="חזור למסך היום כדי לבחור משימה ולהתחיל סשן פוקוס נעול."
            primaryAction={{
              label: 'חזרה למסך היום',
              onClick: () => void exitFocusTemporarily(),
            }}
          />
        </div>
      </div>
    );
  }

  const sprintTasks = activeSprint
    ? tasks.filter((t) => t.sprint_id === activeSprint.id)
    : tasks;
  const totalCount = Math.max(1, sprintTasks.length);
  const taskIdx = sprintTasks.findIndex((t) => t.id === focusTask.id);
  const currentIndex = taskIdx >= 0 ? taskIdx + 1 : 1;
  const sessionCapturedCount = parkingLot.filter(
    (item) => item.captured_during_task_id === focusTask.id,
  ).length;

  return (
    <div className="min-h-dvh bg-focus-studio text-[#2E241C] flex flex-col">
      <FocusTopBar
        hat={focusTask.hat}
        currentIndex={currentIndex}
        totalCount={totalCount}
        onExitTemporarily={() => void exitFocusTemporarily()}
      />

      <main className="flex-1 mx-auto w-full max-w-xl px-4 py-3 sm:py-5 space-y-4 sm:space-y-5 flex flex-col justify-between animate-surface-in">
        <div className="space-y-4 sm:space-y-5">
          {actionError && (
            <ErrorBanner message={actionError} onDismiss={clearActionError} />
          )}

          {showDistractionBanner && (
            <DistractionReturnBanner
              breaksCount={activeFocusSession.focus_breaks_count}
              onResume={() => {
                setShowDistractionBanner(false);
                void resumeFocusSession();
              }}
              onDismiss={() => setShowDistractionBanner(false)}
            />
          )}

          <WoodTimerRing
            remainingSeconds={timer.remainingSeconds}
            totalSeconds={timer.totalSeconds}
            isPaused={timer.isPaused}
            osFocusShortcutUrl={settings.os_focus_shortcut_url}
            onComplete={() =>
              void finishFocusSession('completed', timer.elapsedMinutes)
            }
            onPause={() => void pauseFocusSession()}
            onResume={() => void resumeFocusSession()}
          />

          <FocusTaskCard
            task={focusTask}
            firstStepDone={Boolean(activeFocusSession.first_step_done)}
            onToggleFirstStep={() => void toggleFocusFirstStepDone()}
          />

          <FocusParkingLot
            taskId={focusTask.id}
            capturedCount={sessionCapturedCount}
            onCapture={(text, taskId) => addParkingLotItem(text, taskId)}
          />
        </div>

        <footer className="pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] text-center space-y-2.5">
          <div className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DECBB4] bg-[#FFFDF9]/90 px-4 py-2 text-xs text-[#5E5045] shadow-2xs">
            <span>אתה בשיא הריכוז. רק המשימה הזו קיימת עכשיו.</span>
            <SprintShoeIcon className="h-4 w-4 text-[#6B4423] shrink-0" />
          </div>

          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#8C7D70]">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>מצב פוקוס נעול</span>
          </div>
        </footer>
      </main>

      <HardStopModal
        isOpen={timer.isHardStopReached}
        taskTitle={focusTask.title}
        canExtend={timer.canExtend}
        elapsedMinutes={timer.elapsedMinutes}
        onComplete={() =>
          void finishFocusSession('completed', timer.elapsedMinutes)
        }
        onExtend15={() => void extendFocusSession()}
        onStopAtLimit={() =>
          void finishFocusSession('stopped_at_limit', timer.elapsedMinutes)
        }
      />
    </div>
  );
}
