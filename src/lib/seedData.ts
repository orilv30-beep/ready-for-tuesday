import type { AppSnapshot, NightLogEntry } from '../types';
import {
  cloneDefaultNightGuardSettings,
  cloneDefaultNotificationSettings,
  cloneDefaultSchoolTaskKeywords,
  cloneDefaultWeeklySchedule,
  DEFAULT_SETTINGS,
  DEFAULT_USER_ID,
} from './constants';
import {
  combineDateAndTimeIso,
  getCurrentWeekSundayIso,
  getSprintDayDateIso,
} from './dateUtils';
import { formatLocalDateIsoFromDate, shiftLocalDays } from './nightGuardEngine';
import { createEmptyTaskBank, normalizeTaskBankState } from './taskBankEngine';

function buildExampleNightLogs(now: Date = new Date()): NightLogEntry[] {
  const activeDates: string[] = [];
  for (let offset = 1; offset <= 7 && activeDates.length < 3; offset += 1) {
    const day = shiftLocalDays(now, -offset);
    if (day.getDay() <= 4) {
      activeDates.push(formatLocalDateIsoFromDate(day));
    }
  }
  const [latest, middle, oldest] = activeDates;
  const entries: NightLogEntry[] = [];
  if (latest) {
    entries.push({
      night_date: latest,
      status: 'on_time',
      closed_at: `${latest}T23:08:00`,
      is_sample: true,
    });
  }
  if (middle) {
    entries.push({
      night_date: middle,
      status: 'on_time',
      closed_at: `${middle}T23:12:00`,
      is_sample: true,
    });
  }
  if (oldest) {
    entries.push({
      night_date: oldest,
      status: 'minor_slip',
      closed_at: `${oldest}T23:40:00`,
      trigger: 'youtube',
      note: 'הארכה קלה בגלל סרטון המשך',
      is_sample: true,
    });
  }
  return entries;
}

export function createEmptySnapshot(): AppSnapshot {
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      selected_calendar_ids: [...DEFAULT_SETTINGS.selected_calendar_ids],
      weekly_schedule: cloneDefaultWeeklySchedule(),
      night_guard: cloneDefaultNightGuardSettings(),
      notifications: cloneDefaultNotificationSettings(),
      school_task_keywords: cloneDefaultSchoolTaskKeywords(),
    },
    activeSprint: null,
    tasks: [],
    templates: [],
    parkingLot: [],
    focusSessions: [],
    activeFocusSession: null,
    externalEvents: [],
    nightLogs: [],
    taskBank: createEmptyTaskBank(),
    schoolPlans: {},
  };
}

