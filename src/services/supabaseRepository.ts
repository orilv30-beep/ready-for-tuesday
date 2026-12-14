import { createClient, type SupabaseClient } from '@supabase/supabase-js';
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
  ParkingLotItem,
  RecurringTemplate,
  SprintStatus,
  Task,
  TaskStatus,
  TaskTier,
  UserSettings,
  WeeklySprint,
} from '../types';
import {
  cloneDefaultNightGuardSettings,
  DEFAULT_NIGHT_GUARD_SETTINGS,
  DEFAULT_SETTINGS,
} from '../lib/constants';

interface UserSettingsRow {
  user_id: string;
  morning_peak_start: string;
  morning_peak_end: string;
  afternoon_end: string;
  daily_home_errands_cap_minutes: number;
  selected_calendar_ids: string[] | null;
  write_calendar_id: string | null;
  os_focus_shortcut_url: string | null;
  night_guard?: Partial<NightGuardSettings> | null;
}

interface NightLogRow {
  user_id: string;
  night_date: string;
  status: NightLogStatus;
  closed_at: string;
  trigger: NightSlipTrigger | null;
  note: string | null;
}

interface WeeklySprintRow {
  id: string;
  user_id: string;
  week_start_date: string;
  status: SprintStatus;
  has_active_studio_project: boolean;
  anchor_task_id: string | null;
  motzash_completed_at: string | null;
  completed_at: string | null;
  created_at?: string;
}

interface TaskRow {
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
}

interface RecurringTemplateRow {
  id: string;
  user_id: string;
  title: string;
  hat: HatType;
  tier: TaskTier;
  default_estimated_minutes: number;
  default_done_definition: string | null;
  default_first_micro_step: string | null;
}

interface ParkingLotRow {
  id: string;
  user_id: string;
  text: string;
  captured_during_task_id: string | null;
  created_at: string;
  processed: boolean;
}

interface FocusSessionRow {
  id: string;
  user_id: string;
  task_id: string;
  started_at: string;
  ended_at: string | null;
  planned_minutes: number;
  actual_minutes: number;
  extensions_used: number;
  focus_breaks_count: number;
  outcome: FocusOutcome | null;
  paused_at: string | null;
  accumulated_paused_ms: number;
  first_step_done: boolean;
  is_active: boolean;
}

interface ExternalEventRow {
  id: string;
  user_id: string;
  source: 'google_external' | 'sprint_block';
  title: string;
  start_time: string;
  end_time: string;
  calendar_id: string | null;
  is_locked: boolean;
}

let cachedClient: SupabaseClient | null = null;

function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseEnv();
  return url.length > 0 && anonKey.length > 0;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!cachedClient) {
    const { url, anonKey } = getSupabaseEnv();
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return cachedClient;
}

export async function hasAuthenticatedSupabaseSession(): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) {
    return false;
  }
  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      return false;
    }
    return Boolean(data.session?.user?.id);
  } catch {
    return false;
  }
}

export class SupabaseRepository implements DataRepository {
  private mergeNightGuard(
    raw?: Partial<NightGuardSettings> | null,
  ): NightGuardSettings {
    if (!raw || typeof raw !== 'object') {
      return cloneDefaultNightGuardSettings();
    }
    return {
      ...cloneDefaultNightGuardSettings(),
      ...raw,
      active_days: Array.isArray(raw.active_days)
        ? [...raw.active_days]
        : [...DEFAULT_NIGHT_GUARD_SETTINGS.active_days],
      blocked_domains: Array.isArray(raw.blocked_domains)
        ? [...raw.blocked_domains]
        : [...DEFAULT_NIGHT_GUARD_SETTINGS.blocked_domains],
      blocked_apps: Array.isArray(raw.blocked_apps)
        ? [...raw.blocked_apps]
        : [...DEFAULT_NIGHT_GUARD_SETTINGS.blocked_apps],
      google_calendar_event_id:
        raw.google_calendar_event_id === undefined
          ? null
          : raw.google_calendar_event_id,
      override_password_salt:
        typeof raw.override_password_salt === 'string'
          ? raw.override_password_salt
          : null,
      override_password_hash:
        typeof raw.override_password_hash === 'string'
          ? raw.override_password_hash
          : null,
      active_override_until:
        typeof raw.active_override_until === 'string'
          ? raw.active_override_until
          : null,
    };
  }

