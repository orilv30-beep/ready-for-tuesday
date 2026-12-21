import type {
  AppSnapshot,
  CalendarEvent,
  DataRepository,
  EnergySlot,
  FocusOutcome,
  FocusSession,
  HatType,
  NightGuardSettings,
  NightLogEntry,
  NightLogStatus,
  NightSlipTrigger,
  NotificationSettings,
  ParkingLotItem,
  RecurringTemplate,
  SprintStatus,
  Task,
  TaskBankCategory,
  TaskBankItem,
  TaskBankState,
  TaskLocation,
  TaskStatus,
  TaskTier,
  UserSettings,
  WeeklySprint,
  WeekdayIndex,
} from '../types';
import {
  cloneDefaultNightGuardSettings,
  cloneDefaultNotificationSettings,
  cloneDefaultSchoolTaskKeywords,
  DEFAULT_NIGHT_GUARD_SETTINGS,
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_SETTINGS,
  LEGACY_DEFAULT_SCHOOL_TASK_KEYWORDS,
} from '../lib/constants';
import { normalizeWeeklySchedule } from '../lib/scheduleEngine';
import { createEmptySnapshot } from '../lib/seedData';
import {
  createEmptyTaskBank,
  TASK_BANK_MAX_MINUTES,
  TASK_BANK_MIN_MINUTES,
} from '../lib/taskBankEngine';

export const STORAGE_KEY = 'ready_for_tuesday_snapshot_v1';
const CORRUPTED_BACKUP_KEY = 'ready_for_tuesday_corrupted_backup_v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isWeekdayIndex(value: unknown): value is WeekdayIndex {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 6
  );
}

function isNightLogStatus(value: unknown): value is NightLogStatus {
  return (
    value === 'on_time' || value === 'minor_slip' || value === 'late_night'
  );
}

function isNightSlipTrigger(value: unknown): value is NightSlipTrigger {
  return (
    value === 'youtube' ||
    value === 'browsing' ||
    value === 'local_series' ||
    value === 'gaming' ||
    value === 'work_spillover' ||
    value === 'other'
  );
}

function validateNightGuardSettingsObject(
  raw: unknown,
): NightGuardSettings | null {
  if (raw === undefined || raw === null) {
    return cloneDefaultNightGuardSettings();
  }
  if (!isRecord(raw)) {
    return null;
  }

  const activeDays = Array.isArray(raw.active_days)
    ? raw.active_days.filter(isWeekdayIndex)
    : [...DEFAULT_NIGHT_GUARD_SETTINGS.active_days];
  const blockedDomains = Array.isArray(raw.blocked_domains)
    ? raw.blocked_domains.filter(isString)
    : [...DEFAULT_NIGHT_GUARD_SETTINGS.blocked_domains];
  const blockedApps = Array.isArray(raw.blocked_apps)
    ? raw.blocked_apps.filter(isString)
    : [...DEFAULT_NIGHT_GUARD_SETTINGS.blocked_apps];

  return {
    enabled: isBoolean(raw.enabled)
      ? raw.enabled
      : DEFAULT_NIGHT_GUARD_SETTINGS.enabled,
    active_days: activeDays,
    warning_time: isString(raw.warning_time)
      ? raw.warning_time
      : DEFAULT_NIGHT_GUARD_SETTINGS.warning_time,
    lock_time: isString(raw.lock_time)
      ? raw.lock_time
      : DEFAULT_NIGHT_GUARD_SETTINGS.lock_time,
    sleep_time: isString(raw.sleep_time)
      ? raw.sleep_time
      : DEFAULT_NIGHT_GUARD_SETTINGS.sleep_time,
    unlock_time: isString(raw.unlock_time)
      ? raw.unlock_time
      : DEFAULT_NIGHT_GUARD_SETTINGS.unlock_time,
    repeat_interval_minutes: isNumber(raw.repeat_interval_minutes)
      ? raw.repeat_interval_minutes
      : DEFAULT_NIGHT_GUARD_SETTINGS.repeat_interval_minutes,
    blocked_domains: blockedDomains,
    blocked_apps: blockedApps,
    enable_hosts_block: isBoolean(raw.enable_hosts_block)
      ? raw.enable_hosts_block
      : DEFAULT_NIGHT_GUARD_SETTINGS.enable_hosts_block,
    enable_forced_sleep: isBoolean(raw.enable_forced_sleep)
      ? raw.enable_forced_sleep
      : DEFAULT_NIGHT_GUARD_SETTINGS.enable_forced_sleep,
    google_calendar_event_id:
      raw.google_calendar_event_id === undefined
        ? null
        : isNullableString(raw.google_calendar_event_id)
          ? raw.google_calendar_event_id
          : null,
    override_password_salt:
      raw.override_password_salt === undefined
        ? null
        : isNullableString(raw.override_password_salt)
          ? raw.override_password_salt
          : null,
    override_password_hash:
      raw.override_password_hash === undefined
        ? null
        : isNullableString(raw.override_password_hash)
          ? raw.override_password_hash
          : null,
    active_override_until:
      raw.active_override_until === undefined
        ? null
        : isNullableString(raw.active_override_until)
          ? raw.active_override_until
          : null,
  };
}

