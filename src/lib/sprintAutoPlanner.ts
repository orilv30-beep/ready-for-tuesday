import type {
  CalendarEvent,
  EnergySlot,
  HatType,
  MidweekDayKey,
  SchoolTaskBlock,
  SprintDayKey,
  Task,
  TaskLocation,
  UserSettings,
} from '../types';
import { MIDWEEK_DAY_LABELS, MIDWEEK_DAY_ORDER } from './constants';
import {
  combineDateAndTimeIso,
  formatTime24h,
  getEventLocalDateIso,
  getMidweekDayDateIso,
  getSprintDayDateIso,
  minutesToTimeString,
  parseTimeToMinutes,
} from './dateUtils';
import { canScheduleTaskInSlot } from './gatekeeperEngine';
import { detectMidweekDayPlans } from './midweekEngine';
import { buildScheduleBusyEventsForDate, getDaySchedule } from './scheduleEngine';
import {
  getSchoolPlanKey,
  getSchoolTaskBlocksForDate,
  normalizeSchoolText,
} from './schoolTimeEngine';

export interface TaskSprintAnalysis {
  taskId: string;
  inferredLocation: TaskLocation;
  locationSource: 'explicit' | 'inferred';
  isSchoolSiteTask: boolean;
  isHomeFocused: boolean;
  deadlineUrgency: 'before_tuesday' | 'midweek' | 'next_week' | 'none';
  midweekLatestDateIso: string | null;
  offloadScore: number;
  offloadReason: string | null;
  locationReason: string;
}

export interface SprintDayPlacement {
  taskId: string;
  task: Task;
  dayKey: SprintDayKey;
  dateIso: string;
  startTime: string;
  endTime: string;
  startIso: string;
  endIso: string;
  energySlot: EnergySlot;
  orderIndex: number;
  reason: string;
  analysis: TaskSprintAnalysis;
  isAnchorCandidate: boolean;
  isPinned: boolean;
}

export interface MidweekPlacement {
  taskId: string;
  task: Task;
  destination: 'school_block' | 'pocket';
  dayKey: MidweekDayKey;
  dayLabel: string;
  dateIso: string;
  startTime: string;
  endTime: string;
  startIso: string | null;
  endIso: string | null;
  schoolBlockId: string | null;
  schoolBlockTitle: string | null;
  schoolPlanKey: string | null;
  reason: string;
  isForced: boolean;
}

export interface OverflowPlacement {
  taskId: string;
  task: Task;
  reason: string;
  analysis: TaskSprintAnalysis;
}

export interface SmartSprintPlanOverrides {
  forceSprintTaskIds?: string[];
  forceMidweekTaskIds?: string[];
  pinnedSprintDay?: Record<string, SprintDayKey>;
}

export interface SmartSprintPlanStats {
  homeTaskMinutes: number;
  sprintMinutes: number;
  sundayMinutes: number;
  mondayMinutes: number;
  offloadedCount: number;
  offloadedMinutes: number;
  schoolMovedCount: number;
  pocketMovedCount: number;
  overflowCount: number;
}

export interface SmartSprintPlanResult {
  weekStartDate: string;
  sunday: SprintDayPlacement[];
  monday: SprintDayPlacement[];
  midweek: MidweekPlacement[];
  overflow: OverflowPlacement[];
  recommendedAnchorTaskId: string | null;
  analyses: Record<string, TaskSprintAnalysis>;
  summaryHeadline: string;
  stats: SmartSprintPlanStats;
}

export interface GenerateSmartSprintPlanParams {
  weekStartDate: string;
  selectedTaskIds: string[];
  allTasks: Task[];
  settings: UserSettings;
  externalEvents: CalendarEvent[];
  schoolPlans: Record<string, string[]>;
  hasActiveStudioProject: boolean;
  overrides?: SmartSprintPlanOverrides;
  now?: Date;
  strictNow?: boolean;
}

interface MinuteInterval {
  start: number;
  end: number;
}

interface FreeWindowSlot {
  start: number;
  end: number;
}

interface MutableSchoolSlot {
  block: SchoolTaskBlock;
  dayKey: MidweekDayKey;
  dayLabel: string;
  dateIso: string;
  planKey: string;
  remainingMinutes: number;
}

interface MutablePocketSlot {
  dayKey: MidweekDayKey;
  dayLabel: string;
  dateIso: string;
  cursorStart: number;
  end: number;
  placedCount: number;
}

interface MutableSprintDayState {
  dayKey: SprintDayKey;
  dateIso: string;
  morningStart: number;
  morningEnd: number;
  afternoonStart: number;
  afternoonEnd: number;
  busyIntervals: MinuteInterval[];
  placedIntervals: MinuteInterval[];
  morningMinutes: number;
  afternoonMinutes: number;
  errandsMinutes: number;
  hatsCount: Record<HatType, number>;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const BREATHING_GAP_MINUTES = 5;
const ROUND_STEP_MINUTES = 5;

const MICRO_STEP_HARDWARE_KEYWORDS = [
  'cubase',
  'קיובייס',
  'כרטיס קול',
  'מיקרופון',
  'כונן',
  'גיטרה',
];

const STUDIO_HARDWARE_KEYWORDS = [
  'אולפן',
  'מיקס',
  'מאסטרינג',
  'הקלט',
  'עיבוד',
  'הפקה',
  'גיבוי',
  'שיעור פרטי',
  'גיטרה',
  'סשן',
  'cubase',
  'קיובייס',
  'כרטיס קול',
  'מיקרופון',
  'כונן',
];

const STUDIO_PORTABLE_KEYWORDS = [
  'מענה לפניות',
  'פניות',
  'לקוחות',
  'הצעת מחיר',
  'קבלה',
  'תקבול',
  'פוסט',
  'שיווק',
  'הכנה לשיעור פרטי',
  'וואטסאפ',
  'מייל',
  'טלפון',
];

const PORTABLE_ADMIN_KEYWORDS = [
  'טפסים',
  'ניירת',
  'בירוקרטיה',
  'מייל',
  'טלפון',
  'להתקשר',
  'תור',
  'בנק',
  'תשלום',
  'חשבונית',
  'אישור',
];

const HOME_PHYSICAL_KEYWORDS = [
  'כביס',
  'סדר',
  'ניקיון',
  'לנקות',
  'כלים',
  'בישול',
  'קניות',
  'סופר',
  'תיקון',
  'חדר',
  'ארון',
  'זבל',
  'בית',
  'דואר',
  'חבילה',
];

const SCHOOL_SITE_KEYWORDS = [
  'הדפס',
  'צילומ',
  'לבורנט',
  'חונך',
  'יוני ברויאר',
  'ישיבת צוות',
  'חדר מורים',
  'משוב',
  'נוכחות',
  'ציונים',
  'הודעה להורים',
  'הודעה לתלמידים',
  'מעקב התקדמות',
  'שאלות לפגישה',
];

const SCHOOL_WORK_KEYWORDS = [
  'בדיקת',
  'מבחנ',
  'עבודות',
  'מטלות',
  'דף עבודה',
  'בגרות',
  'אזרחות',
  'סטאז',
  'רפלקציה',
  'מודל',
  'חזרה',
  'חידון',
];

const BEFORE_TUESDAY_HINT_KEYWORDS = [
  'ליום שלישי',
  'לשלישי',
  'ליום ראשון',
  'לראשון',
  'ליום שני',
  'לשני',
  'שטראוס',
  'עמיאל',
];

const NEXT_WEEK_HINT_KEYWORDS = ['לשבוע הבא', 'שבוע הבא'];

function matchesAny(normalizedText: string, keywords: readonly string[]): boolean {
  if (!normalizedText) return false;
  return keywords.some((kw) => normalizedText.includes(normalizeSchoolText(kw)));
}

function getLocalDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getEventMinutesOnDate(isoDateTime: string, targetDateIso: string): number {
  const localDate = getEventLocalDateIso(isoDateTime);
  if (localDate < targetDateIso) return 0;
  if (localDate > targetDateIso) return 1440;
  return parseTimeToMinutes(formatTime24h(isoDateTime));
}

function roundUpToStep(minutes: number, step = ROUND_STEP_MINUTES): number {
  if (step <= 1) return Math.ceil(minutes);
  return Math.ceil(minutes / step) * step;
}

function mergeIntervals(intervals: MinuteInterval[]): MinuteInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals]
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start);
  if (sorted.length === 0) return [];

  const merged: MinuteInterval[] = [{ ...sorted[0]! }];
  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i]!;
    const last = merged[merged.length - 1]!;
    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

