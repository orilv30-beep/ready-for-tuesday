import { describe, expect, it } from 'vitest';
import {
  filterBacklogTasks,
  filterBacklogTemplates,
  isBacklogCrossHatSearch,
} from '../lib/backlogFilter';
import type { RecurringTemplate, Task } from '../types';

function makeTask(overrides: Partial<Task> & { id: string }): Task {
  return {
    user_id: 'u1',
    sprint_id: null,
    title: 'משימה',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'מוכן',
    first_micro_step: 'לפתוח',
    estimated_minutes: 30,
    actual_minutes: 0,
    status: 'backlog',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

function makeTemplate(
  overrides: Partial<RecurringTemplate> & { id: string },
): RecurringTemplate {
  return {
    user_id: 'u1',
    title: 'תבנית',
    hat: 'teaching',
    tier: 'must_this_week',
    default_estimated_minutes: 30,
    ...overrides,
  };
}

describe('backlogFilter', () => {
  const tasks: Task[] = [
    makeTask({
      id: 't1',
      title: 'מערך שיעור מוזיקה',
      hat: 'teaching',
      tier: 'must_this_week',
    }),
    makeTask({
      id: 't2',
      title: 'מיקס מוזיקה ללקוח',
      hat: 'studio',
      tier: 'must_this_week',
    }),
    makeTask({
      id: 't3',
      title: 'דף עבודה מוזיקה לשבוע הבא',
      hat: 'teaching',
      tier: 'buffer_next_week',
    }),
    makeTask({
      id: 't4',
      title: 'כביסה',
      hat: 'home_errands',
      tier: 'errand',
      first_micro_step: 'להפעיל מכונה עם מוזיקה ברקע',
    }),
    makeTask({
      id: 't5',
      title: 'משימה שהושלמה מוזיקה',
      hat: 'studio',
      tier: 'must_this_week',
      status: 'done',
    }),
  ];

  const templates: RecurringTemplate[] = [
    makeTemplate({ id: 'tpl1', title: 'תכנון מוזיקה שבועי', hat: 'teaching' }),
    makeTemplate({ id: 'tpl2', title: 'שיווק מוזיקה באינסטגרם', hat: 'studio' }),
    makeTemplate({ id: 'tpl3', title: 'סדר בבית', hat: 'home_errands' }),
  ];

  it('filters strictly by selectedHat when searchQuery is empty or whitespace', () => {
    expect(isBacklogCrossHatSearch('')).toBe(false);
    expect(isBacklogCrossHatSearch('   ')).toBe(false);

    const teachingOnly = filterBacklogTasks({
      tasks,
      selectedHat: 'teaching',
      selectedFilter: 'all',
      searchQuery: '   ',
    });
    expect(teachingOnly.map((t) => t.id)).toEqual(['t1', 't3']);
  });

  it('ignores selectedHat and returns matches from all hats when searching', () => {
    expect(isBacklogCrossHatSearch('מוזיקה')).toBe(true);

    const allHatsMatches = filterBacklogTasks({
      tasks,
      selectedHat: 'teaching',
      selectedFilter: 'all',
      searchQuery: 'מוזיקה',
    });
    // Excludes t5 because status === 'done'; includes t4 via first_micro_step
    expect(allHatsMatches.map((t) => t.id)).toEqual(['t1', 't2', 't3', 't4']);
  });

  it('still respects selectedFilter tier while searching across all hats', () => {
    const mustMatches = filterBacklogTasks({
      tasks,
      selectedHat: 'home_errands',
      selectedFilter: 'must_this_week',
      searchQuery: 'מוזיקה',
    });
    expect(mustMatches.map((t) => t.id)).toEqual(['t1', 't2']);

    const bufferMatches = filterBacklogTasks({
      tasks,
      selectedHat: 'studio',
      selectedFilter: 'buffer_next_week',
      searchQuery: 'מוזיקה',
    });
    expect(bufferMatches.map((t) => t.id)).toEqual(['t3']);

    const recurringFilterTasks = filterBacklogTasks({
      tasks,
      selectedHat: 'teaching',
      selectedFilter: 'recurring',
      searchQuery: 'מוזיקה',
    });
    expect(recurringFilterTasks).toEqual([]);
  });

  it('filters recurring templates by selectedHat normally and across all hats when searching', () => {
    const normalTemplates = filterBacklogTemplates({
      templates,
      selectedHat: 'teaching',
      selectedFilter: 'all',
      searchQuery: '',
    });
    expect(normalTemplates.map((t) => t.id)).toEqual(['tpl1']);

    const crossHatTemplates = filterBacklogTemplates({
      templates,
      selectedHat: 'home_errands',
      selectedFilter: 'all',
      searchQuery: 'מוזיקה',
    });
    expect(crossHatTemplates.map((t) => t.id)).toEqual(['tpl1', 'tpl2']);

    const hiddenOnMustFilter = filterBacklogTemplates({
      templates,
      selectedHat: 'teaching',
      selectedFilter: 'must_this_week',
      searchQuery: 'מוזיקה',
    });
    expect(hiddenOnMustFilter).toEqual([]);
  });
});
