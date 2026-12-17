import { describe, expect, it } from 'vitest';
import {
  buildSprintBlockDescription,
  buildWeekSummaryDescription,
  buildWeekSummaryEventPayload,
  WEEK_SUMMARY_EVENT_SUMMARY,
} from '../lib/weekSummary';
import type { Task, WeeklySprint } from '../types';

function makeSprint(overrides: Partial<WeeklySprint> = {}): WeeklySprint {
  return {
    id: 'sprint-1',
    user_id: 'local-user',
    week_start_date: '2026-12-20',
    status: 'active',
    has_active_studio_project: false,
    anchor_task_id: null,
    motzash_completed_at: '2026-12-19T19:00:00.000Z',
    completed_at: null,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: 'local-user',
    sprint_id: 'sprint-1',
    title: 'משימה לדוגמה',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'תוצר מוכן',
    first_micro_step: 'פתיחת קובץ',
    estimated_minutes: 45,
    actual_minutes: 0,
    status: 'planned',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-19T18:00:00.000Z',
    updated_at: '2026-12-19T18:00:00.000Z',
    ...overrides,
  };
}

describe('weekSummary', () => {
  it('formats header with week range and updated timestamp and formats scheduled/unscheduled tasks exactly', () => {
    const sprint = makeSprint({ week_start_date: '2026-12-20' });
    const now = new Date(2026, 11, 19, 21, 30);

    const tasks: Task[] = [
      makeTask({
        id: 'task-unscheduled',
        title: 'ערבוב שיר',
        hat: 'studio',
        status: 'planned',
        created_at: '2026-12-19T18:00:00.000Z',
      }),
      makeTask({
        id: 'task-tuesday',
        title: 'הכנת מצגת',
        hat: 'teaching',
        status: 'in_progress',
        scheduled_start: '2026-12-22T16:00:00',
        scheduled_end: '2026-12-22T17:30:00',
        created_at: '2026-12-19T17:00:00.000Z',
      }),
      makeTask({
        id: 'task-sunday-done',
        title: 'בדיקת מבחנים',
        hat: 'teaching',
        status: 'done',
        scheduled_start: '2026-12-20T09:00:00',
        scheduled_end: '2026-12-20T10:00:00',
        created_at: '2026-12-19T19:00:00.000Z',
      }),
      makeTask({
        id: 'task-other-sprint',
        sprint_id: 'sprint-other',
        title: 'לא אמור להופיע',
      }),
      makeTask({
        id: 'task-backlog',
        sprint_id: null,
        title: 'בקלוג בלבד',
      }),
    ];

    const desc = buildWeekSummaryDescription(sprint, tasks, now);
    expect(desc).toBe(
      [
        'שבוע 20/12/2026 – 26/12/2026 | עודכן: 19/12/2026 21:30',
        '✅ בוצע | בדיקת מבחנים | הוראה ובית ספר | ראשון 09:00–10:00',
        '⏳ פתוח | הכנת מצגת | הוראה ובית ספר | שלישי 16:00–17:30',
        '⏳ פתוח | ערבוב שיר | אולפן | לא שובץ',
      ].join('\n'),
    );
  });

  it('sorts scheduled tasks by scheduled_start ascending and unscheduled tasks by created_at then id', () => {
    const sprint = makeSprint({ week_start_date: '2026-12-20' });
    const now = new Date(2026, 11, 20, 8, 5);

    const tasks: Task[] = [
      makeTask({
        id: 'u-b',
        title: 'לא משובצת ב',
        created_at: '2026-12-19T10:00:00.000Z',
      }),
      makeTask({
        id: 'u-a',
        title: 'לא משובצת א',
        created_at: '2026-12-19T10:00:00.000Z',
      }),
      makeTask({
        id: 'u-early',
        title: 'לא משובצת מוקדמת',
        created_at: '2026-12-19T09:00:00.000Z',
      }),
      makeTask({
        id: 's-late',
        title: 'משובצת מאוחרת',
        scheduled_start: '2026-12-21T11:00:00',
        scheduled_end: '2026-12-21T12:00:00',
      }),
      makeTask({
        id: 's-early',
        title: 'משובצת מוקדמת',
        scheduled_start: '2026-12-20T08:30:00',
        scheduled_end: '2026-12-20T09:15:00',
      }),
    ];

    const lines = buildWeekSummaryDescription(sprint, tasks, now).split('\n');
    expect(lines[0]).toBe(
      'שבוע 20/12/2026 – 26/12/2026 | עודכן: 20/12/2026 08:05',
    );
    expect(lines.slice(1).map((l) => l.split(' | ')[1])).toEqual([
      'משובצת מוקדמת',
      'משובצת מאוחרת',
      'לא משובצת מוקדמת',
      'לא משובצת א',
      'לא משובצת ב',
    ]);
  });

  it('sanitizes newlines and pipe separators in task titles to keep single-line rows', () => {
    const sprint = makeSprint();
    const now = new Date(2026, 11, 20, 10, 0);
    const task = makeTask({
      id: 't-dirty',
      title: 'שיעור ראשון\nחלק ב | חזרה\r\nסיכום',
      hat: 'home_errands',
    });

    const lines = buildWeekSummaryDescription(sprint, [task], now).split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe(
      '⏳ פתוח | שיעור ראשון חלק ב חזרה סיכום | בית וסידורים | לא שובץ',
    );
    expect(lines[1]!.split(' | ')).toHaveLength(4);
  });

  it('outputs empty-week line when sprint has no tasks', () => {
    const sprint = makeSprint({ week_start_date: '2026-12-27' });
    const now = new Date(2026, 11, 26, 20, 0);

    const desc = buildWeekSummaryDescription(sprint, [], now);
    expect(desc).toBe(
      'שבוע 27/12/2026 – 02/01/2027 | עודכן: 26/12/2026 20:00\nאין משימות השבוע',
    );
  });

  it('builds all-day transparent event payload with local date rollover and markers', () => {
    const sprint = makeSprint({
      id: 'sprint-year-end',
      week_start_date: '2026-12-31',
    });
    const now = new Date(2026, 11, 30, 19, 45);
    const task = makeTask({
      id: 't-1',
      sprint_id: 'sprint-year-end',
      title: 'סיכום שנה',
      hat: 'personal_projects',
    });

    const payload = buildWeekSummaryEventPayload(sprint, [task], now);
    expect(payload.summary).toBe(WEEK_SUMMARY_EVENT_SUMMARY);
    expect(payload.start).toEqual({ date: '2026-12-31' });
    expect(payload.end).toEqual({ date: '2027-01-01' });
    expect(payload.transparency).toBe('transparent');
    expect(payload.extendedProperties).toEqual({
      private: {
        rft_kind: 'week_summary',
        rft_sprint_id: 'sprint-year-end',
      },
    });
    expect(payload.description).toContain('שבוע 31/12/2026 – 06/01/2027');
    expect(payload.description).toContain(
      '⏳ פתוח | סיכום שנה | פרויקטים אישיים | לא שובץ',
    );
  });

  it('builds sprint block description with status first line for open and done tasks', () => {
    const openTask = makeTask({
      hat: 'teaching',
      status: 'planned',
      done_definition: '20 מבחנים בדוקים',
      first_micro_step: 'פתיחת תיקיית המבחנים',
    });
    const doneTask = makeTask({
      hat: 'studio',
      status: 'done',
      done_definition: 'מיקס מיוצא',
      first_micro_step: 'פתיחת פרויקט Logic',
    });

    expect(buildSprintBlockDescription(openTask)).toBe(
      [
        'סטטוס: ⏳ פתוח',
        'כובע: הוראה ובית ספר',
        'הגדרת סיום: 20 מבחנים בדוקים',
        'צעד ראשון: פתיחת תיקיית המבחנים',
      ].join('\n'),
    );

    expect(buildSprintBlockDescription(doneTask)).toBe(
      [
        'סטטוס: ✅ בוצע',
        'כובע: אולפן',
        'הגדרת סיום: מיקס מיוצא',
        'צעד ראשון: פתיחת פרויקט Logic',
      ].join('\n'),
    );
  });
});