function getFreeWindows(
  rangeStart: number,
  rangeEnd: number,
  occupied: MinuteInterval[],
): FreeWindowSlot[] {
  if (rangeEnd <= rangeStart) return [];
  const clipped = mergeIntervals(
    occupied.map((item) => ({
      start: Math.max(rangeStart, item.start),
      end: Math.min(rangeEnd, item.end),
    })),
  );

  const windows: FreeWindowSlot[] = [];
  let cursor = rangeStart;
  for (const busy of clipped) {
    if (busy.start > cursor) {
      windows.push({ start: cursor, end: busy.start });
    }
    cursor = Math.max(cursor, busy.end);
  }
  if (rangeEnd > cursor) {
    windows.push({ start: cursor, end: rangeEnd });
  }
  return windows;
}

function detectDeadline(
  task: Task,
  normalizedTitle: string,
  weekStartDate: string,
): { urgency: TaskSprintAnalysis['deadlineUrgency']; midweekLatestDateIso: string | null } {
  const mondayIso = getSprintDayDateIso(weekStartDate, 'monday');
  const tuesdayIso = getMidweekDayDateIso(weekStartDate, 'tuesday');
  const wednesdayIso = getMidweekDayDateIso(weekStartDate, 'wednesday');
  const thursdayIso = getMidweekDayDateIso(weekStartDate, 'thursday');
  const fridayIso = getMidweekDayDateIso(weekStartDate, 'friday');

  const rawDue = task.due_date?.trim() ?? '';
  if (rawDue && ISO_DATE_REGEX.test(rawDue)) {
    if (rawDue <= mondayIso || rawDue === tuesdayIso) {
      return { urgency: 'before_tuesday', midweekLatestDateIso: null };
    }
    if (rawDue > tuesdayIso && rawDue <= fridayIso) {
      return { urgency: 'midweek', midweekLatestDateIso: rawDue };
    }
    return { urgency: 'next_week', midweekLatestDateIso: null };
  }

  if (matchesAny(normalizedTitle, BEFORE_TUESDAY_HINT_KEYWORDS)) {
    return { urgency: 'before_tuesday', midweekLatestDateIso: null };
  }
  if (
    normalizedTitle.includes(normalizeSchoolText('ליום רביעי')) ||
    normalizedTitle.includes(normalizeSchoolText('לרביעי'))
  ) {
    return { urgency: 'midweek', midweekLatestDateIso: wednesdayIso };
  }
  if (
    normalizedTitle.includes(normalizeSchoolText('ליום חמישי')) ||
    normalizedTitle.includes(normalizeSchoolText('לחמישי'))
  ) {
    return { urgency: 'midweek', midweekLatestDateIso: thursdayIso };
  }
  if (
    normalizedTitle.includes(normalizeSchoolText('ליום שישי')) ||
    normalizedTitle.includes(normalizeSchoolText('לשישי'))
  ) {
    return { urgency: 'midweek', midweekLatestDateIso: fridayIso };
  }
  if (matchesAny(normalizedTitle, NEXT_WEEK_HINT_KEYWORDS)) {
    return { urgency: 'next_week', midweekLatestDateIso: null };
  }

  return { urgency: 'none', midweekLatestDateIso: null };
}

