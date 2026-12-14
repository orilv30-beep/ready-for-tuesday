import { describe, expect, it } from 'vitest';
import {
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  createBackupPayload,
  parseAndValidateBackup,
  serializeBackup,
} from '../lib/backupService';
import {
  cloneDefaultSchoolTaskKeywords,
  cloneDefaultWeeklySchedule,
  DEFAULT_SCHOOL_TASK_KEYWORDS,
  DEFAULT_SETTINGS,
  DEFAULT_USER_ID,
  LEGACY_DEFAULT_SCHOOL_TASK_KEYWORDS,
} from '../lib/constants';
import { combineDateAndTimeIso } from '../lib/dateUtils';
import {
  calculateMidweekSummary,
  detectMidweekDayPlans,
} from '../lib/midweekEngine';
import { calculateDayFreeWindows } from '../lib/scheduleEngine';
import {
  calculateSchoolTaskMinutes,
  getNowSchoolSuggestion,
  getSchoolPlanKey,
  getSchoolTaskBlocksForDate,
  isSchoolTaskBlock,
  isSchoolTaskTitle,
  suggestTasksForSchoolBlock,
  swapSuggestion,
} from '../lib/schoolTimeEngine';
import { createExampleSprintSnapshot } from '../lib/seedData';
import { getVisibleBankItems } from '../lib/taskBankEngine';
import { TASK_BANK_SEED } from '../lib/taskBankSeed';
import {
  validateAppSnapshot,
  validateSettings,
} from '../services/localStorageRepository';
import type {
  CalendarEvent,
  FocusSession,
  Task,
  TaskBankItem,
  UserSettings,
} from '../types';

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    weekly_schedule: cloneDefaultWeeklySchedule(),
    school_task_keywords: cloneDefaultSchoolTaskKeywords(),
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? 'task-1',
    user_id: DEFAULT_USER_ID,
    sprint_id: null,
    title: overrides.title ?? 'הכנת דף עבודה',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'מוכן להדפסה',
    first_micro_step: 'לפתוח קובץ',
    estimated_minutes: 30,
    actual_minutes: 0,
    status: 'backlog',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-13T08:00:00.000Z',
    updated_at: '2026-12-13T08:00:00.000Z',
    ...overrides,
  };
}

function makeBankItem(overrides: Partial<TaskBankItem> = {}): TaskBankItem {
  return {
    id: overrides.id ?? 'bank-1',
    title: overrides.title ?? 'עדכון ציונים במשו"ב',
    category: 'school',
    group: 'משו"ב והודעות',
    estimated_minutes: 20,
    hat: 'teaching',
    tier: 'must_this_week',
    done_definition: 'ציונים שמורים',
    first_micro_step: 'להתחבר למשו"ב',
    builtin: true,
    ...overrides,
  };
}

