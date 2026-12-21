/** 4 הכובעים הקשיחים של המערכת */
export type HatType =
  | 'teaching'
  | 'studio'
  | 'home_errands'
  | 'personal_projects';

/** שכבת המשימה בספרינט */
export type TaskTier =
  | 'must_this_week'
  | 'buffer_next_week'
  | 'errand'
  | 'bonus_project';

/** חלון אנרגיה מיועד */
export type EnergySlot = 'morning_peak' | 'afternoon_light';

/** מיקום מועדף לביצוע המשימה (לשיבוץ חכם בין הבית לבית ספר) */
export type TaskLocation = 'home' | 'school' | 'anywhere';

/** סטטוס מחזור חיי משימה */
export type TaskStatus = 'backlog' | 'planned' | 'in_progress' | 'done';

/** סטטוס ספרינט שבועי */
export type SprintStatus = 'planning' | 'active' | 'completed';

/** תוצאת סשן פוקוס (בהתאם לעצירה הקשיחה) */
export type FocusOutcome = 'completed' | 'paused' | 'stopped_at_limit';

/** לשוניות הניווט הראשיות */
export type AppTab = 'today' | 'week' | 'backlog';

/** תתי-לשוניות בתוך מסך השבוע */
export type WeekSubTab = 'calendar' | 'midweek' | 'motzash';

/** יעד ניווט מלא (טאב ראשי או תת-טאב בשבוע) */
export type NavigationTarget = AppTab | WeekSubTab;

/** מצב סנכרון ענן מול Google Drive appDataFolder */
export type CloudSyncStatus =
  | 'disconnected'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'needs_scope'
  | 'needs_drive_api'
  | 'error';

export interface CloudSyncState {
  status: CloudSyncStatus;
  last_synced_at: string | null;
  error_message: string | null;
}

/** יום בספרינט ראשון–שני */
export type SprintDayKey = 'sunday' | 'monday';

/** יום בהמשך השבוע (שלישי–שישי) */
export type MidweekDayKey = 'tuesday' | 'wednesday' | 'thursday' | 'friday';

/** מפתח יום בשבוע (ראשון–שבת) */
export type WeekdayKey =
  | 'sunday'
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday';

/** אירוע קבוע חוזר ביום בשבוע (למשל לימודים בשלישי בערב) */
export interface FixedRecurringEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  is_school_task_time?: boolean;
}

/** בלוק בית ספר יומי (ניתן לכיבוי בימי סטודיו/חופש) */
export interface DaySchoolBlock {
  enabled: boolean;
  start: string;
  end: string;
}

/** בלוק איסוף יומי מהגן (חסימה של ~30 דק') */
export interface DayPickupBlock {
  enabled: boolean;
  time: string;
}

/** לו"ז קבוע ליום בודד בשבוע */
export interface DaySchedule {
  school: DaySchoolBlock;
  pickup: DayPickupBlock;
  fixed_events: FixedRecurringEvent[];
}

/** לו"ז קבוע לכל ימי השבוע (ראשון–שבת) */
export type WeeklySchedule = Record<WeekdayKey, DaySchedule>;

/** יום בשבוע (0 = ראשון ... 6 = שבת) */
export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** סטטוס סגירת ערב של שומר הלילה */
export type NightLogStatus = 'on_time' | 'minor_slip' | 'late_night';

/** טריגר שגרם לגלישה מאוחרת */
export type NightSlipTrigger =
  | 'youtube'
  | 'browsing'
  | 'local_series'
  | 'gaming'
  | 'work_spillover'
  | 'other';

/** שלב נוכחי של שומר הלילה */
export type NightGuardPhase = 'daytime' | 'warning' | 'locked' | 'sleep';

/** משך נטרול חירום של שומר הלילה */
export type NightOverrideDuration = 'one_hour' | 'rest_of_night';

