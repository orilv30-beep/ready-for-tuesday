import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canUndoDoneTask,
  createInfoToast,
  createUndoDoneToast,
  DEFAULT_UNDO_TOAST_DURATION_MS,
  type UndoToastItem,
} from '../lib/undoToastState';

export function useUndoToast() {
  const [toast, setToast] = useState<UndoToastItem | null>(null);
  const nextIdRef = useRef(1);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    setToast(null);
  }, [clearTimer]);

  const scheduleToast = useCallback(
    (item: UndoToastItem) => {
      clearTimer();
      setToast(item);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setToast((current) => (current?.id === item.id ? null : current));
      }, item.durationMs);
    },
    [clearTimer],
  );

  const showUndoDone = useCallback(
    (taskId: string, durationMs = DEFAULT_UNDO_TOAST_DURATION_MS) => {
      const id = nextIdRef.current++;
      scheduleToast(createUndoDoneToast(id, taskId, durationMs));
    },
    [scheduleToast],
  );

  const showMessage = useCallback(
    (message: string, durationMs = DEFAULT_UNDO_TOAST_DURATION_MS) => {
      const id = nextIdRef.current++;
      scheduleToast(createInfoToast(id, message, durationMs));
    },
    [scheduleToast],
  );

  const triggerUndo = useCallback(
    (
      tasks: ReadonlyArray<{ id: string; status: string }>,
      onUndoTask: (taskId: string) => void | Promise<void>,
    ) => {
      const currentTaskId = toast?.taskId;
      dismiss();
      if (canUndoDoneTask(currentTaskId, tasks) && currentTaskId) {
        void onUndoTask(currentTaskId);
      }
    },
    [toast, dismiss],
  );

  useEffect(() => clearTimer, [clearTimer]);

  return {
    toast,
    showUndoDone,
    showMessage,
    dismiss,
    triggerUndo,
  };
}