function classifyBaseLocation(task: Task, deadlineUrgency: TaskSprintAnalysis['deadlineUrgency']): {
  inferredLocation: TaskLocation;
  locationSource: 'explicit' | 'inferred';
  isSchoolSiteTask: boolean;
  isHomeFocused: boolean;
  locationReason: string;
} {
  if (task.location) {
    if (task.location === 'home') {
      return {
        inferredLocation: 'home',
        locationSource: 'explicit',
        isSchoolSiteTask: false,
        isHomeFocused: true,
        locationReason: 'מסומן לביצוע בבית בלבד',
      };
    }
    if (task.location === 'school') {
      return {
        inferredLocation: 'school',
        locationSource: 'explicit',
        isSchoolSiteTask: true,
        isHomeFocused: false,
        locationReason: 'מסומן לבית ספר / שהייה',
      };
    }
    return {
      inferredLocation: 'anywhere',
      locationSource: 'explicit',
      isSchoolSiteTask: false,
      isHomeFocused: false,
      locationReason: 'מסומן כנייד / מכל מקום',
    };
  }

  const primaryText = normalizeSchoolText(
    [task.title, task.class_tag ?? ''].filter(Boolean).join(' '),
  );
  const microText = normalizeSchoolText(task.first_micro_step ?? '');
  const hasMicroHardware = matchesAny(microText, MICRO_STEP_HARDWARE_KEYWORDS);

  // Studio hat: distinguish portable short client/admin/marketing tasks from DAW/gear work
  if (task.hat === 'studio') {
    const isPrivateLessonPrep = primaryText.includes(
      normalizeSchoolText('הכנה לשיעור פרטי'),
    );
    const cleanedTitleForHardware = isPrivateLessonPrep
      ? primaryText.replace(normalizeSchoolText('הכנה לשיעור פרטי'), '')
      : primaryText;
    const hasHardwareSignal =
      hasMicroHardware || matchesAny(cleanedTitleForHardware, STUDIO_HARDWARE_KEYWORDS);
    const isPortableStudio =
      (isPrivateLessonPrep || matchesAny(primaryText, STUDIO_PORTABLE_KEYWORDS)) &&
      task.estimated_minutes <= 35 &&
      !hasHardwareSignal;

    if (isPortableStudio) {
      return {
        inferredLocation: 'anywhere',
        locationSource: 'inferred',
        isSchoolSiteTask: false,
        isHomeFocused: false,
        locationReason: 'משימת לקוחות/אדמין קצרה וניידת',
      };
    }
    return {
      inferredLocation: 'home',
      locationSource: 'inferred',
      isSchoolSiteTask: false,
      isHomeFocused: true,
      locationReason: 'עבודת אולפן שדורשת ציוד או סביבת בית',
    };
  }

  // Home errands: portable digital admin vs physical home chores
  if (task.hat === 'home_errands' || task.tier === 'errand') {
    const isPortableAdmin =
      matchesAny(primaryText, PORTABLE_ADMIN_KEYWORDS) &&
      !matchesAny(primaryText, HOME_PHYSICAL_KEYWORDS);
    if (isPortableAdmin) {
      return {
        inferredLocation: 'anywhere',
        locationSource: 'inferred',
        isSchoolSiteTask: false,
        isHomeFocused: false,
        locationReason: 'סידור דיגיטלי/טלפוני שאפשר לבצע מכל מקום',
      };
    }
    return {
      inferredLocation: 'home',
      locationSource: 'inferred',
      isSchoolSiteTask: false,
      isHomeFocused: true,
      locationReason: 'סידור ביתי לביצוע מהבית',
    };
  }

  // Teaching: school-site admin first, then grading/worksheets/buffer/midweek, then deep home prep
  if (task.hat === 'teaching') {
    if (matchesAny(primaryText, SCHOOL_SITE_KEYWORDS)) {
      return {
        inferredLocation: 'school',
        locationSource: 'inferred',
        isSchoolSiteTask: true,
        isHomeFocused: false,
        locationReason: 'משימת בית ספר שמתאימה לשעת שהייה',
      };
    }
    if (
      matchesAny(primaryText, SCHOOL_WORK_KEYWORDS) ||
      task.tier === 'buffer_next_week' ||
      deadlineUrgency === 'midweek' ||
      deadlineUrgency === 'next_week'
    ) {
      return {
        inferredLocation: 'school',
        locationSource: 'inferred',
        isSchoolSiteTask: false,
        isHomeFocused: false,
        locationReason:
          task.tier === 'buffer_next_week'
            ? 'מקדמת הוראה שמתאימה לחלונות אמצע השבוע'
            : 'משימת הוראה שמתאימה לשעת שהייה בבית ספר',
      };
    }
    if (
      task.estimated_minutes >= 60 &&
      (deadlineUrgency === 'before_tuesday' || deadlineUrgency === 'none')
    ) {
      return {
        inferredLocation: 'home',
        locationSource: 'inferred',
        isSchoolSiteTask: false,
        isHomeFocused: true,
        locationReason: 'הכנת הוראה מעמיקה שדורשת ריכוז ממושך בבית',
      };
    }
    return {
      inferredLocation: 'anywhere',
      locationSource: 'inferred',
      isSchoolSiteTask: false,
      isHomeFocused: false,
      locationReason: 'משימת הוראה גמישה לבית או לחלון פנוי',
    };
  }

  // Personal projects
  if (deadlineUrgency === 'before_tuesday') {
    return {
      inferredLocation: 'anywhere',
      locationSource: 'inferred',
      isSchoolSiteTask: false,
      isHomeFocused: false,
      locationReason: 'הכנה דחופה ליום שלישי',
    };
  }
  if (
    task.estimated_minutes >= 60 ||
    matchesAny(primaryText, HOME_PHYSICAL_KEYWORDS) ||
    matchesAny(primaryText, STUDIO_HARDWARE_KEYWORDS) ||
    hasMicroHardware
  ) {
    return {
      inferredLocation: 'home',
      locationSource: 'inferred',
      isSchoolSiteTask: false,
      isHomeFocused: true,
      locationReason: 'פרויקט אישי שדורש ריכוז שקט בבית',
    };
  }
  return {
    inferredLocation: 'anywhere',
    locationSource: 'inferred',
    isSchoolSiteTask: false,
    isHomeFocused: false,
    locationReason: 'משימה אישית ניידת',
  };
}

export function analyzeTaskForSprint(
  task: Task,
  weekStartDate: string,
  hasAnyHomeFocusedTask: boolean,
): TaskSprintAnalysis {
  const normalizedTitle = normalizeSchoolText(task.title);
  const { urgency: deadlineUrgency, midweekLatestDateIso } = detectDeadline(
    task,
    normalizedTitle,
    weekStartDate,
  );
  const base = classifyBaseLocation(task, deadlineUrgency);

  let offloadScore = 0;
  let offloadReason: string | null = null;

  if (base.inferredLocation !== 'home' && deadlineUrgency !== 'before_tuesday') {
    if (base.locationSource === 'explicit' && base.inferredLocation === 'school') {
      offloadScore = 95;
      offloadReason = 'סומן לביצוע בבית ספר / שהייה';
    } else if (base.isSchoolSiteTask) {
      offloadScore = 90;
      offloadReason = 'עדיף לבצע בשעת שהייה בבית ספר';
    } else if (
      base.inferredLocation === 'school' &&
      task.tier === 'buffer_next_week'
    ) {
      offloadScore = 85;
      offloadReason = 'מקדמת הוראה — עדיף בחלון שלישי–שישי';
    } else if (
      base.inferredLocation === 'school' &&
      (deadlineUrgency === 'midweek' || deadlineUrgency === 'next_week')
    ) {
      offloadScore = 80;
      offloadReason = 'תאריך יעד בהמשך השבוע — מתאים לחלון בבית ספר';
    } else if (base.inferredLocation === 'school') {
      offloadScore = 65;
      offloadReason = 'משימת הוראה מתאימה לשעת שהייה — מפנה זמן בית';
    } else if (
      base.inferredLocation === 'anywhere' &&
      task.tier === 'buffer_next_week'
    ) {
      offloadScore = 75;
      offloadReason = 'מקדמה לשבוע הבא — מתאימה לחלון שלישי–שישי';
    } else if (
      base.inferredLocation === 'anywhere' &&
      (deadlineUrgency === 'midweek' || deadlineUrgency === 'next_week')
    ) {
      offloadScore = 70;
      offloadReason = 'תאריך יעד בהמשך השבוע — עדיף להשאיר את א׳–ב׳ למשימות בית';
    } else if (
      base.inferredLocation === 'anywhere' &&
      hasAnyHomeFocusedTask &&
      task.estimated_minutes <= 35 &&
      task.tier !== 'bonus_project'
    ) {
      offloadScore = 45;
      offloadReason = 'משימה קצרה וניידת — מפנה את ראשון–שני למשימות בית';
    }
  }

  return {
    taskId: task.id,
    inferredLocation: base.inferredLocation,
    locationSource: base.locationSource,
    isSchoolSiteTask: base.isSchoolSiteTask,
    isHomeFocused: base.isHomeFocused,
    deadlineUrgency,
    midweekLatestDateIso,
    offloadScore,
    offloadReason,
    locationReason: base.locationReason,
  };
}

function getDueBoostForMorning(
  task: Task,
  analysis: TaskSprintAnalysis,
  sundayIso: string,
  mondayIso: string,
  tuesdayIso: string,
): number {
  const rawDue = task.due_date?.trim() ?? '';
  if (rawDue && ISO_DATE_REGEX.test(rawDue)) {
    if (rawDue <= sundayIso) return 300;
    if (rawDue === mondayIso) return 220;
    if (rawDue === tuesdayIso) return 150;
    return 0;
  }
  if (analysis.deadlineUrgency === 'before_tuesday') {
    const titleNorm = normalizeSchoolText(task.title);
    if (
      titleNorm.includes(normalizeSchoolText('לראשון')) ||
      titleNorm.includes(normalizeSchoolText('ליום ראשון'))
    ) {
      return 300;
    }
    if (
      titleNorm.includes(normalizeSchoolText('לשני')) ||
      titleNorm.includes(normalizeSchoolText('ליום שני'))
    ) {
      return 220;
    }
    return 150;
  }
  return 0;
}

