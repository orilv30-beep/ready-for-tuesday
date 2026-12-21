import { describe, expect, it } from 'vitest';
import { closeSprintAndRollover } from '../lib/sprintLifecycle';
import {
  buildSprintBlockDescription,
  buildWeekSummaryDescription,
  buildWeekSummaryEventPayload,
  isTaskInWeekSummary,
  ROLLED_OVER_STATUS_LABEL,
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

  it('includes rolled-over unfinished tasks after Monday wrap-up with original schedule or unscheduled label alongside done tasks', () => {
    const sprint = makeSprint({
      id: 'sprint-monday-close',
      week_start_date: '2026-12-20',
    });
    const now = new Date(2026, 11, 21, 20, 15);

    const initialTasks: Task[] = [
      makeTask({
        id: 't-done',
        sprint_id: sprint.id,
        title: 'בדיקת מבחנים',
        hat: 'teaching',
        status: 'done',
        scheduled_start: '2026-12-20T09:00:00',
        scheduled_end: '2026-12-20T10:00:00',
        created_at: '2026-12-19T18:00:00.000Z',
      }),
      makeTask({
        id: 't-missed-scheduled',
        sprint_id: sprint.id,
        title: 'עריכת מיקס',
        hat: 'studio',
        status: 'in_progress',
        scheduled_start: '2026-12-21T11:00:00',
        scheduled_end: '2026-12-21T12:30:00',
        created_at: '2026-12-19T18:05:00.000Z',
      }),
      makeTask({
        id: 't-missed-unscheduled',
        sprint_id: sprint.id,
        title: 'סידור מדף',
        hat: 'home_errands',
        status: 'planned',
        scheduled_start: null,
        scheduled_end: null,
        created_at: '2026-12-19T18:10:00.000Z',
      }),
    ];

    const wrapUp = closeSprintAndRollover(
      sprint,
      initialTasks,
      '2026-12-21T20:15:00.000Z',
    );
    const summaryTasks = wrapUp.updatedTasks.filter((task) =>
      isTaskInWeekSummary(task, wrapUp.closedSprint),
    );
    expect(summaryTasks).toHaveLength(3);

    const desc = buildWeekSummaryDescription(
      wrapUp.closedSprint,
      summaryTasks,
      now,
    );
    expect(desc).toBe(
      [
        'שבוע 20/12/2026 – 26/12/2026 | עודכן: 21/12/2026 20:15',
        '✅ בוצע | בדיקת מבחנים | הוראה ובית ספר | ראשון 09:00–10:00',
        `${ROLLED_OVER_STATUS_LABEL} | עריכת מיקס | אולפן | שני 11:00–12:30`,
        `${ROLLED_OVER_STATUS_LABEL} | סידור מדף | בית וסידורים | לא שובץ`,
      ].join('\n'),
    );

    const taskLines = desc.split('\n').slice(1);
    for (const line of taskLines) {
      expect(line.split(' | ')).toHaveLength(4);
    }
  });

  it('keeps rolled-over task in old sprint summary even after it joins a new sprint and avoids duplicates', () => {
    const oldSprint = makeSprint({
      id: 'sprint-old',
      week_start_date: '2026-12-20',
      status: 'completed',
      completed_at: '2026-12-21T20:00:00.000Z',
    });
    const newSprint = makeSprint({
      id: 'sprint-new',
      week_start_date: '2026-12-27',
      status: 'active',
    });
    const now = new Date(2026, 11, 26, 21, 0);

    const reEnteredTask = makeTask({
      id: 't-reentered',
      sprint_id: newSprint.id,
      title: 'הכנת דף עבודה',
      hat: 'teaching',
      status: 'planned',
      scheduled_start: '2026-12-27T09:00:00',
      scheduled_end: '2026-12-27T10:00:00',
      rolled_from_sprint_id: oldSprint.id,
      rolled_scheduled_start: '2026-12-21T08:30:00',
      rolled_scheduled_end: '2026-12-21T09:15:00',
    });
    // Edge case: task both attached to oldSprint and marked rolled_from_sprint_id === oldSprint.id
    const sameSprintFlagged = makeTask({
      id: 't-same-sprint',
      sprint_id: oldSprint.id,
      title: 'משימה ללא כפילות',
      hat: 'studio',
      status: 'done',
      scheduled_start: '2026-12-20T10:00:00',
      scheduled_end: '2026-12-20T11:00:00',
      rolled_from_sprint_id: oldSprint.id,
      rolled_scheduled_start: '2026-12-20T08:00:00',
      rolled_scheduled_end: '2026-12-20T09:00:00',
    });

    const oldDesc = buildWeekSummaryDescription(
      oldSprint,
      [reEnteredTask, sameSprintFlagged, sameSprintFlagged],
      now,
    );
    expect(oldDesc).toBe(
      [
        'שבוע 20/12/2026 – 26/12/2026 | עודכן: 26/12/2026 21:00',
        '✅ בוצע | משימה ללא כפילות | אולפן | ראשון 10:00–11:00',
        '↩️ לא הושלם – חזר לבנק | הכנת דף עבודה | הוראה ובית ספר | שני 08:30–09:15',
      ].join('\n'),
    );

    const newDesc = buildWeekSummaryDescription(
      newSprint,
      [reEnteredTask, sameSprintFlagged],
      now,
    );
    expect(newDesc).toBe(
      [
        'שבוע 27/12/2026 – 02/01/2027 | עודכן: 26/12/2026 21:00',
        '⏳ פתוח | הכנת דף עבודה | הוראה ובית ספר | ראשון 09:00–10:00',
      ].join('\n'),
    );
  });

  it('orders active/done tasks first, then rolled-over tasks at the end sorted by original schedule then created_at then id', () => {
    const sprint = makeSprint({
      id: 'sprint-order',
      week_start_date: '2026-12-20',
    });
    const now = new Date(2026, 11, 21, 21, 0);

    const tasks: Task[] = [
      makeTask({
        id: 'r-u-b',
        sprint_id: null,
        status: 'backlog',
        title: 'חזר לא משובץ ב',
        rolled_from_sprint_id: sprint.id,
        rolled_scheduled_start: null,
        rolled_scheduled_end: null,
        created_at: '2026-12-19T10:00:00.000Z',
      }),
      makeTask({
        id: 'r-u-a',
        sprint_id: null,
        status: 'backlog',
        title: 'חזר לא משובץ א',
        rolled_from_sprint_id: sprint.id,
        rolled_scheduled_start: null,
        rolled_scheduled_end: null,
        created_at: '2026-12-19T10:00:00.000Z',
      }),
      makeTask({
        id: 'r-s-late',
        sprint_id: null,
        status: 'backlog',
        title: 'חזר משובץ מאוחר',
        rolled_from_sprint_id: sprint.id,
        rolled_scheduled_start: '2026-12-21T14:00:00',
        rolled_scheduled_end: '2026-12-21T15:00:00',
        created_at: '2026-12-19T08:00:00.000Z',
      }),
      makeTask({
        id: 'r-s-early',
        sprint_id: null,
        status: 'backlog',
        title: 'חזר משובץ מוקדם',
        rolled_from_sprint_id: sprint.id,
        rolled_scheduled_start: '2026-12-20T08:00:00',
        rolled_scheduled_end: '2026-12-20T09:00:00',
        created_at: '2026-12-19T12:00:00.000Z',
      }),
      makeTask({
        id: 'done-unscheduled',
        sprint_id: sprint.id,
        status: 'done',
        title: 'בוצע לא משובץ',
        scheduled_start: null,
        scheduled_end: null,
        created_at: '2026-12-19T09:00:00.000Z',
      }),
      makeTask({
        id: 'done-scheduled',
        sprint_id: sprint.id,
        status: 'done',
        title: 'בוצע משובץ',
        scheduled_start: '2026-12-21T09:00:00',
        scheduled_end: '2026-12-21T10:00:00',
        created_at: '2026-12-19T11:00:00.000Z',
      }),
    ];

    const lines = buildWeekSummaryDescription(sprint, tasks, now)
      .split('\n')
      .slice(1);

    expect(lines.map((line) => line.split(' | ')[1])).toEqual([
      'בוצע משובץ',
      'בוצע לא משובץ',
      'חזר משובץ מוקדם',
      'חזר משובץ מאוחר',
      'חזר לא משובץ א',
      'חזר לא משובץ ב',
    ]);
  });

  it('includes midweek pocket tasks scheduled within the 7-day sprint week, while excluding other-sprint, backlog, and out-of-week tasks', () => {
    const sprint = makeSprint({
      id: 'sprint-1',
      week_start_date: '2026-12-20',
    });
    const now = new Date(2026, 11, 20, 9, 0);

    const pocketTask = makeTask({
      id: 'pocket-wed',
      sprint_id: null,
      status: 'planned',
      title: 'הזמנת ציוד לאולפן',
      hat: 'studio',
      scheduled_start: '2026-12-23T11:00:00',
      scheduled_end: '2026-12-23T11:45:00',
    });
    const otherSprintPocket = makeTask({
      id: 'pocket-other-sprint',
      sprint_id: 'sprint-other',
      status: 'planned',
      title: 'משימה מספרינט אחר',
      scheduled_start: '2026-12-23T12:00:00',
      scheduled_end: '2026-12-23T12:30:00',
    });
    const backlogWithTime = makeTask({
      id: 'backlog-scheduled',
      sprint_id: null,
      status: 'backlog',
      title: 'בקלוג עם שעה',
      scheduled_start: '2026-12-23T13:00:00',
      scheduled_end: '2026-12-23T13:30:00',
    });
    const nextWeekPocket = makeTask({
      id: 'pocket-next-week',
      sprint_id: null,
      status: 'planned',
      title: 'שבוע הבא',
      scheduled_start: '2026-12-27T09:00:00',
      scheduled_end: '2026-12-27T10:00:00',
    });

    expect(isTaskInWeekSummary(pocketTask, sprint)).toBe(true);
    expect(isTaskInWeekSummary(otherSprintPocket, sprint)).toBe(false);
    expect(isTaskInWeekSummary(backlogWithTime, sprint)).toBe(false);
    expect(isTaskInWeekSummary(nextWeekPocket, sprint)).toBe(false);

    const desc = buildWeekSummaryDescription(
      sprint,
      [pocketTask, otherSprintPocket, backlogWithTime, nextWeekPocket],
      now,
    );
    expect(desc).toBe(
      [
        'שבוע 20/12/2026 – 26/12/2026 | עודכן: 20/12/2026 09:00',
        '⏳ פתוח | הזמנת ציוד לאולפן | אולפן | רביעי 11:00–11:45',
      ].join('\n'),
    );
  });

  it('includes unscheduled schoolPlans tasks for the sprint week with "שהייה <יום>" and avoids duplicates', () => {
    const sprint = makeSprint({
      id: 'sprint-1',
      week_start_date: '2026-12-20',
    });
    const now = new Date(2026, 11, 20, 9, 0);

    const schoolTask = makeTask({
      id: 'school-1',
      sprint_id: null,
      status: 'planned',
      title: 'הכנת דפי עבודה',
      hat: 'teaching',
      scheduled_start: null,
      scheduled_end: null,
    });
    const sprintScheduledTask = makeTask({
      id: 'sprint-sched-1',
      sprint_id: sprint.id,
      status: 'planned',
      title: 'שיעור פתיחה',
      hat: 'teaching',
      scheduled_start: '2026-12-20T09:00:00',
      scheduled_end: '2026-12-20T10:00:00',
    });
    const outOfWeekSchoolTask = makeTask({
      id: 'school-next-week',
      sprint_id: null,
      status: 'planned',
      title: 'שהייה לשבוע הבא',
      hat: 'teaching',
      scheduled_start: null,
      scheduled_end: null,
    });

    const schoolPlans: Record<string, string[]> = {
      '2026-12-22|school-block-tue': ['school-1', 'sprint-sched-1'],
      '2026-12-29|school-block-next-tue': ['school-next-week'],
    };

    const desc = buildWeekSummaryDescription(
      sprint,
      [schoolTask, sprintScheduledTask, outOfWeekSchoolTask],
      now,
      schoolPlans,
    );
    expect(desc).toBe(
      [
        'שבוע 20/12/2026 – 26/12/2026 | עודכן: 20/12/2026 09:00',
        '⏳ פתוח | שיעור פתיחה | הוראה ובית ספר | ראשון 09:00–10:00',
        '⏳ פתוח | הכנת דפי עבודה | הוראה ובית ספר | שהייה שלישי',
      ].join('\n'),
    );
  });
});