describe('schoolTimeEngine - keyword and block detection', () => {
  it('defines default keywords in the exact required order without generic preparation/planning words', () => {
    expect(DEFAULT_SCHOOL_TASK_KEYWORDS).toEqual([
      'שהייה',
      'שעת שהייה',
      'הכנת חומרים',
      'בניית חומרים',
      'הכנה לבגרות',
    ]);
  });

  it('matches default keywords including substring matches and rejects non-school-task titles', () => {
    expect(isSchoolTaskTitle('שהייה')).toBe(true);
    expect(isSchoolTaskTitle('שעת שהייה')).toBe(true);
    expect(isSchoolTaskTitle('הכנת חומרים')).toBe(true);
    expect(isSchoolTaskTitle('הכנת חומרים לכיתה ט')).toBe(true);
    expect(isSchoolTaskTitle('בניית חומרים')).toBe(true);
    expect(isSchoolTaskTitle('בניית חומרים לבגרות')).toBe(true);
    expect(isSchoolTaskTitle('הכנה לבגרות')).toBe(true);
    expect(isSchoolTaskTitle('הכנה לבגרות באזרחות')).toBe(true);

    expect(isSchoolTaskTitle('הכנה לשיעור')).toBe(false);
    expect(isSchoolTaskTitle('תכנון שבועי')).toBe(false);
    expect(isSchoolTaskTitle('הכנה')).toBe(false);
    expect(isSchoolTaskTitle('תכנון')).toBe(false);
    expect(isSchoolTaskTitle('שיעור היסטוריה')).toBe(false);
    expect(isSchoolTaskTitle('פגישה')).toBe(false);
    expect(isSchoolTaskTitle('בית ספר')).toBe(false);
    expect(isSchoolTaskTitle('איסוף מהגן')).toBe(false);
  });

  it('normalizes Hebrew niqqud, quotes, extra spaces, and handles empty strings and custom keywords', () => {
    // Niqqud + quotes + extra spaces
    expect(isSchoolTaskTitle('  שְׁעַת   "שְׁהַיְּיָה"  ')).toBe(true);
    expect(isSchoolTaskTitle('  הֲכָנָה   לְ"בַּגְרוּת"  ')).toBe(true);
    expect(isSchoolTaskTitle("הֲכָנַת חוֹמָרִים לְכִתָּה ט'")).toBe(true);
    expect(isSchoolTaskTitle("הֲכָנָה לְשִׁיעוּר ט'")).toBe(false);
    expect(isSchoolTaskTitle('  תִּכְנוּן   שְׁבוּעִי  ')).toBe(false);

    // Empty title or empty keywords never match
    expect(isSchoolTaskTitle('')).toBe(false);
    expect(isSchoolTaskTitle('   ')).toBe(false);
    expect(isSchoolTaskTitle('שעת שהייה', [])).toBe(false);
    expect(isSchoolTaskTitle('שיעור היסטוריה', ['', '   '])).toBe(false);

    // Custom keywords (case-insensitive)
    const custom = ['בדיקת מבחנים', 'Prep'];
    expect(isSchoolTaskTitle('בדיקת מבחנים יב', custom)).toBe(true);
    expect(isSchoolTaskTitle('Lesson prep time', custom)).toBe(true);
    expect(isSchoolTaskTitle('שעת שהייה', custom)).toBe(false);
  });

  it('detects CalendarEvent by flag or title and never classifies task-linked sprint_block as school time', () => {
    const flaggedSchedule: CalendarEvent = {
      id: 'fixed-1',
      source: 'schedule_fixed',
      title: 'חלון חדר מורים',
      start: '2026-12-15T10:00:00',
      end: '2026-12-15T11:00:00',
      is_locked: true,
      is_school_task_time: true,
    };
    expect(isSchoolTaskBlock(flaggedSchedule)).toBe(true);

    const externalMatch: CalendarEvent = {
      id: 'gcal-1',
      source: 'google_external',
      title: 'שעת שהייה',
      start: '2026-12-15T10:00:00',
      end: '2026-12-15T11:00:00',
      is_locked: true,
    };
    expect(isSchoolTaskBlock(externalMatch)).toBe(true);

    const bagrutMatch: CalendarEvent = {
      id: 'gcal-2',
      source: 'google_external',
      title: 'הכנה לבגרות באזרחות',
      start: '2026-12-15T11:00:00',
      end: '2026-12-15T12:00:00',
      is_locked: true,
    };
    expect(isSchoolTaskBlock(bagrutMatch)).toBe(true);

    const nonMatchingExternal: CalendarEvent = {
      id: 'gcal-3',
      source: 'google_external',
      title: 'הכנה לשיעור',
      start: '2026-12-15T12:00:00',
      end: '2026-12-15T13:00:00',
      is_locked: true,
    };
    expect(isSchoolTaskBlock(nonMatchingExternal)).toBe(false);

    const taskSprintBlock: CalendarEvent = {
      id: 'block-task-1',
      source: 'sprint_block',
      title: 'הכנה לבגרות בהיסטוריה',
      start: '2026-12-13T09:00:00',
      end: '2026-12-13T09:45:00',
      is_locked: false,
      task_id: 'task-1',
    };
    expect(isSchoolTaskBlock(taskSprintBlock)).toBe(false);
  });
});

