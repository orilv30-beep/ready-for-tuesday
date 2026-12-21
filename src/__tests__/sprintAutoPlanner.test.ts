import { describe, expect, it } from 'vitest';
import {
  cloneDefaultWeeklySchedule,
  DEFAULT_SETTINGS,
  DEFAULT_USER_ID,
} from '../lib/constants';
import {
  combineDateAndTimeIso,
  getMidweekDayDateIso,
  getSprintDayDateIso,
  parseTimeToMinutes,
} from '../lib/dateUtils';
import { getUpNextMorningTasks } from '../lib/gatekeeperEngine';
import { recommendTasksForPocket } from '../lib/midweekEngine';
import {
  analyzeTaskForSprint,
  generateSmartSprintPlan,
} from '../lib/sprintAutoPlanner';
import { createEmptySnapshot } from '../lib/seedData';
import { validateAppSnapshot } from '../services/localStorageRepository';
import type { CalendarEvent, Task, UserSettings, WeeklySprint } from '../types';

const WEEK_START = '2026-12-20'; // Sunday
const SUNDAY = getSprintDayDateIso(WEEK_START, 'sunday'); // 2026-12-20
const MONDAY = getSprintDayDateIso(WEEK_START, 'monday'); // 2026-12-21
const TUESDAY = getMidweekDayDateIso(WEEK_START, 'tuesday'); // 2026-12-22
const WEDNESDAY = getMidweekDayDateIso(WEEK_START, 'wednesday'); // 2026-12-23
const THURSDAY = getMidweekDayDateIso(WEEK_START, 'thursday'); // 2026-12-24

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  const schedule = cloneDefaultWeeklySchedule();
  // Add a Wednesday 10:00-11:00 school stay block (שעת שהייה)
  schedule.wednesday.fixed_events = [
    {
      id: 'stay-wed-1',
      title: 'שעת שהייה',
      start: '10:00',
      end: '11:00',
      is_school_task_time: true,
    },
  ];
  return {
    ...DEFAULT_SETTINGS,
    morning_peak_start: '08:30',
    morning_peak_end: '13:00',
    afternoon_end: '19:00',
    daily_home_errands_cap_minutes: 30,
    weekly_schedule: schedule,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? 'task-1',
    user_id: DEFAULT_USER_ID,
    sprint_id: null,
    title: overrides.title ?? 'משימה לבדיקה',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'תוצר מוכן לשימוש',
    first_micro_step: 'לפתוח את הקובץ ולהתחיל בצעד קטן',
    estimated_minutes: 45,
    actual_minutes: 0,
    status: 'backlog',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-19T18:00:00Z',
    updated_at: '2026-12-19T18:00:00Z',
    ...overrides,
  };
}

function makeExternalEvent(
  id: string,
  dateIso: string,
  start: string,
  end: string,
  title: string,
): CalendarEvent {
  return {
    id,
    source: 'google_external',
    title,
    start: combineDateAndTimeIso(dateIso, start),
    end: combineDateAndTimeIso(dateIso, end),
    is_locked: true,
  };
}

