import { describe, expect, it } from 'vitest';
import {
  calculateDayExternalBlockedMorningMinutes,
  calculateSprintCapacity,
  findSlotConflict,
} from '../lib/capacityEngine';
import { DEFAULT_SETTINGS, DEFAULT_USER_ID } from '../lib/constants';
import { combineDateAndTimeIso } from '../lib/dateUtils';
import type { CalendarEvent, Task, WeeklySprint } from '../types';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: DEFAULT_USER_ID,
    sprint_id: 'sprint-1',
    title: 'משימת בדיקה',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'מוכן',
    first_micro_step: 'פתיחת קובץ',
    estimated_minutes: 60,
    actual_minutes: 0,
    status: 'planned',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-19T18:00:00Z',
    updated_at: '2026-12-19T18:00:00Z',
    ...overrides,
  };
}

function makeSprint(overrides: Partial<WeeklySprint> = {}): WeeklySprint {
  return {
    id: 'sprint-1',
    user_id: DEFAULT_USER_ID,
    week_start_date: '2026-12-20',
    status: 'active',
    has_active_studio_project: false,
    anchor_task_id: null,
    motzash_completed_at: '2026-12-19T19:00:00Z',
    completed_at: null,
    ...overrides,
  };
}

describe('capacityEngine', () => {
  it('merges overlapping external Google Calendar events in morning peak without double counting', () => {
    const events: CalendarEvent[] = [
      {
        id: 'ev-1',
        source: 'google_external',
        title: 'פגישה א',
        start: combineDateAndTimeIso('2026-12-20', '09:30'),
        end: combineDateAndTimeIso('2026-12-20', '10:30'),
        is_locked: true,
      },
      {
        id: 'ev-2',
        source: 'google_external',
        title: 'פגישה ב חופפת',
        start: combineDateAndTimeIso('2026-12-20', '10:00'),
        end: combineDateAndTimeIso('2026-12-20', '11:00'),
        is_locked: true,
      },
      {
        id: 'ev-3',
        source: 'google_external',
        title: 'אירוע חוצה גבול בוקר',
        start: combineDateAndTimeIso('2026-12-20', '12:30'),
        end: combineDateAndTimeIso('2026-12-20', '14:00'),
        is_locked: true,
      },
      {
        id: 'ev-4',
        source: 'sprint_block',
        title: 'בלוק פנימי לא נספר כחסימה חיצונית',
        start: combineDateAndTimeIso('2026-12-20', '08:30'),
        end: combineDateAndTimeIso('2026-12-20', '09:15'),
        is_locked: false,
      },
    ];

    const blocked = calculateDayExternalBlockedMorningMinutes(
      '2026-12-20',
      DEFAULT_SETTINGS,
      events,
    );
    // 09:30..11:00 (90m) + 12:30..13:00 (30m) = 120m
    expect(blocked).toBe(120);
  });

  it('calculates sprint capacity, detects morning overload and errands cap', () => {
    const sprint = makeSprint();
    const externalEvents: CalendarEvent[] = [
      {
        id: 'ext-1',
        source: 'google_external',
        title: 'ישיבת צוות',
        start: combineDateAndTimeIso('2026-12-20', '10:30'),
        end: combineDateAndTimeIso('2026-12-20', '11:30'),
        is_locked: true,
      },
    ];

    const tasks: Task[] = [
      makeTask({ id: 't1', estimated_minutes: 300 }),
      makeTask({ id: 't2', estimated_minutes: 240 }),
      makeTask({
        id: 't3',
        hat: 'home_errands',
        tier: 'errand',
        energy_slot: 'afternoon_light',
        estimated_minutes: 75,
      }),
    ];

    const summary = calculateSprintCapacity({
      sprint,
      tasks,
      settings: DEFAULT_SETTINGS,
      externalEvents,
    });

    expect(summary.morning_peak_total_minutes).toBe(540);
    expect(summary.external_blocked_minutes).toBe(60);
    expect(summary.morning_peak_available_minutes).toBe(480);
    expect(summary.planned_morning_minutes).toBe(540);
    expect(summary.remaining_morning_minutes).toBe(-60);
    expect(summary.is_morning_overloaded).toBe(true);
    expect(summary.errands_planned_minutes).toBe(75);
    expect(summary.errands_cap_minutes).toBe(60);
    expect(summary.is_errands_over_cap).toBe(true);
  });

  it('reduces recommended buffer target when active studio project mode is enabled', () => {
    const normalSprint = makeSprint({ has_active_studio_project: false });
    const studioSprint = makeSprint({ has_active_studio_project: true });

    const normalSummary = calculateSprintCapacity({
      sprint: normalSprint,
      tasks: [],
      settings: DEFAULT_SETTINGS,
      externalEvents: [],
    });

    const studioSummary = calculateSprintCapacity({
      sprint: studioSprint,
      tasks: [],
      settings: DEFAULT_SETTINGS,
      externalEvents: [],
    });

    expect(studioSummary.recommended_buffer_minutes).toBeLessThan(
      normalSummary.recommended_buffer_minutes,
    );
    expect(studioSummary.recommended_buffer_minutes).toBeGreaterThan(0);
  });

  it('supports single-day slice and excluding completed tasks', () => {
    const sprint = makeSprint();
    const tasks: Task[] = [
      makeTask({
        id: 'sun-done',
        estimated_minutes: 60,
        status: 'done',
        scheduled_start: combineDateAndTimeIso('2026-12-20', '08:30'),
        scheduled_end: combineDateAndTimeIso('2026-12-20', '09:30'),
      }),
      makeTask({
        id: 'sun-open',
        estimated_minutes: 45,
        status: 'planned',
        scheduled_start: combineDateAndTimeIso('2026-12-20', '09:30'),
        scheduled_end: combineDateAndTimeIso('2026-12-20', '10:15'),
      }),
      makeTask({
        id: 'mon-open',
        estimated_minutes: 90,
        status: 'planned',
        scheduled_start: combineDateAndTimeIso('2026-12-21', '08:30'),
        scheduled_end: combineDateAndTimeIso('2026-12-21', '10:00'),
      }),
    ];

    const sundayOnly = calculateSprintCapacity({
      sprint,
      tasks,
      settings: DEFAULT_SETTINGS,
      externalEvents: [],
      days: ['sunday'],
      includeCompleted: false,
    });

    expect(sundayOnly.morning_peak_total_minutes).toBe(270);
    expect(sundayOnly.planned_morning_minutes).toBe(45);
    expect(sundayOnly.errands_cap_minutes).toBe(30);
  });

  it('detects scheduling conflicts and suggests earliest non-overlapping slot', () => {
    const existing: CalendarEvent[] = [
      {
        id: 'ext-a',
        source: 'google_external',
        title: 'פגישה נעולה',
        start: combineDateAndTimeIso('2026-12-20', '10:00'),
        end: combineDateAndTimeIso('2026-12-20', '11:00'),
        is_locked: true,
      },
      {
        id: 'blk-b',
        source: 'sprint_block',
        title: 'בלוק אולפן',
        task_id: 'task-studio',
        start: combineDateAndTimeIso('2026-12-20', '11:00'),
        end: combineDateAndTimeIso('2026-12-20', '11:45'),
        is_locked: false,
      },
    ];

    const conflict = findSlotConflict('2026-12-20', '09:45', 45, existing);
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.conflictingEvent?.id).toBe('ext-a');
    expect(conflict.suggestedStart).toBe('11:45');

    const ownBlockCheck = findSlotConflict(
      '2026-12-20',
      '11:00',
      45,
      existing,
      'task-studio',
    );
    expect(ownBlockCheck.hasConflict).toBe(false);
    expect(ownBlockCheck.suggestedStart).toBeNull();
  });
});