function validateNightLogEntry(raw: unknown): NightLogEntry | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    !isString(raw.night_date) ||
    !isNightLogStatus(raw.status) ||
    !isString(raw.closed_at)
  ) {
    return null;
  }
  if (raw.trigger !== undefined && !isNightSlipTrigger(raw.trigger)) {
    return null;
  }
  if (raw.note !== undefined && !isString(raw.note)) {
    return null;
  }

  return {
    night_date: raw.night_date,
    status: raw.status,
    closed_at: raw.closed_at,
    trigger: raw.trigger,
    note: raw.note,
    ...(isBoolean(raw.is_sample) ? { is_sample: raw.is_sample } : {}),
  };
}

function isHatType(value: unknown): value is HatType {
  return (
    value === 'teaching' ||
    value === 'studio' ||
    value === 'home_errands' ||
    value === 'personal_projects'
  );
}

function isTaskTier(value: unknown): value is TaskTier {
  return (
    value === 'must_this_week' ||
    value === 'buffer_next_week' ||
    value === 'errand' ||
    value === 'bonus_project'
  );
}

function isTaskBankCategory(value: unknown): value is TaskBankCategory {
  return value === 'school' || value === 'studio' || value === 'personal';
}

function isEnergySlot(value: unknown): value is EnergySlot {
  return value === 'morning_peak' || value === 'afternoon_light';
}

function isTaskLocation(value: unknown): value is TaskLocation {
  return value === 'home' || value === 'school' || value === 'anywhere';
}

function isTaskStatus(value: unknown): value is TaskStatus {
  return (
    value === 'backlog' ||
    value === 'planned' ||
    value === 'in_progress' ||
    value === 'done'
  );
}

function isSprintStatus(value: unknown): value is SprintStatus {
  return value === 'planning' || value === 'active' || value === 'completed';
}

function isFocusOutcome(value: unknown): value is FocusOutcome {
  return (
    value === 'completed' ||
    value === 'paused' ||
    value === 'stopped_at_limit'
  );
}

const HHMM_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isLegacyDefaultSchoolKeywords(keywords: readonly string[]): boolean {
  if (keywords.length !== LEGACY_DEFAULT_SCHOOL_TASK_KEYWORDS.length) {
    return false;
  }
  return keywords.every(
    (keyword, index) => keyword === LEGACY_DEFAULT_SCHOOL_TASK_KEYWORDS[index],
  );
}

function normalizeSchoolKeywordsSetting(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return cloneDefaultSchoolTaskKeywords();
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (!isString(item)) continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  if (isLegacyDefaultSchoolKeywords(result)) {
    return cloneDefaultSchoolTaskKeywords();
  }
  return result;
}