export function createExampleSprintSnapshot(baseSundayIso?: string): AppSnapshot {
  const sundayIso = baseSundayIso ?? getCurrentWeekSundayIso();
  const mondayIso = getSprintDayDateIso(sundayIso, 'monday');
  const nowIso = new Date().toISOString();
  const sprintId = 'sprint-example-1';

  return {
    settings: {
      ...DEFAULT_SETTINGS,
      selected_calendar_ids: [...DEFAULT_SETTINGS.selected_calendar_ids],
      weekly_schedule: cloneDefaultWeeklySchedule(),
      night_guard: cloneDefaultNightGuardSettings(),
      notifications: cloneDefaultNotificationSettings(),
      school_task_keywords: cloneDefaultSchoolTaskKeywords(),
    },
    activeSprint: {
      id: sprintId,
      user_id: DEFAULT_USER_ID,
      week_start_date: sundayIso,
      status: 'active',
      has_active_studio_project: true,
      anchor_task_id: 'task-ex-teach-1',
      motzash_completed_at: nowIso,
      completed_at: null,
      is_sample: true,
    },
    tasks: [
      {
        id: 'task-ex-teach-1',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'הכנת מערכי שיעור כיתה ט׳ + דפי עבודה',
        hat: 'teaching',
        tier: 'must_this_week',
        energy_slot: 'morning_peak',
        done_definition: 'מערך שיעור מוכן להדפסה + דף עבודה אחד',
        first_micro_step: 'לפתוח קובץ מקור של מערך 4',
        estimated_minutes: 45,
        actual_minutes: 0,
        status: 'planned',
        rollover_count: 0,
        scheduled_start: combineDateAndTimeIso(sundayIso, '08:30'),
        scheduled_end: combineDateAndTimeIso(sundayIso, '09:15'),
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-teach-2',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'בדיקת מבחנים כיתה י׳ (ספרות)',
        hat: 'teaching',
        tier: 'must_this_week',
        energy_slot: 'morning_peak',
        done_definition: 'בדיקת כל 28 המבחנים והזנת הערות קצרות',
        first_micro_step: 'לחלק את המבחנים לערימות לפי מחוון',
        estimated_minutes: 60,
        actual_minutes: 0,
        status: 'planned',
        rollover_count: 0,
        scheduled_start: combineDateAndTimeIso(sundayIso, '09:15'),
        scheduled_end: combineDateAndTimeIso(sundayIso, '10:15'),
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-teach-3',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'בדיקת מטלות הגשה כיתה י״א',
        hat: 'teaching',
        tier: 'must_this_week',
        energy_slot: 'morning_peak',
        done_definition: 'סיום מעבר על הגשות שנותרו',
        first_micro_step: 'פתיחת תיקיית ההגשות בכיתה',
        estimated_minutes: 45,
        actual_minutes: 40,
        status: 'done',
        rollover_count: 0,
        scheduled_start: combineDateAndTimeIso(mondayIso, '08:30'),
        scheduled_end: combineDateAndTimeIso(mondayIso, '09:15'),
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-teach-4',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'עדכון ציונים במערכת משו״ב',
        hat: 'teaching',
        tier: 'must_this_week',
        energy_slot: 'morning_peak',
        done_definition: 'כל הציונים השבועיים מוזנים ושמורים',
        first_micro_step: 'כניסה למערכת משו״ב ובחירת כיתה י׳',
        estimated_minutes: 20,
        actual_minutes: 20,
        status: 'done',
        rollover_count: 0,
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-studio-1',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'עריכת מיקס לסינגל של עומר',
        hat: 'studio',
        tier: 'must_this_week',
        energy_slot: 'morning_peak',
        done_definition: 'ייצוא גרסת מאסטר ראשונה למשלוח ללקוח',
        first_micro_step: 'פתיחת הפרויקט ובדיקת ערוצי השירה',
        estimated_minutes: 90,
        actual_minutes: 0,
        status: 'planned',
        rollover_count: 0,
        scheduled_start: combineDateAndTimeIso(sundayIso, '11:30'),
        scheduled_end: combineDateAndTimeIso(sundayIso, '13:00'),
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-buffer-1',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'תכנון שיעורי שבוע הבא (ט׳–י׳)',
        hat: 'teaching',
        tier: 'buffer_next_week',
        energy_slot: 'morning_peak',
        done_definition: 'שלד נושאים ומצגת פתיחה לשבוע הבא',
        first_micro_step: 'רישום 3 מטרות שיעור עיקריות',
        estimated_minutes: 45,
        actual_minutes: 0,
        status: 'planned',
        rollover_count: 0,
        scheduled_start: combineDateAndTimeIso(sundayIso, '14:30'),
        scheduled_end: combineDateAndTimeIso(sundayIso, '15:15'),
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-buffer-2',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'איסוף חומרים למעבדת מדעים',
        hat: 'teaching',
        tier: 'buffer_next_week',
        energy_slot: 'morning_peak',
        done_definition: 'רשימת ציוד מוכנה ושליחת מייל ללבורנטית',
        first_micro_step: 'פתיחת תבנית הבקשה ללבורנטית',
        estimated_minutes: 30,
        actual_minutes: 30,
        status: 'done',
        rollover_count: 0,
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-errand-1',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'איסוף חבילה מהדואר',
        hat: 'home_errands',
        tier: 'errand',
        energy_slot: 'afternoon_light',
        done_definition: 'החבילה בבית',
        first_micro_step: 'צילום מספר המעקב בטלפון',
        estimated_minutes: 15,
        actual_minutes: 0,
        status: 'planned',
        rollover_count: 0,
        scheduled_start: combineDateAndTimeIso(sundayIso, '13:00'),
        scheduled_end: combineDateAndTimeIso(sundayIso, '13:15'),
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-errand-2',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'תליית כביסה וסדר קל',
        hat: 'home_errands',
        tier: 'errand',
        energy_slot: 'afternoon_light',
        done_definition: 'מכונה תלויה ושולחן עבודה פנוי',
        first_micro_step: 'העברת הכביסה לסל',
        estimated_minutes: 15,
        actual_minutes: 0,
        status: 'planned',
        rollover_count: 0,
        scheduled_start: combineDateAndTimeIso(sundayIso, '13:15'),
        scheduled_end: combineDateAndTimeIso(sundayIso, '13:30'),
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-project-1',
        user_id: DEFAULT_USER_ID,
        sprint_id: sprintId,
        title: 'בניית עמוד תדמית מעודכן לאולפן',
        hat: 'personal_projects',
        tier: 'bonus_project',
        energy_slot: 'afternoon_light',
        done_definition: 'שכתוב כותרת ראשית ובחירת 3 דוגמאות שמע',
        first_micro_step: 'בחירת 3 קטעי דוגמה מהתיקייה',
        estimated_minutes: 45,
        actual_minutes: 0,
        status: 'planned',
        rollover_count: 0,
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-backlog-1',
        user_id: DEFAULT_USER_ID,
        sprint_id: null,
        title: 'הכנת מערך ראשון לשבוע הבא',
        hat: 'teaching',
        tier: 'buffer_next_week',
        energy_slot: 'morning_peak',
        done_definition: 'מבנה שיעור + 2 שאלות דיון',
        first_micro_step: 'שכפול תבנית השיעור הקודם',
        estimated_minutes: 30,
        actual_minutes: 0,
        status: 'backlog',
        rollover_count: 0,
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
      {
        id: 'task-ex-backlog-2',
        user_id: DEFAULT_USER_ID,
        sprint_id: null,
        title: 'סידור ארכיון הקלטות ישנות',
        hat: 'studio',
        tier: 'buffer_next_week',
        energy_slot: 'afternoon_light',
        done_definition: 'תיקיות ממוינות לפי שנה וגיבוי לכונן',
        first_micro_step: 'פתיחת תיקיית ההקלטות 2025',
        estimated_minutes: 60,
        actual_minutes: 0,
        status: 'backlog',
        rollover_count: 2,
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        is_sample: true,
      },
    ],
    templates: [
      {
        id: 'tpl-ex-1',
        user_id: DEFAULT_USER_ID,
        title: 'הכנת מערך שיעור כיתה ט׳',
        hat: 'teaching',
        tier: 'must_this_week',
        default_estimated_minutes: 45,
        default_done_definition: 'מערך שיעור מוכן להדפסה + דף עבודה',
        default_first_micro_step: 'פתיחת תיקיית השיעורים של כיתה ט׳',
        is_sample: true,
      },
      {
        id: 'tpl-ex-2',
        user_id: DEFAULT_USER_ID,
        title: 'בדיקת משימה שבועית כיתה י׳',
        hat: 'teaching',
        tier: 'must_this_week',
        default_estimated_minutes: 30,
        default_done_definition: 'מתן משוב לכל ההגשות ובדיקת משו״ב',
        default_first_micro_step: 'פתיחת רשימת ההגשות',
        is_sample: true,
      },
    ],
    parkingLot: [
      {
        id: 'parking-ex-1',
        user_id: DEFAULT_USER_ID,
        text: 'לבדוק הודעה מהנהלת חשבונות לגבי חשבונית',
        captured_during_task_id: 'task-ex-teach-1',
        created_at: nowIso,
        processed: false,
        is_sample: true,
      },
    ],
    focusSessions: [],
    activeFocusSession: null,
    // Do not seed fake Google Calendar events when Google Calendar is not connected.
    externalEvents: [],
    nightLogs: buildExampleNightLogs(),
    taskBank: createEmptyTaskBank(),
    schoolPlans: {},
  };
}

export function hasSampleData(snapshot: AppSnapshot): boolean {
  return Boolean(
    snapshot.activeSprint?.is_sample ||
      snapshot.tasks.some((t) => t.is_sample) ||
      snapshot.templates.some((tpl) => tpl.is_sample) ||
      snapshot.parkingLot.some((item) => item.is_sample) ||
      snapshot.externalEvents.some((ev) => ev.is_sample) ||
      snapshot.nightLogs.some((log) => log.is_sample),
  );
}

/**
 * Removes ONLY sample-flagged items from a snapshot, preserving all
 * user-created tasks, templates, parking lot items, events, logs, and settings.
 */
export function removeSampleDataFromSnapshot(snapshot: AppSnapshot): AppSnapshot {
  const sampleTaskIds = new Set(
    snapshot.tasks.filter((t) => t.is_sample).map((t) => t.id),
  );

  const remainingTasks = snapshot.tasks.filter((t) => !t.is_sample);
  const remainingTemplates = snapshot.templates.filter((tpl) => !tpl.is_sample);
  const remainingParkingLot = snapshot.parkingLot.filter(
    (item) => !item.is_sample,
  );
  const remainingExternalEvents = snapshot.externalEvents.filter(
    (ev) => !ev.is_sample,
  );
  const remainingNightLogs = snapshot.nightLogs.filter((log) => !log.is_sample);
  const remainingFocusSessions = snapshot.focusSessions.filter(
    (session) => !sampleTaskIds.has(session.task_id),
  );
  const remainingActiveFocusSession =
    snapshot.activeFocusSession &&
    sampleTaskIds.has(snapshot.activeFocusSession.task_id)
      ? null
      : snapshot.activeFocusSession;

  let nextActiveSprint = snapshot.activeSprint;
  if (nextActiveSprint) {
    const anchorRemoved =
      nextActiveSprint.anchor_task_id !== null &&
      sampleTaskIds.has(nextActiveSprint.anchor_task_id);

    if (nextActiveSprint.is_sample) {
      const hasUserTasksInSprint = remainingTasks.some(
        (t) => t.sprint_id === nextActiveSprint!.id,
      );
      if (hasUserTasksInSprint) {
        nextActiveSprint = {
          ...nextActiveSprint,
          is_sample: false,
          anchor_task_id: anchorRemoved ? null : nextActiveSprint.anchor_task_id,
        };
      } else {
        nextActiveSprint = null;
      }
    } else if (anchorRemoved) {
      nextActiveSprint = {
        ...nextActiveSprint,
        anchor_task_id: null,
      };
    }
  }

  const nextSchoolPlans: Record<string, string[]> = {};
  if (snapshot.schoolPlans) {
    for (const [key, taskIds] of Object.entries(snapshot.schoolPlans)) {
      const filteredIds = taskIds.filter((id) => !sampleTaskIds.has(id));
      if (filteredIds.length > 0) {
        nextSchoolPlans[key] = filteredIds;
      }
    }
  }

  return {
    ...snapshot,
    activeSprint: nextActiveSprint,
    tasks: remainingTasks,
    templates: remainingTemplates,
    parkingLot: remainingParkingLot,
    focusSessions: remainingFocusSessions,
    activeFocusSession: remainingActiveFocusSession,
    externalEvents: remainingExternalEvents,
    nightLogs: remainingNightLogs,
    taskBank: normalizeTaskBankState(snapshot.taskBank),
    schoolPlans: nextSchoolPlans,
  };
}
