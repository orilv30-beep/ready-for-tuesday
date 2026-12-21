import type { AppSnapshot, EnergySlot, Task } from '../types';
import {
  combineDateAndTimeIso,
  getCurrentWeekSundayIso,
  getEventLocalDateIso,
  getMidweekDayDateIso,
  getSprintDayDateIso,
} from './dateUtils';
import {
  getSchoolPlanKey,
  getSchoolTaskBlocksForDate,
} from './schoolTimeEngine';
import {
  generateSmartSprintPlan,
  type GenerateSmartSprintPlanParams,
  type SmartSprintPlanResult,
} from './sprintAutoPlanner';
import { getLocalDateIso } from './timelineUtils';

export interface ReplanSprintPlacement {
  taskId: string;
  startIso: string;
  endIso: string;
  energySlot: EnergySlot;
}

export interface ReplanMidweekPocketPlacement {
  taskId: string;
  startIso: string;
  endIso: string;
}

export interface ReplanMidweekSchoolPlacement {
  taskId: string;
  planKey: string;
}

export interface ReplanApplyPayload {
  sprintPlacements: ReplanSprintPlacement[];
  midweekPocketPlacements: ReplanMidweekPocketPlacement[];
  midweekSchoolPlacements: ReplanMidweekSchoolPlacement[];
}

export type ReplanSnapshotSlice = Pick<
  AppSnapshot,
  | 'settings'
  | 'activeSprint'
  | 'tasks'
  | 'externalEvents'
  | 'activeFocusSession'
  | 'schoolPlans'
>;