describe('schoolTimeEngine - separate counting from personal free hours', () => {
  it('counts school task minutes separately, excludes them from free hours, and deduplicates schedule + calendar duplicates', () => {
    const tuesdayIso = '2026-12-15';
    const schedule = cloneDefaultWeeklySchedule();
    // Turn off generic school block so we can verify free hours cleanly around the school task block
    schedule.tuesday.school.enabled = false;
    schedule.tuesday.fixed_events = [
      {
        id: 'fixed-tue-stay',
        title: 'שעת שהייה',
        start: '10:00',
        end: '11:30',
        is_school_task_time: true,
      },
    ];
    const settings = makeSettings({ weekly_schedule: schedule });

    // Same block also synced from Google Calendar!
    const externalEvents: CalendarEvent[] = [
      {
        id: 'gcal-tue-stay',
        source: 'google_external',
        title: 'שהייה',
        start: combineDateAndTimeIso(tuesdayIso, '10:00'),
        end: combineDateAndTimeIso(tuesdayIso, '11:30'),
        is_locked: true,
      },
    ];

    const blocks = getSchoolTaskBlocksForDate(tuesdayIso, settings, externalEvents);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.id).toBe('schedule-fixed-fixed-tue-stay-2026-12-15');
    expect(blocks[0]?.minutes).toBe(90);

    const schoolMinutes = calculateSchoolTaskMinutes(
      tuesdayIso,
      settings,
      externalEvents,
    );
    expect(schoolMinutes).toBe(90);

    // Free windows 08:00-15:45 (465m total) minus 90m school task time = 375m free (08:00-10:00 + 11:30-15:45)
    const freeRes = calculateDayFreeWindows({
      dateIso: tuesdayIso,
      settings,
      externalEvents,
      windowStart: '08:00',
      windowEnd: '15:45',
    });
    expect(freeRes.total_free_minutes).toBe(375);
    expect(
      freeRes.free_windows.map((w) => [w.start_time, w.end_time, w.duration_minutes]),
    ).toEqual([
      ['08:00', '10:00', 120],
      ['11:30', '15:45', 255],
    ]);

    // Midweek plans & summary reflect separate counts
    const plans = detectMidweekDayPlans({
      weekStartDate: '2026-12-13',
      settings,
      tasks: [],
      externalEvents,
    });
    const tuePlan = plans.find((p) => p.day_key === 'tuesday')!;
    const wedPlan = plans.find((p) => p.day_key === 'wednesday')!;
    expect(tuePlan.school_task_minutes).toBe(90);
    expect(tuePlan.total_free_minutes).toBe(375);
    expect(wedPlan.school_task_minutes).toBe(0);

    const summary = calculateMidweekSummary(plans, []);
    expect(summary.total_school_task_minutes).toBe(90);
  });

  it('returns 0 school task minutes on a day with no school task blocks', () => {
    const sundayIso = '2026-12-13';
    const settings = makeSettings();
    expect(calculateSchoolTaskMinutes(sundayIso, settings, [])).toBe(0);
    expect(getSchoolTaskBlocksForDate(sundayIso, settings, [])).toEqual([]);
  });

  it('does not count generic preparation/planning events as school time, while counting bagrut preparation', () => {
    const wednesdayIso = '2026-12-16';
    const settings = makeSettings();
    const externalEvents: CalendarEvent[] = [
      {
        id: 'gcal-prep',
        source: 'google_external',
        title: 'הכנה לשיעור',
        start: combineDateAndTimeIso(wednesdayIso, '09:00'),
        end: combineDateAndTimeIso(wednesdayIso, '10:00'),
        is_locked: true,
      },
      {
        id: 'gcal-plan',
        source: 'google_external',
        title: 'תכנון שבועי',
        start: combineDateAndTimeIso(wednesdayIso, '10:00'),
        end: combineDateAndTimeIso(wednesdayIso, '10:45'),
        is_locked: true,
      },
      {
        id: 'gcal-bagrut',
        source: 'google_external',
        title: 'הכנה לבגרות באזרחות',
        start: combineDateAndTimeIso(wednesdayIso, '11:00'),
        end: combineDateAndTimeIso(wednesdayIso, '12:00'),
        is_locked: true,
      },
    ];

    const blocks = getSchoolTaskBlocksForDate(wednesdayIso, settings, externalEvents);
    expect(blocks.map((b) => b.id)).toEqual(['gcal-bagrut']);
    expect(calculateSchoolTaskMinutes(wednesdayIso, settings, externalEvents)).toBe(60);
  });
});

