import type { Task } from '../types';

/**
 * מחזיר משימות משובצות שטרם סונכרנו ל-Google Calendar (ללא google_event_id),
 * לא הושלמו, ושהסיום שלהן לא לפני תחילת היום הנוכחי (ללא העלאת עבר).
 */
export function getUnsyncedScheduledTasks(
  tasks: readonly Task[],
  now: Date = new Date(),
): Task[] {
  const startOfTodayMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0,
  ).getTime();

  return tasks
    .filter((task) => {
      if (task.status === 'done') {
        return false;
      }
      if (task.google_event_id) {
        return false;
      }
      if (!task.scheduled_start || !task.scheduled_end) {
        return false;
      }
      const startMs = new Date(task.scheduled_start).getTime();
      const endMs = new Date(task.scheduled_end).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
        return false;
      }
      return endMs >= startOfTodayMs;
    })
    .sort((a, b) => {
      const aMs = new Date(a.scheduled_start!).getTime();
      const bMs = new Date(b.scheduled_start!).getTime();
      if (aMs !== bMs) {
        return aMs - bMs;
      }
      return a.id.localeCompare(b.id);
    });
}

export function formatCalendarBlockSyncErrorMessage(
  failedCount: number,
  isDisconnected: boolean,
): string {
  const count = Math.max(1, Math.floor(failedCount));
  if (isDisconnected) {
    return count === 1
      ? 'לא הצלחנו לעדכן את היומן בבלוק אחד (היומן לא מחובר). הלו"ז נשמר באפליקציה.'
      : `לא הצלחנו לעדכן את היומן ב-${count} בלוקים (היומן לא מחובר). הלו"ז נשמר באפליקציה.`;
  }
  return count === 1
    ? 'לא הצלחנו לעדכן את היומן בבלוק אחד. הלו"ז נשמר באפליקציה.'
    : `לא הצלחנו לעדכן את היומן ב-${count} בלוקים. הלו"ז נשמר באפליקציה.`;
}

export function formatBlocksUploadedMessage(uploadedCount: number): string {
  const count = Math.max(0, Math.floor(uploadedCount));
  if (count === 1) {
    return 'הועלה בלוק אחד ליומן';
  }
  return `הועלו ${count} בלוקים ליומן`;
}
