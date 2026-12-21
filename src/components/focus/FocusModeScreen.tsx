import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { useFocusTimer } from '../../hooks/useFocusTimer';
import { useVisibilityGuard } from '../../hooks/useVisibilityGuard';
import { useWakeLock } from '../../hooks/useWakeLock';
import {
  notifyFocusComplete,
  playFocusCompleteChime,
  unlockFocusAudio,
  vibrateFocusComplete,
} from '../../lib/focusAudio';
import { useSprint } from '../../store/SprintContext';
import { EmptyState, ErrorBanner } from '../ui/AsyncStateView';
import { DistractionReturnBanner } from './DistractionReturnBanner';
import { EarlyExitConfirmModal } from './EarlyExitConfirmModal';
import { FocusParkingLot } from './FocusParkingLot';
import { FocusPushPrompt } from './FocusPushPrompt';
import { FocusTaskCard } from './FocusTaskCard';
import { FocusTopBar } from './FocusTopBar';
import { HardStopModal } from './HardStopModal';
import { WoodTimerRing } from './WoodTimerRing';

export interface FocusModeScreenProps {
  onMinimize: () => void;
}

export function FocusModeScreen({ onMinimize }: FocusModeScreenProps) {
  const {
    activeSprint,
    activeFocusSession,
    tasks,
    parkingLot,
    settings,
    actionError,
    clearActionError,
    updateSettings,
    pauseFocusSession,
    resumeFocusSession,
    extendFocusSession,
    adjustFocusSessionMinutes,
    recordFocusBreak,
    toggleFocusFirstStepDone,
    finishFocusSession,
    exitFocusTemporarily,
    addParkingLotItem,
  } = useSprint();

  const timer = useFocusTimer(activeFocusSession);
  const leftWhileRunningRef = useRef(false);
  const suppressGuardUntilRef = useRef(0);
  const alertedKeyRef = useRef<string | null>(null);
  const isPausedRef = useRef(timer.isPaused);
  isPausedRef.current = timer.isPaused;
  const [showDistractionBanner, setShowDistractionBanner] = useState(false);
  const [earlyExitConfirmOpen, setEarlyExitConfirmOpen] = useState(false);

  const keepScreenAwake = settings.focus_keep_screen_awake !== false;
  const soundEnabled = settings.focus_sound_enabled !== false;
  const pauseOnLeave = Boolean(settings.focus_pause_on_leave);

  const wakeLock = useWakeLock(
    Boolean(
      activeFocusSession &&
        keepScreenAwake &&
        !timer.isPaused &&
        !timer.isHardStopReached,
    ),
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const focusTask = activeFocusSession
    ? tasks.find((t) => t.id === activeFocusSession.task_id) ?? null
    : null;

  // Chime + vibrate + local notification once when timer reaches 00:00
  useEffect(() => {
    if (!activeFocusSession || !focusTask || !timer.isHardStopReached) {
      return;
    }
    const alertKey = `${activeFocusSession.id}:${activeFocusSession.extensions_used}`;
    if (alertedKeyRef.current === alertKey) {
      return;
    }
    alertedKeyRef.current = alertKey;
    if (soundEnabled) {
      playFocusCompleteChime();
    }
    vibrateFocusComplete();
    void notifyFocusComplete(focusTask.title, activeFocusSession.id);
  }, [activeFocusSession, focusTask, timer.isHardStopReached, soundEnabled]);

  const handleLeaveTab = useCallback(() => {
    if (isPausedRef.current || Date.now() < suppressGuardUntilRef.current) {
      return;
    }
    leftWhileRunningRef.current = true;
    void recordFocusBreak();
  }, [recordFocusBreak]);

  const handleReturnTab = useCallback(() => {
    if (leftWhileRunningRef.current) {
      leftWhileRunningRef.current = false;
      setShowDistractionBanner(true);
    }
  }, []);

  useVisibilityGuard({
    enabled: Boolean(
      activeFocusSession && !timer.isHardStopReached && pauseOnLeave,
    ),
    onLeave: handleLeaveTab,
    onReturn: handleReturnTab,
  });

  if (!activeFocusSession || !focusTask) {
    return (
      <div className="min-h-dvh bg-focus-studio flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Lock className="h-6 w-6" aria-hidden="true" />}
            title="לא נבחרה משימה למיקוד"
            description="חזור למסך היום כדי לבחור משימה ולהתחיל סשן פוקוס."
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
        keepScreenAwake={keepScreenAwake}
        wakeLockSupported={wakeLock.isSupported}
        wakeLockActive={wakeLock.isActive}
        soundEnabled={soundEnabled}
        onMinimize={onMinimize}
        onToggleKeepAwake={() =>
          void updateSettings({ focus_keep_screen_awake: !keepScreenAwake })
        }
        onToggleSound={() =>
          void updateSettings({ focus_sound_enabled: !soundEnabled })
        }
      />

      <main className="flex-1 mx-auto w-full max-w-lg px-4 py-3 sm:py-5 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col justify-between gap-3 sm:gap-4 animate-surface-in">
        <div className="space-y-3 sm:space-y-4">
          {actionError && (
            <ErrorBanner message={actionError} onDismiss={clearActionError} />
          )}

          {showDistractionBanner && (
            <DistractionReturnBanner
              breaksCount={activeFocusSession.focus_breaks_count}
              onResume={() => {
                unlockFocusAudio();
                setShowDistractionBanner(false);
                void resumeFocusSession();
              }}
              onDismiss={() => setShowDistractionBanner(false)}
            />
          )}

          <div className="text-center px-1">
            <h1 className="text-lg sm:text-xl font-bold text-[#2E241C] leading-snug break-words">
              {focusTask.title}
            </h1>
          </div>

          <WoodTimerRing
            remainingSeconds={timer.remainingSeconds}
            totalSeconds={timer.totalSeconds}
            isPaused={timer.isPaused}
            osFocusShortcutUrl={settings.os_focus_shortcut_url}
            onComplete={() =>
              void finishFocusSession('completed', timer.elapsedMinutes)
            }
            onPause={() => void pauseFocusSession()}
            onResume={() => {
              unlockFocusAudio();
              void resumeFocusSession();
            }}
            onAdjustMinutes={(delta) => {
              unlockFocusAudio();
              void adjustFocusSessionMinutes(delta);
            }}
            onShortcutClick={() => {
              suppressGuardUntilRef.current = Date.now() + 5_000;
            }}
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

          <FocusPushPrompt
            session={activeFocusSession}
            taskTitle={focusTask.title}
          />
        </div>

        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => setEarlyExitConfirmOpen(true)}
            className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-xs font-medium text-[#8C7D70] hover:bg-[#EFE4D2]/70 hover:text-[#2E241C] transition-colors cursor-pointer"
          >
            סיים סשן מוקדם וחזור
          </button>
        </div>
      </main>

      <EarlyExitConfirmModal
        isOpen={earlyExitConfirmOpen && !timer.isHardStopReached}
        taskTitle={focusTask.title}
        elapsedMinutes={timer.elapsedMinutes}
        onContinueFocus={() => setEarlyExitConfirmOpen(false)}
        onConfirmExit={() => {
          setEarlyExitConfirmOpen(false);
          void exitFocusTemporarily();
        }}
      />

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
