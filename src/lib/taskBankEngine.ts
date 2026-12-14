import type {
  CalendarEvent,
  CreateTaskInput,
  EnergySlot,
  HatType,
  Task,
  TaskBankCategory,
  TaskBankItem,
  TaskBankState,
  TaskTier,
  UserSettings,
} from '../types';
import { findSlotConflict } from './capacityEngine';
import { DEFAULT_SETTINGS, HAT_META, WEEKDAY_FULL_LABELS } from './constants';
import {
  combineDateAndTimeIso,
  minutesToTimeString,
  parseTimeToMinutes,
} from './dateUtils';
import { canScheduleTaskInSlot } from './gatekeeperEngine';
import {
  buildScheduleBusyEventsForDate,
  calculateDayFreeWindows,
  getWeekdayKeyFromDateIso,
} from './scheduleEngine';
import { TASK_BANK_SEED } from './taskBankSeed';

export const TASK_BANK_MIN_MINUTES = 5;
export const TASK_BANK_MAX_MINUTES = 240;

export interface TaskBankFilter {
  category?: TaskBankCategory | 'all';
  query?: string;
}

export interface CreateBankItemInput {
  title: string;
  category: TaskBankCategory;
  group?: string;
  estimated_minutes: number;
  hat: HatType;
  tier?: TaskTier;
  done_definition?: string;
  first_micro_step?: string;
  class_tag?: string;
}

export type UpdateBankItemInput = Partial<CreateBankItemInput>;

export interface FindNextFreeSlotParams {
  durationMinutes: number;
  now: Date;
  settings: UserSettings;
  externalEvents?: CalendarEvent[];
  tasks?: Task[];
  hat?: HatType;
  tier?: TaskTier;
  maxDays?: number;
}

export interface FreeSlotMatch {
  date_iso: string;
  start_iso: string;
  end_iso: string;
  start_time: string;
  end_time: string;
  day_label: string;
}

export function createEmptyTaskBank(): TaskBankState {
  return {
    customItems: [],
    hiddenBuiltinIds: [],
  };
}

export function normalizeTaskBankState(
  taskBank?: TaskBankState | null,
): TaskBankState {
  if (!taskBank) {
    return createEmptyTaskBank();
  }
  return {
    customItems: [...taskBank.customItems],
    hiddenBuiltinIds: [...taskBank.hiddenBuiltinIds],
  };
}

export function clampBankMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) {
    return 30;
  }
  return Math.max(
    TASK_BANK_MIN_MINUTES,
    Math.min(TASK_BANK_MAX_MINUTES, Math.round(minutes)),
  );
}