describe('schoolTimeEngine - task suggestions and swap', () => {
  const now = new Date(2026, 11, 15, 10, 0, 0); // 2026-12-15

  it('ranks by due_date, tier, rollover_count, status, and fits within budget', () => {
    const tasks: Task[] = [
      makeTask({
        id: 't-buffer',
        title: 'משימת בופר',
        tier: 'buffer_next_week',
        estimated_minutes: 30,
      }),
      makeTask({
        id: 't-must-plain',
        title: 'משימת חובה רגילה',
        tier: 'must_this_week',
        estimated_minutes: 30,
      }),
      makeTask({
        id: 't-rollover',
        title: 'משימה שנדחתה פעמיים',
        tier: 'must_this_week',
        rollover_count: 2,
        estimated_minutes: 30,
      }),
      makeTask({
        id: 't-due-tomorrow',
        title: 'מבחן למחר',
        tier: 'must_this_week',
        due_date: '2026-12-16',
        estimated_minutes: 45,
      }),
      makeTask({
        id: 't-studio-ignored',
        title: 'מיקס אולפן',
        hat: 'studio',
        tier: 'must_this_week',
        due_date: '2026-12-15',
        estimated_minutes: 30,
      }),
      makeTask({
        id: 't-done-ignored',
        title: 'משימה שהושלמה',
        status: 'done',
        due_date: '2026-12-15',
        estimated_minutes: 20,
      }),
    ];

    const suggestions = suggestTasksForSchoolBlock({
      block: { minutes: 60 },
      tasks,
      bankItems: [],
      now,
    });

    expect(suggestions.map((s) => s.id)).toEqual([
      't-due-tomorrow',
      't-rollover',
      't-must-plain',
      't-buffer',
    ]);
    expect(suggestions[0]?.reason).toBe('עד מחר');
    expect(suggestions[1]?.reason).toContain('נדחתה 2 פעמים');
    expect(suggestions[2]?.reason).toBe('חובה השבוע');
    expect(suggestions.every((s) => s.fits)).toBe(true);
  });

  it('excludes oversized items when a fitting alternative exists, and marks oversized as not-fitting only when no alternative fits', () => {
    const longTask = makeTask({
      id: 't-long',
      title: 'בדיקת 35 מבחנים',
      tier: 'must_this_week',
      due_date: '2026-12-16',
      estimated_minutes: 90,
    });
    const shortTask = makeTask({
      id: 't-short',
      title: 'עדכון נוכחות',
      tier: 'buffer_next_week',
      estimated_minutes: 20,
    });

    // Fitting alternative exists -> long task is NOT chosen
    const withAlt = suggestTasksForSchoolBlock({
      block: { minutes: 45 },
      tasks: [longTask, shortTask],
      bankItems: [],
      now,
    });
    expect(withAlt.map((s) => s.id)).toEqual(['t-short']);
    expect(withAlt[0]?.fits).toBe(true);

    // Only oversized item exists -> returned with fits: false and "לא נכנס כולו"
    const onlyLong = suggestTasksForSchoolBlock({
      block: { minutes: 45 },
      tasks: [longTask],
      bankItems: [],
      now,
    });
    expect(onlyLong).toHaveLength(1);
    expect(onlyLong[0]?.id).toBe('t-long');
    expect(onlyLong[0]?.fits).toBe(false);
    expect(onlyLong[0]?.reason).toContain('לא נכנס כולו');
  });

  it('reduces budget for partially planned blocks and swaps to the next candidate', () => {
    const tasks: Task[] = [
      makeTask({ id: 't-planned', title: 'מתוכננת', estimated_minutes: 45 }),
      makeTask({ id: 't-fit-1', title: 'התאמה א', estimated_minutes: 30, rollover_count: 1 }),
      makeTask({ id: 't-fit-2', title: 'התאמה ב', estimated_minutes: 20 }),
      makeTask({ id: 't-too-big-now', title: 'ארוכה מדי ליתרה', estimated_minutes: 50 }),
    ];

    // 75 min block minus 45 min already planned = 30 min remaining
    const suggestions = suggestTasksForSchoolBlock({
      block: { minutes: 75 },
      tasks,
      bankItems: [],
      now,
      planned: ['t-planned'],
    });

    expect(suggestions.map((s) => s.id)).toEqual(['t-fit-1', 't-fit-2']);

    const swapped = swapSuggestion(suggestions[0]!, suggestions, []);
    expect(swapped?.id).toBe('t-fit-2');

    const exhausted = swapSuggestion(suggestions[0]!, suggestions, ['t-fit-2']);
    expect(exhausted).toBeNull();
  });

  it('skips hidden bank items and suppresses bank items when an open task with the same title exists', () => {
    const openTask = makeTask({
      id: 't-open-dup',
      title: 'הדפסות וצילומים',
      estimated_minutes: 15,
    });
    const bankDup = makeBankItem({
      id: 'bank-school-printing',
      title: 'הדפסות וצילומים',
      estimated_minutes: 15,
    });
    const bankHidden = makeBankItem({
      id: 'bank-hidden',
      title: 'משימת בנק מוסתרת',
      estimated_minutes: 15,
    });
    const bankVisible = makeBankItem({
      id: 'bank-visible',
      title: 'הודעה להורים',
      estimated_minutes: 15,
    });
    const bankStudio = makeBankItem({
      id: 'bank-studio',
      title: 'מיקס שיר',
      category: 'studio',
      hat: 'studio',
      estimated_minutes: 15,
    });

    const suggestions = suggestTasksForSchoolBlock({
      block: { minutes: 45 },
      tasks: [openTask],
      bankItems: [bankDup, bankHidden, bankVisible, bankStudio],
      hiddenBankIds: ['bank-hidden'],
      now,
    });

    const ids = suggestions.map((s) => s.id);
    expect(ids).toContain('t-open-dup');
    expect(ids).not.toContain('bank-school-printing');
    expect(ids).not.toContain('bank-hidden');
    expect(ids).not.toContain('bank-studio');
    expect(ids).toContain('bank-visible');

    // Also verify integration with getVisibleBankItems
    const visibleSchool = getVisibleBankItems(
      { customItems: [], hiddenBuiltinIds: ['bank-school-printing'] },
      { category: 'school' },
      TASK_BANK_SEED,
    );
    expect(visibleSchool.some((i) => i.id === 'bank-school-printing')).toBe(false);
  });
});

