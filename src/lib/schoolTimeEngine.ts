import type {
  CalendarEvent,
  FocusSession,
  SchoolTaskBlock,
  Task,
  TaskBankItem,
  UserSettings,
} from '../types';
import { DEFAULT_SCHOOL_TASK_KEYWORDS } from './constants';
import {
  formatTime24h,
  getEventLocalDateIso,
  intervalsOverlap,
  parseTimeToMinutes,
} from './dateUtils';
import { buildScheduleBusyEventsForDate } from './scheduleEngine';

export { DEFAULT_SCHOOL_TASK_KEYWORDS };

export interface SchoolTaskSuggestion {
  kind: 'task' | 'bank';
  id: string;
  title: string;
  minutes: number;
  reason: string;
  fits: boolean;
  class_tag?: string;
  task?: Task;
  bankItem?: TaskBankItem;
}

export interface SuggestTasksForSchoolBlockParams {
  block: Pick<SchoolTaskBlock, 'minutes'> & {
    id?: string;
    date_iso?: string;
    start?: string;
    end?: string;
    title?: string;
  };
  tasks: readonly Task[];
  bankItems: readonly TaskBankItem[];
  now?: Date;
  planned?: readonly string[];
  hiddenBankIds?: readonly string[];
  excludeIds?: readonly string[];
}

export interface NowSchoolSuggestion {
  block: SchoolTaskBlock;
  planKey: string;
  hasPlan: boolean;
  suggestion: SchoolTaskSuggestion | null;
  plannedTaskCount: number;
  completedTaskCount: number;
}

