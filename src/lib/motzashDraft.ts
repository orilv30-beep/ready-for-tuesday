import type { SprintDayKey } from '../types';
import type { SmartSprintPlanOverrides } from './sprintAutoPlanner';
import type { WizardStepNumber } from '../components/motzash/WizardStepper';

export const MOTZASH_DRAFT_KEY = 'ready_for_tuesday_motzash_draft_v1';

export interface MotzashDraft {
  step: WizardStepNumber;
  weekStartDate?: string;
  hasActiveStudioProject: boolean;
  selectedTaskIds: string[];
  anchorTaskId: string | null;
  anchorMicroStep: string;
  anchorDoneDefinition: string;
  autoScheduleEnabled?: boolean;
  planOverrides?: SmartSprintPlanOverrides;
}

function sanitizeOverrides(raw: unknown): SmartSprintPlanOverrides {
  if (!raw || typeof raw !== 'object') return {};
  const record = raw as Record<string, unknown>;
  const forceSprintTaskIds = Array.isArray(record.forceSprintTaskIds)
    ? record.forceSprintTaskIds.filter((id): id is string => typeof id === 'string')
    : [];
  const forceMidweekTaskIds = Array.isArray(record.forceMidweekTaskIds)
    ? record.forceMidweekTaskIds.filter((id): id is string => typeof id === 'string')
    : [];
  const pinnedSprintDay: Record<string, SprintDayKey> = {};
  if (record.pinnedSprintDay && typeof record.pinnedSprintDay === 'object') {
    for (const [taskId, day] of Object.entries(record.pinnedSprintDay as Record<string, unknown>)) {
      if (day === 'sunday' || day === 'monday') {
        pinnedSprintDay[taskId] = day;
      }
    }
  }
  return { forceSprintTaskIds, forceMidweekTaskIds, pinnedSprintDay };
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function clearMotzashDraft(storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(MOTZASH_DRAFT_KEY);
  } catch {
    // Non-fatal cleanup error
  }
}

export function loadMotzashDraft(
  expectedWeekStartDate?: string,
  storage?: Storage,
): MotzashDraft | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(MOTZASH_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MotzashDraft>;
    if (!parsed || typeof parsed !== 'object') return null;

    const draftWeekStart =
      typeof parsed.weekStartDate === 'string' && parsed.weekStartDate.trim().length > 0
        ? parsed.weekStartDate.trim()
        : undefined;

    if (
      expectedWeekStartDate &&
      draftWeekStart &&
      draftWeekStart !== expectedWeekStartDate
    ) {
      clearMotzashDraft(target);
      return null;
    }

    const step: WizardStepNumber =
      parsed.step === 2 || parsed.step === 3 ? parsed.step : 1;
    return {
      step,
      ...(draftWeekStart ? { weekStartDate: draftWeekStart } : {}),
      hasActiveStudioProject: Boolean(parsed.hasActiveStudioProject),
      selectedTaskIds: Array.isArray(parsed.selectedTaskIds)
        ? parsed.selectedTaskIds.filter((id): id is string => typeof id === 'string')
        : [],
      anchorTaskId: typeof parsed.anchorTaskId === 'string' ? parsed.anchorTaskId : null,
      anchorMicroStep: typeof parsed.anchorMicroStep === 'string' ? parsed.anchorMicroStep : '',
      anchorDoneDefinition:
        typeof parsed.anchorDoneDefinition === 'string' ? parsed.anchorDoneDefinition : '',
      autoScheduleEnabled:
        typeof parsed.autoScheduleEnabled === 'boolean' ? parsed.autoScheduleEnabled : true,
      planOverrides: sanitizeOverrides(parsed.planOverrides),
    };
  } catch {
    return null;
  }
}

export function saveMotzashDraft(draft: MotzashDraft, storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(MOTZASH_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Non-fatal draft storage error
  }
}