describe('analyzeTaskForSprint', () => {
  it('infers home, school, and portable locations accurately without being skewed by default micro-steps', () => {
    const mixTask = makeTask({
      id: 'mix',
      title: 'מיקס שיר ללקוח',
      hat: 'studio',
      estimated_minutes: 90,
    });
    const studioAdminTask = makeTask({
      id: 'studio-admin',
      title: 'מענה לפניות לקוחות',
      hat: 'studio',
      estimated_minutes: 20,
    });
    const laundryTask = makeTask({
      id: 'laundry',
      title: 'כביסה וסידור החדר',
      hat: 'home_errands',
      tier: 'errand',
      energy_slot: 'afternoon_light',
      estimated_minutes: 20,
    });
    const bureaucracyTask = makeTask({
      id: 'forms',
      title: 'טפסים וניירת בירוקרטיה',
      hat: 'home_errands',
      tier: 'errand',
      energy_slot: 'afternoon_light',
      estimated_minutes: 20,
    });
    const printTask = makeTask({
      id: 'print',
      title: 'הדפסות וצילומים',
      hat: 'teaching',
      estimated_minutes: 15,
    });
    const privateLessonPrep = makeTask({
      id: 'private-prep',
      title: 'הכנה לשיעור פרטי',
      hat: 'studio',
      estimated_minutes: 20,
    });
    const tuesdayPrep = makeTask({
      id: 'tue-prep',
      title: 'הכנה ללימודי יום שלישי במכון שטראוס-עמיאל',
      hat: 'personal_projects',
      estimated_minutes: 45,
    });

    expect(analyzeTaskForSprint(mixTask, WEEK_START, true).inferredLocation).toBe('home');
    expect(analyzeTaskForSprint(studioAdminTask, WEEK_START, true).inferredLocation).toBe('anywhere');
    expect(analyzeTaskForSprint(studioAdminTask, WEEK_START, true).offloadScore).toBeGreaterThan(0);
    expect(analyzeTaskForSprint(laundryTask, WEEK_START, true).inferredLocation).toBe('home');
    expect(analyzeTaskForSprint(bureaucracyTask, WEEK_START, true).inferredLocation).toBe('anywhere');
    expect(analyzeTaskForSprint(printTask, WEEK_START, true).isSchoolSiteTask).toBe(true);
    expect(analyzeTaskForSprint(privateLessonPrep, WEEK_START, true).inferredLocation).toBe('anywhere');
    expect(analyzeTaskForSprint(tuesdayPrep, WEEK_START, true).deadlineUrgency).toBe('before_tuesday');
    expect(analyzeTaskForSprint(tuesdayPrep, WEEK_START, true).offloadScore).toBe(0);
  });

  it('respects explicit Task.location overrides', () => {
    const forcedHome = makeTask({
      id: 'explicit-home',
      title: 'הדפסות דחופות',
      hat: 'teaching',
      location: 'home',
      estimated_minutes: 15,
    });
    const forcedSchool = makeTask({
      id: 'explicit-school',
      title: 'כתיבת סיכום פרויקט',
      hat: 'teaching',
      location: 'school',
      estimated_minutes: 30,
    });

    const homeAnalysis = analyzeTaskForSprint(forcedHome, WEEK_START, false);
    expect(homeAnalysis.inferredLocation).toBe('home');
    expect(homeAnalysis.locationSource).toBe('explicit');
    expect(homeAnalysis.offloadScore).toBe(0);

    const schoolAnalysis = analyzeTaskForSprint(forcedSchool, WEEK_START, false);
    expect(schoolAnalysis.inferredLocation).toBe('school');
    expect(schoolAnalysis.locationSource).toBe('explicit');
    expect(schoolAnalysis.offloadScore).toBeGreaterThanOrEqual(90);
  });
});