function computeMorningPriorityScore(params: {
  task: Task;
  analysis: TaskSprintAnalysis;
  hasActiveStudioProject: boolean;
  sundayIso: string;
  mondayIso: string;
  tuesdayIso: string;
}): number {
  const {
    task,
    analysis,
    hasActiveStudioProject,
    sundayIso,
    mondayIso,
    tuesdayIso,
  } = params;
  let score = 0;

  if (task.tier === 'must_this_week') {
    score += 400;
  } else if (task.tier === 'buffer_next_week') {
    score += 150;
  } else if (task.tier === 'bonus_project') {
    score += 40;
  }

  score += getDueBoostForMorning(task, analysis, sundayIso, mondayIso, tuesdayIso);

  if (analysis.inferredLocation === 'home') {
    score += 120;
  }

  if (hasActiveStudioProject && task.hat === 'studio') {
    score += 90;
  } else if (
    !hasActiveStudioProject &&
    task.hat === 'teaching' &&
    task.tier === 'must_this_week'
  ) {
    score += 40;
  }

  if (task.rollover_count >= 1) {
    score += Math.min(2, task.rollover_count) * 75;
  }

  // Longer deep-work tasks earlier inside morning peak for uninterrupted focus
  score += Math.min(60, Math.round(task.estimated_minutes / 2));

  return score;
}

function buildSprintDayPlacementReason(params: {
  task: Task;
  analysis: TaskSprintAnalysis;
  slot: EnergySlot;
  hasActiveStudioProject: boolean;
  isPinned: boolean;
}): string {
  const { task, analysis, slot, hasActiveStudioProject, isPinned } = params;
  if (isPinned) {
    return 'נעוץ ליום זה לבקשתך';
  }
  if (task.hat === 'home_errands' || task.tier === 'errand') {
    return 'סידור בבית — חלון צהריים לשמירה על שיא הריכוז בבוקר';
  }
  if (task.tier === 'bonus_project') {
    return 'פרויקט אישי — אחר הצהריים לאחר החובות';
  }
  if (slot === 'afternoon_light') {
    return 'שובץ לחלון צהריים פנוי לפני האיסוף';
  }
  if (task.hat === 'studio' && hasActiveStudioProject) {
    return 'פרויקט אולפן פעיל בבית בשיא הריכוז';
  }
  if (task.hat === 'studio' && analysis.inferredLocation === 'home') {
    return 'עבודת אולפן בבית בשיא הריכוז';
  }
  if (analysis.deadlineUrgency === 'before_tuesday') {
    return 'דחוף להכנה לפני יום שלישי';
  }
  if (analysis.inferredLocation === 'home') {
    return 'משימת בית — עדיפות לראשון–שני בשיא הריכוז';
  }
  if (task.rollover_count >= 1) {
    return 'השלמת משימה שנדחתה מספרינט קודם';
  }
  return 'משימת חובה בשיא הריכוז בבוקר';
}

function isMidweekDateAllowed(
  candidateDateIso: string,
  analysis: TaskSprintAnalysis,
  isSchoolSite: boolean,
): boolean {
  if (analysis.deadlineUrgency !== 'midweek' || !analysis.midweekLatestDateIso) {
    return true;
  }
  if (isSchoolSite) {
    return candidateDateIso <= analysis.midweekLatestDateIso;
  }
  // Prep for a midweek deadline should land strictly BEFORE that day
  return candidateDateIso < analysis.midweekLatestDateIso;
}

function tryAllocateInSchoolBlocks(params: {
  task: Task;
  analysis: TaskSprintAnalysis;
  schoolSlots: MutableSchoolSlot[];
  isForced: boolean;
  reasonOverride?: string;
}): MidweekPlacement | null {
  const { task, analysis, schoolSlots, isForced, reasonOverride } = params;
  const duration = Math.max(5, Math.round(task.estimated_minutes));
  const isTeachingOrSchool =
    task.hat === 'teaching' || task.location === 'school';
  if (!isTeachingOrSchool) {
    return null;
  }

  for (const slot of schoolSlots) {
    if (!isMidweekDateAllowed(slot.dateIso, analysis, analysis.isSchoolSiteTask)) {
      continue;
    }
    if (slot.remainingMinutes < duration) {
      continue;
    }
    slot.remainingMinutes -= duration;
    const reason =
      reasonOverride ??
      (isForced
        ? `הועבר לשעת שהייה ב${slot.dayLabel} לבקשתך`
        : `מתאים לשעת שהייה ב${slot.dayLabel} (${slot.block.start_time}–${slot.block.end_time})`);

    return {
      taskId: task.id,
      task,
      destination: 'school_block',
      dayKey: slot.dayKey,
      dayLabel: slot.dayLabel,
      dateIso: slot.dateIso,
      startTime: slot.block.start_time,
      endTime: slot.block.end_time,
      startIso: null,
      endIso: null,
      schoolBlockId: slot.block.id,
      schoolBlockTitle: slot.block.title,
      schoolPlanKey: slot.planKey,
      reason,
      isForced,
    };
  }
  return null;
}

function tryAllocateInMidweekPockets(params: {
  task: Task;
  analysis: TaskSprintAnalysis;
  pocketSlots: MutablePocketSlot[];
  isForced: boolean;
  reasonOverride?: string;
}): MidweekPlacement | null {
  const { task, analysis, pocketSlots, isForced, reasonOverride } = params;
  const duration = Math.max(5, Math.round(task.estimated_minutes));

  for (const pocket of pocketSlots) {
    if (!isMidweekDateAllowed(pocket.dateIso, analysis, analysis.isSchoolSiteTask)) {
      continue;
    }
    const gap = pocket.placedCount > 0 ? BREATHING_GAP_MINUTES : 0;
    const startWithGap = roundUpToStep(pocket.cursorStart + gap);
    const startTight = roundUpToStep(pocket.cursorStart);

    const chosenStart =
      startWithGap + duration <= pocket.end
        ? startWithGap
        : startTight + duration <= pocket.end
          ? startTight
          : null;

    if (chosenStart === null) {
      continue;
    }

    const chosenEnd = chosenStart + duration;
    pocket.cursorStart = chosenEnd;
    pocket.placedCount += 1;

    const startTime = minutesToTimeString(chosenStart);
    const endTime = minutesToTimeString(chosenEnd);
    const reason =
      reasonOverride ??
      (isForced
        ? `הועבר לחלון פנוי ב${pocket.dayLabel} לבקשתך`
        : analysis.offloadReason
          ? `${analysis.offloadReason} (${pocket.dayLabel} ${startTime})`
          : `הועבר לחלון פנוי ב${pocket.dayLabel} כדי לפנות את ראשון–שני למשימות בית`);

    return {
      taskId: task.id,
      task,
      destination: 'pocket',
      dayKey: pocket.dayKey,
      dayLabel: pocket.dayLabel,
      dateIso: pocket.dateIso,
      startTime,
      endTime,
      startIso: combineDateAndTimeIso(pocket.dateIso, startTime),
      endIso: combineDateAndTimeIso(pocket.dateIso, endTime),
      schoolBlockId: null,
      schoolBlockTitle: null,
      schoolPlanKey: null,
      reason,
      isForced,
    };
  }

  return null;
}

