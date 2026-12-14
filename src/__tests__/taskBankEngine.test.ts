import { describe, expect, it } from 'vitest';
import {
  cloneDefaultWeeklySchedule,
  DEFAULT_SETTINGS,
  HAT_ORDER,
  TASK_BANK_CATEGORY_ORDER,
} from '../lib/constants';
import {
  addCustomBankItem,
  bankItemToCreateTaskInput,
  createEmptyTaskBank,
  deleteCustomBankItem,
  findNextFreeSlotForTask,
  getHiddenBuiltinItems,
  getVisibleBankItems,
  hideBuiltinBankItem,
  restoreHiddenBankItems,
  TASK_BANK_MAX_MINUTES,
  TASK_BANK_MIN_MINUTES,
  unhideBuiltinBankItem,
  updateCustomBankItem,
} from '../lib/taskBankEngine';
import { TASK_BANK_SEED } from '../lib/taskBankSeed';
import type { CalendarEvent, Task, TaskBankItem, UserSettings } from '../types';

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    selected_calendar_ids: [...DEFAULT_SETTINGS.selected_calendar_ids],
    weekly_schedule: cloneDefaultWeeklySchedule(),
    ...overrides,
  };
}

describe('TASK_BANK_SEED integrity', () => {
  it('has unique stable IDs, valid minutes (5..240), non-empty categories, and all required fields', () => {
    expect(TASK_BANK_SEED.length).toBeGreaterThan(20);

    const ids = new Set<string>();
    const byCategory = new Map<string, number>();

    for (const item of TASK_BANK_SEED) {
      expect(item.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);

      expect(item.title.trim().length).toBeGreaterThan(0);
      expect(item.group.trim().length).toBeGreaterThan(0);
      expect(item.done_definition.trim().length).toBeGreaterThan(0);
      expect(item.first_micro_step.trim().length).toBeGreaterThan(0);
      expect(item.estimated_minutes).toBeGreaterThanOrEqual(TASK_BANK_MIN_MINUTES);
      expect(item.estimated_minutes).toBeLessThanOrEqual(TASK_BANK_MAX_MINUTES);
      expect(TASK_BANK_CATEGORY_ORDER).toContain(item.category);
      expect(HAT_ORDER).toContain(item.hat);
      expect(item.builtin).toBe(true);

      byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + 1);
    }

    for (const cat of TASK_BANK_CATEGORY_ORDER) {
      expect(byCategory.get(cat) ?? 0).toBeGreaterThan(0);
    }

    // Daycare pickup is already in the fixed weekly schedule and must not be duplicated here
    expect(
      TASK_BANK_SEED.some((item) => item.title.includes('איסוף שחר')),
    ).toBe(false);
  });
});