function validateNotificationSettingsObject(
  raw: unknown,
): NotificationSettings | null {
  if (raw === undefined || raw === null) {
    return cloneDefaultNotificationSettings();
  }
  if (!isRecord(raw)) {
    return null;
  }

  return {
    enabled: isBoolean(raw.enabled)
      ? raw.enabled
      : DEFAULT_NOTIFICATION_SETTINGS.enabled,
    daycare_pickup_enabled: isBoolean(raw.daycare_pickup_enabled)
      ? raw.daycare_pickup_enabled
      : DEFAULT_NOTIFICATION_SETTINGS.daycare_pickup_enabled,
    motzash_planning_enabled: isBoolean(raw.motzash_planning_enabled)
      ? raw.motzash_planning_enabled
      : DEFAULT_NOTIFICATION_SETTINGS.motzash_planning_enabled,
    motzash_planning_time:
      isString(raw.motzash_planning_time) &&
      HHMM_TIME_REGEX.test(raw.motzash_planning_time.trim())
        ? raw.motzash_planning_time.trim()
        : DEFAULT_NOTIFICATION_SETTINGS.motzash_planning_time,
    night_guard_enabled: isBoolean(raw.night_guard_enabled)
      ? raw.night_guard_enabled
      : DEFAULT_NOTIFICATION_SETTINGS.night_guard_enabled,
    focus_start_enabled: isBoolean(raw.focus_start_enabled)
      ? raw.focus_start_enabled
      : DEFAULT_NOTIFICATION_SETTINGS.focus_start_enabled,
    focus_start_time:
      isString(raw.focus_start_time) &&
      HHMM_TIME_REGEX.test(raw.focus_start_time.trim())
        ? raw.focus_start_time.trim()
        : DEFAULT_NOTIFICATION_SETTINGS.focus_start_time,
    ...(isBoolean(raw.calendar_weekly_reminders)
      ? { calendar_weekly_reminders: raw.calendar_weekly_reminders }
      : {}),
  };
}

export function validateSettings(raw: unknown): UserSettings | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    !isString(raw.user_id) ||
    !isString(raw.morning_peak_start) ||
    !isString(raw.morning_peak_end) ||
    !isString(raw.afternoon_end) ||
    !isNumber(raw.daily_home_errands_cap_minutes) ||
    !Array.isArray(raw.selected_calendar_ids) ||
    !raw.selected_calendar_ids.every(isString) ||
    !isNullableString(raw.write_calendar_id)
  ) {
    return null;
  }

  const nightGuard = validateNightGuardSettingsObject(raw.night_guard);
  if (!nightGuard) {
    return null;
  }

  const notifications = validateNotificationSettingsObject(raw.notifications);
  if (!notifications) {
    return null;
  }

  const weeklySchedule = normalizeWeeklySchedule(raw.weekly_schedule);
  const schoolTaskKeywords = normalizeSchoolKeywordsSetting(
    raw.school_task_keywords,
  );

  return {
    user_id: raw.user_id,
    morning_peak_start: raw.morning_peak_start,
    morning_peak_end: raw.morning_peak_end,
    afternoon_end: raw.afternoon_end,
    daily_home_errands_cap_minutes: raw.daily_home_errands_cap_minutes,
    selected_calendar_ids: [...raw.selected_calendar_ids],
    write_calendar_id: raw.write_calendar_id,
    os_focus_shortcut_url: isString(raw.os_focus_shortcut_url)
      ? raw.os_focus_shortcut_url
      : DEFAULT_SETTINGS.os_focus_shortcut_url,
    weekly_schedule: weeklySchedule,
    midweek_work_start: isString(raw.midweek_work_start)
      ? raw.midweek_work_start
      : DEFAULT_SETTINGS.midweek_work_start,
    midweek_pickup_time: isString(raw.midweek_pickup_time)
      ? raw.midweek_pickup_time
      : DEFAULT_SETTINGS.midweek_pickup_time,
    midweek_friday_end: isString(raw.midweek_friday_end)
      ? raw.midweek_friday_end
      : DEFAULT_SETTINGS.midweek_friday_end,
    midweek_min_pocket_minutes: isNumber(raw.midweek_min_pocket_minutes)
      ? raw.midweek_min_pocket_minutes
      : DEFAULT_SETTINGS.midweek_min_pocket_minutes,
    night_guard: nightGuard,
    notifications,
    school_task_keywords: schoolTaskKeywords,
    focus_pause_on_leave: isBoolean(raw.focus_pause_on_leave)
      ? raw.focus_pause_on_leave
      : DEFAULT_SETTINGS.focus_pause_on_leave,
    focus_keep_screen_awake: isBoolean(raw.focus_keep_screen_awake)
      ? raw.focus_keep_screen_awake
      : DEFAULT_SETTINGS.focus_keep_screen_awake,
    focus_sound_enabled: isBoolean(raw.focus_sound_enabled)
      ? raw.focus_sound_enabled
      : DEFAULT_SETTINGS.focus_sound_enabled,
  };
}