function defaultIdGenerator(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `bank-custom-${crypto.randomUUID()}`;
  }
  return `bank-custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function formatLocalDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getVisibleBankItems(
  taskBank: TaskBankState | undefined,
  filters: TaskBankFilter = {},
  builtinItems: readonly TaskBankItem[] = TASK_BANK_SEED,
): TaskBankItem[] {
  const state = normalizeTaskBankState(taskBank);
  const hiddenSet = new Set(state.hiddenBuiltinIds);
  const visibleBuiltins = builtinItems.filter((item) => !hiddenSet.has(item.id));
  const combined = [...visibleBuiltins, ...state.customItems];

  const category = filters.category;
  const query = (filters.query ?? '').trim().toLowerCase();

  return combined
    .filter((item) => {
      if (category && category !== 'all' && item.category !== category) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        item.title.toLowerCase().includes(query) ||
        item.group.toLowerCase().includes(query) ||
        (item.class_tag?.toLowerCase().includes(query) ?? false)
      );
    })
    .sort((a, b) => {
      const groupCmp = a.group.localeCompare(b.group, 'he');
      if (groupCmp !== 0) {
        return groupCmp;
      }
      return a.title.localeCompare(b.title, 'he');
    });
}

export function getHiddenBuiltinItems(
  taskBank: TaskBankState | undefined,
  builtinItems: readonly TaskBankItem[] = TASK_BANK_SEED,
): TaskBankItem[] {
  const hiddenSet = new Set(taskBank?.hiddenBuiltinIds ?? []);
  if (hiddenSet.size === 0) {
    return [];
  }
  return builtinItems.filter((item) => hiddenSet.has(item.id));
}

export function bankItemToCreateTaskInput(
  item: TaskBankItem,
  overrides?: {
    estimated_minutes?: number;
    sprint_id?: string | null;
    scheduled_start?: string | null;
    scheduled_end?: string | null;
    due_date?: string | null;
    class_tag?: string;
  },
): CreateTaskInput {
  const isErrand = item.hat === 'home_errands' || item.tier === 'errand';
  const energySlot: EnergySlot = isErrand
    ? 'afternoon_light'
    : HAT_META[item.hat].defaultEnergySlot;

  const estimatedMinutes = clampBankMinutes(
    overrides?.estimated_minutes ?? item.estimated_minutes,
  );
  const classTag = overrides?.class_tag?.trim();

  return {
    title: item.title.trim(),
    hat: item.hat,
    tier: item.tier,
    energy_slot: energySlot,
    done_definition:
      item.done_definition.trim() || 'הושלם כשהמשימה מוכנה לשימוש (80%)',
    first_micro_step:
      item.first_micro_step.trim() ||
      'לפתוח את הקובץ או החומר הרלוונטי ולהתחיל בצעד קטן',
    estimated_minutes: estimatedMinutes,
    ...(classTag ? { class_tag: classTag } : {}),
    ...(overrides?.sprint_id !== undefined
      ? { sprint_id: overrides.sprint_id }
      : {}),
    ...(overrides?.scheduled_start !== undefined
      ? { scheduled_start: overrides.scheduled_start }
      : {}),
    ...(overrides?.scheduled_end !== undefined
      ? { scheduled_end: overrides.scheduled_end }
      : {}),
    ...(overrides?.due_date !== undefined
      ? { due_date: overrides.due_date }
      : {}),
  };
}

export function findNextFreeSlotForTask(
  params: FindNextFreeSlotParams,
): FreeSlotMatch | null {
  const {
    durationMinutes,
    now,
    settings,
    externalEvents = [],
    tasks = [],
    hat,
    tier,
    maxDays = 7,
  } = params;

  const safeDuration = clampBankMinutes(durationMinutes);
  const daysToSearch = Math.max(1, Math.min(14, Math.round(maxDays)));

  const baseWorkStart =
    settings.midweek_work_start?.trim() ||
    DEFAULT_SETTINGS.midweek_work_start ||
    '08:00';
  const baseWorkEnd =
    settings.afternoon_end?.trim() || DEFAULT_SETTINGS.afternoon_end || '19:00';
  const workStartMin = parseTimeToMinutes(baseWorkStart);
  const workEndMin = parseTimeToMinutes(baseWorkEnd);

  if (workEndMin - workStartMin < safeDuration) {
    return null;
  }

  const peakStartMin = parseTimeToMinutes(settings.morning_peak_start);
  const peakEndMin = parseTimeToMinutes(settings.morning_peak_end);
  const restrictedInMorningPeak =
    (hat !== undefined || tier !== undefined) &&
    !canScheduleTaskInSlot(
      {
        hat: hat ?? 'teaching',
        tier: tier ?? 'must_this_week',
      },
      'morning_peak',
    ).allowed;

  const scheduledTaskEvents: CalendarEvent[] = tasks
    .filter(
      (t) => t.status !== 'done' && Boolean(t.scheduled_start && t.scheduled_end),
    )
    .map((t) => ({
      id: `task-block-${t.id}`,
      source: 'sprint_block' as const,
      title: t.title,
      start: t.scheduled_start!,
      end: t.scheduled_end!,
      is_locked: false,
      task_id: t.id,
      hat: t.hat,
      tier: t.tier,
    }));

  for (let dayOffset = 0; dayOffset < daysToSearch; dayOffset += 1) {
    const targetDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + dayOffset,
    );
    const dateIso = formatLocalDateIso(targetDate);
    const dayKey = getWeekdayKeyFromDateIso(dateIso);
    const isSprintDay = dayKey === 'sunday' || dayKey === 'monday';

    let dayStartMin = workStartMin;
    if (dayOffset === 0) {
      const rawNowMin =
        now.getHours() * 60 +
        now.getMinutes() +
        (now.getSeconds() > 0 || now.getMilliseconds() > 0 ? 1 : 0);
      const roundedNowMin = Math.ceil(rawNowMin / 5) * 5;
      dayStartMin = Math.max(workStartMin, roundedNowMin);
    }

    if (workEndMin - dayStartMin < safeDuration) {
      continue;
    }

    const dayResult = calculateDayFreeWindows({
      dateIso,
      settings,
      externalEvents,
      tasks,
      windowStart: minutesToTimeString(dayStartMin),
      windowEnd: baseWorkEnd,
      minWindowMinutes: safeDuration,
    });

    if (dayResult.free_windows.length === 0) {
      continue;
    }

    const dayAllEvents: CalendarEvent[] = [
      ...buildScheduleBusyEventsForDate(dateIso, settings),
      ...externalEvents,
      ...scheduledTaskEvents,
    ];

    for (const win of dayResult.free_windows) {
      if (win.duration_minutes < safeDuration) {
        continue;
      }

      const winStartMin = parseTimeToMinutes(win.start_time);
      const winEndMin = parseTimeToMinutes(win.end_time);
      let candidateStartMin = winStartMin;

      if (
        isSprintDay &&
        restrictedInMorningPeak &&
        candidateStartMin >= peakStartMin &&
        candidateStartMin < peakEndMin
      ) {
        candidateStartMin = peakEndMin;
      }

      if (winEndMin - candidateStartMin < safeDuration) {
        continue;
      }

      const candidateStartTime = minutesToTimeString(candidateStartMin);
      const conflict = findSlotConflict(
        dateIso,
        candidateStartTime,
        safeDuration,
        dayAllEvents,
      );

      if (!conflict.hasConflict) {
        const endTime = minutesToTimeString(candidateStartMin + safeDuration);
        return {
          date_iso: dateIso,
          start_iso: combineDateAndTimeIso(dateIso, candidateStartTime),
          end_iso: combineDateAndTimeIso(dateIso, endTime),
          start_time: candidateStartTime,
          end_time: endTime,
          day_label: WEEKDAY_FULL_LABELS[dayKey],
        };
      }

      if (conflict.suggestedStart) {
        let suggestedMin = parseTimeToMinutes(conflict.suggestedStart);
        if (
          isSprintDay &&
          restrictedInMorningPeak &&
          suggestedMin >= peakStartMin &&
          suggestedMin < peakEndMin
        ) {
          suggestedMin = peakEndMin;
        }
        if (
          suggestedMin >= dayStartMin &&
          suggestedMin + safeDuration <= winEndMin
        ) {
          const suggestedTime = minutesToTimeString(suggestedMin);
          const recheck = findSlotConflict(
            dateIso,
            suggestedTime,
            safeDuration,
            dayAllEvents,
          );
          if (!recheck.hasConflict) {
            const endTime = minutesToTimeString(suggestedMin + safeDuration);
            return {
              date_iso: dateIso,
              start_iso: combineDateAndTimeIso(dateIso, suggestedTime),
              end_iso: combineDateAndTimeIso(dateIso, endTime),
              start_time: suggestedTime,
              end_time: endTime,
              day_label: WEEKDAY_FULL_LABELS[dayKey],
            };
          }
        }
      }
    }
  }

  return null;
}

export function addCustomBankItem(
  taskBank: TaskBankState | undefined,
  input: CreateBankItemInput,
  idGenerator: () => string = defaultIdGenerator,
): { nextState: TaskBankState; item: TaskBankItem } {
  const title = input.title.trim();
  if (!title) {
    throw new Error('יש להזין שם לתבנית.');
  }

  const state = normalizeTaskBankState(taskBank);
  const group = input.group?.trim() || 'כללי';
  const tier: TaskTier = input.tier ?? HAT_META[input.hat].defaultTier;
  const classTag = input.class_tag?.trim();

  const item: TaskBankItem = {
    id: idGenerator(),
    title,
    category: input.category,
    group,
    estimated_minutes: clampBankMinutes(input.estimated_minutes),
    hat: input.hat,
    tier,
    done_definition:
      input.done_definition?.trim() || 'הושלם כשהמשימה מוכנה לשימוש (80%)',
    first_micro_step:
      input.first_micro_step?.trim() ||
      'לפתוח את הקובץ או החומר הרלוונטי ולהתחיל בצעד קטן',
    ...(classTag ? { class_tag: classTag } : {}),
    builtin: false,
  };

  return {
    nextState: {
      customItems: [...state.customItems, item],
      hiddenBuiltinIds: state.hiddenBuiltinIds,
    },
    item,
  };
}

export function updateCustomBankItem(
  taskBank: TaskBankState | undefined,
  itemId: string,
  patch: UpdateBankItemInput,
): TaskBankState {
  const state = normalizeTaskBankState(taskBank);
  return {
    customItems: state.customItems.map((item) => {
      if (item.id !== itemId) {
        return item;
      }
      const nextTitle =
        patch.title !== undefined ? patch.title.trim() || item.title : item.title;
      const nextGroup =
        patch.group !== undefined ? patch.group.trim() || 'כללי' : item.group;
      const nextClassTag =
        patch.class_tag !== undefined ? patch.class_tag.trim() : item.class_tag;

      const updated: TaskBankItem = {
        ...item,
        title: nextTitle,
        category: patch.category ?? item.category,
        group: nextGroup,
        estimated_minutes:
          patch.estimated_minutes !== undefined
            ? clampBankMinutes(patch.estimated_minutes)
            : item.estimated_minutes,
        hat: patch.hat ?? item.hat,
        tier: patch.tier ?? item.tier,
        done_definition:
          patch.done_definition !== undefined
            ? patch.done_definition.trim() || item.done_definition
            : item.done_definition,
        first_micro_step:
          patch.first_micro_step !== undefined
            ? patch.first_micro_step.trim() || item.first_micro_step
            : item.first_micro_step,
        builtin: false,
      };

      if (nextClassTag) {
        updated.class_tag = nextClassTag;
      } else {
        delete updated.class_tag;
      }

      return updated;
    }),
    hiddenBuiltinIds: state.hiddenBuiltinIds,
  };
}

export function deleteCustomBankItem(
  taskBank: TaskBankState | undefined,
  itemId: string,
): TaskBankState {
  const state = normalizeTaskBankState(taskBank);
  return {
    customItems: state.customItems.filter((item) => item.id !== itemId),
    hiddenBuiltinIds: state.hiddenBuiltinIds,
  };
}

export function hideBuiltinBankItem(
  taskBank: TaskBankState | undefined,
  itemId: string,
): TaskBankState {
  const state = normalizeTaskBankState(taskBank);
  if (state.hiddenBuiltinIds.includes(itemId)) {
    return state;
  }
  return {
    customItems: state.customItems,
    hiddenBuiltinIds: [...state.hiddenBuiltinIds, itemId],
  };
}

export function unhideBuiltinBankItem(
  taskBank: TaskBankState | undefined,
  itemId: string,
): TaskBankState {
  const state = normalizeTaskBankState(taskBank);
  return {
    customItems: state.customItems,
    hiddenBuiltinIds: state.hiddenBuiltinIds.filter((id) => id !== itemId),
  };
}

export function restoreHiddenBankItems(
  taskBank: TaskBankState | undefined,
): TaskBankState {
  const state = normalizeTaskBankState(taskBank);
  return {
    customItems: state.customItems,
    hiddenBuiltinIds: [],
  };
}
