import { describe, expect, it } from 'vitest';
import { DEFAULT_USER_ID } from '../lib/constants';
import {
  createEmptySnapshot,
  createExampleSprintSnapshot,
  hasSampleData,
  removeSampleDataFromSnapshot,
} from '../lib/seedData';
import { validateAppSnapshot } from '../services/localStorageRepository';
import type { Task } from '../types';

function makeUserTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'user-task-1',
    user_id: DEFAULT_USER_ID,
    sprint_id: null,
    title: 'משימה אישית של אורי',
    hat: 'studio',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'מוכן',
    first_micro_step: 'פתיחת פרויקט',
    estimated_minutes: 45,
    actual_minutes: 0,
    status: 'backlog',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-14T08:00:00Z',
    updated_at: '2026-12-14T08:00:00Z',
    ...overrides,
  };
}

describe('sampleData flags and cleanup', () => {
  it('marks all seeded items with is_sample and contains no fake Google Calendar events', () => {
    const example = createExampleSprintSnapshot('2026-12-13');

    expect(hasSampleData(example)).toBe(true);
    expect(example.activeSprint?.is_sample).toBe(true);
    expect(example.tasks.length).toBeGreaterThan(0);
    expect(example.tasks.every((t) => t.is_sample === true)).toBe(true);
    expect(example.templates.length).toBeGreaterThan(0);
    expect(example.templates.every((tpl) => tpl.is_sample === true)).toBe(true);
    expect(example.parkingLot.length).toBeGreaterThan(0);
    expect(example.parkingLot.every((p) => p.is_sample === true)).toBe(true);
    expect(example.nightLogs.every((n) => n.is_sample === true)).toBe(true);
    // No fake Google Calendar events seeded
    expect(example.externalEvents).toEqual([]);
  });

  it('removes ONLY sample items while keeping all user items and settings intact', () => {
    const example = createExampleSprintSnapshot('2026-12-13');
    const userTaskInBacklog = makeUserTask({ id: 'user-backlog-1' });
    const userTaskInSprint = makeUserTask({
      id: 'user-sprint-1',
      sprint_id: example.activeSprint!.id,
      status: 'planned',
    });

    const mixed = {
      ...example,
      tasks: [...example.tasks, userTaskInBacklog, userTaskInSprint],
      templates: [
        ...example.templates,
        {
          id: 'user-tpl-1',
          user_id: DEFAULT_USER_ID,
          title: 'תבנית אישית',
          hat: 'teaching' as const,
          tier: 'must_this_week' as const,
          default_estimated_minutes: 30,
        },
      ],
      parkingLot: [
        ...example.parkingLot,
        {
          id: 'user-parking-1',
          user_id: DEFAULT_USER_ID,
          text: 'לקנות מיתרים',
          captured_during_task_id: null,
          created_at: '2026-12-14T10:00:00Z',
          processed: false,
        },
      ],
      externalEvents: [
        {
          id: 'ext-ex-old',
          source: 'google_external' as const,
          title: 'אירוע דוגמה ישן',
          start: '2026-12-13T10:00:00',
          end: '2026-12-13T11:00:00',
          calendar_id: 'primary',
          is_locked: true,
          is_sample: true,
        },
        {
          id: 'user-manual-1',
          source: 'google_external' as const,
          title: 'תור לרופא',
          start: '2026-12-13T12:00:00',
          end: '2026-12-13T12:45:00',
          calendar_id: 'manual',
          is_locked: true,
        },
      ],
      nightLogs: [
        ...example.nightLogs,
        {
          night_date: '2026-12-10',
          status: 'on_time' as const,
          closed_at: '2026-12-10T23:05:00',
        },
      ],
    };

    const cleaned = removeSampleDataFromSnapshot(mixed);

    expect(hasSampleData(cleaned)).toBe(false);
    expect(cleaned.tasks.map((t) => t.id)).toEqual([
      'user-backlog-1',
      'user-sprint-1',
    ]);
    expect(cleaned.templates.map((t) => t.id)).toEqual(['user-tpl-1']);
    expect(cleaned.parkingLot.map((p) => p.id)).toEqual(['user-parking-1']);
    expect(cleaned.externalEvents.map((e) => e.id)).toEqual(['user-manual-1']);
    expect(cleaned.nightLogs.map((n) => n.night_date)).toEqual(['2026-12-10']);
    // User had a task inside the sample sprint -> sprint stays alive as user sprint with anchor cleared
    expect(cleaned.activeSprint).not.toBeNull();
    expect(cleaned.activeSprint?.is_sample).toBe(false);
    expect(cleaned.activeSprint?.anchor_task_id).toBeNull();
  });

  it('clears activeSprint completely when it is a sample sprint with no user tasks', () => {
    const example = createExampleSprintSnapshot('2026-12-13');
    const cleaned = removeSampleDataFromSnapshot(example);

    expect(hasSampleData(cleaned)).toBe(false);
    expect(cleaned.activeSprint).toBeNull();
    expect(cleaned.tasks).toEqual([]);
    expect(cleaned.templates).toEqual([]);
    expect(cleaned.parkingLot).toEqual([]);
    expect(cleaned.nightLogs).toEqual([]);
  });

  it('preserves is_sample through localStorage snapshot validation and recognizes legacy seeded IDs', () => {
    const empty = createEmptySnapshot();
    const legacy = {
      ...empty,
      tasks: [
        makeUserTask({ id: 'task-ex-legacy', title: 'ישן' }),
        makeUserTask({ id: 'user-real-1', title: 'שלי' }),
      ],
    };

    const validated = validateAppSnapshot(legacy);
    expect(validated).not.toBeNull();
    expect(
      validated!.tasks.find((t) => t.id === 'task-ex-legacy')?.is_sample,
    ).toBe(true);
    expect(
      validated!.tasks.find((t) => t.id === 'user-real-1')?.is_sample,
    ).toBeUndefined();
  });
});