function tryAllocateOnSprintDay(params: {
  day: MutableSprintDayState;
  duration: number;
  energySlot: EnergySlot;
}): { start: number; end: number } | null {
  const { day, duration, energySlot } = params;
  const rangeStart =
    energySlot === 'morning_peak' ? day.morningStart : day.afternoonStart;
  const rangeEnd =
    energySlot === 'morning_peak' ? day.morningEnd : day.afternoonEnd;

  if (rangeEnd - rangeStart < duration) {
    return null;
  }

  const occupied = [...day.busyIntervals, ...day.placedIntervals];
  const freeWindows = getFreeWindows(rangeStart, rangeEnd, occupied);

  const tryWithGap = (gapMinutes: number): { start: number; end: number } | null => {
    for (const win of freeWindows) {
      const touchesPreviousPlacement = day.placedIntervals.some(
        (placed) => Math.abs(placed.end - win.start) <= 1,
      );
      const startCandidate = roundUpToStep(
        win.start + (touchesPreviousPlacement ? gapMinutes : 0),
      );
      if (startCandidate + duration <= win.end) {
        return { start: startCandidate, end: startCandidate + duration };
      }
    }
    return null;
  };

  return tryWithGap(BREATHING_GAP_MINUTES) ?? tryWithGap(0);
}

function buildSprintDayState(params: {
  dayKey: SprintDayKey;
  dateIso: string;
  settings: UserSettings;
  externalEvents: CalendarEvent[];
  nonSelectedTasks: Task[];
  nowStartMinOverride: number | null;
}): MutableSprintDayState {
  const {
    dayKey,
    dateIso,
    settings,
    externalEvents,
    nonSelectedTasks,
    nowStartMinOverride,
  } = params;

  const daySchedule = getDaySchedule(settings, dayKey);
  const rawPeakStart = parseTimeToMinutes(settings.morning_peak_start);
  const rawPeakEnd = parseTimeToMinutes(settings.morning_peak_end);
  const workEnd = daySchedule.pickup.enabled
    ? parseTimeToMinutes(daySchedule.pickup.time)
    : parseTimeToMinutes(settings.afternoon_end);

  let morningStart = rawPeakStart;
  let morningEnd = rawPeakEnd;
  let afternoonStart = rawPeakEnd;
  const afternoonEnd = Math.max(afternoonStart, workEnd);

  if (nowStartMinOverride !== null) {
    morningStart = Math.max(morningStart, nowStartMinOverride);
    morningEnd = Math.max(morningStart, morningEnd);
    afternoonStart = Math.max(afternoonStart, nowStartMinOverride);
  }

  const scheduleBusy = buildScheduleBusyEventsForDate(dateIso, settings);
  const externalDayEvents = externalEvents.filter(
    (ev) => getEventLocalDateIso(ev.start) === dateIso,
  );
  const nonSelectedScheduled = nonSelectedTasks.filter(
    (task) =>
      task.status !== 'done' &&
      task.scheduled_start &&
      task.scheduled_end &&
      getEventLocalDateIso(task.scheduled_start) === dateIso,
  );

  const busyIntervals: MinuteInterval[] = [
    ...scheduleBusy.map((ev) => ({
      start: getEventMinutesOnDate(ev.start, dateIso),
      end: getEventMinutesOnDate(ev.end, dateIso),
    })),
    ...externalDayEvents.map((ev) => ({
      start: getEventMinutesOnDate(ev.start, dateIso),
      end: getEventMinutesOnDate(ev.end, dateIso),
    })),
    ...nonSelectedScheduled.map((task) => ({
      start: getEventMinutesOnDate(task.scheduled_start!, dateIso),
      end: getEventMinutesOnDate(task.scheduled_end!, dateIso),
    })),
  ];

  return {
    dayKey,
    dateIso,
    morningStart,
    morningEnd,
    afternoonStart,
    afternoonEnd,
    busyIntervals,
    placedIntervals: [],
    morningMinutes: 0,
    afternoonMinutes: 0,
    errandsMinutes: 0,
    hatsCount: {
      teaching: 0,
      studio: 0,
      home_errands: 0,
      personal_projects: 0,
    },
  };
}

function getTotalAvailableMinutes(day: MutableSprintDayState): number {
  const morningFree = getFreeWindows(
    day.morningStart,
    day.morningEnd,
    day.busyIntervals,
  ).reduce((sum, w) => sum + (w.end - w.start), 0);
  const afternoonFree = getFreeWindows(
    day.afternoonStart,
    day.afternoonEnd,
    day.busyIntervals,
  ).reduce((sum, w) => sum + (w.end - w.start), 0);
  return morningFree + afternoonFree;
}

function getMorningAvailableMinutes(day: MutableSprintDayState): number {
  return getFreeWindows(
    day.morningStart,
    day.morningEnd,
    day.busyIntervals,
  ).reduce((sum, w) => sum + (w.end - w.start), 0);
}

function buildSummaryHeadline(params: {
  sundayCount: number;
  mondayCount: number;
  schoolMovedCount: number;
  pocketMovedCount: number;
  overflowCount: number;
  homeTaskMinutes: number;
}): string {
  const {
    sundayCount,
    mondayCount,
    schoolMovedCount,
    pocketMovedCount,
    overflowCount,
    homeTaskMinutes,
  } = params;

  const sprintCount = sundayCount + mondayCount;
  const movedTotal = schoolMovedCount + pocketMovedCount;
  const parts: string[] = [];

  if (sprintCount > 0) {
    parts.push(`שובצו ${sprintCount} משימות לראשון–שני`);
  }
  if (movedTotal > 0) {
    if (schoolMovedCount > 0 && pocketMovedCount > 0) {
      parts.push(
        `והועברו ${schoolMovedCount} לשעות שהייה ו-${pocketMovedCount} לחלונות שלישי–שישי`,
      );
    } else if (schoolMovedCount > 0) {
      parts.push(`והועברו ${schoolMovedCount} לשעות שהייה בשלישי–שישי`);
    } else {
      parts.push(`והועברו ${pocketMovedCount} לחלונות פנויים בשלישי–שישי`);
    }
  }
  if (homeTaskMinutes > 0 && movedTotal > 0) {
    parts.push('כדי להתמקד במשימות הבית');
  }
  if (overflowCount > 0) {
    parts.push(`(${overflowCount} לא נכנסו השבוע)`);
  }
  if (parts.length === 0) {
    return 'לא נבחרו משימות פתוחות לסידור אוטומטי.';
  }
  return parts.join(' ');
}

