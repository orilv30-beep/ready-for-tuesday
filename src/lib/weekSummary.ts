import type { Task, WeeklySprint } from '../types';
import { HAT_META } from './constants';
import { formatTime24h } from './dateUtils';

export const WEEK_SUMMARY_EVENT_SUMMARY = 'משימות השבוע – מוכן לשלישי';
export const ROLLED_OVER_STATUS_LABEL = '↩️ לא הושלם – חזר לבנק';

const HEBREW_DAY_NAMES = [
  'ראשון',
  'שני',
  'שלישי',
  'רביעי',
  'חמישי',
  'שישי',
  'שבת',
] as const;

export interface WeekSummaryEventPayload {
  summary: string;
  description: string;
  start: { date: string };
  end: { date: string };
  transparency: 'transparent';
  extendedProperties: {
    private: {
      rft_kind: 'week_summary';
      rft_sprint_id: string;
    };
  };
}

function pad2(value: number): string {
  return String(Math.floor(value)).padStart(2, '0');
}

function parseIsoDateParts(dateIso: string): [number, number, number] {
  const datePart = dateIso.slice(0, 10);
  const parts = datePart.split('-').map(Number);
  const year = Number.isFinite(parts[0]) ? parts[0]! : 2026;
  const month = Number.isFinite(parts[1]) ? parts[1]! : 1;
  const day = Number.isFinite(parts[2]) ? parts[2]! : 1;
  return [year, month, day];
}

function normalizeIsoDate(dateIso: string): string {
  const [year, month, day] = parseIsoDateParts(dateIso);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function addLocalDaysIso(dateIso: string, deltaDays: number): string {
  const [year, month, day] = parseIsoDateParts(dateIso);
  const local = new Date(year, month - 1, day + deltaDays);
  return `${local.getFullYear()}-${pad2(local.getMonth() + 1)}-${pad2(local.getDate())}`;
}

function formatDdMmYyyyFromIso(dateIso: string): string {
  const [year, month, day] = parseIsoDateParts(dateIso);
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

function formatLocalDateTimeDdMmYyyyHm(date: Date): string {
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function isTaskInWeekSummary(task: Task, sprintId: string): boolean {
  return (
    task.sprint_id === sprintId || task.rolled_from_sprint_id === sprintId
  );
}

function isRolledOutOfSprint(task: Task, sprintId: string): boolean {
  return (
    task.sprint_id !== sprintId && task.rolled_from_sprint_id === sprintId
  );
}

function hasValidScheduleRange(
  start: string | null | undefined,
  end: string | null | undefined,
): boolean {
  if (!start || !end) {
    return false;
  }
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  return !Number.isNaN(startMs) && !Number.isNaN(endMs);
}

function getEffectiveSchedule(
  task: Task,
  isRolled: boolean,
): { start: string | null; end: string | null } {
  if (isRolled) {
    return {
      start: task.rolled_scheduled_start ?? null,
      end: task.rolled_scheduled_end ?? null,
    };
  }
  return {
    start: task.scheduled_start,
    end: task.scheduled_end,
  };
}

function compareScheduledStart(a: string, b: string): number {
  const aMs = new Date(a).getTime();
  const bMs = new Date(b).getTime();
  if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && aMs !== bMs) {
    return aMs - bMs;
  }
  return compareStrings(a, b);
}

function sanitizeTitleForSingleLine(title: string): string {
  return title
    .replace(/[\r\n|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatScheduleRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!hasValidScheduleRange(start, end) || !start || !end) {
    return 'לא שובץ';
  }
  const startDate = new Date(start);
  const dayName = HEBREW_DAY_NAMES[startDate.getDay()] ?? 'ראשון';
  const startTime = formatTime24h(start);
  const endTime = formatTime24h(end);
  return `${dayName} ${startTime}–${endTime}`;
}

function formatTaskStatus(task: Task, isRolled = false): string {
  if (isRolled) {
    return ROLLED_OVER_STATUS_LABEL;
  }
  return task.status === 'done' ? '✅ בוצע' : '⏳ פתוח';
}

export function buildWeekSummaryDescription(
  sprint: WeeklySprint,
  tasks: Task[],
  now: Date = new Date(),
): string {
  const weekStartIso = normalizeIsoDate(sprint.week_start_date);
  const weekEndIso = addLocalDaysIso(weekStartIso, 6);
  const header = `שבוע ${formatDdMmYyyyFromIso(weekStartIso)} – ${formatDdMmYyyyFromIso(weekEndIso)} | עודכן: ${formatLocalDateTimeDdMmYyyyHm(now)}`;

  const seenTaskIds = new Set<string>();
  const summaryEntries: Array<{
    task: Task;
    isRolled: boolean;
    start: string | null;
    end: string | null;
    isScheduled: boolean;
  }> = [];

  for (const task of tasks) {
    if (!isTaskInWeekSummary(task, sprint.id) || seenTaskIds.has(task.id)) {
      continue;
    }
    seenTaskIds.add(task.id);
    const isRolled = isRolledOutOfSprint(task, sprint.id);
    const { start, end } = getEffectiveSchedule(task, isRolled);
    summaryEntries.push({
      task,
      isRolled,
      start,
      end,
      isScheduled: hasValidScheduleRange(start, end),
    });
  }

  // Stable order: active/done sprint tasks first, then rolled-over tasks at the end.
  // Within each group: scheduled tasks sorted by start ascending, then unscheduled by created_at then id.
  summaryEntries.sort((a, b) => {
    if (a.isRolled !== b.isRolled) {
      return a.isRolled ? 1 : -1;
    }

    if (a.isScheduled && !b.isScheduled) return -1;
    if (!a.isScheduled && b.isScheduled) return 1;

    if (a.isScheduled && b.isScheduled && a.start && b.start) {
      const startCmp = compareScheduledStart(a.start, b.start);
      if (startCmp !== 0) return startCmp;
    }

    const createdCmp = compareStrings(a.task.created_at, b.task.created_at);
    if (createdCmp !== 0) return createdCmp;

    return compareStrings(a.task.id, b.task.id);
  });

  if (summaryEntries.length === 0) {
    return `${header}\nאין משימות השבוע`;
  }

  const lines = summaryEntries.map(({ task, isRolled, start, end }) => {
    const status = formatTaskStatus(task, isRolled);
    const title = sanitizeTitleForSingleLine(task.title);
    const hat = HAT_META[task.hat].label;
    const schedule = formatScheduleRange(start, end);
    return `${status} | ${title} | ${hat} | ${schedule}`;
  });

  return [header, ...lines].join('\n');
}

export function buildWeekSummaryEventPayload(
  sprint: WeeklySprint,
  tasks: Task[],
  now: Date = new Date(),
): WeekSummaryEventPayload {
  const startDateIso = normalizeIsoDate(sprint.week_start_date);
  const endDateIso = addLocalDaysIso(startDateIso, 1);

  return {
    summary: WEEK_SUMMARY_EVENT_SUMMARY,
    description: buildWeekSummaryDescription(sprint, tasks, now),
    start: { date: startDateIso },
    end: { date: endDateIso },
    transparency: 'transparent',
    extendedProperties: {
      private: {
        rft_kind: 'week_summary',
        rft_sprint_id: sprint.id,
      },
    },
  };
}

export function buildSprintBlockDescription(task: Task): string {
  const status = formatTaskStatus(task);
  const hatLabel = HAT_META[task.hat].label;
  return [
    `סטטוס: ${status}`,
    `כובע: ${hatLabel}`,
    `הגדרת סיום: ${task.done_definition}`,
    `צעד ראשון: ${task.first_micro_step}`,
  ].join('\n');
}