describe('schoolTimeEngine - getNowSchoolSuggestion', () => {
  const tuesdayIso = '2026-12-15';
  const schedule = cloneDefaultWeeklySchedule();
  schedule.tuesday.fixed_events = [
    {
      id: 'tue-stay',
      title: 'שעת שהייה',
      start: '10:00',
      end: '11:30',
      is_school_task_time: true,
    },
  ];
  const settings = makeSettings({ weekly_schedule: schedule });
  const blockId = `schedule-fixed-tue-stay-${tuesdayIso}`;
  const planKey = getSchoolPlanKey(tuesdayIso, blockId);

  it('returns the first unfinished planned task when inside a planned school block', () => {
    const doneTask = makeTask({ id: 't-done', title: 'הושלמה', status: 'done', estimated_minutes: 20 });
    const nextTask = makeTask({ id: 't-next', title: 'בדיקת עבודות', status: 'planned', estimated_minutes: 40 });

    const res = getNowSchoolSuggestion({
      now: new Date(2026, 11, 15, 10, 20, 0),
      settings,
      externalEvents: [],
      tasks: [doneTask, nextTask],
      bankItems: [],
      schoolPlans: { [planKey]: ['t-done', 't-next'] },
    });

    expect(res).not.toBeNull();
    expect(res?.hasPlan).toBe(true);
    expect(res?.block.end_time).toBe('11:30');
    expect(res?.suggestion?.id).toBe('t-next');
    expect(res?.completedTaskCount).toBe(1);
    expect(res?.plannedTaskCount).toBe(2);
  });

  it('returns the top engine suggestion when inside an unplanned school block', () => {
    const urgentTask = makeTask({
      id: 't-urgent',
      title: 'הכנת מבחן באזרחות',
      due_date: '2026-12-16',
      estimated_minutes: 45,
    });

    const res = getNowSchoolSuggestion({
      now: new Date(2026, 11, 15, 10, 15, 0),
      settings,
      externalEvents: [],
      tasks: [urgentTask],
      bankItems: [makeBankItem()],
      schoolPlans: {},
    });

    expect(res).not.toBeNull();
    expect(res?.hasPlan).toBe(false);
    expect(res?.suggestion?.id).toBe('t-urgent');
  });

  it('returns null outside a school block or when another focus session is active', () => {
    const outsideBefore = getNowSchoolSuggestion({
      now: new Date(2026, 11, 15, 9, 30, 0),
      settings,
      externalEvents: [],
      tasks: [makeTask()],
      bankItems: [],
    });
    expect(outsideBefore).toBeNull();

    const outsideAfter = getNowSchoolSuggestion({
      now: new Date(2026, 11, 15, 11, 30, 0),
      settings,
      externalEvents: [],
      tasks: [makeTask()],
      bankItems: [],
    });
    expect(outsideAfter).toBeNull();

    const activeFocus: FocusSession = {
      id: 'focus-1',
      task_id: 'task-1',
      started_at: '2026-12-15T10:05:00.000Z',
      ended_at: null,
      planned_minutes: 30,
      actual_minutes: 0,
      extensions_used: 0,
      focus_breaks_count: 0,
      outcome: null,
    };
    const duringFocus = getNowSchoolSuggestion({
      now: new Date(2026, 11, 15, 10, 15, 0),
      settings,
      externalEvents: [],
      tasks: [makeTask()],
      bankItems: [],
      activeFocusSession: activeFocus,
    });
    expect(duringFocus).toBeNull();
  });
});

