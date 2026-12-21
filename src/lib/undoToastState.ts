export interface UndoToastItem {
  id: number;
  message: string;
  taskId?: string;
  actionLabel?: string;
  durationMs: number;
}

export const DEFAULT_UNDO_TOAST_DURATION_MS = 5000;

export function createUndoDoneToast(
  id: number,
  taskId: string,
  durationMs: number = DEFAULT_UNDO_TOAST_DURATION_MS,
): UndoToastItem {
  return {
    id,
    message: 'בוצע',
    taskId,
    actionLabel: 'בטל',
    durationMs,
  };
}

export function createInfoToast(
  id: number,
  message: string,
  durationMs: number = DEFAULT_UNDO_TOAST_DURATION_MS,
): UndoToastItem {
  return {
    id,
    message,
    durationMs,
  };
}

export function canUndoDoneTask(
  taskId: string | undefined,
  tasks: ReadonlyArray<{ id: string; status: string }>,
): boolean {
  if (!taskId) {
    return false;
  }
  const target = tasks.find((task) => task.id === taskId);
  return Boolean(target && target.status === 'done');
}