describe('generateSmartSprintPlan', () => {
  it('keeps home-only studio and physical errands on Sun-Mon and never moves them into school stay blocks', () => {
    const mixTask = makeTask({
      id: 'mix',
      title: 'מיקס שיר ב-Cubase',
      hat: 'studio',
      tier: 'must_this_week',
      estimated_minutes: 120,
    });
    const laundryTask = makeTask({
      id: 'laundry',
      title: 'כביסה בבית',
      hat: 'home_errands',
      tier: 'errand',
      energy_slot: 'afternoon_light',
      estimated_minutes: 25,
    });

    const plan = generateSmartSprintPlan({
      weekStartDate: WEEK_START,
      selectedTaskIds: ['mix', 'laundry'],
      allTasks: [mixTask, laundryTask],
      settings: makeSettings(),
      externalEvents: [],
      schoolPlans: {},
      hasActiveStudioProject: true,
    });

    expect(plan.midweek).toHaveLength(0);
    expect(plan.sunday.map((p) => p.taskId)).toEqual(['mix', 'laundry']);
    expect(plan.sunday[0]?.energySlot).toBe('morning_peak');
    expect(plan.sunday[1]?.energySlot).toBe('afternoon_light');
    expect(plan.recommendedAnchorTaskId).toBe('mix');
  });

  it('routes school-site tasks to Tue-Fri school stay blocks first and non-teaching portable tasks only to free pockets', () => {
    const printTask = makeTask({
      id: 'print',
      title: 'הדפסות וצילומים',
      hat: 'teaching',
      tier: 'must_this_week',
      estimated_minutes: 15,
    });
    const gradesTask = makeTask({
      id: 'grades',
      title: 'עדכון ציונים במשו"ב',
      hat: 'teaching',
      tier: 'buffer_next_week',
      estimated_minutes: 20,
    });
    const studioClientTask = makeTask({
      id: 'client-msg',
      title: 'מענה לפניות לקוחות',
      hat: 'studio',
      tier: 'buffer_next_week',
      estimated_minutes: 20,
    });
    const homeMix = makeTask({
      id: 'home-mix',
      title: 'הקלטת שירה באולפן',
      hat: 'studio',
      tier: 'must_this_week',
      estimated_minutes: 90,
    });

    const plan = generateSmartSprintPlan({
      weekStartDate: WEEK_START,
      selectedTaskIds: ['print', 'grades', 'client-msg', 'home-mix'],
      allTasks: [printTask, gradesTask, studioClientTask, homeMix],
      settings: makeSettings(),
      externalEvents: [],
      schoolPlans: {},
      hasActiveStudioProject: true,
    });

    const printMove = plan.midweek.find((m) => m.taskId === 'print');
    const gradesMove = plan.midweek.find((m) => m.taskId === 'grades');
    const clientMove = plan.midweek.find((m) => m.taskId === 'client-msg');

    expect(printMove?.destination).toBe('school_block');
    expect(printMove?.dateIso).toBe(WEDNESDAY);
    expect(printMove?.startIso).toBeNull();
    expect(printMove?.schoolPlanKey).toBe(`${WEDNESDAY}|schedule-fixed-stay-wed-1-${WEDNESDAY}`);

    expect(gradesMove?.destination).toBe('school_block');
    expect(gradesMove?.dateIso).toBe(WEDNESDAY);

    // Non-teaching portable studio task MUST NOT enter a school stay block
    expect(clientMove?.destination).toBe('pocket');
    expect(clientMove?.startIso).toBeTruthy();
    expect(clientMove?.endIso).toBeTruthy();

    expect(plan.sunday.map((p) => p.taskId)).toContain('home-mix');
  });

  it('places midweek-due teaching prep strictly before its due day', () => {
    const wedPrep = makeTask({
      id: 'wed-prep',
      title: 'הכנת דף עבודה לכיתה',
      hat: 'teaching',
      tier: 'must_this_week',
      estimated_minutes: 30,
      due_date: WEDNESDAY,
    });
    const thuPrep = makeTask({
      id: 'thu-prep',
      title: 'בדיקת מבחנים אזרחות',
      hat: 'teaching',
      tier: 'must_this_week',
      estimated_minutes: 45,
      due_date: THURSDAY,
    });

    const plan = generateSmartSprintPlan({
      weekStartDate: WEEK_START,
      selectedTaskIds: ['wed-prep', 'thu-prep'],
      allTasks: [wedPrep, thuPrep],
      settings: makeSettings(),
      externalEvents: [],
      schoolPlans: {},
      hasActiveStudioProject: false,
    });

    // Wednesday's school stay block is ON Wednesday, so Wednesday's prep must land on Tuesday pocket!
    const wedPlacement = plan.midweek.find((m) => m.taskId === 'wed-prep');
    expect(wedPlacement?.dateIso).toBe(TUESDAY);
    expect(wedPlacement?.destination).toBe('pocket');

    // Thursday prep can use Wednesday's school stay block (strictly before Thursday)
    const thuPlacement = plan.midweek.find((m) => m.taskId === 'thu-prep');
    expect(thuPlacement?.dateIso).toBe(WEDNESDAY);
    expect(thuPlacement?.destination).toBe('school_block');
  });

  it('orders Sun-Mon without overlapping external events or passing pickup time and respects errands cap', () => {
    const t1 = makeTask({
      id: 'due-sun',
      title: 'מערך ליום ראשון',
      hat: 'teaching',
      due_date: SUNDAY,
      estimated_minutes: 60,
    });
    const t2 = makeTask({
      id: 'studio-home',
      title: 'מאסטרינג שיר',
      hat: 'studio',
      estimated_minutes: 90,
    });
    const t3 = makeTask({
      id: 'due-mon',
      title: 'מערך ליום שני',
      hat: 'teaching',
      due_date: MONDAY,
      estimated_minutes: 60,
    });
    const e1 = makeTask({
      id: 'errand-1',
      title: 'כביסה',
      hat: 'home_errands',
      tier: 'errand',
      energy_slot: 'afternoon_light',
      estimated_minutes: 25,
    });
    const e2 = makeTask({
      id: 'errand-2',
      title: 'ניקיון מטבח',
      hat: 'home_errands',
      tier: 'errand',
      energy_slot: 'afternoon_light',
      estimated_minutes: 25,
    });
    const e3 = makeTask({
      id: 'errand-3',
      title: 'סידור ארון',
      hat: 'home_errands',
      tier: 'errand',
      energy_slot: 'afternoon_light',
      estimated_minutes: 25,
    });

    const settings = makeSettings();
    const externalEvents: CalendarEvent[] = [
      makeExternalEvent('busy-sun', SUNDAY, '09:00', '10:30', 'פגישה דחופה'),
    ];

    const plan = generateSmartSprintPlan({
      weekStartDate: WEEK_START,
      selectedTaskIds: ['t1', 'due-sun', 'studio-home', 'due-mon', 'errand-1', 'errand-2', 'errand-3'],
      allTasks: [t1, t2, t3, e1, e2, e3],
      settings,
      externalEvents,
      schoolPlans: {},
      hasActiveStudioProject: true,
    });

    // No block overlaps 09:00-10:30 on Sunday and nothing exceeds pickup time (15:45)
    for (const p of plan.sunday) {
      const startMin = parseTimeToMinutes(p.startTime);
      const endMin = parseTimeToMinutes(p.endTime);
      expect(Math.min(endMin, 10 * 60 + 30) <= Math.max(startMin, 9 * 60)).toBe(true);
      expect(endMin).toBeLessThanOrEqual(15 * 60 + 45);
    }
    for (const p of plan.monday) {
      expect(parseTimeToMinutes(p.endTime)).toBeLessThanOrEqual(15 * 60 + 45);
    }

    // 3rd physical errand exceeds 2 * 30m daily cap -> lands in overflow (not midweek!)
    expect(plan.overflow.map((o) => o.taskId)).toContain('errand-3');
    // due-sun is scheduled before due-mon
    const sunDueSun = plan.sunday.find((p) => p.taskId === 'due-sun');
    expect(sunDueSun).toBeDefined();
    expect(plan.recommendedAnchorTaskId).toBeTruthy();
  });

  it('honors user overrides: forceSprintTaskIds, forceMidweekTaskIds, and pinnedSprintDay', () => {
    const printTask = makeTask({
      id: 'print',
      title: 'הדפסות וצילומים',
      hat: 'teaching',
      estimated_minutes: 15,
    });
    const lessonTask = makeTask({
      id: 'lesson',
      title: 'מערך שיעור היסטוריה',
      hat: 'teaching',
      estimated_minutes: 45,
    });

    const plan = generateSmartSprintPlan({
      weekStartDate: WEEK_START,
      selectedTaskIds: ['print', 'lesson'],
      allTasks: [printTask, lessonTask],
      settings: makeSettings(),
      externalEvents: [],
      schoolPlans: {},
      hasActiveStudioProject: false,
      overrides: {
        forceSprintTaskIds: ['print'],
        pinnedSprintDay: { print: 'monday' },
        forceMidweekTaskIds: ['lesson'],
      },
    });

    expect(plan.monday.map((p) => p.taskId)).toContain('print');
    expect(plan.midweek.map((m) => m.taskId)).toContain('lesson');
  });

  it('clamps past hours on Sunday when now is mid-day and falls back when late evening', () => {
    const task = makeTask({
      id: 't-morning',
      title: 'מיקס שיר באולפן',
      hat: 'studio',
      estimated_minutes: 60,
    });

    const midDayPlan = generateSmartSprintPlan({
      weekStartDate: WEEK_START,
      selectedTaskIds: ['t-morning'],
      allTasks: [task],
      settings: makeSettings(),
      externalEvents: [],
      schoolPlans: {},
      hasActiveStudioProject: true,
      now: new Date(2026, 11, 20, 11, 2), // Sunday 11:02
    });
    expect(parseTimeToMinutes(midDayPlan.sunday[0]!.startTime)).toBeGreaterThanOrEqual(
      11 * 60 + 5,
    );

    const lateMondayPlan = generateSmartSprintPlan({
      weekStartDate: WEEK_START,
      selectedTaskIds: ['t-morning'],
      allTasks: [task],
      settings: makeSettings(),
      externalEvents: [],
      schoolPlans: {},
      hasActiveStudioProject: true,
      now: new Date(2026, 11, 21, 22, 0), // Monday 22:00 (< 30m remaining)
    });
    expect(lateMondayPlan.sunday[0]?.startTime).toBe('08:30');
  });
});