export function generateSmartSprintPlan(
  params: GenerateSmartSprintPlanParams,
): SmartSprintPlanResult {
  const {
    weekStartDate,
    selectedTaskIds,
    allTasks,
    settings,
    externalEvents,
    schoolPlans,
    hasActiveStudioProject,
    overrides,
    now,
    strictNow = false,
  } = params;

  const selectedIdSet = new Set(selectedTaskIds);
  const forceSprintSet = new Set(overrides?.forceSprintTaskIds ?? []);
  const forceMidweekSet = new Set(overrides?.forceMidweekTaskIds ?? []);
  const pinnedSprintDay = overrides?.pinnedSprintDay ?? {};

  const taskById = new Map<string, Task>();
  for (const task of allTasks) {
    taskById.set(task.id, task);
  }

  const selectedTasks = selectedTaskIds
    .map((id) => taskById.get(id))
    .filter((task): task is Task => Boolean(task && task.status !== 'done'));

  const nonSelectedTasks = allTasks.filter((task) => !selectedIdSet.has(task.id));

  const sundayIso = getSprintDayDateIso(weekStartDate, 'sunday');
  const mondayIso = getSprintDayDateIso(weekStartDate, 'monday');
  const tuesdayIso = getMidweekDayDateIso(weekStartDate, 'tuesday');

  // Preliminary pass to detect whether any selected task is home-focused
  const preliminaryHasHome = selectedTasks.some((task) => {
    const prelim = analyzeTaskForSprint(task, weekStartDate, false);
    return prelim.inferredLocation === 'home';
  });

  const analyses: Record<string, TaskSprintAnalysis> = {};
  for (const task of selectedTasks) {
    analyses[task.id] = analyzeTaskForSprint(task, weekStartDate, preliminaryHasHome);
  }

  const strictNowTodayIso = strictNow && now ? getLocalDateIso(now) : null;
  const strictNowMin =
    strictNow && now ? now.getHours() * 60 + now.getMinutes() : null;
  const strictRoundedNowMin =
    strictNowMin !== null ? roundUpToStep(strictNowMin) : null;

  // Build Tue-Fri school blocks (with remaining capacity excluding non-selected schoolPlans)
  const schoolSlots: MutableSchoolSlot[] = [];
  for (const dayKey of MIDWEEK_DAY_ORDER) {
    const dateIso = getMidweekDayDateIso(weekStartDate, dayKey);
    if (strictNowTodayIso && dateIso < strictNowTodayIso) {
      continue;
    }
    const blocks = getSchoolTaskBlocksForDate(dateIso, settings, externalEvents);
    for (const block of blocks) {
      if (
        strictNowTodayIso &&
        strictNowMin !== null &&
        dateIso === strictNowTodayIso &&
        parseTimeToMinutes(block.start_time) < strictNowMin
      ) {
        continue;
      }
      const planKey = getSchoolPlanKey(dateIso, block.id);
      const existingIds = schoolPlans[planKey] ?? [];
      const usedByNonSelected = existingIds.reduce((sum, id) => {
        if (selectedIdSet.has(id)) return sum;
        const existingTask = taskById.get(id);
        if (!existingTask || existingTask.status === 'done') return sum;
        return sum + Math.max(0, Math.round(existingTask.estimated_minutes));
      }, 0);
      schoolSlots.push({
        block,
        dayKey,
        dayLabel: MIDWEEK_DAY_LABELS[dayKey],
        dateIso,
        planKey,
        remainingMinutes: Math.max(0, block.minutes - usedByNonSelected),
      });
    }
  }

  // Build Tue-Fri free pockets using non-selected tasks so selected tasks can be cleanly re-planned
  const midweekPlans = detectMidweekDayPlans({
    weekStartDate,
    settings,
    tasks: nonSelectedTasks,
    externalEvents,
  });
  const pocketSlots: MutablePocketSlot[] = [];
  for (const plan of midweekPlans) {
    if (strictNowTodayIso && plan.date_iso < strictNowTodayIso) {
      continue;
    }
    for (const pocket of plan.free_pockets) {
      let cursorStart = parseTimeToMinutes(pocket.start_time);
      const end = parseTimeToMinutes(pocket.end_time);
      if (
        strictNowTodayIso &&
        strictRoundedNowMin !== null &&
        pocket.date_iso === strictNowTodayIso
      ) {
        cursorStart = Math.max(cursorStart, strictRoundedNowMin);
        if (end <= cursorStart) {
          continue;
        }
      }
      pocketSlots.push({
        dayKey: pocket.day_key,
        dayLabel: plan.day_label,
        dateIso: pocket.date_iso,
        cursorStart,
        end,
        placedCount: 0,
      });
    }
  }

  // Decide whether to clamp today's past hours on Sun/Mon
  let sunNowOverride: number | null = null;
  let monNowOverride: number | null = null;
  if (now) {
    const todayIso = getLocalDateIso(now);
    const roundedNowMin = roundUpToStep(now.getHours() * 60 + now.getMinutes());
    if (strictNow) {
      if (todayIso > sundayIso) {
        sunNowOverride = 24 * 60;
      } else if (todayIso === sundayIso) {
        sunNowOverride = roundedNowMin;
      }
      if (todayIso > mondayIso) {
        monNowOverride = 24 * 60;
      } else if (todayIso === mondayIso) {
        monNowOverride = roundedNowMin;
      }
    } else if (todayIso === sundayIso) {
      sunNowOverride = roundedNowMin;
    } else if (todayIso === mondayIso) {
      sunNowOverride = 24 * 60;
      monNowOverride = roundedNowMin;
    }
  }

  let sundayState = buildSprintDayState({
    dayKey: 'sunday',
    dateIso: sundayIso,
    settings,
    externalEvents,
    nonSelectedTasks,
    nowStartMinOverride: sunNowOverride,
  });
  let mondayState = buildSprintDayState({
    dayKey: 'monday',
    dateIso: mondayIso,
    settings,
    externalEvents,
    nonSelectedTasks,
    nowStartMinOverride: monNowOverride,
  });

  if (
    !strictNow &&
    (sunNowOverride !== null || monNowOverride !== null) &&
    getTotalAvailableMinutes(sundayState) + getTotalAvailableMinutes(mondayState) < 30
  ) {
    // Late evening / end of day fallback: plan against the full Sun-Mon window
    sundayState = buildSprintDayState({
      dayKey: 'sunday',
      dateIso: sundayIso,
      settings,
      externalEvents,
      nonSelectedTasks,
      nowStartMinOverride: null,
    });
    mondayState = buildSprintDayState({
      dayKey: 'monday',
      dateIso: mondayIso,
      settings,
      externalEvents,
      nonSelectedTasks,
      nowStartMinOverride: null,
    });
  }

  const midweekPlacements: MidweekPlacement[] = [];
  const placedTaskIds = new Set<string>();

  // PASS 1: Proactive Tue-Fri offloading
  const offloadCandidates = selectedTasks
    .filter((task) => {
      if (forceSprintSet.has(task.id) || pinnedSprintDay[task.id]) {
        return false;
      }
      if (forceMidweekSet.has(task.id)) {
        return true;
      }
      const analysis = analyses[task.id]!;
      return analysis.offloadScore > 0;
    })
    .sort((a, b) => {
      const aForced = forceMidweekSet.has(a.id) ? 1 : 0;
      const bForced = forceMidweekSet.has(b.id) ? 1 : 0;
      if (bForced !== aForced) return bForced - aForced;
      const scoreDiff = analyses[b.id]!.offloadScore - analyses[a.id]!.offloadScore;
      if (scoreDiff !== 0) return scoreDiff;
      return a.estimated_minutes - b.estimated_minutes;
    });

  for (const task of offloadCandidates) {
    const analysis = analyses[task.id]!;
    const isForced = forceMidweekSet.has(task.id);
    const schoolPlacement = tryAllocateInSchoolBlocks({
      task,
      analysis,
      schoolSlots,
      isForced,
    });
    if (schoolPlacement) {
      midweekPlacements.push(schoolPlacement);
      placedTaskIds.add(task.id);
      continue;
    }

    const pocketPlacement = tryAllocateInMidweekPockets({
      task,
      analysis,
      pocketSlots,
      isForced,
    });
    if (pocketPlacement) {
      midweekPlacements.push(pocketPlacement);
      placedTaskIds.add(task.id);
    }
  }

  // PASS 2: Sun-Mon ordering & placement
  const sprintPool = selectedTasks.filter((task) => !placedTaskIds.has(task.id));
  const errandsPool = sprintPool.filter(
    (task) => task.hat === 'home_errands' || task.tier === 'errand',
  );
  const bonusPool = sprintPool.filter(
    (task) =>
      task.hat !== 'home_errands' &&
      task.tier !== 'errand' &&
      task.tier === 'bonus_project',
  );
  const morningPool = sprintPool.filter(
    (task) =>
      task.hat !== 'home_errands' &&
      task.tier !== 'errand' &&
      task.tier !== 'bonus_project',
  );

  morningPool.sort((a, b) => {
    const scoreA = computeMorningPriorityScore({
      task: a,
      analysis: analyses[a.id]!,
      hasActiveStudioProject,
      sundayIso,
      mondayIso,
      tuesdayIso,
    });
    const scoreB = computeMorningPriorityScore({
      task: b,
      analysis: analyses[b.id]!,
      hasActiveStudioProject,
      sundayIso,
      mondayIso,
      tuesdayIso,
    });
    if (scoreB !== scoreA) return scoreB - scoreA;
    if (b.estimated_minutes !== a.estimated_minutes) {
      return b.estimated_minutes - a.estimated_minutes;
    }
    return a.created_at.localeCompare(b.created_at);
  });

  const sundayPlacements: SprintDayPlacement[] = [];
  const mondayPlacements: SprintDayPlacement[] = [];
  const unplacedMorning: Task[] = [];
  const unplacedErrands: Task[] = [];
  const unplacedBonus: Task[] = [];

  const totalMorningWork = morningPool.reduce(
    (sum, t) => sum + Math.max(5, Math.round(t.estimated_minutes)),
    0,
  );
  const sundayMorningCap = getMorningAvailableMinutes(sundayState);
  const mondayMorningCap = getMorningAvailableMinutes(mondayState);
  const shouldPaceAcrossDays = totalMorningWork > 150 && mondayMorningCap > 0;
  const sundayTargetMinutes = shouldPaceAcrossDays
    ? Math.max(150, Math.round(totalMorningWork * 0.58))
    : sundayMorningCap;

  const pushSprintPlacement = (
    day: MutableSprintDayState,
    task: Task,
    start: number,
    end: number,
    energySlot: EnergySlot,
    isPinned: boolean,
  ) => {
    day.placedIntervals.push({ start, end });
    const duration = end - start;
    if (energySlot === 'morning_peak') {
      day.morningMinutes += duration;
    } else {
      day.afternoonMinutes += duration;
    }
    if (task.hat === 'home_errands' || task.tier === 'errand') {
      day.errandsMinutes += duration;
    }
    day.hatsCount[task.hat] += 1;

    const startTime = minutesToTimeString(start);
    const endTime = minutesToTimeString(end);
    const placement: SprintDayPlacement = {
      taskId: task.id,
      task,
      dayKey: day.dayKey,
      dateIso: day.dateIso,
      startTime,
      endTime,
      startIso: combineDateAndTimeIso(day.dateIso, startTime),
      endIso: combineDateAndTimeIso(day.dateIso, endTime),
      energySlot,
      orderIndex: 0,
      reason: buildSprintDayPlacementReason({
        task,
        analysis: analyses[task.id]!,
        slot: energySlot,
        hasActiveStudioProject,
        isPinned,
      }),
      analysis: analyses[task.id]!,
      isAnchorCandidate: false,
      isPinned,
    };
    if (day.dayKey === 'sunday') {
      sundayPlacements.push(placement);
    } else {
      mondayPlacements.push(placement);
    }
    placedTaskIds.add(task.id);
  };

  // Place morning peak pool
  for (const task of morningPool) {
    const duration = Math.max(5, Math.round(task.estimated_minutes));
    const analysis = analyses[task.id]!;
    const pinned = pinnedSprintDay[task.id];
    const isUrgentSunOrMon =
      task.due_date?.trim() === sundayIso ||
      task.due_date?.trim() === mondayIso ||
      (analysis.deadlineUrgency === 'before_tuesday' &&
        (normalizeSchoolText(task.title).includes(normalizeSchoolText('לראשון')) ||
          normalizeSchoolText(task.title).includes(normalizeSchoolText('לשני'))));

    let dayOrder: MutableSprintDayState[];
    if (pinned) {
      dayOrder =
        pinned === 'sunday'
          ? [sundayState, mondayState]
          : [mondayState, sundayState];
    } else if (isUrgentSunOrMon) {
      dayOrder = [sundayState, mondayState];
    } else if (shouldPaceAcrossDays) {
      const sunHasHat = sundayState.hatsCount[task.hat] > 0;
      const monHasHat = mondayState.hatsCount[task.hat] > 0;
      if (sunHasHat && !monHasHat && sundayState.morningMinutes + duration <= sundayMorningCap) {
        dayOrder = [sundayState, mondayState];
      } else if (monHasHat && !sunHasHat && mondayState.morningMinutes + duration <= mondayMorningCap) {
        dayOrder = [mondayState, sundayState];
      } else if (sundayState.morningMinutes >= sundayTargetMinutes) {
        dayOrder = [mondayState, sundayState];
      } else {
        dayOrder = [sundayState, mondayState];
      }
    } else {
      dayOrder = [sundayState, mondayState];
    }

    let placed = false;
    for (const day of dayOrder) {
      const alloc = tryAllocateOnSprintDay({
        day,
        duration,
        energySlot: 'morning_peak',
      });
      if (alloc) {
        pushSprintPlacement(
          day,
          task,
          alloc.start,
          alloc.end,
          'morning_peak',
          pinned === day.dayKey,
        );
        placed = true;
        break;
      }
    }

    if (!placed) {
      unplacedMorning.push(task);
    }
  }

  // Place errands strictly in afternoon_light within daily_home_errands_cap_minutes per day
  const dailyErrandsCap = Math.max(0, settings.daily_home_errands_cap_minutes);
  for (const task of errandsPool) {
    const duration = Math.max(5, Math.round(task.estimated_minutes));
    const pinned = pinnedSprintDay[task.id];
    const dayOrder =
      pinned === 'monday'
        ? [mondayState, sundayState]
        : [sundayState, mondayState];

    let placed = false;
    for (const day of dayOrder) {
      if (!canScheduleTaskInSlot(task, 'afternoon_light').allowed) {
        continue;
      }
      if (day.errandsMinutes + duration > dailyErrandsCap) {
        continue;
      }
      const alloc = tryAllocateOnSprintDay({
        day,
        duration,
        energySlot: 'afternoon_light',
      });
      if (alloc) {
        pushSprintPlacement(
          day,
          task,
          alloc.start,
          alloc.end,
          'afternoon_light',
          pinned === day.dayKey,
        );
        placed = true;
        break;
      }
    }

    if (!placed) {
      unplacedErrands.push(task);
    }
  }

  // Place bonus_project behind Obligation Gate: Monday afternoon first, then Sunday afternoon
  for (const task of bonusPool) {
    const duration = Math.max(5, Math.round(task.estimated_minutes));
    const pinned = pinnedSprintDay[task.id];
    const dayOrder =
      pinned === 'sunday'
        ? [sundayState, mondayState]
        : [mondayState, sundayState];

    let placed = false;
    for (const day of dayOrder) {
      const alloc = tryAllocateOnSprintDay({
        day,
        duration,
        energySlot: 'afternoon_light',
      });
      if (alloc) {
        pushSprintPlacement(
          day,
          task,
          alloc.start,
          alloc.end,
          'afternoon_light',
          pinned === day.dayKey,
        );
        placed = true;
        break;
      }
    }

    if (!placed) {
      unplacedBonus.push(task);
    }
  }

  // PASS 3: Overflow rescue
  const overflow: OverflowPlacement[] = [];

  for (const task of unplacedMorning) {
    const analysis = analyses[task.id]!;
    const duration = Math.max(5, Math.round(task.estimated_minutes));
    const canRescueToMidweek =
      !forceSprintSet.has(task.id) &&
      analysis.inferredLocation !== 'home' &&
      analysis.deadlineUrgency !== 'before_tuesday';

    if (canRescueToMidweek) {
      const schoolRescue = tryAllocateInSchoolBlocks({
        task,
        analysis,
        schoolSlots,
        isForced: false,
        reasonOverride: 'עומס בבוקר א׳–ב׳ — הועבר לשעת שהייה בהמשך השבוע',
      });
      if (schoolRescue) {
        midweekPlacements.push(schoolRescue);
        placedTaskIds.add(task.id);
        continue;
      }

      const pocketRescue = tryAllocateInMidweekPockets({
        task,
        analysis,
        pocketSlots,
        isForced: false,
        reasonOverride: 'עומס בבוקר א׳–ב׳ — הועבר לחלון פנוי בהמשך השבוע',
      });
      if (pocketRescue) {
        midweekPlacements.push(pocketRescue);
        placedTaskIds.add(task.id);
        continue;
      }
    }

    // Try Sun-Mon afternoon before pickup
    const pinned = pinnedSprintDay[task.id];
    const dayOrder =
      pinned === 'monday'
        ? [mondayState, sundayState]
        : [sundayState, mondayState];
    let placedAfternoon = false;
    for (const day of dayOrder) {
      const alloc = tryAllocateOnSprintDay({
        day,
        duration,
        energySlot: 'afternoon_light',
      });
      if (alloc) {
        pushSprintPlacement(
          day,
          task,
          alloc.start,
          alloc.end,
          'afternoon_light',
          pinned === day.dayKey,
        );
        placedAfternoon = true;
        break;
      }
    }

    if (!placedAfternoon) {
      overflow.push({
        taskId: task.id,
        task,
        reason:
          analysis.inferredLocation === 'home'
            ? 'לא נמצא מקום פנוי בראשון–שני למשימת בית זו'
            : 'הקיבולת השבועית מלאה — מומלץ לקצר משימה או לדחות לשבוע הבא',
        analysis,
      });
    }
  }

  for (const task of unplacedErrands) {
    const analysis = analyses[task.id]!;
    if (!forceSprintSet.has(task.id) && analysis.inferredLocation === 'anywhere') {
      const pocketRescue = tryAllocateInMidweekPockets({
        task,
        analysis,
        pocketSlots,
        isForced: false,
        reasonOverride: 'חריגה מתקרת הסידורים בא׳–ב׳ — הועבר לחלון פנוי בהמשך השבוע',
      });
      if (pocketRescue) {
        midweekPlacements.push(pocketRescue);
        placedTaskIds.add(task.id);
        continue;
      }
    }
    overflow.push({
      taskId: task.id,
      task,
      reason: `חריגה מתקרת הסידורים (${dailyErrandsCap} דק׳ ליום) או שאין זמן פנוי לפני האיסוף`,
      analysis,
    });
  }

  for (const task of unplacedBonus) {
    const analysis = analyses[task.id]!;
    if (!forceSprintSet.has(task.id) && analysis.inferredLocation !== 'home') {
      const pocketRescue = tryAllocateInMidweekPockets({
        task,
        analysis,
        pocketSlots,
        isForced: false,
        reasonOverride: 'פרויקט אישי — הועבר לחלון פנוי בהמשך השבוע',
      });
      if (pocketRescue) {
        midweekPlacements.push(pocketRescue);
        placedTaskIds.add(task.id);
        continue;
      }
    }
    overflow.push({
      taskId: task.id,
      task,
      reason: 'אין זמן פנוי אחר הצהריים לפני האיסוף בראשון–שני',
      analysis,
    });
  }

  // Sort chronologically and assign 1-based orderIndex
  sundayPlacements.sort((a, b) => a.startTime.localeCompare(b.startTime));
  mondayPlacements.sort((a, b) => a.startTime.localeCompare(b.startTime));
  sundayPlacements.forEach((p, idx) => {
    p.orderIndex = idx + 1;
  });
  mondayPlacements.forEach((p, idx) => {
    p.orderIndex = idx + 1;
  });

  // Sort midweek placements chronologically by date + start time
  midweekPlacements.sort((a, b) => {
    const dateCmp = a.dateIso.localeCompare(b.dateIso);
    if (dateCmp !== 0) return dateCmp;
    return a.startTime.localeCompare(b.startTime);
  });

  // Pick recommendedAnchorTaskId
  const recommendedAnchorTaskId =
    sundayPlacements.find((p) => p.energySlot === 'morning_peak')?.taskId ??
    sundayPlacements[0]?.taskId ??
    mondayPlacements.find((p) => p.energySlot === 'morning_peak')?.taskId ??
    mondayPlacements[0]?.taskId ??
    overflow[0]?.taskId ??
    null;

  for (const p of [...sundayPlacements, ...mondayPlacements]) {
    p.isAnchorCandidate = p.taskId === recommendedAnchorTaskId;
  }

  const homeTaskMinutes = selectedTasks
    .filter((t) => analyses[t.id]?.inferredLocation === 'home')
    .reduce((sum, t) => sum + Math.max(0, Math.round(t.estimated_minutes)), 0);
  const sundayMinutes = sundayPlacements.reduce(
    (sum, p) => sum + Math.max(0, Math.round(p.task.estimated_minutes)),
    0,
  );
  const mondayMinutes = mondayPlacements.reduce(
    (sum, p) => sum + Math.max(0, Math.round(p.task.estimated_minutes)),
    0,
  );
  const offloadedMinutes = midweekPlacements.reduce(
    (sum, p) => sum + Math.max(0, Math.round(p.task.estimated_minutes)),
    0,
  );
  const schoolMovedCount = midweekPlacements.filter(
    (p) => p.destination === 'school_block',
  ).length;
  const pocketMovedCount = midweekPlacements.filter(
    (p) => p.destination === 'pocket',
  ).length;

  const summaryHeadline = buildSummaryHeadline({
    sundayCount: sundayPlacements.length,
    mondayCount: mondayPlacements.length,
    schoolMovedCount,
    pocketMovedCount,
    overflowCount: overflow.length,
    homeTaskMinutes,
  });

  return {
    weekStartDate,
    sunday: sundayPlacements,
    monday: mondayPlacements,
    midweek: midweekPlacements,
    overflow,
    recommendedAnchorTaskId,
    analyses,
    summaryHeadline,
    stats: {
      homeTaskMinutes,
      sprintMinutes: sundayMinutes + mondayMinutes,
      sundayMinutes,
      mondayMinutes,
      offloadedCount: midweekPlacements.length,
      offloadedMinutes,
      schoolMovedCount,
      pocketMovedCount,
      overflowCount: overflow.length,
    },
  };
}