/** הגדרות שומר לילה ומנעול Mac (NightGuardSettings) */
export interface NightGuardSettings {
  enabled: boolean;
  active_days: WeekdayIndex[];
  warning_time: string;
  lock_time: string;
  sleep_time: string;
  unlock_time: string;
  repeat_interval_minutes: number;
  blocked_domains: string[];
  blocked_apps: string[];
  enable_hosts_block: boolean;
  enable_forced_sleep: boolean;
  google_calendar_event_id: string | null;
  override_password_salt: string | null;
  override_password_hash: string | null;
  active_override_until: string | null;
}

/** תיעוד סגירת ערב (NightLogEntry) */
export interface NightLogEntry {
  night_date: string;
  status: NightLogStatus;
  closed_at: string;
  trigger?: NightSlipTrigger;
  note?: string;
  is_sample?: boolean;
}

/** סטטוס מחושב של שומר הלילה בזמן אמת */
export interface NightGuardStatus {
  phase: NightGuardPhase;
  night_date: string;
  effective_weekday: WeekdayIndex;
  is_active_night: boolean;
  is_override_active: boolean;
  override_until_iso: string | null;
  minutes_until_next_stage: number | null;
  next_stage_label: string;
  hours_until_morning_peak: number;
}

/** תא יום ברצועת סיכום השבוע של שומר הלילה */
export interface NightWeekDayCell {
  date_iso: string;
  weekday: WeekdayIndex;
  short_label: string;
  is_active_day: boolean;
  is_today_night: boolean;
  is_future: boolean;
  log: NightLogEntry | null;
}

/** סיכום שבועי של עמידה בכיבוי לילה וטריגרים */
export interface NightWeekSummary {
  cells: NightWeekDayCell[];
  on_time_count: number;
  total_logged_count: number;
  current_streak: number;
  top_trigger: { trigger: NightSlipTrigger; count: number } | null;
}

/** סוג תזכורת מקומית ב-PWA */
export type ReminderType =
  | 'daycare_pickup'
  | 'motzash_planning'
  | 'night_guard_shutdown'
  | 'focus_start';

/** הגדרות התראות מקומיות (NotificationSettings) */
export interface NotificationSettings {
  enabled: boolean;
  daycare_pickup_enabled: boolean;
  motzash_planning_enabled: boolean;
  motzash_planning_time: string;
  night_guard_enabled: boolean;
  focus_start_enabled: boolean;
  focus_start_time: string;
  calendar_weekly_reminders?: boolean;
}

/** הגדרות משתמש (UserSettings) */
export interface UserSettings {
  user_id: string;
  morning_peak_start: string;
  morning_peak_end: string;
  afternoon_end: string;
  daily_home_errands_cap_minutes: number;
  selected_calendar_ids: string[];
  write_calendar_id: string | null;
  os_focus_shortcut_url?: string;
  weekly_schedule: WeeklySchedule;
  midweek_work_start?: string;
  midweek_pickup_time?: string;
  midweek_friday_end?: string;
  midweek_min_pocket_minutes?: number;
  night_guard: NightGuardSettings;
  notifications: NotificationSettings;
  school_task_keywords?: string[];
  focus_pause_on_leave?: boolean;
  focus_keep_screen_awake?: boolean;
  focus_sound_enabled?: boolean;
}

/** ספרינט שבועי (WeeklySprint) */
export interface WeeklySprint {
  id: string;
  user_id: string;
  week_start_date: string;
  status: SprintStatus;
  has_active_studio_project: boolean;
  anchor_task_id: string | null;
  motzash_completed_at: string | null;
  completed_at: string | null;
  is_sample?: boolean;
}

/** משימה (Task) */
export interface Task {
  id: string;
  user_id: string;
  sprint_id: string | null;
  title: string;
  hat: HatType;
  tier: TaskTier;
  energy_slot: EnergySlot;
  done_definition: string;
  first_micro_step: string;
  estimated_minutes: number;
  actual_minutes: number;
  status: TaskStatus;
  rollover_count: number;
  scheduled_start: string | null;
  scheduled_end: string | null;
  google_event_id: string | null;
  created_at: string;
  updated_at: string;
  due_date?: string | null;
  class_tag?: string;
  location?: TaskLocation;
  is_sample?: boolean;
  rolled_from_sprint_id?: string | null;
  rolled_scheduled_start?: string | null;
  rolled_scheduled_end?: string | null;
}