export interface ReplanFromNowResult {
  weekStartDate: string;
  nowTimeLabel: string;
  lockedTaskIds: Set<string>;
  eligibleTaskIds: string[];
  movedTaskIds: string[];
  movedCount: number;
  overflowCount: number;
  payload: ReplanApplyPayload;
  plan: SmartSprintPlanResult | null;
  plannerInput: GenerateSmartSprintPlanParams | null;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function formatNowHhMm(now: Date): string {
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

function parsePlanKey(planKey: string): { dateIso: string; blockId: string } | null {
  const sep = planKey.indexOf('|');
  if (sep !== 10) return null;
  const dateIso = planKey.slice(0, 10);
  const blockId = planKey.slice(11);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !blockId) return null;
  return { dateIso, blockId };
}

function getSchoolBlockStartMs(
  dateIso: string,
  blockId: string,
  snapshot: ReplanSnapshotSlice,
): number | null {
  const blocks = getSchoolTaskBlocksForDate(
    dateIso,
    snapshot.settings,
    snapshot.externalEvents,
  );
  const matched = blocks.find((b) => b.id === blockId);
  if (!matched) return null;
  const startIso = combineDateAndTimeIso(dateIso, matched.start_time);
  const ms = new Date(startIso).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * קובע אילו משימות נעולות ואסור לגעת בהן בסידור מחדש מהשעה הנוכחית:
 * - הושלמו (done)
 * - בתהליך (in_progress) או בפוקוס פעיל
 * - משימת עוגן נעולה של הספרינט הפעיל
 * - משימות שהבלוק שלהן (ביומן או בתוכנית שהייה) כבר התחיל או עבר
 */
export function getLockedReplanTaskIds(
  snapshot: ReplanSnapshotSlice,
  now: Date,
): Set<string> {
  const locked = new Set<string>();
  const nowMs = now.getTime();
  const todayIso = getLocalDateIso(now);
  const activeFocusTaskId = snapshot.activeFocusSession?.task_id ?? null;
  const anchorTaskId = snapshot.activeSprint?.anchor_task_id ?? null;

  for (const task of snapshot.tasks) {
    if (
      task.status === 'done' ||
      task.status === 'in_progress' ||
      task.id === activeFocusTaskId ||
      task.id === anchorTaskId
    ) {
      locked.add(task.id);
      continue;
    }

    if (task.scheduled_start) {
      const startMs = new Date(task.scheduled_start).getTime();
      if (!Number.isNaN(startMs) && startMs <= nowMs) {
        locked.add(task.id);
      }
    }
  }

  for (const [planKey, taskIds] of Object.entries(snapshot.schoolPlans ?? {})) {
    const parsed = parsePlanKey(planKey);
    if (!parsed) continue;
    let startedOrPassed = false;
    if (parsed.dateIso < todayIso) {
      startedOrPassed = true;
    } else if (parsed.dateIso === todayIso) {
      const blockStartMs = getSchoolBlockStartMs(
        parsed.dateIso,
        parsed.blockId,
        snapshot,
      );
      if (blockStartMs !== null && blockStartMs <= nowMs) {
        startedOrPassed = true;
      }
    }
    if (startedOrPassed) {
      for (const taskId of taskIds) {
        locked.add(taskId);
      }
    }
  }

  return locked;
}

function buildExistingSchoolPlanByTaskId(
  schoolPlans: Record<string, string[]> | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const [planKey, ids] of Object.entries(schoolPlans ?? {})) {
    for (const id of ids) {
      if (!map.has(id)) {
        map.set(id, planKey);
      }
    }
  }
  return map;
}

/**
 * בונה תוכנית "סדר מחדש מהשעה הזו" מתוך ה-snapshot והזמן הנוכחי.
 * שומר על משימות done/in_progress/פוקוס/עוגן ובלוקים שכבר התחילו/עברו,
 * ומבטיח שאף משבצת חדשה לא מתחילה לפני now.
 */
export function buildReplanFromNow(params: {
  snapshot: ReplanSnapshotSlice;
  now: Date;
}): ReplanFromNowResult {
  const { snapshot, now } = params;
  const nowMs = now.getTime();
  const todayIso = getLocalDateIso(now);
  const nowTimeLabel = formatNowHhMm(now);
  const weekStartDate =
    snapshot.activeSprint?.week_start_date ?? getCurrentWeekSundayIso(now);
  const weekEndDate = getMidweekDayDateIso(weekStartDate, 'friday');
  const mondayIso = getSprintDayDateIso(weekStartDate, 'monday');
  const activeSprintId = snapshot.activeSprint?.id ?? null;

  const lockedTaskIds = getLockedReplanTaskIds(snapshot, now);
  const existingSchoolPlanByTask = buildExistingSchoolPlanByTaskId(
    snapshot.schoolPlans,
  );

  // Collect task IDs currently planned in future school blocks within this week
  const futureWeekSchoolTaskIds = new Set<string>();
  for (const [planKey, ids] of Object.entries(snapshot.schoolPlans ?? {})) {
    const parsed = parsePlanKey(planKey);
    if (!parsed) continue;
    if (parsed.dateIso < weekStartDate || parsed.dateIso > weekEndDate) {
      continue;
    }
    if (parsed.dateIso < todayIso) continue;
    if (parsed.dateIso === todayIso) {
      const startMs = getSchoolBlockStartMs(
        parsed.dateIso,
        parsed.blockId,
        snapshot,
      );
      if (startMs !== null && startMs <= nowMs) {
        continue;
      }
    }
    for (const id of ids) {
      futureWeekSchoolTaskIds.add(id);
    }
  }

  const taskById = new Map<string, Task>();
  for (const task of snapshot.tasks) {
    taskById.set(task.id, task);
  }

  const eligibleTaskIds: string[] = [];
  for (const task of snapshot.tasks) {
    if (lockedTaskIds.has(task.id)) {
      continue;
    }

    const inActiveSprint = Boolean(
      activeSprintId && task.sprint_id === activeSprintId,
    );
    const scheduledInWeek = Boolean(
      task.scheduled_start &&
        getEventLocalDateIso(task.scheduled_start) >= weekStartDate &&
        getEventLocalDateIso(task.scheduled_start) <= weekEndDate,
    );
    const inFutureWeekSchoolPlan = futureWeekSchoolTaskIds.has(task.id);

    if (inActiveSprint || scheduledInWeek || inFutureWeekSchoolPlan) {
      eligibleTaskIds.push(task.id);
    }
  }

  if (eligibleTaskIds.length === 0) {
    return {
      weekStartDate,
      nowTimeLabel,
      lockedTaskIds,
      eligibleTaskIds: [],
      movedTaskIds: [],
      movedCount: 0,
      overflowCount: 0,
      payload: {
        sprintPlacements: [],
        midweekPocketPlacements: [],
        midweekSchoolPlacements: [],
      },
      plan: null,
      plannerInput: null,
    };
  }

  const isAfterMonday = todayIso > mondayIso;
  const plannerInput: GenerateSmartSprintPlanParams = {
    weekStartDate,
    selectedTaskIds: eligibleTaskIds,
    allTasks: snapshot.tasks,
    settings: snapshot.settings,
    externalEvents: snapshot.externalEvents,
    schoolPlans: snapshot.schoolPlans ?? {},
    hasActiveStudioProject: Boolean(
      snapshot.activeSprint?.has_active_studio_project,
    ),
    now,
    strictNow: true,
    ...(isAfterMonday ? { overrides: { forceMidweekTaskIds: eligibleTaskIds } } : {}),
  };

  const plan = generateSmartSprintPlan(plannerInput);

  const sprintPlacements: ReplanSprintPlacement[] = [];
  const midweekPocketPlacements: ReplanMidweekPocketPlacement[] = [];
  const midweekSchoolPlacements: ReplanMidweekSchoolPlacement[] = [];

  // Process Sunday & Monday placements (only if activeSprint exists and start >= now)
  if (activeSprintId) {
    for (const p of [...plan.sunday, ...plan.monday]) {
      if (lockedTaskIds.has(p.taskId)) continue;
      const startMs = new Date(p.startIso).getTime();
      if (Number.isNaN(startMs) || startMs < nowMs) continue;

      const existing = taskById.get(p.taskId);
      const existingSchoolKey = existingSchoolPlanByTask.get(p.taskId);
      const unchanged =
        Boolean(existing) &&
        existing!.sprint_id === activeSprintId &&
        existing!.scheduled_start === p.startIso &&
        existing!.scheduled_end === p.endIso &&
        existing!.energy_slot === p.energySlot &&
        !existingSchoolKey;

      if (unchanged) continue;

      sprintPlacements.push({
        taskId: p.taskId,
        startIso: p.startIso,
        endIso: p.endIso,
        energySlot: p.energySlot,
      });
    }
  }

  // Process Tue-Fri placements (pockets and school blocks)
  for (const m of plan.midweek) {
    if (lockedTaskIds.has(m.taskId)) continue;
    const existing = taskById.get(m.taskId);
    const existingSchoolKey = existingSchoolPlanByTask.get(m.taskId);

    if (m.destination === 'pocket' && m.startIso && m.endIso) {
      const startMs = new Date(m.startIso).getTime();
      if (Number.isNaN(startMs) || startMs < nowMs) continue;

      const unchanged =
        Boolean(existing) &&
        existing!.sprint_id === null &&
        existing!.scheduled_start === m.startIso &&
        existing!.scheduled_end === m.endIso &&
        !existingSchoolKey;

      if (unchanged) continue;

      midweekPocketPlacements.push({
        taskId: m.taskId,
        startIso: m.startIso,
        endIso: m.endIso,
      });
    } else if (m.destination === 'school_block' && m.schoolPlanKey) {
      const blockStartIso = combineDateAndTimeIso(m.dateIso, m.startTime);
      const startMs = new Date(blockStartIso).getTime();
      if (Number.isNaN(startMs) || startMs < nowMs) continue;

      const unchanged =
        Boolean(existing) &&
        existing!.sprint_id === null &&
        existing!.scheduled_start === null &&
        existingSchoolKey === m.schoolPlanKey;

      if (unchanged) continue;

      midweekSchoolPlacements.push({
        taskId: m.taskId,
        planKey: m.schoolPlanKey,
      });
    }
  }

  const movedTaskIds = [
    ...sprintPlacements.map((p) => p.taskId),
    ...midweekPocketPlacements.map((p) => p.taskId),
    ...midweekSchoolPlacements.map((p) => p.taskId),
  ];

  return {
    weekStartDate,
    nowTimeLabel,
    lockedTaskIds,
    eligibleTaskIds,
    movedTaskIds,
    movedCount: movedTaskIds.length,
    overflowCount: plan.overflow.length,
    payload: {
      sprintPlacements,
      midweekPocketPlacements,
      midweekSchoolPlacements,
    },
    plan,
    plannerInput,
  };
}

// Re-export helper for school plan keys in case callers/tests inspect them
export { getSchoolPlanKey };
