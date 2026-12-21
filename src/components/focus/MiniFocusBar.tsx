import { useEffect } from 'react';
import { Check, Maximize2, Pause, Play } from 'lucide-react';
import { useFocusTimer } from '../../hooks/useFocusTimer';
import { formatCountdown } from '../../lib/dateUtils';
import { unlockFocusAudio } from '../../lib/focusAudio';
import { useSprint } from '../../store/SprintContext';

export interface MiniFocusBarProps {
  onExpand: () => void;
}

export function MiniFocusBar({ onExpand }: MiniFocusBarProps) {
  const {
    activeFocusSession,
    tasks,
    pauseFocusSession,
    resumeFocusSession,
    finishFocusSession,
  } = useSprint();

  const timer = useFocusTimer(activeFocusSession);
  const task = activeFocusSession
    ? tasks.find((t) => t.id === activeFocusSession.task_id) ?? null
    : null;

  // Auto-expand when time runs out so the Hard Stop modal is immediately visible
  useEffect(() => {
    if (timer.isHardStopReached && activeFocusSession) {
      onExpand();
    }
  }, [timer.isHardStopReached, activeFocusSession, onExpand]);

  if (!activeFocusSession || !task) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="טיימר פוקוס פעיל"
      className="fixed inset-x-3 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] lg:bottom-5 lg:inset-x-auto lg:left-[calc(50%-8rem)] lg:-translate-x-1/2 lg:w-[min(32rem,calc(100vw-18rem))] z-40 rounded-2xl border border-[#C49A6C] bg-[#3E2412]/96 text-[#FAF5EC] shadow-[0_10px_28px_rgba(42,24,10,0.36)] backdrop-blur-md px-3 py-2 flex items-center gap-2.5"
    >
      <button
        type="button"
        onClick={onExpand}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-start cursor-pointer min-h-11"
        aria-label="פתח מצב פוקוס מלא"
      >
        <span
          className={[
            'h-2.5 w-2.5 rounded-full shrink-0',
            timer.isPaused ? 'bg-[#C49A6C]' : 'bg-[#94C973] animate-pulse',
          ].join(' ')}
          aria-hidden="true"
        />
        <span
          dir="ltr"
          className="text-base font-bold tabular-nums tracking-tight shrink-0 text-[#F5E8C7]"
        >
          {formatCountdown(timer.remainingSeconds)}
        </span>
        <span className="min-w-0 flex-1 text-xs font-medium truncate text-[#FAF5EC]/90">
          {task.title}
        </span>
      </button>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (timer.isPaused) {
              unlockFocusAudio();
              void resumeFocusSession();
            } else {
              void pauseFocusSession();
            }
          }}
          aria-label={timer.isPaused ? 'המשך טיימר' : 'השהה טיימר'}
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/12 hover:bg-white/22 text-[#FAF5EC] transition-colors cursor-pointer"
        >
          {timer.isPaused ? (
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          ) : (
            <Pause className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() =>
            void finishFocusSession('completed', timer.elapsedMinutes)
          }
          aria-label="סיימתי משימה"
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#4A6B42] hover:bg-[#5B8151] text-white transition-colors cursor-pointer"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onExpand}
          aria-label="הגדל מסך פוקוס"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-[#E5C69A] hover:bg-white/12 transition-colors cursor-pointer"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
