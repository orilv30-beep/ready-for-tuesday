import type {
  CalendarEvent,
  MidweekPocket,
  SchoolTaskBlock,
  Task,
  UserSettings,
} from '../types';
import {
  formatTime24h,
  getCurrentWeekSundayIso,
  getEventLocalDateIso,
  isMidweekDay,
  minutesToTimeString,
  parseTimeToMinutes,
} from './dateUtils';
import { detectMidweekDayPlans } from './midweekEngine';
import { getSchoolPlanKey, getSchoolTaskBlocksForDate } from './schoolTimeEngine';
import { getLocalDateIso } from './timelineUtils';

export interface TodayMidweekSchoolWindow {
  kind: 'school';
  id: string;
  block: SchoolTaskBlock;
  planKey: string;
  startTime: string;
  endTime: string;
  minutes: number;
  tasks: Task[];
}

export interface TodayMidweekScheduledWindow {
  kind: 'scheduled_task';
  id: string;
  task: Task;
  startTime: string;
  endTime: string;
  minutes: number;
}

export interface TodayMidweekFreePocketWindow {
  kind: 'free_pocket';
  id: string;
  pocket: MidweekPocket;
  startTime: string;
  endTime: string;
  minutes: number;
}

export type TodayMidweekTimelineItem =
  | TodayMidweekSchoolWindow
  | TodayMidweekScheduledWindow
  | TodayMidweekFreePocketWindow;

export interface TodayMidweekViewModel {
  isMidweek: boolean;
  dateIso: string;
  dayLabel: string;
  windowStart: string;
  windowEnd: string;
  schoolWindows: TodayMidweekSchoolWindow[];
  scheduledWindows: TodayMidweekScheduledWindow[];
  freePockets: TodayMidweekFreePocketWindow[];
  timelineItems: TodayMidweekTimelineItem[];
  hasAnyContent: boolean;
  openTasksCount: number;
  totalFreeMinutes: number;
  totalSchoolMinutes: number;
}

const TIMELINE_KIND_ORDER: Record<TodayMidweekTimelineItem['kind'], number> = {
  school: 0,
  scheduled_task: 1,
  free_pocket: 2,
};

function computeScheduledTaskDuration(task: Task): number {
  if (task.scheduled_start && task.scheduled_end) {
    const diffMs =
      new Date(task.scheduled_end).getTime() -
      new Date(task.scheduled_start).getTime();
    if (Number.isFinite(diffMs) && diffMs > 0) {
      return Math.max(5, Math.round(diffMs / 60_000));
    }
  }
  return Math.max(5, Math.round(task.estimated_minutes));
}

export function buildTodayMidweekViewModel(params: {
  now: Date;
  settings: UserSettings;
  tasks: Task[];
  externalEvents: CalendarEvent[];
  schoolPlans: Record<string, string[]>;
}): TodayMidweekViewModel {
  const { now, settings, tasks, externalEvents, schoolPlans } = params;
  const dateIso = getLocalDateIso(now);

  if (!isMidweekDay(now)) {
    return {
      isMidweek: false,
      dateIso,
      dayLabel: '',
      windowStart: '',
      windowEnd: '',
      schoolWindows: [],
      scheduledWindows: [],
      freePockets: [],
      timelineItems: [],
      hasAnyContent: false,
      openTasksCount: 0,
      totalFreeMinutes: 0,
      totalSchoolMinutes: 0,
    };
  }

  const weekStartDate = getCurrentWeekSundayIso(now);
  const dayPlans = detectMidweekDayPlans({
    weekStartDate,
    settings,
    tasks,
    externalEvents,
  });
  const todayPlan = dayPlans.find((plan) => plan.date_iso === dateIso) ?? null;

  const taskById = new Map<string, Task>();
  for (const task of tasks) {
    taskById.set(task.id, task);
  }

  const schoolBlocks = getSchoolTaskBlocksForDate(
    dateIso,
    settings,
    externalEvents,
  );
  const schoolWindows: TodayMidweekSchoolWindow[] = schoolBlocks.map((block) => {
    const planKey = getSchoolPlanKey(dateIso, block.id);
    const seenIds = new Set<string>();
    const plannedTasks: Task[] = [];
    for (const id of schoolPlans[planKey] ?? []) {
      if (seenIds.has(id)) continue;
      const found = taskById.get(id);
      if (!found) continue;
      seenIds.add(id);
      plannedTasks.push(found);
    }
    return {
      kind: 'school',
      id: `school:${block.id}`,
      block,
      planKey,
      startTime: block.start_time,
      endTime: block.end_time,
      minutes: block.minutes,
      tasks: plannedTasks,
    };
  });

  const scheduledTodayTasks = tasks
    .filter(
      (task) =>
        task.status !== 'done' &&
        Boolean(task.scheduled_start) &&
        getEventLocalDateIso(task.scheduled_start!) === dateIso,
    )
    .sort(
      (a, b) =>
        new Date(a.scheduled_start!).getTime() -
        new Date(b.scheduled_start!).getTime(),
    );

  const scheduledWindows: TodayMidweekScheduledWindow[] =
    scheduledTodayTasks.map((task) => {
      const startTime = formatTime24h(task.scheduled_start!);
      const minutes = computeScheduledTaskDuration(task);
      const endTime = task.scheduled_end
        ? formatTime24h(task.scheduled_end)
        : minutesToTimeString(parseTimeToMinutes(startTime) + minutes);

      return {
        kind: 'scheduled_task',
        id: `task:${task.id}`,
        task,
        startTime,
        endTime,
        minutes,
      };
    });

  const freePockets: TodayMidweekFreePocketWindow[] = (
    todayPlan?.free_pockets ?? []
  ).map((pocket) => ({
    kind: 'free_pocket',
    id: `pocket:${pocket.id}`,
    pocket,
    startTime: pocket.start_time,
    endTime: pocket.end_time,
    minutes: pocket.duration_minutes,
  }));

  const timelineItems: TodayMidweekTimelineItem[] = [
    ...schoolWindows,
    ...scheduledWindows,
    ...freePockets,
  ].sort((a, b) => {
    const startDiff =
      parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
    if (startDiff !== 0) return startDiff;
    const kindDiff = TIMELINE_KIND_ORDER[a.kind] - TIMELINE_KIND_ORDER[b.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.id.localeCompare(b.id);
  });

  const openTaskIds = new Set<string>();
  for (const win of schoolWindows) {
    for (const task of win.tasks) {
      if (task.status !== 'done') {
        openTaskIds.add(task.id);
      }
    }
  }
  for (const win of scheduledWindows) {
    openTaskIds.add(win.task.id);
  }

  return {
    isMidweek: true,
    dateIso,
    dayLabel: todayPlan?.day_label ?? '',
    windowStart: todayPlan?.window_start ?? '',
    windowEnd: todayPlan?.window_end ?? '',
    schoolWindows,
    scheduledWindows,
    freePockets,
    timelineItems,
    hasAnyContent: timelineItems.length > 0,
    openTasksCount: openTaskIds.size,
    totalFreeMinutes: todayPlan?.total_free_minutes ?? 0,
    totalSchoolMinutes: todayPlan?.school_task_minutes ?? 0,
  };
}
