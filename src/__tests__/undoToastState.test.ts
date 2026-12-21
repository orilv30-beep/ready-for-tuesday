import { describe, expect, it } from 'vitest';
import {
  canUndoDoneTask,
  createInfoToast,
  createUndoDoneToast,
  DEFAULT_UNDO_TOAST_DURATION_MS,
} from '../lib/undoToastState';

describe('undoToastState', () => {
  it('creates an undo-done toast with Hebrew label and 5s default duration', () => {
    const toast = createUndoDoneToast(1, 'task-42');
    expect(toast).toEqual({
      id: 1,
      message: 'בוצע',
      taskId: 'task-42',
      actionLabel: 'בטל',
      durationMs: DEFAULT_UNDO_TOAST_DURATION_MS,
    });
    expect(toast.durationMs).toBe(5000);
  });

  it('creates an info toast without undo action', () => {
    const toast = createInfoToast(2, '3 משימות סודרו מחדש בהצלחה');
    expect(toast.message).toBe('3 משימות סודרו מחדש בהצלחה');
    expect(toast.taskId).toBeUndefined();
    expect(toast.actionLabel).toBeUndefined();
    expect(toast.durationMs).toBe(5000);
  });

  it('only allows undo when the task still exists and has status done', () => {
    const tasks = [
      { id: 't-done', status: 'done' },
      { id: 't-open', status: 'planned' },
      { id: 't-progress', status: 'in_progress' },
    ];

    expect(canUndoDoneTask('t-done', tasks)).toBe(true);
    expect(canUndoDoneTask('t-open', tasks)).toBe(false);
    expect(canUndoDoneTask('t-progress', tasks)).toBe(false);
    expect(canUndoDoneTask('t-missing', tasks)).toBe(false);
    expect(canUndoDoneTask(undefined, tasks)).toBe(false);
  });
});