describe('taskBankEngine filtering, search, and CRUD', () => {
  it('filters by category and Hebrew search query across title, group, and class_tag, sorted by group then title', () => {
    const schoolOnly = getVisibleBankItems(createEmptyTaskBank(), {
      category: 'school',
    });
    expect(schoolOnly.length).toBeGreaterThan(0);
    expect(schoolOnly.every((item) => item.category === 'school')).toBe(true);

    // Verify sorting by group then title
    for (let i = 1; i < schoolOnly.length; i += 1) {
      const prev = schoolOnly[i - 1]!;
      const curr = schoolOnly[i]!;
      const groupCmp = prev.group.localeCompare(curr.group, 'he');
      if (groupCmp === 0) {
        expect(prev.title.localeCompare(curr.title, 'he')).toBeLessThanOrEqual(0);
      } else {
        expect(groupCmp).toBeLessThan(0);
      }
    }

    // Search by class_tag
    const civicsItems = getVisibleBankItems(createEmptyTaskBank(), {
      query: "אזרחות יב'",
    });
    expect(civicsItems.length).toBeGreaterThanOrEqual(3);
    expect(
      civicsItems.some((item) => item.id === 'bank-school-lesson-civics-12'),
    ).toBe(true);

    // Search by group name
    const pblItems = getVisibleBankItems(createEmptyTaskBank(), {
      query: 'PBL',
    });
    expect(pblItems.length).toBe(3);

    // Search in studio category
    const takbul = getVisibleBankItems(createEmptyTaskBank(), {
      category: 'studio',
      query: 'תקבול',
    });
    expect(takbul.map((i) => i.id)).toEqual(['bank-studio-takbul-receipt']);
  });

  it('hides builtin items, supports single undo and full restore, and performs immutable custom CRUD', () => {
    const initial = createEmptyTaskBank();
    const targetId = 'bank-school-lesson-history-t9';

    // Hide builtin
    const afterHide = hideBuiltinBankItem(initial, targetId);
    expect(initial.hiddenBuiltinIds).toEqual([]);
    expect(afterHide.hiddenBuiltinIds).toEqual([targetId]);
    expect(
      getVisibleBankItems(afterHide).some((item) => item.id === targetId),
    ).toBe(false);
    expect(getHiddenBuiltinItems(afterHide).map((i) => i.id)).toEqual([
      targetId,
    ]);

    // Idempotent duplicate hide
    expect(hideBuiltinBankItem(afterHide, targetId).hiddenBuiltinIds).toEqual([
      targetId,
    ]);

    // Hide a second builtin and undo just the first
    const secondId = 'bank-studio-song-mix';
    const twoHidden = hideBuiltinBankItem(afterHide, secondId);
    const afterUndoFirst = unhideBuiltinBankItem(twoHidden, targetId);
    expect(afterUndoFirst.hiddenBuiltinIds).toEqual([secondId]);

    // Restore all hidden builtins
    const restored = restoreHiddenBankItems(twoHidden);
    expect(restored.hiddenBuiltinIds).toEqual([]);
    expect(
      getVisibleBankItems(restored).some((item) => item.id === targetId),
    ).toBe(true);

    // Add custom item
    const { nextState: withCustom, item: created } = addCustomBankItem(
      restored,
      {
        title: 'הכנת סרטון קצר לתלמידים',
        category: 'school',
        group: 'דיגיטל',
        estimated_minutes: 25,
        hat: 'teaching',
        class_tag: "היסטוריה ט'",
      },
      () => 'bank-custom-test-1',
    );
    expect(created.id).toBe('bank-custom-test-1');
    expect(created.builtin).toBe(false);
    expect(created.tier).toBe('must_this_week');
    expect(restored.customItems).toEqual([]);
    expect(
      getVisibleBankItems(withCustom, { query: 'סרטון' }).map((i) => i.id),
    ).toEqual(['bank-custom-test-1']);

    // Update custom item
    const updated = updateCustomBankItem(withCustom, created.id, {
      title: 'הכנת סרטון סיכום לתלמידים',
      estimated_minutes: 35,
    });
    expect(updated.customItems[0]?.title).toBe('הכנת סרטון סיכום לתלמידים');
    expect(updated.customItems[0]?.estimated_minutes).toBe(35);

    // Delete custom item
    const deleted = deleteCustomBankItem(updated, created.id);
    expect(deleted.customItems).toEqual([]);
  });
});

describe('bankItemToCreateTaskInput', () => {
  it('maps a bank item to a valid CreateTaskInput and applies overrides', () => {
    const schoolItem = TASK_BANK_SEED.find(
      (i) => i.id === 'bank-school-lesson-history-t9',
    )!;
    const input = bankItemToCreateTaskInput(schoolItem, {
      estimated_minutes: 60,
      sprint_id: 'sprint-1',
      scheduled_start: '2026-12-20T09:00:00',
      scheduled_end: '2026-12-20T10:00:00',
    });

    expect(input).toEqual({
      title: schoolItem.title,
      hat: 'teaching',
      tier: 'must_this_week',
      energy_slot: 'morning_peak',
      done_definition: schoolItem.done_definition,
      first_micro_step: schoolItem.first_micro_step,
      estimated_minutes: 60,
      sprint_id: 'sprint-1',
      scheduled_start: '2026-12-20T09:00:00',
      scheduled_end: '2026-12-20T10:00:00',
    });

    const errandItem: TaskBankItem = TASK_BANK_SEED.find(
      (i) => i.id === 'bank-personal-forms-bureaucracy',
    )!;
    const errandInput = bankItemToCreateTaskInput(errandItem);
    expect(errandInput.energy_slot).toBe('afternoon_light');
    expect(errandInput.hat).toBe('home_errands');
    expect(errandInput.tier).toBe('errand');
  });
});

