import type {
  FocusSession,
  RecurringTemplate,
  SprintWrapUpSummary,
  Task,
  WeeklySprint,
} from '../types';
import { ROLLOVER_WARNING_THRESHOLD } from './constants';
import { calculateSprintProgress } from './gatekeeperEngine';

export function buildMondayWrapUpSummary(
  sprint: WeeklySprint,
  tasks: Task[],
  sessions: FocusSession[],
): SprintWrapUpSummary {
  const sprintTasks = tasks.filter((task) => task.sprint_id === sprint.id);
  const progress = calculateSprintProgress(tasks, sprint.id);
  const completed_tasks = sprintTasks.filter((task) => task.status === 'done');
  const unfinished_tasks = sprintTasks.filter((task) => task.status !== 'done');

  const planned_minutes_total = sprintTasks.reduce(
    (sum, task) => sum + Math.max(0, task.estimated_minutes),
    0,
  );
  const actual_minutes_total = sprintTasks.reduce(
    (sum, task) => sum + Math.max(0, task.actual_minutes),
    0,
  );
  const variance_minutes = actual_minutes_total - planned_minutes_total;

  const repeated_rollover_tasks = unfinished_tasks.filter((task) => {
    const projectedRollover =
      sprint.status === 'completed'
        ? task.rollover_count
        : task.rollover_count + 1;
    return projectedRollover >= ROLLOVER_WARNING_THRESHOLD;
  });

  const sprintTaskIds = new Set(sprintTasks.map((task) => task.id));
  const total_focus_breaks = sessions
    .filter((session) => sprintTaskIds.has(session.task_id))
    .reduce((sum, session) => sum + Math.max(0, session.focus_breaks_count), 0);

  return {
    progress,
    planned_minutes_total,
    actual_minutes_total,
    variance_minutes,
    completed_tasks,
    unfinished_tasks,
    repeated_rollover_tasks,
    total_focus_breaks,
  };
}

export function closeSprintAndRollover(
  sprint: WeeklySprint,
  tasks: Task[],
  nowIso: string,
): {
  closedSprint: WeeklySprint;
  updatedTasks: Task[];
  rolledOverCount: number;
  flaggedForSplitIds: string[];
} {
  const closedSprint: WeeklySprint = {
    ...sprint,
    status: 'completed',
    completed_at: nowIso,
  };

  let rolledOverCount = 0;
  const flaggedForSplitIds: string[] = [];

  const updatedTasks = tasks.map((task) => {
    if (task.sprint_id !== sprint.id || task.status === 'done') {
      return task;
    }

    const nextRollover = task.rollover_count + 1;
    rolledOverCount += 1;
    if (nextRollover >= ROLLOVER_WARNING_THRESHOLD) {
      flaggedForSplitIds.push(task.id);
    }

    return {
      ...task,
      sprint_id: null,
      status: 'backlog' as const,
      rollover_count: nextRollover,
      scheduled_start: null,
      scheduled_end: null,
      google_event_id: null,
      rolled_from_sprint_id: sprint.id,
      rolled_scheduled_start: task.scheduled_start ?? null,
      rolled_scheduled_end: task.scheduled_end ?? null,
      updated_at: nowIso,
    };
  });

  return {
    closedSprint,
    updatedTasks,
    rolledOverCount,
    flaggedForSplitIds,
  };
}

export function splitTaskIntoTwo(
  task: Task,
  nowIso: string,
  createId: () => string,
): [Task, Task] {
  const total = Math.max(10, task.estimated_minutes);
  const firstMinutes =
    total >= 30
      ? Math.ceil(total / 2 / 5) * 5
      : Math.max(5, Math.floor(total / 2));
  const secondMinutes = Math.max(5, total - firstMinutes);

  const baseDone = task.done_definition.trim() || task.title;
  const baseFirstStep =
    task.first_micro_step.trim() || 'פתיחת הקובץ והכנת הצעד הראשון (2 דק\')';

  const firstPart: Task = {
    ...task,
    id: createId(),
    sprint_id: null,
    title: `${task.title} (חלק א׳)`,
    done_definition: `השלמת המחצית הראשונה מתוך: ${baseDone}`,
    first_micro_step: baseFirstStep,
    estimated_minutes: firstMinutes,
    actual_minutes: 0,
    status: 'backlog',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const secondPart: Task = {
    ...task,
    id: createId(),
    sprint_id: null,
    title: `${task.title} (חלק ב׳)`,
    done_definition: baseDone,
    first_micro_step: 'מעבר מהיר על תוצר חלק א׳ והמשך לסגירה',
    estimated_minutes: secondMinutes,
    actual_minutes: 0,
    status: 'backlog',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  return [firstPart, secondPart];
}

export function instantiateTasksFromTemplates(
  templates: RecurringTemplate[],
  existingTasks: Task[],
  sprintId: string,
  userId: string,
  nowIso: string,
  createId: () => string,
): Task[] {
  const existingKeys = new Set(
    existingTasks
      .filter((task) => task.sprint_id === sprintId)
      .map((task) => `${task.hat}::${task.title.trim()}`),
  );

  const created: Task[] = [];
  for (const tpl of templates) {
    const key = `${tpl.hat}::${tpl.title.trim()}`;
    if (existingKeys.has(key)) {
      continue;
    }
    existingKeys.add(key);

    const energySlot =
      tpl.hat === 'home_errands' ||
      tpl.tier === 'errand' ||
      tpl.hat === 'personal_projects'
        ? 'afternoon_light'
        : 'morning_peak';

    created.push({
      id: createId(),
      user_id: userId,
      sprint_id: sprintId,
      title: tpl.title,
      hat: tpl.hat,
      tier: tpl.tier,
      energy_slot: energySlot,
      done_definition:
        tpl.default_done_definition?.trim() ||
        'מספיק טוב (80%) – מוכן לשימוש מיידי',
      first_micro_step:
        tpl.default_first_micro_step?.trim() ||
        'פתיחת מסמך העבודה והכנת נקודת הפתיחה (2 דק\')',
      estimated_minutes: Math.max(5, tpl.default_estimated_minutes),
      actual_minutes: 0,
      status: 'planned',
      rollover_count: 0,
      scheduled_start: null,
      scheduled_end: null,
      google_event_id: null,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  return created;
}