describe('school time backup & legacy compatibility', () => {
  it('round-trips schoolPlans, school_task_keywords, due_date, class_tag, and fixed event flag in backup without bumping schemaVersion', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');
    snapshot.settings.school_task_keywords = ['שהייה', 'הכנה', 'בדיקת מבחנים'];
    snapshot.settings.weekly_schedule.wednesday.fixed_events.push({
      id: 'fixed-wed-stay',
      title: 'חלון חדר מורים',
      start: '10:00',
      end: '11:00',
      is_school_task_time: true,
    });
    snapshot.tasks[0] = {
      ...snapshot.tasks[0]!,
      due_date: '2026-12-22',
      class_tag: "היסטוריה ט'",
    };
    snapshot.schoolPlans = {
      '2026-12-23|schedule-fixed-fixed-wed-stay-2026-12-23': [
        snapshot.tasks[0]!.id,
      ],
    };

    const payload = createBackupPayload(
      snapshot,
      undefined,
      new Date('2026-12-20T10:00:00.000Z'),
    );
    expect(payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);

    const parsed = parseAndValidateBackup(serializeBackup(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.payload.snapshot.schoolPlans).toEqual(snapshot.schoolPlans);
    expect(parsed.payload.snapshot.settings.school_task_keywords).toEqual([
      'שהייה',
      'הכנה',
      'בדיקת מבחנים',
    ]);
    expect(
      parsed.payload.snapshot.settings.weekly_schedule.wednesday.fixed_events[0]
        ?.is_school_task_time,
    ).toBe(true);
    expect(parsed.payload.snapshot.tasks[0]?.due_date).toBe('2026-12-22');
    expect(parsed.payload.snapshot.tasks[0]?.class_tag).toBe("היסטוריה ט'");
    expect(parsed.summary.schoolPlansCount).toBe(1);
  });

  it('loads legacy backups without schoolPlans and school_task_keywords using safe defaults', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');
    const legacySettings = { ...snapshot.settings };
    delete legacySettings.school_task_keywords;
    const legacySnapshot = { ...snapshot, settings: legacySettings };
    delete legacySnapshot.schoolPlans;

    const rawJson = JSON.stringify({
      app: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-20T10:00:00.000Z',
      snapshot: legacySnapshot,
    });

    const parsed = parseAndValidateBackup(rawJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.payload.snapshot.schoolPlans).toEqual({});
    expect(parsed.payload.snapshot.settings.school_task_keywords).toEqual([
      ...DEFAULT_SCHOOL_TASK_KEYWORDS,
    ]);
    expect(parsed.summary.schoolPlansCount).toBe(0);

    // Also verify direct validateSettings migration
    const migrated = validateSettings(legacySettings);
    expect(migrated?.school_task_keywords).toEqual([
      ...DEFAULT_SCHOOL_TASK_KEYWORDS,
    ]);
  });

  it('migrates exact legacy default school_task_keywords to the new default while preserving customized lists', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');

    // 1. Exact legacy default -> migrated to new default
    const legacyDefaultSettings = {
      ...snapshot.settings,
      school_task_keywords: [...LEGACY_DEFAULT_SCHOOL_TASK_KEYWORDS],
    };
    const migratedSettings = validateSettings(legacyDefaultSettings);
    expect(migratedSettings?.school_task_keywords).toEqual([
      'שהייה',
      'שעת שהייה',
      'הכנת חומרים',
      'בניית חומרים',
      'הכנה לבגרות',
    ]);

    const migratedSnapshot = validateAppSnapshot({
      ...snapshot,
      settings: legacyDefaultSettings,
    });
    expect(migratedSnapshot?.settings.school_task_keywords).toEqual([
      ...DEFAULT_SCHOOL_TASK_KEYWORDS,
    ]);

    const legacyBackupJson = JSON.stringify({
      app: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-20T10:00:00.000Z',
      snapshot: { ...snapshot, settings: legacyDefaultSettings },
    });
    const parsedBackup = parseAndValidateBackup(legacyBackupJson);
    expect(parsedBackup.ok).toBe(true);
    if (parsedBackup.ok) {
      expect(parsedBackup.payload.snapshot.settings.school_task_keywords).toEqual([
        ...DEFAULT_SCHOOL_TASK_KEYWORDS,
      ]);
    }

    // 2. Customized lists (added, removed, reordered, or empty) -> preserved as-is
    const extendedCustom = [...LEGACY_DEFAULT_SCHOOL_TASK_KEYWORDS, 'בדיקת מבחנים'];
    expect(
      validateSettings({ ...snapshot.settings, school_task_keywords: extendedCustom })
        ?.school_task_keywords,
    ).toEqual(extendedCustom);

    const subsetCustom = ['שהייה', 'שעת שהייה', 'הכנת חומרים', 'הכנה', 'בניית חומרים'];
    expect(
      validateSettings({ ...snapshot.settings, school_task_keywords: subsetCustom })
        ?.school_task_keywords,
    ).toEqual(subsetCustom);

    const reorderedCustom = [...LEGACY_DEFAULT_SCHOOL_TASK_KEYWORDS].reverse();
    expect(
      validateSettings({ ...snapshot.settings, school_task_keywords: reorderedCustom })
        ?.school_task_keywords,
    ).toEqual(reorderedCustom);

    expect(
      validateSettings({ ...snapshot.settings, school_task_keywords: [] })
        ?.school_task_keywords,
    ).toEqual([]);
  });
});