function validateSprint(raw: unknown): WeeklySprint | null {
  if (raw === null) {
    return null;
  }
  if (!isRecord(raw)) {
    return null;
  }
  if (
    !isString(raw.id) ||
    !isString(raw.user_id) ||
    !isString(raw.week_start_date) ||
    !isSprintStatus(raw.status) ||
    !isBoolean(raw.has_active_studio_project) ||
    !isNullableString(raw.anchor_task_id) ||
    !isNullableString(raw.motzash_completed_at) ||
    !isNullableString(raw.completed_at)
  ) {
    return null;
  }
  const isSample = isBoolean(raw.is_sample)
    ? raw.is_sample
    : raw.id.startsWith('sprint-example-')
      ? true
      : undefined;
  return {
    id: raw.id,
    user_id: raw.user_id,
    week_start_date: raw.week_start_date,
    status: raw.status,
    has_active_studio_project: raw.has_active_studio_project,
    anchor_task_id: raw.anchor_task_id,
    motzash_completed_at: raw.motzash_completed_at,
    completed_at: raw.completed_at,
    ...(isSample !== undefined ? { is_sample: isSample } : {}),
  };
}

function validateTask(raw: unknown): Task | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    !isString(raw.id) ||
    !isString(raw.user_id) ||
    !isNullableString(raw.sprint_id) ||
    !isString(raw.title) ||
    !isHatType(raw.hat) ||
    !isTaskTier(raw.tier) ||
    !isEnergySlot(raw.energy_slot) ||
    !isString(raw.done_definition) ||
    !isString(raw.first_micro_step) ||
    !isNumber(raw.estimated_minutes) ||
    !isNumber(raw.actual_minutes) ||
    !isTaskStatus(raw.status) ||
    !isNumber(raw.rollover_count) ||
    !isNullableString(raw.scheduled_start) ||
    !isNullableString(raw.scheduled_end) ||
    !isNullableString(raw.google_event_id) ||
    !isString(raw.created_at) ||
    !isString(raw.updated_at)
  ) {
    return null;
  }
  const isSample = isBoolean(raw.is_sample)
    ? raw.is_sample
    : raw.id.startsWith('task-ex-')
      ? true
      : undefined;
  const dueDate =
    raw.due_date === null
      ? null
      : isString(raw.due_date) && ISO_DATE_REGEX.test(raw.due_date.trim())
        ? raw.due_date.trim()
        : undefined;
  const classTag =
    isString(raw.class_tag) && raw.class_tag.trim().length > 0
      ? raw.class_tag.trim()
      : undefined;
  const location = isTaskLocation(raw.location) ? raw.location : undefined;
  const rolledFromSprintId =
    raw.rolled_from_sprint_id === null
      ? null
      : isString(raw.rolled_from_sprint_id) &&
          raw.rolled_from_sprint_id.trim().length > 0
        ? raw.rolled_from_sprint_id.trim()
        : undefined;
  const rolledScheduledStart =
    raw.rolled_scheduled_start === null
      ? null
      : isString(raw.rolled_scheduled_start) &&
          raw.rolled_scheduled_start.trim().length > 0
        ? raw.rolled_scheduled_start.trim()
        : undefined;
  const rolledScheduledEnd =
    raw.rolled_scheduled_end === null
      ? null
      : isString(raw.rolled_scheduled_end) &&
          raw.rolled_scheduled_end.trim().length > 0
        ? raw.rolled_scheduled_end.trim()
        : undefined;
  return {
    id: raw.id,
    user_id: raw.user_id,
    sprint_id: raw.sprint_id,
    title: raw.title,
    hat: raw.hat,
    tier: raw.tier,
    energy_slot: raw.energy_slot,
    done_definition: raw.done_definition,
    first_micro_step: raw.first_micro_step,
    estimated_minutes: raw.estimated_minutes,
    actual_minutes: raw.actual_minutes,
    status: raw.status,
    rollover_count: raw.rollover_count,
    scheduled_start: raw.scheduled_start,
    scheduled_end: raw.scheduled_end,
    google_event_id: raw.google_event_id,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
    ...(dueDate !== undefined ? { due_date: dueDate } : {}),
    ...(classTag !== undefined ? { class_tag: classTag } : {}),
    ...(location !== undefined ? { location } : {}),
    ...(isSample !== undefined ? { is_sample: isSample } : {}),
    ...(rolledFromSprintId !== undefined
      ? { rolled_from_sprint_id: rolledFromSprintId }
      : {}),
    ...(rolledScheduledStart !== undefined
      ? { rolled_scheduled_start: rolledScheduledStart }
      : {}),
    ...(rolledScheduledEnd !== undefined
      ? { rolled_scheduled_end: rolledScheduledEnd }
      : {}),
  };
}