/** קלט ליצירת משימה חדשה */
export interface CreateTaskInput {
  title: string;
  hat: HatType;
  tier: TaskTier;
  energy_slot: EnergySlot;
  done_definition: string;
  first_micro_step: string;
  estimated_minutes: number;
  sprint_id?: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  due_date?: string | null;
  class_tag?: string;
  location?: TaskLocation;
}

/** קלט לעדכון משימה קיימת */
export type UpdateTaskInput = Partial<Omit<Task, 'id' | 'user_id' | 'created_at'>>;

/** תבנית משימה חוזרת למוצ"ש (RecurringTemplate) */
export interface RecurringTemplate {
  id: string;
  user_id: string;
  title: string;
  hat: HatType;
  tier: TaskTier;
  default_estimated_minutes: number;
  default_done_definition?: string;
  default_first_micro_step?: string;
  is_sample?: boolean;
}

/** פריט במגרסת ההסחות (ParkingLotItem) */
export interface ParkingLotItem {
  id: string;
  user_id: string;
  text: string;
  captured_during_task_id: string | null;
  created_at: string;
  processed: boolean;
  is_sample?: boolean;
}

/** סשן פוקוס נעול (FocusSession) */
export interface FocusSession {
  id: string;
  task_id: string;
  started_at: string;
  ended_at: string | null;
  planned_minutes: number;
  actual_minutes: number;
  extensions_used: 0 | 1;
  focus_breaks_count: number;
  outcome: FocusOutcome | null;
  paused_at?: string | null;
  accumulated_paused_ms?: number;
  first_step_done?: boolean;
}

/** אירוע בציר הזמן (אירוע חיצוני נעול מ-Google Calendar, לו"ז קבוע או בלוק ספרינט) */
export interface CalendarEvent {
  id: string;
  source: 'google_external' | 'sprint_block' | 'schedule_fixed';
  title: string;
  start: string;
  end: string;
  calendar_id?: string;
  is_locked: boolean;
  task_id?: string;
  google_event_id?: string | null;
  hat?: HatType;
  tier?: TaskTier;
  is_anchor?: boolean;
  is_school_task_time?: boolean;
  is_sample?: boolean;
}

/** מצב סנכרון מול Google Calendar */
export interface CalendarSyncState {
  status: 'disconnected' | 'syncing' | 'synced' | 'needs_reconnect' | 'error';
  last_synced_at: string | null;
  sync_token: string | null;
  error_message: string | null;
  is_using_cache?: boolean;
}

/** סיכום קיבולת בוקר ובדיקת ריאליות */
export interface CapacitySummary {
  morning_peak_total_minutes: number;
  external_blocked_minutes: number;
  morning_peak_available_minutes: number;
  planned_morning_minutes: number;
  remaining_morning_minutes: number;
  errands_planned_minutes: number;
  errands_cap_minutes: number;
  is_morning_overloaded: boolean;
  is_errands_over_cap: boolean;
  recommended_buffer_minutes: number;
}

/** מדדי התקדמות ושער חובה למסך היום */
export interface SprintProgress {
  must_done: number;
  must_total: number;
  must_percent: number;
  buffer_done: number;
  buffer_total: number;
  buffer_percent: number;
  obligation_gate_unlocked: boolean;
}

/** סיכום סגירת שני בערב */
export interface SprintWrapUpSummary {
  progress: SprintProgress;
  planned_minutes_total: number;
  actual_minutes_total: number;
  variance_minutes: number;
  completed_tasks: Task[];
  unfinished_tasks: Task[];
  repeated_rollover_tasks: Task[];
  total_focus_breaks: number;
}