describe('findNextFreeSlotForTask', () => {
  it('finds the nearest free window that fits on the current day after now', () => {
    const settings = makeSettings();
    // Sunday 2026-12-20 at 09:03 -> rounded up to 09:05; Sunday has no school, pickup at 15:45
    const now = new Date(2026, 11, 20, 9, 3, 0);
    const slot = findNextFreeSlotForTask({
      durationMinutes: 45,
      now,
      settings,
      externalEvents: [],
      tasks: [],
      hat: 'teaching',
      tier: 'must_this_week',
    });

    expect(slot).not.toBeNull();
    expect(slot?.date_iso).toBe('2026-12-20');
    expect(slot?.day_label).toBe('יום ראשון');
    expect(slot?.start_time).toBe('09:05');
    expect(slot?.end_time).toBe('09:50');
    expect(slot?.start_iso).toBe('2026-12-20T09:05:00');
    expect(slot?.end_iso).toBe('2026-12-20T09:50:00');
  });

  it('skips windows that are too short and picks the next fitting window', () => {
    const settings = makeSettings();
    // Tuesday 2026-12-22 at 13:30: school 08:00-14:00, pickup 15:45-16:15, fixed studies 16:30-21:30.
    // Free window between 14:00 and 15:45 is 105 mins. Add an external meeting 14:20-15:45 so only 20 mins remain!
    const now = new Date(2026, 11, 22, 13, 30, 0);
    const externalEvents: CalendarEvent[] = [
      {
        id: 'ext-1',
        source: 'google_external',
        title: 'פגישה',
        start: '2026-12-22T14:20:00',
        end: '2026-12-22T15:45:00',
        is_locked: true,
      },
    ];

    // Ask for a 45-minute task: 14:00-14:20 (20m) is too short, so it moves to Wednesday 2026-12-23 14:00-14:45
    const slot = findNextFreeSlotForTask({
      durationMinutes: 45,
      now,
      settings,
      externalEvents,
      tasks: [],
      hat: 'teaching',
      tier: 'must_this_week',
    });

    expect(slot).not.toBeNull();
    expect(slot?.date_iso).toBe('2026-12-23');
    expect(slot?.day_label).toBe('יום רביעי');
    expect(slot?.start_time).toBe('14:00');
    expect(slot?.end_time).toBe('14:45');
  });

  it('avoids existing scheduled tasks and keeps errands out of Sunday/Monday morning peak', () => {
    const settings = makeSettings();
    const now = new Date(2026, 11, 20, 8, 30, 0); // Sunday morning peak (08:30-13:00)
    const existingTask: Task = {
      id: 't-1',
      user_id: 'local-user',
      sprint_id: 'sp-1',
      title: 'כבר משובץ',
      hat: 'home_errands',
      tier: 'errand',
      energy_slot: 'afternoon_light',
      done_definition: 'מוכן',
      first_micro_step: 'התחלה',
      estimated_minutes: 30,
      actual_minutes: 0,
      status: 'planned',
      rollover_count: 0,
      scheduled_start: '2026-12-20T13:00:00',
      scheduled_end: '2026-12-20T13:30:00',
      google_event_id: null,
      created_at: '2026-12-20T08:00:00Z',
      updated_at: '2026-12-20T08:00:00Z',
    };

    const slot = findNextFreeSlotForTask({
      durationMinutes: 30,
      now,
      settings,
      externalEvents: [],
      tasks: [existingTask],
      hat: 'home_errands',
      tier: 'errand',
    });

    expect(slot).not.toBeNull();
    expect(slot?.date_iso).toBe('2026-12-20');
    expect(slot?.start_time).toBe('13:30');
    expect(slot?.end_time).toBe('14:00');
  });

  it('returns null when no free window exists across all 7 days', () => {
    const settings = makeSettings();
    const now = new Date(2026, 11, 20, 8, 0, 0);
    const allDayBlocks: CalendarEvent[] = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const day = 20 + offset;
      const dateIso = `2026-12-${String(day).padStart(2, '0')}`;
      allDayBlocks.push({
        id: `block-${offset}`,
        source: 'google_external',
        title: 'יום חסום לגמרי',
        start: `${dateIso}T08:00:00`,
        end: `${dateIso}T19:00:00`,
        is_locked: true,
      });
    }

    const slot = findNextFreeSlotForTask({
      durationMinutes: 30,
      now,
      settings,
      externalEvents: allDayBlocks,
      tasks: [],
    });

    expect(slot).toBeNull();
  });
});