function validateTemplate(raw: unknown): RecurringTemplate | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    !isString(raw.id) ||
    !isString(raw.user_id) ||
    !isString(raw.title) ||
    !isHatType(raw.hat) ||
    !isTaskTier(raw.tier) ||
    !isNumber(raw.default_estimated_minutes)
  ) {
    return null;
  }
  const isSample = isBoolean(raw.is_sample)
    ? raw.is_sample
    : raw.id.startsWith('tpl-ex-')
      ? true
      : undefined;
  return {
    id: raw.id,
    user_id: raw.user_id,
    title: raw.title,
    hat: raw.hat,
    tier: raw.tier,
    default_estimated_minutes: raw.default_estimated_minutes,
    default_done_definition: isString(raw.default_done_definition)
      ? raw.default_done_definition
      : undefined,
    default_first_micro_step: isString(raw.default_first_micro_step)
      ? raw.default_first_micro_step
      : undefined,
    ...(isSample !== undefined ? { is_sample: isSample } : {}),
  };
}

function validateParkingItem(raw: unknown): ParkingLotItem | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    !isString(raw.id) ||
    !isString(raw.user_id) ||
    !isString(raw.text) ||
    !isNullableString(raw.captured_during_task_id) ||
    !isString(raw.created_at) ||
    !isBoolean(raw.processed)
  ) {
    return null;
  }
  const isSample = isBoolean(raw.is_sample)
    ? raw.is_sample
    : raw.id.startsWith('parking-ex-')
      ? true
      : undefined;
  return {
    id: raw.id,
    user_id: raw.user_id,
    text: raw.text,
    captured_during_task_id: raw.captured_during_task_id,
    created_at: raw.created_at,
    processed: raw.processed,
    ...(isSample !== undefined ? { is_sample: isSample } : {}),
  };
}

function validateFocusSession(raw: unknown): FocusSession | null {
  if (!isRecord(raw)) {
    return null;
  }
  const extensionsUsed =
    raw.extensions_used === 0 || raw.extensions_used === 1
      ? raw.extensions_used
      : null;
  const outcome: FocusOutcome | null | undefined =
    raw.outcome === null
      ? null
      : isFocusOutcome(raw.outcome)
        ? raw.outcome
        : undefined;

  if (
    !isString(raw.id) ||
    !isString(raw.task_id) ||
    !isString(raw.started_at) ||
    !isNullableString(raw.ended_at) ||
    !isNumber(raw.planned_minutes) ||
    !isNumber(raw.actual_minutes) ||
    extensionsUsed === null ||
    !isNumber(raw.focus_breaks_count) ||
    outcome === undefined
  ) {
    return null;
  }

  return {
    id: raw.id,
    task_id: raw.task_id,
    started_at: raw.started_at,
    ended_at: raw.ended_at,
    planned_minutes: raw.planned_minutes,
    actual_minutes: raw.actual_minutes,
    extensions_used: extensionsUsed,
    focus_breaks_count: raw.focus_breaks_count,
    outcome,
    paused_at:
      raw.paused_at === undefined
        ? null
        : isNullableString(raw.paused_at)
          ? raw.paused_at
          : null,
    accumulated_paused_ms: isNumber(raw.accumulated_paused_ms)
      ? raw.accumulated_paused_ms
      : 0,
    first_step_done: isBoolean(raw.first_step_done)
      ? raw.first_step_done
      : false,
  };
}