/** תוצאת בדיקת התנגשות שיבוץ ביומן */
export interface SlotConflictResult {
  hasConflict: boolean;
  conflictingEvent: CalendarEvent | null;
  suggestedStart: string | null;
}

/** מעטפת אחידה למצבי טעינה / שגיאה / הצלחה */
export interface AsyncState<T> {
  status: 'idle' | 'loading' | 'success' | 'error';
  data: T;
  error: string | null;
}

/** קטגוריה בבנק המשימות המובנה */
export type TaskBankCategory = 'school' | 'studio' | 'personal';

/** פריט תבנית בבנק המשימות */
export interface TaskBankItem {
  id: string;
  title: string;
  category: TaskBankCategory;
  group: string;
  estimated_minutes: number;
  hat: HatType;
  tier: TaskTier;
  done_definition: string;
  first_micro_step: string;
  class_tag?: string;
  builtin: boolean;
}

/** מצב בנק המשימות הנשמר מקומית (מותאמות + מזהי מובנות שהוסתרו) */
export interface TaskBankState {
  customItems: TaskBankItem[];
  hiddenBuiltinIds: string[];
}

/** חוזה שכבת הנתונים המקומית (LocalStorage) */
export interface AppSnapshot {
  settings: UserSettings;
  activeSprint: WeeklySprint | null;
  tasks: Task[];
  templates: RecurringTemplate[];
  parkingLot: ParkingLotItem[];
  focusSessions: FocusSession[];
  activeFocusSession: FocusSession | null;
  externalEvents: CalendarEvent[];
  nightLogs: NightLogEntry[];
  taskBank?: TaskBankState;
  schoolPlans?: Record<string, string[]>;
}

export interface DataRepository {
  loadSnapshot(): Promise<AppSnapshot>;
  saveSnapshot(snapshot: AppSnapshot): Promise<void>;
  resetAll(): Promise<void>;
}

/** חוזה ספק היומן (Google Calendar API v3) */
export interface CalendarProvider {
  getSyncState(): CalendarSyncState;
  fetchEvents(rangeStartIso: string, rangeEndIso: string): Promise<CalendarEvent[]>;
  upsertSprintBlock(task: Task): Promise<string>;
  deleteSprintBlock(googleEventId: string): Promise<void>;
}

/** חלון זמן פנוי שזוהה במהלך שלישי–שישי */
export interface MidweekPocket {
  id: string;
  day_key: MidweekDayKey;
  date_iso: string;
  start_iso: string;
  end_iso: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  period_label: 'בוקר בעבודה' | 'אמצע היום' | 'לפני האיסוף' | 'שישי בבוקר';
  quality: 'prime' | 'quick';
}

/** המלצת משימה מותאמת לחלון יום */
export interface MidweekTaskSuggestion {
  task: Task;
  fit_score: number;
  fit_label: string;
  is_partial_chunk: boolean;
  recommended_minutes: number;
}

/** תוכנית יום פנויים ועומס לשלישי–שישי */
export interface MidweekDayPlan {
  day_key: MidweekDayKey;
  date_iso: string;
  day_label: string;
  window_start: string;
  window_end: string;
  busy_events: CalendarEvent[];
  scheduled_tasks: Task[];
  free_pockets: MidweekPocket[];
  total_free_minutes: number;
  school_task_minutes: number;
}

/** סיכום חלונות ומוכנות להמשך השבוע */
export interface MidweekSummary {
  total_free_minutes: number;
  total_school_task_minutes: number;
  pockets_count: number;
  scheduled_tasks_count: number;
  scheduled_minutes: number;
  open_next_week_tasks_count: number;
  completed_buffer_count: number;
}

/** בלוק שהייה (זמן משימות בבית הספר) שזוהה ביום נתון */
export interface SchoolTaskBlock {
  id: string;
  date_iso: string;
  start: string;
  end: string;
  start_time: string;
  end_time: string;
  title: string;
  minutes: number;
  source: CalendarEvent['source'];
}
