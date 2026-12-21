import type { Task, WeeklySprint } from '../types';
import { HAT_META } from './constants';
import { formatTime24h, getEventLocalDateIso } from './dateUtils';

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

const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isScheduledStartInSprintWeek(
  scheduledStart: string | null | undefined,
  weekStartIso: string,
  weekEndIso: string,
): boolean {
  if (!scheduledStart) {
    return false;
  }
  const startMs = new Date(scheduledStart).getTime();
  if (Number.isNaN(startMs)) {
    return false;
  }
  const dateIso = getEventLocalDateIso(scheduledStart);
  if (!ISO_DATE_PREFIX_REGEX.test(dateIso)) {
    return false;
  }
  return dateIso >= weekStartIso && dateIso <= weekEndIso;
}

export function isTaskInWeekSummary(
  task: Task,
  sprint: Pick<WeeklySprint, 'id' | 'week_start_date'>,
): boolean {
  if (task.sprint_id === sprint.id || task.rolled_from_sprint_id === sprint.id) {
    return true;
  }
  if (task.sprint_id !== null || task.status === 'backlog') {
    return false;
  }
  const weekStartIso = normalizeIsoDate(sprint.week_start_date);
  const weekEndIso = addLocalDaysIso(weekStartIso, 6);
  return isScheduledStartInSprintWeek(task.scheduled_start, weekStartIso, weekEndIso);
}

function buildSchoolPlanDateByTaskId(
  schoolPlans: Record<string, string[]> | undefined,
  weekStartIso: string,
  weekEndIso: string,
): Map<string, string> {
  const result = new Map<string, string>();
  if (!schoolPlans) {
    return result;
  }
  const entries = Object.entries(schoolPlans).sort((a, b) =>
    compareStrings(a[0], b[0]),
  );
  for (const [planKey, taskIds] of entries) {
    const separatorIdx = planKey.indexOf('|');
    if (separatorIdx !== 10) {
      continue;
    }
    const dateIso = planKey.slice(0, 10);
    if (!ISO_DATE_PREFIX_REGEX.test(dateIso)) {
      continue;
    }
    if (dateIso < weekStartIso || dateIso > weekEndIso) {
      continue;
    }
    for (const taskId of taskIds) {
      const existing = result.get(taskId);
      if (!existing || dateIso < existing) {
        result.set(taskId, dateIso);
      }
    }
  }
  return result;
}

function formatSchoolPlanSchedule(dateIso: string): string {
  const [year, month, day] = parseIsoDateParts(dateIso);
  const date = new Date(year, month - 1, day);
  const dayName = HEBREW_DAY_NAMES[date.getDay()] ?? 'ראשון';
  return `שהייה ${dayName}`;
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
  schoolPlans?: Record<string, string[]>,
): string {
  const weekStartIso = normalizeIsoDate(sprint.week_start_date);
  const weekEndIso = addLocalDaysIso(weekStartIso, 6);
  const header = `שבוע ${formatDdMmYyyyFromIso(weekStartIso)} – ${formatDdMmYyyyFromIso(weekEndIso)} | עודכן: ${formatLocalDateTimeDdMmYyyyHm(now)}`;
  const schoolPlanDateByTaskId = buildSchoolPlanDateByTaskId(
    schoolPlans,
    weekStartIso,
    weekEndIso,
  );

  const seenTaskIds = new Set<string>();
  const summaryEntries: Array<{
    task: Task;
    isRolled: boolean;
    start: string | null;
    end: string | null;
    isScheduled: boolean;
    schoolPlanDateIso: string | null;
  }> = [];

  for (const task of tasks) {
    if (seenTaskIds.has(task.id)) {
      continue;
    }
    const schoolPlanDateIso =
      (task.sprint_id === null || task.sprint_id === sprint.id)
        ? (schoolPlanDateByTaskId.get(task.id) ?? null)
        : null;
    const inSummary =
      isTaskInWeekSummary(task, sprint) || schoolPlanDateIso !== null;
    if (!inSummary) {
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
      schoolPlanDateIso,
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

  const lines = summaryEntries.map(
    ({ task, isRolled, start, end, isScheduled, schoolPlanDateIso }) => {
      const status = formatTaskStatus(task, isRolled);
      const title = sanitizeTitleForSingleLine(task.title);
      const hat = HAT_META[task.hat].label;
      const schedule =
        !isRolled && !isScheduled && schoolPlanDateIso
          ? formatSchoolPlanSchedule(schoolPlanDateIso)
          : formatScheduleRange(start, end);
      return `${status} | ${title} | ${hat} | ${schedule}`;
    },
  );

  return [header, ...lines].join('\n');
}

export function buildWeekSummaryEventPayload(
  sprint: WeeklySprint,
  tasks: Task[],
  now: Date = new Date(),
  schoolPlans?: Record<string, string[]>,
): WeekSummaryEventPayload {
  const startDateIso = normalizeIsoDate(sprint.week_start_date);
  const endDateIso = addLocalDaysIso(startDateIso, 1);

  return {
    summary: WEEK_SUMMARY_EVENT_SUMMARY,
    description: buildWeekSummaryDescription(sprint, tasks, now, schoolPlans),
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