function validateCalendarEvent(raw: unknown): CalendarEvent | null {
  if (!isRecord(raw)) {
    return null;
  }
  const source =
    raw.source === 'google_external' ||
    raw.source === 'sprint_block' ||
    raw.source === 'schedule_fixed'
      ? raw.source
      : null;
  if (
    !isString(raw.id) ||
    source === null ||
    !isString(raw.title) ||
    !isString(raw.start) ||
    !isString(raw.end) ||
    !isBoolean(raw.is_locked)
  ) {
    return null;
  }
  const isSample = isBoolean(raw.is_sample)
    ? raw.is_sample
    : raw.id.startsWith('ext-ex-')
      ? true
      : undefined;
  return {
    id: raw.id,
    source,
    title: raw.title,
    start: raw.start,
    end: raw.end,
    is_locked: raw.is_locked,
    calendar_id: isString(raw.calendar_id) ? raw.calendar_id : undefined,
    task_id: isString(raw.task_id) ? raw.task_id : undefined,
    hat: isHatType(raw.hat) ? raw.hat : undefined,
    tier: isTaskTier(raw.tier) ? raw.tier : undefined,
    is_anchor: isBoolean(raw.is_anchor) ? raw.is_anchor : undefined,
    ...(isBoolean(raw.is_school_task_time)
      ? { is_school_task_time: raw.is_school_task_time }
      : {}),
    ...(isSample !== undefined ? { is_sample: isSample } : {}),
  };
}

function validateTaskBankItem(raw: unknown): TaskBankItem | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    !isString(raw.id) ||
    raw.id.trim().length === 0 ||
    !isString(raw.title) ||
    raw.title.trim().length === 0 ||
    !isTaskBankCategory(raw.category) ||
    !isString(raw.group) ||
    !isNumber(raw.estimated_minutes) ||
    raw.estimated_minutes < TASK_BANK_MIN_MINUTES ||
    raw.estimated_minutes > TASK_BANK_MAX_MINUTES ||
    !isHatType(raw.hat) ||
    !isTaskTier(raw.tier) ||
    !isString(raw.done_definition) ||
    !isString(raw.first_micro_step) ||
    !isBoolean(raw.builtin)
  ) {
    return null;
  }
  if (raw.class_tag !== undefined && !isString(raw.class_tag)) {
    return null;
  }

  return {
    id: raw.id,
    title: raw.title,
    category: raw.category,
    group: raw.group,
    estimated_minutes: raw.estimated_minutes,
    hat: raw.hat,
    tier: raw.tier,
    done_definition: raw.done_definition,
    first_micro_step: raw.first_micro_step,
    ...(raw.class_tag !== undefined ? { class_tag: raw.class_tag } : {}),
    builtin: raw.builtin,
  };
}

function validateTaskBankState(raw: unknown): TaskBankState | null {
  if (raw === undefined) {
    return createEmptyTaskBank();
  }
  if (!isRecord(raw)) {
    return null;
  }
  const customItems = validateArray(raw.customItems, validateTaskBankItem);
  if (!customItems) {
    return null;
  }
  if (
    !Array.isArray(raw.hiddenBuiltinIds) ||
    !raw.hiddenBuiltinIds.every(
      (id): id is string => isString(id) && id.trim().length > 0,
    )
  ) {
    return null;
  }
  return {
    customItems,
    hiddenBuiltinIds: [...raw.hiddenBuiltinIds],
  };
}

function validateSchoolPlans(raw: unknown): Record<string, string[]> | null {
  if (raw === undefined || raw === null) {
    return {};
  }
  if (!isRecord(raw)) {
    return null;
  }
  const result: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    const trimmedKey = key.trim();
    if (!trimmedKey || !Array.isArray(value)) {
      return null;
    }
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const item of value) {
      if (!isString(item) || item.trim().length === 0) {
        return null;
      }
      const trimmedId = item.trim();
      if (!seen.has(trimmedId)) {
        seen.add(trimmedId);
        ids.push(trimmedId);
      }
    }
    if (ids.length > 0) {
      result[trimmedKey] = ids;
    }
  }
  return result;
}

