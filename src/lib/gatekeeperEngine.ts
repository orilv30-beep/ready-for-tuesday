import type {
  EnergySlot,
  FocusSession,
  HatType,
  SprintProgress,
  Task,
  TaskTier,
  WeeklySprint,
} from '../types';
import { ROLLOVER_WARNING_THRESHOLD } from './constants';

const TIER_PRIORITY: Record<TaskTier, number> = {
  must_this_week: 0,
  buffer_next_week: 1,
  errand: 2,
  bonus_project: 3,
};

function getHatPriority(hat: HatType, hasActiveStudioProject: boolean): number {
  if (hasActiveStudioProject) {
    switch (hat) {
      case 'teaching':
      case 'studio':
        return 0;
      case 'home_errands':
        return 2;
      case 'personal_projects':
        return 3;
    }
  }
  switch (hat) {
    case 'teaching':
      return 0;
    case 'studio':
      return 1;
    case 'home_errands':
      return 2;
    case 'personal_projects':
      return 3;
  }
}

function compareTasksForExecution(
  a: Task,
  b: Task,
  hasActiveStudioProject: boolean,
): number {
  if (a.energy_slot !== b.energy_slot) {
    return a.energy_slot === 'morning_peak' ? -1 : 1;
  }
  if (a.scheduled_start && b.scheduled_start) {
    const startCmp = a.scheduled_start.localeCompare(b.scheduled_start);
    if (startCmp !== 0) {
      return startCmp;
    }
  }
  const tierDiff = TIER_PRIORITY[a.tier] - TIER_PRIORITY[b.tier];
  if (tierDiff !== 0) {
    return tierDiff;
  }
  const hatDiff =
    getHatPriority(a.hat, hasActiveStudioProject) -
    getHatPriority(b.hat, hasActiveStudioProject);
  if (hatDiff !== 0) {
    return hatDiff;
  }
  if (a.scheduled_start) {
    return -1;
  }
  if (b.scheduled_start) {
    return 1;
  }
  return a.created_at.localeCompare(b.created_at);
}

export function calculateSprintProgress(
  tasks: Task[],
  sprintId: string | null,
): SprintProgress {
  if (!sprintId) {
    return {
      must_done: 0,
      must_total: 0,
      must_percent: 0,
      buffer_done: 0,
      buffer_total: 0,
      buffer_percent: 0,
      obligation_gate_unlocked: false,
    };
  }

  const sprintTasks = tasks.filter((task) => task.sprint_id === sprintId);
  const mustTasks = sprintTasks.filter(
    (task) => task.tier === 'must_this_week',
  );
  const bufferTasks = sprintTasks.filter(
    (task) => task.tier === 'buffer_next_week',
  );

  const must_total = mustTasks.length;
  const must_done = mustTasks.filter((task) => task.status === 'done').length;
  const must_percent =
    must_total > 0 ? Math.round((must_done / must_total) * 100) : 0;

  const buffer_total = bufferTasks.length;
  const buffer_done = bufferTasks.filter(
    (task) => task.status === 'done',
  ).length;
  const buffer_percent =
    buffer_total > 0 ? Math.round((buffer_done / buffer_total) * 100) : 0;

  return {
    must_done,
    must_total,
    must_percent,
    buffer_done,
    buffer_total,
    buffer_percent,
    obligation_gate_unlocked: must_total > 0 && must_done === must_total,
  };
}

export function selectActiveTask(
  tasks: Task[],
  sprint: WeeklySprint | null,
): Task | null {
  if (!sprint) {
    return null;
  }

  const candidates = tasks.filter(
    (task) =>
      task.sprint_id === sprint.id &&
      task.status !== 'done' &&
      task.status !== 'backlog',
  );

  if (candidates.length === 0) {
    return null;
  }

  const inProgress = candidates.find((task) => task.status === 'in_progress');
  if (inProgress) {
    return inProgress;
  }

  if (sprint.anchor_task_id) {
    const anchor = candidates.find((task) => task.id === sprint.anchor_task_id);
    if (anchor) {
      return anchor;
    }
  }

  const sorted = [...candidates].sort((a, b) =>
    compareTasksForExecution(a, b, sprint.has_active_studio_project),
  );
  return sorted[0] ?? null;
}

export function getUpNextMorningTasks(
  tasks: Task[],
  sprint: WeeklySprint | null,
  activeTaskId: string | null,
  limit = 3,
): Task[] {
  if (!sprint || limit <= 0) {
    return [];
  }

  const candidates = tasks.filter(
    (task) =>
      task.sprint_id === sprint.id &&
      task.status !== 'done' &&
      task.status !== 'backlog' &&
      task.id !== activeTaskId &&
      task.energy_slot === 'morning_peak' &&
      task.tier !== 'errand' &&
      task.hat !== 'home_errands',
  );

  return [...candidates]
    .sort((a, b) =>
      compareTasksForExecution(a, b, sprint.has_active_studio_project),
    )
    .slice(0, limit);
}

export function canScheduleTaskInSlot(
  task: Pick<Task, 'hat' | 'tier'>,
  slot: EnergySlot,
): { allowed: boolean; reason: string | null } {
  const isErrand = task.hat === 'home_errands' || task.tier === 'errand';
  if (isErrand && slot === 'morning_peak') {
    return {
      allowed: false,
      reason:
        'משימות בית וסידורים משובצות לחלון הצהריים בלבד כדי להגן על שעות השיא של הבוקר.',
    };
  }
  return { allowed: true, reason: null };
}

export function validateErrandsCap(
  currentErrandMinutes: number,
  additionalMinutes: number,
  dailyCapMinutes: number,
  dayCount = 1,
): { withinCap: boolean; totalMinutes: number; excessMinutes: number } {
  const totalMinutes =
    Math.max(0, currentErrandMinutes) + Math.max(0, additionalMinutes);
  const cap = Math.max(0, dailyCapMinutes) * Math.max(1, dayCount);
  const excessMinutes = Math.max(0, totalMinutes - cap);
  return {
    withinCap: excessMinutes === 0,
    totalMinutes,
    excessMinutes,
  };
}

export function canUseFocusExtension(session: FocusSession): boolean {
  return session.extensions_used === 0 && session.outcome === null;
}

export function isRolloverSplitRecommended(
  task: Pick<Task, 'rollover_count'>,
): boolean {
  return task.rollover_count >= ROLLOVER_WARNING_THRESHOLD;
}