const HEBREW_NIQQUD_REGEX = /[\u0591-\u05C7]/g;
const QUOTES_REGEX = /["'׳״\u2018\u2019\u201C\u201D`\u00B4]/g;
const WHITESPACE_REGEX = /\s+/g;

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function formatLocalDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseIsoDateToUtcDayNumber(dateIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return null;
  }
  const [year, month, day] = dateIso.split('-').map(Number);
  if (!year || !month || !day) {
    return null;
  }
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * מנרמל מחרוזת להשוואת מילות מפתח: הסרת ניקוד, גרשיים/מרכאות, איחוד רווחים ורישיות.
 */
export function normalizeSchoolText(text: string): string {
  if (typeof text !== 'string') {
    return '';
  }
  return text
    .replace(HEBREW_NIQQUD_REGEX, '')
    .replace(QUOTES_REGEX, '')
    .replace(WHITESPACE_REGEX, ' ')
    .trim()
    .toLowerCase();
}

export function resolveSchoolTaskKeywords(
  keywords?: readonly string[] | null,
): readonly string[] {
  if (keywords === undefined || keywords === null) {
    return DEFAULT_SCHOOL_TASK_KEYWORDS;
  }
  return keywords;
}

/**
 * בודק האם כותרת אירוע מתאימה למילות המפתח של זמן שהייה (הכלה לאחר נרמול).
 */
export function isSchoolTaskTitle(
  title: string,
  keywords: readonly string[] = DEFAULT_SCHOOL_TASK_KEYWORDS,
): boolean {
  const normalizedTitle = normalizeSchoolText(title);
  if (!normalizedTitle) {
    return false;
  }
  for (const keyword of keywords) {
    const normalizedKeyword = normalizeSchoolText(keyword);
    if (!normalizedKeyword) {
      continue;
    }
    if (normalizedTitle.includes(normalizedKeyword)) {
      return true;
    }
  }
  return false;
}

/**
 * מזהה האם אירוע יומן/לו"ז הוא בלוק שהייה (דגל מפורש או כותרת מתאימה).
 * בלוק sprint_block שמשויך למשימה לא נחשב שהייה.
 */
export function isSchoolTaskBlock(
  event: CalendarEvent,
  keywords?: readonly string[] | null,
): boolean {
  if (event.source === 'sprint_block' && Boolean(event.task_id)) {
    return false;
  }
  if (event.is_school_task_time === true) {
    return true;
  }
  return isSchoolTaskTitle(event.title, resolveSchoolTaskKeywords(keywords));
}

export function getSchoolPlanKey(dateIso: string, blockId: string): string {
  return `${dateIso.slice(0, 10)}|${blockId}`;
}

function getEventMinutesOnDate(isoDateTime: string, targetDateIso: string): number {
  const localDate = getEventLocalDateIso(isoDateTime);
  if (localDate < targetDateIso) {
    return 0;
  }
  if (localDate > targetDateIso) {
    return 1440;
  }
  return parseTimeToMinutes(formatTime24h(isoDateTime));
}

/**
 * מחזיר את כל בלוקי השהייה ליום נתון, ממוינים וללא כפילויות בין הלו"ז ליומן.
 */
export function getSchoolTaskBlocksForDate(
  dateIso: string,
  settings: UserSettings,
  externalEvents: readonly CalendarEvent[] = [],
): SchoolTaskBlock[] {
  const targetDate = dateIso.slice(0, 10);
  const keywords = resolveSchoolTaskKeywords(settings.school_task_keywords);

  const scheduleEvents = buildScheduleBusyEventsForDate(targetDate, settings);
  const dayExternalEvents = externalEvents.filter(
    (ev) => getEventLocalDateIso(ev.start) === targetDate,
  );

  // Schedule events come first so their stable IDs take precedence on deduplication.
  const combined = [...scheduleEvents, ...dayExternalEvents];

  const deduped: Array<SchoolTaskBlock & { startMin: number; endMin: number; normTitle: string }> = [];
  const seenIds = new Set<string>();

  for (const ev of combined) {
    if (!isSchoolTaskBlock(ev, keywords)) {
      continue;
    }
    const startMin = getEventMinutesOnDate(ev.start, targetDate);
    const endMin = getEventMinutesOnDate(ev.end, targetDate);
    const minutes = endMin - startMin;
    if (minutes <= 0) {
      continue;
    }

    if (seenIds.has(ev.id)) {
      continue;
    }

    const normTitle = normalizeSchoolText(ev.title);
    const isDuplicate = deduped.some((existing) => {
      if (existing.startMin === startMin && existing.endMin === endMin) {
        return true;
      }
      if (
        normTitle.length > 0 &&
        existing.normTitle === normTitle &&
        intervalsOverlap(existing.startMin, existing.endMin, startMin, endMin)
      ) {
        return true;
      }
      return false;
    });

    if (isDuplicate) {
      continue;
    }

    seenIds.add(ev.id);
    deduped.push({
      id: ev.id,
      date_iso: targetDate,
      start: ev.start,
      end: ev.end,
      start_time: formatTime24h(ev.start),
      end_time: formatTime24h(ev.end),
      title: ev.title.trim(),
      minutes,
      source: ev.source,
      startMin,
      endMin,
      normTitle,
    });
  }

  return deduped
    .sort((a, b) => {
      if (a.startMin !== b.startMin) {
        return a.startMin - b.startMin;
      }
      if (a.endMin !== b.endMin) {
        return a.endMin - b.endMin;
      }
      return a.id.localeCompare(b.id);
    })
    .map(({ startMin: _s, endMin: _e, normTitle: _n, ...block }) => block);
}

/**
 * מוצא את בלוק השהייה הקנוני התואם לאירוע בציר הזמן (גם במקרה של כפילות יומן/לו"ז).
 */
export function findSchoolTaskBlockForEvent(
  event: CalendarEvent,
  blocks: readonly SchoolTaskBlock[],
): SchoolTaskBlock | null {
  const byId = blocks.find((b) => b.id === event.id);
  if (byId) {
    return byId;
  }
  const evStart = formatTime24h(event.start);
  const evEnd = formatTime24h(event.end);
  const byTime = blocks.find(
    (b) => b.start_time === evStart && b.end_time === evEnd,
  );
  if (byTime) {
    return byTime;
  }
  const normTitle = normalizeSchoolText(event.title);
  const evStartMin = parseTimeToMinutes(evStart);
  const evEndMin = parseTimeToMinutes(evEnd);
  return (
    blocks.find(
      (b) =>
        normalizeSchoolText(b.title) === normTitle &&
        intervalsOverlap(
          parseTimeToMinutes(b.start_time),
          parseTimeToMinutes(b.end_time),
          evStartMin,
          evEndMin,
        ),
    ) ?? null
  );
}

/**
 * מחשב את סך דקות השהייה ליום נתון, תוך איחוד חפיפות למניעת ספירה כפולה.
 */
export function calculateSchoolTaskMinutes(
  dateIso: string,
  settings: UserSettings,
  externalEvents: readonly CalendarEvent[] = [],
): number {
  const blocks = getSchoolTaskBlocksForDate(dateIso, settings, externalEvents);
  if (blocks.length === 0) {
    return 0;
  }
  const intervals = blocks
    .map((b) => ({
      start: parseTimeToMinutes(b.start_time),
      end: parseTimeToMinutes(b.end_time),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const current of intervals) {
    const prev = merged[merged.length - 1];
    if (!prev || current.start > prev.end) {
      merged.push({ ...current });
    } else {
      prev.end = Math.max(prev.end, current.end);
    }
  }

  return merged.reduce((sum, item) => sum + (item.end - item.start), 0);
}

interface ScoredCandidate {
  suggestion: SchoolTaskSuggestion;
  urgencyScore: number;
  minutes: number;
  fits: boolean;
  isTask: boolean;
}

function getDueDateScoreAndReason(
  dueDate: string | null | undefined,
  todayDayNum: number | null,
): { score: number; reason: string | null } {
  if (!dueDate || todayDayNum === null) {
    return { score: 0, reason: null };
  }
  const dueDayNum = parseIsoDateToUtcDayNumber(dueDate.trim());
  if (dueDayNum === null) {
    return { score: 0, reason: null };
  }
  const diffDays = dueDayNum - todayDayNum;
  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      score: 1000 + Math.min(100, overdueDays * 10),
      reason: overdueDays === 1 ? 'באיחור של יום' : `באיחור של ${overdueDays} ימים`,
    };
  }
  if (diffDays === 0) {
    return { score: 900, reason: 'להיום' };
  }
  if (diffDays === 1) {
    return { score: 800, reason: 'עד מחר' };
  }
  if (diffDays <= 3) {
    return { score: 650 - diffDays * 15, reason: `בעוד ${diffDays} ימים` };
  }
  if (diffDays <= 7) {
    return { score: 450 - diffDays * 10, reason: 'תאריך יעד השבוע' };
  }
  return { score: 120, reason: null };
}

function getTierScore(tier: Task['tier']): number {
  switch (tier) {
    case 'must_this_week':
      return 300;
    case 'buffer_next_week':
      return 150;
    case 'errand':
      return 50;
    case 'bonus_project':
      return 25;
  }
}

function getStatusScore(status: Task['status']): number {
  switch (status) {
    case 'in_progress':
      return 90;
    case 'planned':
      return 60;
    case 'backlog':
      return 20;
    case 'done':
      return 0;
  }
}

function buildReasonText(params: {
  dueReason: string | null;
  rolloverCount: number;
  tier: Task['tier'];
  status?: Task['status'];
  isBank: boolean;
  fits: boolean;
}): string {
  const { dueReason, rolloverCount, tier, status, isBank, fits } = params;
  let base: string;
  if (dueReason) {
    base = dueReason;
  } else if (rolloverCount >= 2) {
    base = `נדחתה ${rolloverCount} פעמים`;
  } else if (rolloverCount === 1) {
    base = 'נדחתה פעם אחת';
  } else if (tier === 'must_this_week') {
    base = isBank ? 'חובה השבוע • מהבנק' : 'חובה השבוע';
  } else if (tier === 'buffer_next_week') {
    base = isBank ? 'מקדמה לשבוע הבא • מהבנק' : 'מקדמה לשבוע הבא';
  } else if (status === 'in_progress') {
    base = 'בתהליך';
  } else if (isBank) {
    base = 'מבנק משימות בית הספר';
  } else {
    base = 'משימת בית ספר';
  }

  return fits ? base : `${base} • לא נכנס כולו`;
}

/**
 * מציע משימות בית ספר (ממשימות פתוחות ומבנק המשימות) המתאימות לבלוק שהייה.
 */
export function suggestTasksForSchoolBlock(
  params: SuggestTasksForSchoolBlockParams,
): SchoolTaskSuggestion[] {
  const {
    block,
    tasks,
    bankItems,
    now = new Date(),
    planned = [],
    hiddenBankIds = [],
    excludeIds = [],
  } = params;

  const blockMinutes = Math.max(0, Math.round(block.minutes));
  if (blockMinutes <= 0) {
    return [];
  }

  const taskById = new Map<string, Task>();
  for (const t of tasks) {
    taskById.set(t.id, t);
  }

  const plannedSet = new Set(planned);
  const excludeSet = new Set(excludeIds);
  const hiddenBankSet = new Set(hiddenBankIds);

  const plannedMinutes = planned.reduce((sum, taskId) => {
    const task = taskById.get(taskId);
    if (!task) {
      return sum;
    }
    return sum + Math.max(0, Math.round(task.estimated_minutes));
  }, 0);

  const remainingMinutes = Math.max(0, blockMinutes - plannedMinutes);
  if (remainingMinutes <= 0) {
    return [];
  }

  const todayIso = formatLocalDateIso(now);
  const todayDayNum = parseIsoDateToUtcDayNumber(todayIso);

  const openTaskTitles = new Set<string>();
  for (const t of tasks) {
    if (t.status !== 'done') {
      const norm = normalizeSchoolText(t.title);
      if (norm) {
        openTaskTitles.add(norm);
      }
    }
  }

  const scored: ScoredCandidate[] = [];

  // 1. Open teaching tasks
  for (const task of tasks) {
    if (task.status === 'done') {
      continue;
    }
    if (task.hat !== 'teaching') {
      continue;
    }
    if (plannedSet.has(task.id) || excludeSet.has(task.id)) {
      continue;
    }

    const minutes = Math.max(5, Math.round(task.estimated_minutes));
    const fits = minutes <= remainingMinutes;
    const dueInfo = getDueDateScoreAndReason(task.due_date, todayDayNum);
    const rolloverScore = Math.min(5, Math.max(0, task.rollover_count)) * 70;
    const urgencyScore =
      dueInfo.score +
      getTierScore(task.tier) +
      rolloverScore +
      getStatusScore(task.status);

    const reason = buildReasonText({
      dueReason: dueInfo.reason,
      rolloverCount: task.rollover_count,
      tier: task.tier,
      status: task.status,
      isBank: false,
      fits,
    });

    scored.push({
      suggestion: {
        kind: 'task',
        id: task.id,
        title: task.title,
        minutes,
        reason,
        fits,
        ...(task.class_tag ? { class_tag: task.class_tag } : {}),
        task,
      },
      urgencyScore,
      minutes,
      fits,
      isTask: true,
    });
  }

  // 2. School bank items without an open task of the same title
  for (const item of bankItems) {
    if (item.category !== 'school') {
      continue;
    }
    if (hiddenBankSet.has(item.id) || excludeSet.has(item.id)) {
      continue;
    }
    const normTitle = normalizeSchoolText(item.title);
    if (normTitle && openTaskTitles.has(normTitle)) {
      continue;
    }

    const minutes = Math.max(5, Math.round(item.estimated_minutes));
    const fits = minutes <= remainingMinutes;
    const urgencyScore = getTierScore(item.tier);

    const reason = buildReasonText({
      dueReason: null,
      rolloverCount: 0,
      tier: item.tier,
      isBank: true,
      fits,
    });

    scored.push({
      suggestion: {
        kind: 'bank',
        id: item.id,
        title: item.title,
        minutes,
        reason,
        fits,
        ...(item.class_tag ? { class_tag: item.class_tag } : {}),
        bankItem: item,
      },
      urgencyScore,
      minutes,
      fits,
      isTask: false,
    });
  }

  const fitting = scored.filter((c) => c.fits);
  if (fitting.length > 0) {
    return fitting
      .sort((a, b) => {
        const scoreA =
          a.urgencyScore + Math.round((a.minutes / remainingMinutes) * 35);
        const scoreB =
          b.urgencyScore + Math.round((b.minutes / remainingMinutes) * 35);
        if (scoreB !== scoreA) {
          return scoreB - scoreA;
        }
        if (b.minutes !== a.minutes) {
          return b.minutes - a.minutes;
        }
        if (a.isTask !== b.isTask) {
          return a.isTask ? -1 : 1;
        }
        return a.suggestion.title.localeCompare(b.suggestion.title, 'he');
      })
      .map((c) => c.suggestion);
  }

  // Fallback: no candidate fits completely -> return oversized sorted by urgency then shortest
  return scored
    .sort((a, b) => {
      if (b.urgencyScore !== a.urgencyScore) {
        return b.urgencyScore - a.urgencyScore;
      }
      if (a.minutes !== b.minutes) {
        return a.minutes - b.minutes;
      }
      if (a.isTask !== b.isTask) {
        return a.isTask ? -1 : 1;
      }
      return a.suggestion.title.localeCompare(b.suggestion.title, 'he');
    })
    .map((c) => c.suggestion);
}

/**
 * מחזיר את החלופה הבאה בדירוג (תוך דילוג על הנוכחית ומזהים מוחרגים).
 */
export function swapSuggestion(
  current: Pick<SchoolTaskSuggestion, 'id'> | null,
  candidates: readonly SchoolTaskSuggestion[],
  excludeIds: Iterable<string> = [],
): SchoolTaskSuggestion | null {
  const excluded = new Set<string>(excludeIds);
  if (current) {
    excluded.add(current.id);
  }
  return candidates.find((candidate) => !excluded.has(candidate.id)) ?? null;
}

/**
 * קובע האם המשתמש נמצא כרגע בתוך בלוק שהייה, ומחזיר את משימת בית הספר הבאה לביצוע.
 */
export function getNowSchoolSuggestion(params: {
  now: Date;
  settings: UserSettings;
  externalEvents: readonly CalendarEvent[];
  tasks: readonly Task[];
  bankItems: readonly TaskBankItem[];
  schoolPlans?: Record<string, string[]>;
  activeFocusSession?: FocusSession | null;
  hiddenBankIds?: readonly string[];
}): NowSchoolSuggestion | null {
  const {
    now,
    settings,
    externalEvents,
    tasks,
    bankItems,
    schoolPlans = {},
    activeFocusSession = null,
    hiddenBankIds = [],
  } = params;

  if (activeFocusSession) {
    return null;
  }

  const todayIso = formatLocalDateIso(now);
  const blocks = getSchoolTaskBlocksForDate(todayIso, settings, externalEvents);
  if (blocks.length === 0) {
    return null;
  }

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const activeBlock = blocks.find((b) => {
    const startMin = parseTimeToMinutes(b.start_time);
    const endMin = parseTimeToMinutes(b.end_time);
    return nowMin >= startMin && nowMin < endMin;
  });

  if (!activeBlock) {
    return null;
  }

  const planKey = getSchoolPlanKey(todayIso, activeBlock.id);
  const plannedIds = schoolPlans[planKey] ?? [];
  const taskById = new Map<string, Task>();
  for (const t of tasks) {
    taskById.set(t.id, t);
  }

  const plannedTasks = plannedIds
    .map((id) => taskById.get(id))
    .filter((t): t is Task => Boolean(t));

  if (plannedTasks.length > 0) {
    const completedTaskCount = plannedTasks.filter(
      (t) => t.status === 'done',
    ).length;
    const nextTask = plannedTasks.find((t) => t.status !== 'done') ?? null;
    const suggestion: SchoolTaskSuggestion | null = nextTask
      ? {
          kind: 'task',
          id: nextTask.id,
          title: nextTask.title,
          minutes: nextTask.estimated_minutes,
          reason: 'מהתוכנית לשהייה',
          fits: true,
          ...(nextTask.class_tag ? { class_tag: nextTask.class_tag } : {}),
          task: nextTask,
        }
      : null;

    return {
      block: activeBlock,
      planKey,
      hasPlan: true,
      suggestion,
      plannedTaskCount: plannedTasks.length,
      completedTaskCount,
    };
  }

  const suggestions = suggestTasksForSchoolBlock({
    block: activeBlock,
    tasks,
    bankItems,
    now,
    hiddenBankIds,
  });

  return {
    block: activeBlock,
    planKey,
    hasPlan: false,
    suggestion: suggestions[0] ?? null,
    plannedTaskCount: 0,
    completedTaskCount: 0,
  };
}