function validateArray<T>(
  raw: unknown,
  validator: (item: unknown) => T | null,
): T[] | null {
  if (!Array.isArray(raw)) {
    return null;
  }
  const result: T[] = [];
  for (const item of raw) {
    const validated = validator(item);
    if (!validated) {
      return null;
    }
    result.push(validated);
  }
  return result;
}

export function validateAppSnapshot(raw: unknown): AppSnapshot | null {
  if (!isRecord(raw)) {
    return null;
  }
  const settings = validateSettings(raw.settings);
  if (!settings) {
    return null;
  }
  if (raw.activeSprint !== null && raw.activeSprint !== undefined) {
    const sprint = validateSprint(raw.activeSprint);
    if (!sprint) {
      return null;
    }
  }
  const activeSprint =
    raw.activeSprint === null || raw.activeSprint === undefined
      ? null
      : validateSprint(raw.activeSprint);
  const tasks = validateArray(raw.tasks, validateTask);
  const templates = validateArray(raw.templates, validateTemplate);
  const parkingLot = validateArray(raw.parkingLot, validateParkingItem);
  const focusSessions = validateArray(raw.focusSessions, validateFocusSession);
  const externalEvents = validateArray(raw.externalEvents, validateCalendarEvent);

  const nightLogs =
    raw.nightLogs === undefined
      ? []
      : validateArray(raw.nightLogs, validateNightLogEntry);

  const taskBank = validateTaskBankState(raw.taskBank);
  const schoolPlans = validateSchoolPlans(raw.schoolPlans);

  let activeFocusSession: FocusSession | null = null;
  if (raw.activeFocusSession !== null && raw.activeFocusSession !== undefined) {
    activeFocusSession = validateFocusSession(raw.activeFocusSession);
    if (!activeFocusSession) {
      return null;
    }
  }

  if (
    !tasks ||
    !templates ||
    !parkingLot ||
    !focusSessions ||
    !externalEvents ||
    !nightLogs ||
    !taskBank ||
    !schoolPlans
  ) {
    return null;
  }

  return {
    settings,
    activeSprint,
    tasks,
    templates,
    parkingLot,
    focusSessions,
    activeFocusSession,
    externalEvents,
    nightLogs,
    taskBank,
    schoolPlans,
  };
}

export class LocalStorageRepository implements DataRepository {
  async loadSnapshot(): Promise<AppSnapshot> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptySnapshot();
    }

    let rawJson: string | null = null;
    try {
      rawJson = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      throw new Error('לא ניתן לגשת לאחסון המקומי בדפדפן.');
    }

    if (!rawJson) {
      return createEmptySnapshot();
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson) as unknown;
    } catch {
      this.backupCorruptedPayload(rawJson);
      throw new Error(
        'הנתונים השמורים בדפדפן אינם תקינים. יצרנו גיבוי וניתן לאפס כדי להמשיך.',
      );
    }

    const validated = validateAppSnapshot(parsed);
    if (!validated) {
      this.backupCorruptedPayload(rawJson);
      throw new Error(
        'מבנה הנתונים באחסון המקומי פגום. יצרנו גיבוי בטוח וניתן לאפס את הנתונים.',
      );
    }

    return validated;
  }

  async saveSnapshot(snapshot: AppSnapshot): Promise<void> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }

    const validated = validateAppSnapshot(snapshot);
    if (!validated) {
      throw new Error('נתוני הספרינט אינם תקינים ולא ניתן לשמור אותם.');
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(validated));
    } catch (error) {
      if (
        error instanceof DOMException &&
        (error.name === 'QuotaExceededError' || error.code === 22)
      ) {
        throw new Error(
          'נפח האחסון המקומי בדפדפן מלא. מחק משימות ישנות או אפס נתונים כדי לשמור.',
        );
      }
      throw new Error('שגיאה בשמירת הנתונים לאחסון המקומי בדפדפן.');
    }
  }

  async resetAll(): Promise<void> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      throw new Error('לא ניתן לנקות את האחסון המקומי בדפדפן.');
    }
  }

  private backupCorruptedPayload(rawJson: string): void {
    try {
      window.localStorage.setItem(CORRUPTED_BACKUP_KEY, rawJson);
    } catch {
      // Ignore backup write failures if storage is full or locked
    }
  }
}