  private isMissingSchemaFeatureError(
    error: { code?: string; message?: string } | null | undefined,
    featureName: string,
  ): boolean {
    if (!error) return false;
    const msg = error.message ?? '';
    return (
      error.code === '42P01' ||
      error.code === 'PGRST204' ||
      error.code === 'PGRST205' ||
      msg.includes(featureName)
    );
  }

  private async requireClientAndUser(): Promise<{
    client: SupabaseClient;
    userId: string;
  }> {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('הגדרות Supabase חסרות בסביבת הריצה.');
    }
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) {
      throw new Error('המשתמש אינו מחובר ל-Supabase.');
    }
    return { client, userId: data.user.id };
  }

  async loadSnapshot(): Promise<AppSnapshot> {
    const { client, userId } = await this.requireClientAndUser();

    try {
      const [
        settingsRes,
        sprintsRes,
        tasksRes,
        templatesRes,
        parkingRes,
        sessionsRes,
        eventsRes,
        nightLogsRes,
      ] = await Promise.all([
        client
          .from('user_settings')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle<UserSettingsRow>(),
        client
          .from('weekly_sprints')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .returns<WeeklySprintRow[]>(),
        client
          .from('tasks')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: true })
          .returns<TaskRow[]>(),
        client
          .from('recurring_templates')
          .select('*')
          .eq('user_id', userId)
          .returns<RecurringTemplateRow[]>(),
        client
          .from('parking_lot_items')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .returns<ParkingLotRow[]>(),
        client
          .from('focus_sessions')
          .select('*')
          .eq('user_id', userId)
          .order('started_at', { ascending: true })
          .returns<FocusSessionRow[]>(),
        client
          .from('external_calendar_events')
          .select('*')
          .eq('user_id', userId)
          .returns<ExternalEventRow[]>(),
        client
          .from('night_logs')
          .select('*')
          .eq('user_id', userId)
          .order('night_date', { ascending: false })
          .returns<NightLogRow[]>(),
      ]);

      const nightLogsError =
        nightLogsRes.error &&
        !this.isMissingSchemaFeatureError(nightLogsRes.error, 'night_logs')
          ? nightLogsRes.error
          : null;

      const queryError =
        settingsRes.error ??
        sprintsRes.error ??
        tasksRes.error ??
        templatesRes.error ??
        parkingRes.error ??
        sessionsRes.error ??
        eventsRes.error ??
        nightLogsError;

      if (queryError) {
        throw new Error(queryError.message);
      }

      const settings: UserSettings = settingsRes.data
        ? {
            user_id: settingsRes.data.user_id,
            morning_peak_start: settingsRes.data.morning_peak_start,
            morning_peak_end: settingsRes.data.morning_peak_end,
            afternoon_end: settingsRes.data.afternoon_end,
            daily_home_errands_cap_minutes:
              settingsRes.data.daily_home_errands_cap_minutes,
            selected_calendar_ids: settingsRes.data.selected_calendar_ids ?? [
              'primary',
            ],
            write_calendar_id: settingsRes.data.write_calendar_id,
            os_focus_shortcut_url: settingsRes.data.os_focus_shortcut_url ?? '',
            night_guard: this.mergeNightGuard(settingsRes.data.night_guard),
          }
        : {
            ...DEFAULT_SETTINGS,
            user_id: userId,
            night_guard: cloneDefaultNightGuardSettings(),
          };

      const sprintRows = sprintsRes.data ?? [];
      const currentSprintRow =
        sprintRows.find((s) => s.status === 'active') ??
        sprintRows.find((s) => s.status === 'planning') ??
        null;

      const activeSprint: WeeklySprint | null = currentSprintRow
        ? {
            id: currentSprintRow.id,
            user_id: currentSprintRow.user_id,
            week_start_date: currentSprintRow.week_start_date,
            status: currentSprintRow.status,
            has_active_studio_project: currentSprintRow.has_active_studio_project,
            anchor_task_id: currentSprintRow.anchor_task_id,
            motzash_completed_at: currentSprintRow.motzash_completed_at,
            completed_at: currentSprintRow.completed_at,
          }
        : null;

      const tasks: Task[] = (tasksRes.data ?? []).map((row) => ({
        id: row.id,
        user_id: row.user_id,
        sprint_id: row.sprint_id,
        title: row.title,
        hat: row.hat,
        tier: row.tier,
        energy_slot: row.energy_slot,
        done_definition: row.done_definition,
        first_micro_step: row.first_micro_step,
        estimated_minutes: row.estimated_minutes,
        actual_minutes: row.actual_minutes,
        status: row.status,
        rollover_count: row.rollover_count,
        scheduled_start: row.scheduled_start,
        scheduled_end: row.scheduled_end,
        google_event_id: row.google_event_id,
        created_at: row.created_at,
        updated_at: row.updated_at,
      }));

      const templates: RecurringTemplate[] = (templatesRes.data ?? []).map(
        (row) => ({
          id: row.id,
          user_id: row.user_id,
          title: row.title,
          hat: row.hat,
          tier: row.tier,
          default_estimated_minutes: row.default_estimated_minutes,
          default_done_definition: row.default_done_definition ?? undefined,
          default_first_micro_step: row.default_first_micro_step ?? undefined,
        }),
      );

      const parkingLot: ParkingLotItem[] = (parkingRes.data ?? []).map((row) => ({
        id: row.id,
        user_id: row.user_id,
        text: row.text,
        captured_during_task_id: row.captured_during_task_id,
        created_at: row.created_at,
        processed: row.processed,
      }));

      const allSessions = sessionsRes.data ?? [];
      const activeRow =
        allSessions.find((s) => s.is_active && s.outcome === null) ?? null;

      const mapSession = (row: FocusSessionRow): FocusSession => ({
        id: row.id,
        task_id: row.task_id,
        started_at: row.started_at,
        ended_at: row.ended_at,
        planned_minutes: row.planned_minutes,
        actual_minutes: row.actual_minutes,
        extensions_used: row.extensions_used === 1 ? 1 : 0,
        focus_breaks_count: row.focus_breaks_count,
        outcome: row.outcome,
        paused_at: row.paused_at,
        accumulated_paused_ms: Number(row.accumulated_paused_ms ?? 0),
        first_step_done: row.first_step_done,
      });

      const activeFocusSession = activeRow ? mapSession(activeRow) : null;
      const focusSessions = allSessions
        .filter((s) => !s.is_active || s.outcome !== null)
        .map(mapSession);

      const externalEvents: CalendarEvent[] = (eventsRes.data ?? []).map(
        (row) => ({
          id: row.id,
          source: row.source,
          title: row.title,
          start: row.start_time,
          end: row.end_time,
          calendar_id: row.calendar_id ?? undefined,
          is_locked: row.is_locked,
        }),
      );

      const nightLogs: NightLogEntry[] = nightLogsRes.error
        ? []
        : (nightLogsRes.data ?? []).map((row) => ({
            night_date: row.night_date,
            status: row.status,
            closed_at: row.closed_at,
            trigger: row.trigger ?? undefined,
            note: row.note ?? undefined,
          }));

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
      };
    } catch {
      throw new Error('לא הצלחנו לטעון את נתוני הספרינט מ-Supabase.');
    }
  }

  async saveSnapshot(snapshot: AppSnapshot): Promise<void> {
    const { client, userId } = await this.requireClientAndUser();

    try {
      const settingsRow: UserSettingsRow = {
        user_id: userId,
        morning_peak_start: snapshot.settings.morning_peak_start,
        morning_peak_end: snapshot.settings.morning_peak_end,
        afternoon_end: snapshot.settings.afternoon_end,
        daily_home_errands_cap_minutes:
          snapshot.settings.daily_home_errands_cap_minutes,
        selected_calendar_ids: snapshot.settings.selected_calendar_ids,
        write_calendar_id: snapshot.settings.write_calendar_id,
        os_focus_shortcut_url: snapshot.settings.os_focus_shortcut_url ?? null,
        night_guard: snapshot.settings.night_guard,
      };

      const { error: settingsErr } = await client
        .from('user_settings')
        .upsert(settingsRow, { onConflict: 'user_id' });
      if (settingsErr) {
        if (this.isMissingSchemaFeatureError(settingsErr, 'night_guard')) {
          const { night_guard: _ignored, ...legacySettingsRow } = settingsRow;
          const { error: legacyErr } = await client
            .from('user_settings')
            .upsert(legacySettingsRow, { onConflict: 'user_id' });
          if (legacyErr) {
            throw legacyErr;
          }
        } else {
          throw settingsErr;
        }
      }

      if (snapshot.activeSprint) {
        const sprintRow: WeeklySprintRow = {
          id: snapshot.activeSprint.id,
          user_id: userId,
          week_start_date: snapshot.activeSprint.week_start_date,
          status: snapshot.activeSprint.status,
          has_active_studio_project:
            snapshot.activeSprint.has_active_studio_project,
          anchor_task_id: snapshot.activeSprint.anchor_task_id,
          motzash_completed_at: snapshot.activeSprint.motzash_completed_at,
          completed_at: snapshot.activeSprint.completed_at,
        };
        const { error: sprintErr } = await client
          .from('weekly_sprints')
          .upsert(sprintRow, { onConflict: 'id' });
        if (sprintErr) {
          throw sprintErr;
        }
      }

      // Sync child tables in dependency order
      await this.syncTableRows(
        client,
        userId,
        'focus_sessions',
        this.buildSessionRows(snapshot, userId),
      );
      await this.syncTableRows(
        client,
        userId,
        'parking_lot_items',
        snapshot.parkingLot.map((item) => ({
          id: item.id,
          user_id: userId,
          text: item.text,
          captured_during_task_id: item.captured_during_task_id,
          created_at: item.created_at,
          processed: item.processed,
        })),
      );
      await this.syncTableRows(
        client,
        userId,
        'tasks',
        snapshot.tasks.map((task) => ({
          id: task.id,
          user_id: userId,
          sprint_id: task.sprint_id,
          title: task.title,
          hat: task.hat,
          tier: task.tier,
          energy_slot: task.energy_slot,
          done_definition: task.done_definition,
          first_micro_step: task.first_micro_step,
          estimated_minutes: task.estimated_minutes,
          actual_minutes: task.actual_minutes,
          status: task.status,
          rollover_count: task.rollover_count,
          scheduled_start: task.scheduled_start,
          scheduled_end: task.scheduled_end,
          google_event_id: task.google_event_id,
          created_at: task.created_at,
          updated_at: task.updated_at,
        })),
      );
      await this.syncTableRows(
        client,
        userId,
        'recurring_templates',
        snapshot.templates.map((tpl) => ({
          id: tpl.id,
          user_id: userId,
          title: tpl.title,
          hat: tpl.hat,
          tier: tpl.tier,
          default_estimated_minutes: tpl.default_estimated_minutes,
          default_done_definition: tpl.default_done_definition ?? null,
          default_first_micro_step: tpl.default_first_micro_step ?? null,
        })),
      );
      await this.syncTableRows(
        client,
        userId,
        'external_calendar_events',
        snapshot.externalEvents.map((ev) => ({
          id: ev.id,
          user_id: userId,
          source: ev.source,
          title: ev.title,
          start_time: ev.start,
          end_time: ev.end,
          calendar_id: ev.calendar_id ?? null,
          is_locked: ev.is_locked,
        })),
      );
      await this.syncNightLogs(client, userId, snapshot.nightLogs);
    } catch {
      throw new Error('שגיאה בשמירת הנתונים לענן (Supabase).');
    }
  }

  async resetAll(): Promise<void> {
    const { client, userId } = await this.requireClientAndUser();
    try {
      await client.from('focus_sessions').delete().eq('user_id', userId);
      await client.from('parking_lot_items').delete().eq('user_id', userId);
      await client.from('tasks').delete().eq('user_id', userId);
      await client.from('recurring_templates').delete().eq('user_id', userId);
      await client
        .from('external_calendar_events')
        .delete()
        .eq('user_id', userId);
      const { error: nightResetErr } = await client
        .from('night_logs')
        .delete()
        .eq('user_id', userId);
      if (
        nightResetErr &&
        !this.isMissingSchemaFeatureError(nightResetErr, 'night_logs')
      ) {
        throw nightResetErr;
      }
      await client.from('weekly_sprints').delete().eq('user_id', userId);
      await client.from('user_settings').delete().eq('user_id', userId);
    } catch {
      throw new Error('לא ניתן לאפס את הנתונים ב-Supabase.');
    }
  }

  private async syncNightLogs(
    client: SupabaseClient,
    userId: string,
    nightLogs: NightLogEntry[],
  ): Promise<void> {
    const { data: existing, error: selectErr } = await client
      .from('night_logs')
      .select('night_date')
      .eq('user_id', userId)
      .returns<Array<{ night_date: string }>>();

    if (selectErr) {
      if (this.isMissingSchemaFeatureError(selectErr, 'night_logs')) {
        return;
      }
      throw selectErr;
    }

    const keepDates = new Set(nightLogs.map((entry) => entry.night_date));
    const removedDates = (existing ?? [])
      .map((row) => row.night_date)
      .filter((dateIso) => !keepDates.has(dateIso));

    if (removedDates.length > 0) {
      const { error: delErr } = await client
        .from('night_logs')
        .delete()
        .eq('user_id', userId)
        .in('night_date', removedDates);
      if (delErr) {
        throw delErr;
      }
    }

    if (nightLogs.length > 0) {
      const rows: NightLogRow[] = nightLogs.map((entry) => ({
        user_id: userId,
        night_date: entry.night_date,
        status: entry.status,
        closed_at: entry.closed_at,
        trigger: entry.trigger ?? null,
        note: entry.note ?? null,
      }));
      const { error: upsertErr } = await client
        .from('night_logs')
        .upsert(rows, { onConflict: 'user_id,night_date' });
      if (upsertErr) {
        throw upsertErr;
      }
    }
  }

  private buildSessionRows(
    snapshot: AppSnapshot,
    userId: string,
  ): FocusSessionRow[] {
    const byId = new Map<string, FocusSessionRow>();
    for (const s of snapshot.focusSessions) {
      byId.set(s.id, {
        id: s.id,
        user_id: userId,
        task_id: s.task_id,
        started_at: s.started_at,
        ended_at: s.ended_at,
        planned_minutes: s.planned_minutes,
        actual_minutes: s.actual_minutes,
        extensions_used: s.extensions_used,
        focus_breaks_count: s.focus_breaks_count,
        outcome: s.outcome,
        paused_at: s.paused_at ?? null,
        accumulated_paused_ms: s.accumulated_paused_ms ?? 0,
        first_step_done: Boolean(s.first_step_done),
        is_active: false,
      });
    }
    if (snapshot.activeFocusSession) {
      const a = snapshot.activeFocusSession;
      byId.set(a.id, {
        id: a.id,
        user_id: userId,
        task_id: a.task_id,
        started_at: a.started_at,
        ended_at: a.ended_at,
        planned_minutes: a.planned_minutes,
        actual_minutes: a.actual_minutes,
        extensions_used: a.extensions_used,
        focus_breaks_count: a.focus_breaks_count,
        outcome: a.outcome,
        paused_at: a.paused_at ?? null,
        accumulated_paused_ms: a.accumulated_paused_ms ?? 0,
        first_step_done: Boolean(a.first_step_done),
        is_active: true,
      });
    }
    return Array.from(byId.values());
  }

  private async syncTableRows<T extends { id: string }>(
    client: SupabaseClient,
    userId: string,
    tableName: string,
    rows: T[],
  ): Promise<void> {
    const { data: existing, error: selectErr } = await client
      .from(tableName)
      .select('id')
      .eq('user_id', userId)
      .returns<Array<{ id: string }>>();
    if (selectErr) {
      throw selectErr;
    }

    const keepIds = new Set(rows.map((r) => r.id));
    const removedIds = (existing ?? [])
      .map((r) => r.id)
      .filter((id) => !keepIds.has(id));

    if (removedIds.length > 0) {
      const { error: delErr } = await client
        .from(tableName)
        .delete()
        .eq('user_id', userId)
        .in('id', removedIds);
      if (delErr) {
        throw delErr;
      }
    }

    if (rows.length > 0) {
      const { error: upsertErr } = await client
        .from(tableName)
        .upsert(rows, { onConflict: 'id' });
      if (upsertErr) {
        throw upsertErr;
      }
    }
  }
}