describe('integration: storage validation, gatekeeper order, and midweek schoolPlans exclusion', () => {
  it('validates snapshots with optional Task.location and ignores invalid values', () => {
    const base = createEmptySnapshot();
    const withValid = {
      ...base,
      tasks: [makeTask({ id: 't1', location: 'school' })],
    };
    expect(validateAppSnapshot(withValid)?.tasks[0]?.location).toBe('school');

    const withInvalid = {
      ...base,
      tasks: [{ ...makeTask({ id: 't2' }), location: 'mars' }],
    };
    const validatedInvalid = validateAppSnapshot(withInvalid);
    expect(validatedInvalid).not.toBeNull();
    expect(validatedInvalid?.tasks[0]?.location).toBeUndefined();

    const legacy = {
      ...base,
      tasks: [makeTask({ id: 't3' })],
    };
    expect(validateAppSnapshot(legacy)?.tasks[0]?.location).toBeUndefined();
  });

  it('orders scheduled tasks chronologically in getUpNextMorningTasks before tier/hat tie-breakers', () => {
    const sprint: WeeklySprint = {
      id: 's1',
      user_id: DEFAULT_USER_ID,
      week_start_date: WEEK_START,
      status: 'active',
      has_active_studio_project: false,
      anchor_task_id: null,
      motzash_completed_at: null,
      completed_at: null,
    };
    const bufferEarlier = makeTask({
      id: 'buf-early',
      sprint_id: 's1',
      status: 'planned',
      tier: 'buffer_next_week',
      hat: 'studio',
      scheduled_start: combineDateAndTimeIso(SUNDAY, '08:30'),
      scheduled_end: combineDateAndTimeIso(SUNDAY, '09:15'),
    });
    const mustLater = makeTask({
      id: 'must-late',
      sprint_id: 's1',
      status: 'planned',
      tier: 'must_this_week',
      hat: 'teaching',
      scheduled_start: combineDateAndTimeIso(SUNDAY, '10:00'),
      scheduled_end: combineDateAndTimeIso(SUNDAY, '10:45'),
    });

    const ordered = getUpNextMorningTasks([mustLater, bufferEarlier], sprint, null, 2);
    expect(ordered.map((t) => t.id)).toEqual(['buf-early', 'must-late']);
  });

  it('excludes tasks already planned in schoolPlans from recommendTasksForPocket', () => {
    const plannedTask = makeTask({
      id: 'in-stay',
      title: 'בדיקת מבחנים',
      hat: 'teaching',
      estimated_minutes: 30,
    });
    const freeTask = makeTask({
      id: 'free-task',
      title: 'הכנת דף עבודה',
      hat: 'teaching',
      estimated_minutes: 30,
    });

    const recs = recommendTasksForPocket({
      pocket: {
        id: `${TUESDAY}:14:00`,
        day_key: 'tuesday',
        date_iso: TUESDAY,
        start_iso: combineDateAndTimeIso(TUESDAY, '14:00'),
        end_iso: combineDateAndTimeIso(TUESDAY, '15:00'),
        start_time: '14:00',
        end_time: '15:00',
        duration_minutes: 60,
        period_label: 'לפני האיסוף',
        quality: 'prime',
      },
      tasks: [plannedTask, freeTask],
      weekStartDate: WEEK_START,
      schoolPlans: {
        [`${WEDNESDAY}|stay-1`]: ['in-stay'],
      },
    });

    expect(recs.map((r) => r.task.id)).toEqual(['free-task']);
  });
});
