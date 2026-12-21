import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  AppSnapshot,
  AsyncState,
  CalendarEvent,
  CalendarSyncState,
  CapacitySummary,
  CloudSyncState,
  CreateTaskInput,
  DataRepository,
  EnergySlot,
  FocusOutcome,
  FocusSession,
  NightGuardSettings,
  NightLogEntry,
  NightOverrideDuration,
  ParkingLotItem,
  RecurringTemplate,
  SprintProgress,
  Task,
  TaskBankItem,
  TaskBankState,
  UpdateTaskInput,
  UserSettings,
  WeeklySprint,
} from '../types';
import {
  applyBackupExtrasToStorage,
  type BackupPayload,
} from '../lib/backupService';
import { calculateSprintCapacity } from '../lib/capacityEngine';
import {
  addMinutesToIso,
  combineDateAndTimeIso,
  formatTime24h,
  getCurrentWeekSundayIso,
  getEventLocalDateIso,
  getMidweekDayDateIso,
  getUpcomingSundayIso,
  intervalsOverlap,
  parseTimeToMinutes,
} from '../lib/dateUtils';
import {
  calculateSprintProgress,
  canScheduleTaskInSlot,
  canUseFocusExtension,
  selectActiveTask,
} from '../lib/gatekeeperEngine';
import {
  hasPartnerPassword,
  verifyNightGuardPassword,
} from '../lib/nightGuardCrypto';
import { computeOverrideUntilIso } from '../lib/nightGuardEngine';
import { buildScheduleBusyEventsForDate } from '../lib/scheduleEngine';
import {
  createEmptySnapshot,
  createExampleSprintSnapshot,
  hasSampleData as snapshotHasSampleData,
  removeSampleDataFromSnapshot,
} from '../lib/seedData';
import {
  closeSprintAndRollover,
  instantiateTasksFromTemplates,
  splitTaskIntoTwo,
} from '../lib/sprintLifecycle';
import {
  addCustomBankItem,
  bankItemToCreateTaskInput,
  clampBankMinutes,
  deleteCustomBankItem,
  findNextFreeSlotForTask,
  hideBuiltinBankItem as hideBuiltinBankItemState,
  normalizeTaskBankState,
  restoreHiddenBankItems as restoreHiddenBankItemsState,
  unhideBuiltinBankItem as unhideBuiltinBankItemState,
  updateCustomBankItem,
  type CreateBankItemInput,
  type FreeSlotMatch,
  type UpdateBankItemInput,
} from '../lib/taskBankEngine';
import { syncFocusPushForTransition } from '../lib/focusPush';
import { isTaskInWeekSummary } from '../lib/weekSummary';
import {
  formatCalendarBlockSyncErrorMessage,
  getUnsyncedScheduledTasks,
} from '../lib/calendarSyncHelpers';
import {
  googleCalendarService,
  shouldRenewToken,
  type GoogleCalendarSummary,
} from '../services/googleCalendarService';
import { clearMotzashDraft } from '../lib/motzashDraft';
import {
  clearLocalSnapshotMeta,
  decideCloudSyncAction,
  downloadCloudState,
  getOrCreateDeviceId,
  isSnapshotEffectivelyEmpty,
  loadLocalSnapshotMeta,
  mergeLocalCalendarCache,
  saveLocalSnapshotMeta,
  stripTransientCalendarEvents,
  uploadCloudState,
} from '../services/googleDriveSyncService';
import {
  LocalStorageRepository,
  STORAGE_KEY,
  validateAppSnapshot,
} from '../services/localStorageRepository';
import { resolveRepository } from '../services/repository';

export interface SprintSchedulePlacementInput {
  taskId: string;
  startIso: string;
  endIso: string;
  energySlot: EnergySlot;
}

export interface MidweekPocketPlacementInput {
  taskId: string;
  startIso: string;
  endIso: string;
}

export interface MidweekSchoolPlacementInput {
  taskId: string;
  planKey: string;
}

export interface ApplySmartSprintPlanPayload {
  sprintPlacements: SprintSchedulePlacementInput[];
  midweekPocketPlacements: MidweekPocketPlacementInput[];
  midweekSchoolPlacements: MidweekSchoolPlacementInput[];
  anchorTaskId?: string | null;
}

export interface MotzashSprintPayload {
  weekStartDate: string;
  hasActiveStudioProject: boolean;
  selectedTaskIds: string[];
  anchorTaskId: string | null;
  anchorMicroStep?: string;
  anchorDoneDefinition?: string;
  activateNow: boolean;
  sprintPlacements?: SprintSchedulePlacementInput[];
  midweekPocketPlacements?: MidweekPocketPlacementInput[];
  midweekSchoolPlacements?: MidweekSchoolPlacementInput[];
}

export interface SprintContextValue {
  asyncState: AsyncState<AppSnapshot>;
  settings: UserSettings;
  activeSprint: WeeklySprint | null;
  tasks: Task[];
  templates: RecurringTemplate[];
  parkingLot: ParkingLotItem[];
  focusSessions: FocusSession[];
  activeFocusSession: FocusSession | null;
  externalEvents: CalendarEvent[];
  nightLogs: NightLogEntry[];
  taskBank: TaskBankState;
  schoolPlans: Record<string, string[]>;
  calendarSync: CalendarSyncState;
  calendarBlockSyncIssue: CalendarBlockSyncIssue | null;
  hasCalendarConnectionHistory: boolean;
  cloudSync: CloudSyncState;
  isGoogleCalendarConfigured: boolean;
  googleClientId: string;
  googleClientIdSource: 'custom' | 'env' | 'none';
  userCalendars: GoogleCalendarSummary[];
  progress: SprintProgress;
  sprintCapacity: CapacitySummary;
  activeTask: Task | null;
  obligationOverrideActive: boolean;
  actionError: string | null;
  clearActionError: () => void;
  reload: () => Promise<void>;
  createTask: (input: CreateTaskInput) => Promise<Task>;
  updateTask: (taskId: string, patch: UpdateTaskInput) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  toggleTaskInSprint: (taskId: string) => Promise<void>;
  toggleTaskDone: (taskId: string) => Promise<void>;
  setActiveAnchorTask: (taskId: string) => Promise<void>;
  scheduleTaskBlock: (
    taskId: string,
    startIso: string,
    endIso: string,
  ) => Promise<void>;
  unscheduleTaskBlock: (taskId: string) => Promise<void>;
  splitStuckTask: (taskId: string) => Promise<void>;
  createTemplate: (
    input: Omit<RecurringTemplate, 'id' | 'user_id'>,
  ) => Promise<RecurringTemplate>;
  updateTemplate: (
    id: string,
    patch: Partial<Omit<RecurringTemplate, 'id' | 'user_id'>>,
  ) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;
  applyRecurringTemplatesToSprint: (sprintId?: string) => Promise<Task[]>;
  startOrUpdateMotzashSprint: (
    payload: MotzashSprintPayload,
  ) => Promise<WeeklySprint>;
  applySmartSprintPlan: (
    payload: ApplySmartSprintPlanPayload,
  ) => Promise<void>;
  toggleStudioProjectMode: (enabled: boolean) => Promise<void>;
  completeMondayWrapUp: () => Promise<{
    closedSprint: WeeklySprint;
    rolledOverCount: number;
    flaggedForSplitIds: string[];
  } | null>;
  startFocusSession: (
    taskId: string,
    plannedMinutesOverride?: number,
  ) => Promise<FocusSession | null>;
  pauseFocusSession: () => Promise<void>;
  resumeFocusSession: () => Promise<void>;
  extendFocusSession: () => Promise<void>;
  adjustFocusSessionMinutes: (deltaMinutes: number) => Promise<void>;
  recordFocusBreak: () => Promise<void>;
  toggleFocusFirstStepDone: () => Promise<void>;
  finishFocusSession: (
    outcome: FocusOutcome,
    actualMinutes: number,
  ) => Promise<void>;
  exitFocusTemporarily: () => Promise<void>;
  addParkingLotItem: (
    text: string,
    capturedDuringTaskId?: string | null,
  ) => Promise<void>;
  toggleParkingLotProcessed: (id: string) => Promise<void>;
  deleteParkingLotItem: (id: string) => Promise<void>;
  grantObligationOverride: () => void;
  revokeObligationOverride: () => void;
  saveGoogleClientId: (clientId: string) => void;
  refreshUserCalendars: () => Promise<void>;
  syncGoogleCalendar: (
    rangeStartIso?: string,
    rangeEndIso?: string,
  ) => Promise<void>;
  retryCalendarBlockSync: () => Promise<void>;
  uploadUnsyncedBlocks: () => Promise<{ uploaded: number; failed: number }>;
  syncWeeklyCalendarReminders: () => Promise<{
    ok: boolean;
    error?: string;
    disconnected?: boolean;
  }>;
  removeWeeklyCalendarReminders: () => Promise<{
    ok: boolean;
    error?: string;
    disconnected?: boolean;
  }>;
  syncCloudNow: () => Promise<void>;
  reconnectForCloudSync: () => Promise<void>;
  connectGoogleCalendar: () => Promise<void>;
  reconnectGoogleCalendar: () => Promise<void>;
  disconnectGoogleCalendar: () => void;
  addManualExternalEvent: (input: {
    title: string;
    start: string;
    end: string;
  }) => Promise<void>;
  deleteManualExternalEvent: (id: string) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  updateNightGuardSettings: (
    patch: Partial<NightGuardSettings>,
  ) => Promise<void>;
  logNightOutcome: (
    entry: Omit<NightLogEntry, 'closed_at'> & { closed_at?: string },
  ) => Promise<void>;
  syncNightGuardCalendarReminder: () => Promise<void>;
  removeNightGuardCalendarReminder: () => Promise<void>;
  activateNightGuardOverride: (
    mode: NightOverrideDuration,
    password: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  cancelNightGuardOverride: () => Promise<void>;
  loadExampleSprint: () => Promise<void>;
  hasSampleData: boolean;
  clearSampleData: () => Promise<void>;
  importBackup: (payload: BackupPayload) => Promise<void>;
  resetAllData: () => Promise<void>;
  addBankItem: (input: CreateBankItemInput) => Promise<TaskBankItem>;
  updateBankItem: (itemId: string, patch: UpdateBankItemInput) => Promise<void>;
  deleteBankItem: (itemId: string) => Promise<void>;
  hideBuiltinBankItem: (itemId: string) => Promise<void>;
  unhideBuiltinBankItem: (itemId: string) => Promise<void>;
  restoreHiddenBankItems: () => Promise<void>;
  addBankItemToTasks: (
    item: TaskBankItem,
    minutes?: number,
    includeInSprint?: boolean,
  ) => Promise<Task>;
  scheduleBankItem: (
    item: TaskBankItem,
    minutes?: number,
  ) => Promise<{ task: Task; slot: FreeSlotMatch | null }>;
  setSchoolPlan: (planKey: string, taskIds: string[]) => Promise<void>;
  addToSchoolPlan: (planKey: string, taskId: string) => Promise<void>;
  removeFromSchoolPlan: (planKey: string, taskId: string) => Promise<void>;
  reorderSchoolPlan: (
    planKey: string,
    fromIndex: number,
    toIndex: number,
  ) => Promise<void>;
}

const SprintContext = createContext<SprintContextValue | null>(null);
const WEEK_SUMMARY_SYNC_DEBOUNCE_MS = 1500;
const CLOUD_SYNC_PUSH_DEBOUNCE_MS = 1500;
const CLOUD_AUTO_PULL_MIN_INTERVAL_MS = 20_000;

interface CommitSnapshotOptions {
  markUserMutation?: boolean;
  skipCloudPush?: boolean;
}

function readLatestSnapshotFromStorage(): AppSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return validateAppSnapshot(parsed);
  } catch {
    return null;
  }
}

export interface UpdateTaskDeps {
  commitSnapshot: (
    updater: (prev: AppSnapshot) => AppSnapshot,
  ) => Promise<boolean>;
  getSnapshot: () => AppSnapshot;
  scheduleWeekSummarySync: () => void;
  calendarService?: Pick<
    typeof googleCalendarService,
    'isConnected' | 'wasPreviouslyConnected' | 'upsertSprintBlock'
  >;
}

export async function runUpdateTask(
  taskId: string,
  patch: UpdateTaskInput,
  deps: UpdateTaskDeps,
): Promise<void> {
  const calendarService = deps.calendarService ?? googleCalendarService;
  const nowIso = new Date().toISOString();
  const saved = await deps.commitSnapshot((prev) => ({
    ...prev,
    tasks: prev.tasks.map((task) =>
      task.id === taskId ? { ...task, ...patch, updated_at: nowIso } : task,
    ),
  }));
  if (!saved) {
    return;
  }

  const current = deps.getSnapshot();
  const updatedTask = current.tasks.find((task) => task.id === taskId);
  if (
    updatedTask?.google_event_id &&
    updatedTask.scheduled_start &&
    updatedTask.scheduled_end &&
    (calendarService.isConnected() || calendarService.wasPreviouslyConnected())
  ) {
    try {
      const eventId = await calendarService.upsertSprintBlock(
        updatedTask,
        current.settings.write_calendar_id,
      );
      if (eventId && eventId !== updatedTask.google_event_id) {
        const syncedAtIso = new Date().toISOString();
        await deps.commitSnapshot((prev) => ({
          ...prev,
          tasks: prev.tasks.map((task) =>
            task.id === taskId &&
            task.google_event_id === updatedTask.google_event_id
              ? { ...task, google_event_id: eventId, updated_at: syncedAtIso }
              : task,
          ),
        }));
      }
    } catch {
      // Non-blocking remote sprint block sync
    }
  }

  deps.scheduleWeekSummarySync();
}

export interface CalendarBlockSyncFailure {
  taskId: string;
  reason: string;
}

export interface CalendarBlockSyncIssue {
  message: string;
  failedTaskIds: string[];
  isDisconnected?: boolean;
}

export interface BatchCalendarSyncResult {
  uploaded: number;
  failed: number;
  failures: CalendarBlockSyncFailure[];
}

export interface SyncBatchCalendarBlocksDeps {
  commitSnapshot: (
    updater: (prev: AppSnapshot) => AppSnapshot,
  ) => Promise<boolean>;
  getSnapshot: () => AppSnapshot;
  setCalendarSync: (state: CalendarSyncState) => void;
  setCalendarBlockSyncIssue: (issue: CalendarBlockSyncIssue | null) => void;
  calendarService?: Pick<
    typeof googleCalendarService,
    | 'isConnected'
    | 'wasPreviouslyConnected'
    | 'trySilentRefresh'
    | 'deleteSprintBlock'
    | 'upsertSprintBlock'
    | 'getWriteCalendarId'
    | 'getSyncState'
  >;
}

export async function runSyncBatchCalendarBlocks(
  tasksToUpsert: Task[],
  eventIdsToDelete: string[],
  deps: SyncBatchCalendarBlocksDeps,
): Promise<BatchCalendarSyncResult> {
  const calendarService = deps.calendarService ?? googleCalendarService;
  const eligibleTasks = tasksToUpsert.filter(
    (task) =>
      Boolean(task.scheduled_start && task.scheduled_end) &&
      task.status !== 'done',
  );

  if (eligibleTasks.length === 0 && eventIdsToDelete.length === 0) {
    return { uploaded: 0, failed: 0, failures: [] };
  }

  let connected = calendarService.isConnected();
  if (!connected && calendarService.wasPreviouslyConnected()) {
    try {
      connected = await calendarService.trySilentRefresh();
    } catch {
      connected = false;
    }
  }

  if (!connected) {
    deps.setCalendarSync(calendarService.getSyncState());
    if (eligibleTasks.length > 0) {
      const failures: CalendarBlockSyncFailure[] = eligibleTasks.map((task) => ({
        taskId: task.id,
        reason: 'לא מחובר',
      }));
      deps.setCalendarBlockSyncIssue({
        message: formatCalendarBlockSyncErrorMessage(eligibleTasks.length, true),
        failedTaskIds: eligibleTasks.map((task) => task.id),
        isDisconnected: true,
      });
      return { uploaded: 0, failed: eligibleTasks.length, failures };
    }
    return { uploaded: 0, failed: 0, failures: [] };
  }

  const writeCalId = deps.getSnapshot().settings.write_calendar_id;
  for (const eventId of eventIdsToDelete) {
    try {
      await calendarService.deleteSprintBlock(eventId, writeCalId);
    } catch {
      // Non-blocking remote cleanup
    }
  }

  const updatedEventIds = new Map<string, string>();
  const failures: CalendarBlockSyncFailure[] = [];
  let uploaded = 0;

  for (const task of eligibleTasks) {
    try {
      const eventId = await calendarService.upsertSprintBlock(
        task,
        calendarService.getWriteCalendarId() ?? writeCalId,
      );
      uploaded += 1;
      if (eventId && eventId !== task.google_event_id) {
        updatedEventIds.set(task.id, eventId);
      }
    } catch (error) {
      failures.push({
        taskId: task.id,
        reason:
          error instanceof Error ? error.message : 'שגיאה בסנכרון הבלוק ליומן',
      });
    }
  }

  deps.setCalendarSync(calendarService.getSyncState());
  const syncedWriteCalId = calendarService.getWriteCalendarId();
  if (
    updatedEventIds.size > 0 ||
    (syncedWriteCalId && syncedWriteCalId !== writeCalId)
  ) {
    const syncedAtIso = new Date().toISOString();
    await deps.commitSnapshot((prev) => ({
      ...prev,
      settings:
        syncedWriteCalId && syncedWriteCalId !== prev.settings.write_calendar_id
          ? { ...prev.settings, write_calendar_id: syncedWriteCalId }
          : prev.settings,
      tasks:
        updatedEventIds.size > 0
          ? prev.tasks.map((task) => {
              const newEventId = updatedEventIds.get(task.id);
              return newEventId
                ? { ...task, google_event_id: newEventId, updated_at: syncedAtIso }
                : task;
            })
          : prev.tasks,
    }));
  }

  if (failures.length === 0) {
    deps.setCalendarBlockSyncIssue(null);
  } else {
    const disconnectedAfter = !calendarService.isConnected();
    deps.setCalendarBlockSyncIssue({
      message: formatCalendarBlockSyncErrorMessage(
        failures.length,
        disconnectedAfter,
      ),
      failedTaskIds: failures.map((item) => item.taskId),
      isDisconnected: disconnectedAfter,
    });
  }

  return { uploaded, failed: failures.length, failures };
}

function createId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function SprintProvider({ children }: { children: ReactNode }) {
  const repoRef = useRef<DataRepository>(new LocalStorageRepository());
  const [asyncState, setAsyncState] = useState<AsyncState<AppSnapshot>>({
    status: 'loading',
    data: createEmptySnapshot(),
    error: null,
  });
  const snapshotRef = useRef<AppSnapshot>(asyncState.data);
  snapshotRef.current = asyncState.data;

  const [calendarSync, setCalendarSync] = useState<CalendarSyncState>(() =>
    googleCalendarService.getSyncState(),
  );
  const [googleClientId, setGoogleClientId] = useState<string>(() =>
    googleCalendarService.getClientId(),
  );
  const [googleClientIdSource, setGoogleClientIdSource] = useState<
    'custom' | 'env' | 'none'
  >(() => googleCalendarService.getClientIdSource());
  const [userCalendars, setUserCalendars] = useState<GoogleCalendarSummary[]>(
    [],
  );
  const [cloudSync, setCloudSync] = useState<CloudSyncState>(() => ({
    status:
      googleCalendarService.isConnected() ||
      googleCalendarService.wasPreviouslyConnected()
        ? 'idle'
        : 'disconnected',
    last_synced_at: null,
    error_message: null,
  }));
  const syncOnInitRef = useRef<(() => Promise<void>) | null>(null);
  const cloudSyncRef = useRef<((force?: boolean) => Promise<void>) | null>(null);
  const cloudPushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCloudPushUpdatedAtRef = useRef<string | null>(null);
  const cloudFileIdRef = useRef<string | null>(null);
  const cloudSyncInFlightRef = useRef<boolean>(false);
  const lastAutoCloudPullMsRef = useRef<number>(0);
  const lastLocalUpdatedAtRef = useRef<string | null>(
    loadLocalSnapshotMeta().updatedAt,
  );
  const weekSummaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWeekSummarySprintRef = useRef<WeeklySprint | null>(null);
  const pendingWeekSummaryRef = useRef<boolean>(false);
  const [obligationOverrideActive, setObligationOverrideActive] =
    useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [calendarBlockSyncIssue, setCalendarBlockSyncIssue] =
    useState<CalendarBlockSyncIssue | null>(null);

  const runWeekSummarySyncNow = useCallback(() => {
    if (weekSummaryTimerRef.current !== null) {
      clearTimeout(weekSummaryTimerRef.current);
      weekSummaryTimerRef.current = null;
    }
    const pendingOverride = pendingWeekSummarySprintRef.current;
    pendingWeekSummarySprintRef.current = null;
    pendingWeekSummaryRef.current = false;
    if (
      !googleCalendarService.isConnected() &&
      !googleCalendarService.wasPreviouslyConnected()
    ) {
      return;
    }
    const current = snapshotRef.current;
    const targetSprint = pendingOverride ?? current.activeSprint;
    if (!targetSprint) {
      return;
    }
    const schoolPlanTaskIds = new Set<string>();
    for (const ids of Object.values(current.schoolPlans ?? {})) {
      for (const id of ids) {
        schoolPlanTaskIds.add(id);
      }
    }
    const sprintTasks = current.tasks.filter(
      (task) =>
        isTaskInWeekSummary(task, targetSprint) ||
        schoolPlanTaskIds.has(task.id),
    );
    void googleCalendarService
      .upsertWeekSummary(
        targetSprint,
        sprintTasks,
        current.settings.write_calendar_id,
        current.schoolPlans,
      )
      .catch(() => {
        // Non-blocking remote week summary sync
      });
  }, []);

  const scheduleWeekSummarySync = useCallback(
    (sprintOverride?: WeeklySprint | null) => {
      if (sprintOverride) {
        pendingWeekSummarySprintRef.current = sprintOverride;
      } else if (snapshotRef.current.activeSprint) {
        pendingWeekSummarySprintRef.current = null;
      }
      pendingWeekSummaryRef.current = true;
      if (weekSummaryTimerRef.current !== null) {
        clearTimeout(weekSummaryTimerRef.current);
      }
      weekSummaryTimerRef.current = setTimeout(() => {
        runWeekSummarySyncNow();
      }, WEEK_SUMMARY_SYNC_DEBOUNCE_MS);
    },
    [runWeekSummarySyncNow],
  );

  const pushSnapshotToCloud = useCallback(
    async (
      targetSnapshot: AppSnapshot,
      updatedAt: string,
      options?: { keepalive?: boolean },
    ) => {
      if (
        !googleCalendarService.isConnected() &&
        !googleCalendarService.wasPreviouslyConnected()
      ) {
        setCloudSync({
          status: 'disconnected',
          last_synced_at: null,
          error_message: null,
        });
        return;
      }

      const scopeStatus = googleCalendarService.hasDriveAppDataScope();
      if (scopeStatus === false) {
        setCloudSync((prev) => ({
          status: 'needs_scope',
          last_synced_at: prev.last_synced_at,
          error_message:
            'נדרש חיבור מחדש ל-Google כדי לאשר סנכרון נתונים פרטי בין מכשירים.',
        }));
        return;
      }

      const accessToken = await googleCalendarService.getValidAccessToken();
      if (!accessToken) {
        setCloudSync((prev) => ({
          status: 'needs_scope',
          last_synced_at: prev.last_synced_at,
          error_message:
            'החיבור ל-Google פג. התחבר מחדש כדי לסנכרן בין מכשירים.',
        }));
        return;
      }

      setCloudSync((prev) => ({
        ...prev,
        status: 'syncing',
        error_message: null,
      }));

      const envelope = {
        schemaVersion: 1 as const,
        updatedAt,
        deviceId: getOrCreateDeviceId(),
        snapshot: stripTransientCalendarEvents(targetSnapshot),
      };

      const uploadRes = await uploadCloudState(
        accessToken,
        envelope,
        cloudFileIdRef.current,
        fetch,
        options,
      );
      if (!uploadRes.ok) {
        setCloudSync((prev) => ({
          status: uploadRes.kind,
          last_synced_at: prev.last_synced_at,
          error_message: uploadRes.message,
        }));
        return;
      }
      cloudFileIdRef.current = uploadRes.data;
      setCloudSync({
        status: 'synced',
        last_synced_at: updatedAt,
        error_message: null,
      });
    },
    [],
  );

  const scheduleCloudPush = useCallback(
    (updatedAt: string) => {
      if (
        !googleCalendarService.isConnected() &&
        !googleCalendarService.wasPreviouslyConnected()
      ) {
        return;
      }
      pendingCloudPushUpdatedAtRef.current = updatedAt;
      if (cloudPushTimerRef.current !== null) {
        clearTimeout(cloudPushTimerRef.current);
      }
      cloudPushTimerRef.current = setTimeout(() => {
        cloudPushTimerRef.current = null;
        const pendingUpdatedAt = pendingCloudPushUpdatedAtRef.current ?? updatedAt;
        pendingCloudPushUpdatedAtRef.current = null;
        if (isSnapshotEffectivelyEmpty(snapshotRef.current)) {
          return;
        }
        void pushSnapshotToCloud(snapshotRef.current, pendingUpdatedAt);
      }, CLOUD_SYNC_PUSH_DEBOUNCE_MS);
    },
    [pushSnapshotToCloud],
  );

  const flushPendingSyncs = useCallback(
    (options?: { keepalive?: boolean }) => {
      if (
        cloudPushTimerRef.current !== null ||
        pendingCloudPushUpdatedAtRef.current !== null
      ) {
        if (cloudPushTimerRef.current !== null) {
          clearTimeout(cloudPushTimerRef.current);
          cloudPushTimerRef.current = null;
        }
        const updatedAt = pendingCloudPushUpdatedAtRef.current;
        pendingCloudPushUpdatedAtRef.current = null;
        if (updatedAt && !isSnapshotEffectivelyEmpty(snapshotRef.current)) {
          void pushSnapshotToCloud(snapshotRef.current, updatedAt, {
            keepalive: options?.keepalive ?? true,
          });
        }
      }
      if (
        weekSummaryTimerRef.current !== null ||
        pendingWeekSummaryRef.current
      ) {
        runWeekSummarySyncNow();
      }
    },
    [pushSnapshotToCloud, runWeekSummarySyncNow],
  );

  const reconcileFromDiskIfNewer = useCallback(() => {
    const diskUpdatedAt = loadLocalSnapshotMeta().updatedAt;
    if (!diskUpdatedAt) {
      return;
    }
    const lastKnown = lastLocalUpdatedAtRef.current;
    if (lastKnown === diskUpdatedAt) {
      return;
    }
    const diskMs = Date.parse(diskUpdatedAt);
    const knownMs = lastKnown ? Date.parse(lastKnown) : NaN;
    const isNewer =
      !Number.isNaN(diskMs) && (Number.isNaN(knownMs) || diskMs > knownMs);
    if (!isNewer) {
      return;
    }
    const diskSnapshot = readLatestSnapshotFromStorage();
    if (!diskSnapshot) {
      return;
    }
    const merged = mergeLocalCalendarCache(diskSnapshot, snapshotRef.current);
    snapshotRef.current = merged;
    lastLocalUpdatedAtRef.current = diskUpdatedAt;
    setAsyncState({ status: 'success', data: merged, error: null });
  }, []);

  const syncCloudBidirectional = useCallback(
    async (force = false): Promise<void> => {
      if (
        !googleCalendarService.isConnected() &&
        !googleCalendarService.wasPreviouslyConnected()
      ) {
        setCloudSync({
          status: 'disconnected',
          last_synced_at: null,
          error_message: null,
        });
        return;
      }

      if (cloudSyncInFlightRef.current) {
        return;
      }

      const nowMs = Date.now();
      if (
        !force &&
        nowMs - lastAutoCloudPullMsRef.current < CLOUD_AUTO_PULL_MIN_INTERVAL_MS
      ) {
        return;
      }

      const scopeStatus = googleCalendarService.hasDriveAppDataScope();
      if (scopeStatus === false) {
        setCloudSync((prev) => ({
          status: 'needs_scope',
          last_synced_at: prev.last_synced_at,
          error_message:
            'נדרש חיבור מחדש ל-Google כדי לאשר סנכרון נתונים פרטי בין מכשירים.',
        }));
        return;
      }

      cloudSyncInFlightRef.current = true;
      lastAutoCloudPullMsRef.current = nowMs;

      try {
        const accessToken = await googleCalendarService.getValidAccessToken();
        if (!accessToken) {
          setCloudSync((prev) => ({
            status: googleCalendarService.wasPreviouslyConnected()
              ? 'needs_scope'
              : 'disconnected',
            last_synced_at: prev.last_synced_at,
            error_message: googleCalendarService.wasPreviouslyConnected()
              ? 'החיבור ל-Google פג. התחבר מחדש כדי לסנכרן בין מכשירים.'
              : null,
          }));
          return;
        }

        setCloudSync((prev) => ({
          ...prev,
          status: 'syncing',
          error_message: null,
        }));

        const downloaded = await downloadCloudState(accessToken);
        if (!downloaded.ok) {
          setCloudSync((prev) => ({
            status: downloaded.kind,
            last_synced_at: prev.last_synced_at,
            error_message: downloaded.message,
          }));
          return;
        }

        cloudFileIdRef.current = downloaded.data.fileId;
        const remoteEnvelope = downloaded.data.envelope;
        const localSnapshot = snapshotRef.current;
        const localMeta = loadLocalSnapshotMeta();

        const action = decideCloudSyncAction({
          localSnapshot,
          localUpdatedAt: localMeta.updatedAt,
          remoteEnvelope,
        });

        if (action === 'pull' && remoteEnvelope) {
          const merged = mergeLocalCalendarCache(
            remoteEnvelope.snapshot,
            localSnapshot,
          );
          snapshotRef.current = merged;
          setAsyncState({ status: 'success', data: merged, error: null });
          await repoRef.current.saveSnapshot(merged);
          saveLocalSnapshotMeta(remoteEnvelope.updatedAt);
          lastLocalUpdatedAtRef.current = remoteEnvelope.updatedAt;
          setCloudSync({
            status: 'synced',
            last_synced_at: remoteEnvelope.updatedAt,
            error_message: null,
          });
          return;
        }

        if (action === 'push') {
          const updatedAt = localMeta.updatedAt ?? new Date().toISOString();
          saveLocalSnapshotMeta(updatedAt);
          lastLocalUpdatedAtRef.current = updatedAt;
          await pushSnapshotToCloud(localSnapshot, updatedAt);
          return;
        }

        setCloudSync({
          status: 'synced',
          last_synced_at: remoteEnvelope?.updatedAt ?? localMeta.updatedAt,
          error_message: null,
        });
      } catch {
        setCloudSync((prev) => ({
          status: 'error',
          last_synced_at: prev.last_synced_at,
          error_message: 'שגיאה בסנכרון הענן מול Google Drive.',
        }));
      } finally {
        cloudSyncInFlightRef.current = false;
      }
    },
    [pushSnapshotToCloud],
  );

  cloudSyncRef.current = syncCloudBidirectional;

  const syncCloudNow = useCallback(async (): Promise<void> => {
    await syncCloudBidirectional(true);
  }, [syncCloudBidirectional]);

  useEffect(() => {
    return () => {
      if (weekSummaryTimerRef.current !== null) {
        clearTimeout(weekSummaryTimerRef.current);
        weekSummaryTimerRef.current = null;
      }
      if (cloudPushTimerRef.current !== null) {
        clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = null;
      }
      pendingCloudPushUpdatedAtRef.current = null;
      pendingWeekSummarySprintRef.current = null;
      pendingWeekSummaryRef.current = false;
    };
  }, []);

  // Flush pending syncs on hide/pagehide & reconcile newer disk snapshots on wake/storage
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) {
        return;
      }
      try {
        const parsed = JSON.parse(event.newValue) as unknown;
        const validated = validateAppSnapshot(parsed);
        if (validated) {
          const merged = mergeLocalCalendarCache(validated, snapshotRef.current);
          snapshotRef.current = merged;
          lastLocalUpdatedAtRef.current = loadLocalSnapshotMeta().updatedAt;
          setAsyncState({ status: 'success', data: merged, error: null });
        }
      } catch {
        // Ignore malformed cross-tab payload
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSyncs({ keepalive: true });
      } else if (document.visibilityState === 'visible') {
        reconcileFromDiskIfNewer();
      }
    };
    const handlePageHide = () => {
      flushPendingSyncs({ keepalive: true });
    };
    const handleWakeReconcile = () => {
      reconcileFromDiskIfNewer();
    };

    window.addEventListener('storage', handleStorageChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('resume', handleWakeReconcile);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handleWakeReconcile);
    window.addEventListener('focus', handleWakeReconcile);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('resume', handleWakeReconcile);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handleWakeReconcile);
      window.removeEventListener('focus', handleWakeReconcile);
    };
  }, [flushPendingSyncs, reconcileFromDiskIfNewer]);

  const clearActionError = useCallback(() => {
    setActionError(null);
  }, []);

  const refreshUserCalendars = useCallback(async (): Promise<void> => {
    if (!googleCalendarService.isConnected()) {
      setUserCalendars([]);
      return;
    }
    try {
      const calendars = await googleCalendarService.listUserCalendars();
      setUserCalendars(calendars);
    } catch {
      // Non-blocking calendar list fetch
    }
  }, []);

  const saveGoogleClientId = useCallback(
    (clientId: string): void => {
      googleCalendarService.setCustomClientId(clientId);
      setGoogleClientId(googleCalendarService.getClientId());
      setGoogleClientIdSource(googleCalendarService.getClientIdSource());
      setCalendarSync(googleCalendarService.getSyncState());
      clearActionError();
    },
    [clearActionError],
  );

  const reload = useCallback(async () => {
    setAsyncState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const repo = resolveRepository();
      repoRef.current = repo;
      const loaded = await repo.loadSnapshot();

      googleCalendarService.reloadFromStorage();
      googleCalendarService.preloadGisScript();

      // If Google Calendar was previously connected, ensure cached events are available immediately
      let hydrated = loaded;
      if (googleCalendarService.wasPreviouslyConnected()) {
        const hasGoogleInSnapshot = loaded.externalEvents.some(
          (ev) => ev.calendar_id !== 'manual',
        );
        if (!hasGoogleInSnapshot) {
          const cached = googleCalendarService.getCachedEvents();
          if (cached.events.length > 0) {
            const manualEvents = loaded.externalEvents.filter(
              (ev) => ev.calendar_id === 'manual',
            );
            hydrated = {
              ...loaded,
              externalEvents: [...manualEvents, ...cached.events],
            };
          }
        }
      }

      snapshotRef.current = hydrated;
      lastLocalUpdatedAtRef.current = loadLocalSnapshotMeta().updatedAt;
      setAsyncState({ status: 'success', data: hydrated, error: null });
      setGoogleClientId(googleCalendarService.getClientId());
      setGoogleClientIdSource(googleCalendarService.getClientIdSource());
      setCalendarSync(googleCalendarService.getSyncState());
      if (googleCalendarService.isConnected()) {
        void refreshUserCalendars();
        void syncOnInitRef.current?.();
        void cloudSyncRef.current?.(true);
      } else if (
        googleCalendarService.wasPreviouslyConnected() &&
        googleCalendarService.isConfigured()
      ) {
        setUserCalendars([]);
        void syncOnInitRef.current?.();
        void cloudSyncRef.current?.(true);
      } else {
        setUserCalendars([]);
        setCloudSync({
          status: 'disconnected',
          last_synced_at: null,
          error_message: null,
        });
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'לא הצלחנו לטעון את נתוני הספרינט.';
      setAsyncState((prev) => ({
        status: 'error',
        data: prev.data,
        error: message,
      }));
    }
  }, [refreshUserCalendars]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const commitSnapshot = useCallback(
    async (
      updater: (prev: AppSnapshot) => AppSnapshot,
      fallbackMessage = 'אירעה שגיאה בשמירת השינוי.',
      options?: CommitSnapshotOptions,
    ): Promise<boolean> => {
      const markUserMutation = options?.markUserMutation ?? true;
      const skipCloudPush = options?.skipCloudPush ?? !markUserMutation;
      const latestFromDisk = !markUserMutation
        ? readLatestSnapshotFromStorage()
        : null;
      const baseSnapshot = latestFromDisk ?? snapshotRef.current;
      const previous = snapshotRef.current;
      const next = updater(baseSnapshot);
      snapshotRef.current = next;
      setAsyncState({ status: 'success', data: next, error: null });
      setActionError(null);

      try {
        await repoRef.current.saveSnapshot(next);
        if (markUserMutation) {
          const updatedAt = new Date().toISOString();
          saveLocalSnapshotMeta(updatedAt);
          lastLocalUpdatedAtRef.current = updatedAt;
          if (!skipCloudPush) {
            scheduleCloudPush(updatedAt);
          }
        }
        return true;
      } catch (error) {
        snapshotRef.current = previous;
        setAsyncState({ status: 'success', data: previous, error: null });
        const message =
          error instanceof Error ? error.message : fallbackMessage;
        setActionError(message);
        return false;
      }
    },
    [scheduleCloudPush],
  );

  const createTask = useCallback(
    async (input: CreateTaskInput): Promise<Task> => {
      const title = input.title.trim();
      if (!title) {
        const msg = 'יש להזין שם משימה לפני השמירה.';
        setActionError(msg);
        throw new Error(msg);
      }

      const nowIso = new Date().toISOString();
      const targetSprintId =
        input.sprint_id !== undefined ? input.sprint_id : null;
      const newTask: Task = {
        id: createId(),
        user_id: snapshotRef.current.settings.user_id,
        sprint_id: targetSprintId,
        title,
        hat: input.hat,
        tier: input.tier,
        energy_slot: input.energy_slot,
        done_definition:
          input.done_definition.trim() ||
          'מספיק טוב (80%) – תוצר מוכן לשימוש',
        first_micro_step:
          input.first_micro_step.trim() ||
          'פתיחת קובץ העבודה והכנת צעד ראשון (2 דק\')',
        estimated_minutes: Math.max(5, Math.round(input.estimated_minutes)),
        actual_minutes: 0,
        status: targetSprintId ? 'planned' : 'backlog',
        rollover_count: 0,
        scheduled_start: input.scheduled_start ?? null,
        scheduled_end: input.scheduled_end ?? null,
        google_event_id: null,
        created_at: nowIso,
        updated_at: nowIso,
        ...(input.due_date !== undefined ? { due_date: input.due_date } : {}),
        ...(input.class_tag?.trim() ? { class_tag: input.class_tag.trim() } : {}),
        ...(input.location ? { location: input.location } : {}),
      };

      const saved = await commitSnapshot((prev) => ({
        ...prev,
        tasks: [...prev.tasks, newTask],
      }));
      if (saved) {
        scheduleWeekSummarySync();
      }
      return newTask;
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const updateTask = useCallback(
    async (taskId: string, patch: UpdateTaskInput): Promise<void> => {
      await runUpdateTask(taskId, patch, {
        commitSnapshot,
        getSnapshot: () => snapshotRef.current,
        scheduleWeekSummarySync,
      });
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const deleteTask = useCallback(
    async (taskId: string): Promise<void> => {
      const existing = snapshotRef.current.tasks.find((t) => t.id === taskId);
      if (existing?.google_event_id && googleCalendarService.isConnected()) {
        try {
          await googleCalendarService.deleteSprintBlock(
            existing.google_event_id,
            snapshotRef.current.settings.write_calendar_id,
          );
        } catch {
          // Non-blocking remote cleanup
        }
      }

      const prevActiveFocusSession = snapshotRef.current.activeFocusSession;
      const saved = await commitSnapshot((prev) => {
        const nextSchoolPlans: Record<string, string[]> = {};
        for (const [key, ids] of Object.entries(prev.schoolPlans ?? {})) {
          const filtered = ids.filter((id) => id !== taskId);
          if (filtered.length > 0) {
            nextSchoolPlans[key] = filtered;
          }
        }
        return {
          ...prev,
          tasks: prev.tasks.filter((task) => task.id !== taskId),
          activeSprint:
            prev.activeSprint?.anchor_task_id === taskId
              ? { ...prev.activeSprint, anchor_task_id: null }
              : prev.activeSprint,
          activeFocusSession:
            prev.activeFocusSession?.task_id === taskId
              ? null
              : prev.activeFocusSession,
          schoolPlans: nextSchoolPlans,
        };
      });
      if (saved) {
        if (prevActiveFocusSession?.task_id === taskId) {
          syncFocusPushForTransition(prevActiveFocusSession, null, '');
        }
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const toggleTaskInSprint = useCallback(
    async (taskId: string): Promise<void> => {
      const nowIso = new Date().toISOString();
      const saved = await commitSnapshot((prev) => {
        let sprint = prev.activeSprint;
        if (!sprint) {
          sprint = {
            id: createId(),
            user_id: prev.settings.user_id,
            week_start_date: getUpcomingSundayIso(),
            status: 'planning',
            has_active_studio_project: false,
            anchor_task_id: null,
            motzash_completed_at: null,
            completed_at: null,
          };
        }

        const target = prev.tasks.find((t) => t.id === taskId);
        if (!target) {
          return prev;
        }

        const isInSprint = target.sprint_id === sprint.id;
        const updatedTasks = prev.tasks.map((task) => {
          if (task.id !== taskId) {
            return task;
          }
          if (isInSprint) {
            return {
              ...task,
              sprint_id: null,
              status: task.status === 'done' ? ('done' as const) : ('backlog' as const),
              scheduled_start: null,
              scheduled_end: null,
              google_event_id: null,
              updated_at: nowIso,
            };
          }
          return {
            ...task,
            sprint_id: sprint.id,
            status: task.status === 'done' ? ('done' as const) : ('planned' as const),
            updated_at: nowIso,
          };
        });

        const updatedSprint: WeeklySprint =
          isInSprint && sprint.anchor_task_id === taskId
            ? { ...sprint, anchor_task_id: null }
            : sprint;

        return {
          ...prev,
          activeSprint: updatedSprint,
          tasks: updatedTasks,
        };
      });
      if (saved) {
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const toggleTaskDone = useCallback(
    async (taskId: string): Promise<void> => {
      const nowIso = new Date().toISOString();
      const saved = await commitSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((task) => {
          if (task.id !== taskId) {
            return task;
          }
          const nextDone = task.status !== 'done';
          const nextStatus = nextDone
            ? 'done'
            : task.sprint_id
              ? 'planned'
              : 'backlog';
          return {
            ...task,
            status: nextStatus,
            updated_at: nowIso,
          };
        }),
      }));
      if (saved) {
        const updatedTask = snapshotRef.current.tasks.find(
          (task) => task.id === taskId,
        );
        if (updatedTask?.google_event_id && googleCalendarService.isConnected()) {
          try {
            await googleCalendarService.updateSprintBlockStatus(
              updatedTask,
              snapshotRef.current.settings.write_calendar_id,
            );
          } catch {
            // Non-blocking remote block status sync
          }
        }
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const setActiveAnchorTask = useCallback(
    async (taskId: string): Promise<void> => {
      const nowIso = new Date().toISOString();
      const saved = await commitSnapshot((prev) => {
        if (!prev.activeSprint) {
          return prev;
        }
        const sprintId = prev.activeSprint.id;
        return {
          ...prev,
          activeSprint: {
            ...prev.activeSprint,
            anchor_task_id: taskId,
          },
          tasks: prev.tasks.map((task) =>
            task.id === taskId && task.sprint_id === null
              ? {
                  ...task,
                  sprint_id: sprintId,
                  status: task.status === 'done' ? 'done' : 'planned',
                  updated_at: nowIso,
                }
              : task,
          ),
        };
      });
      if (saved) {
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const scheduleTaskBlock = useCallback(
    async (
      taskId: string,
      startIso: string,
      endIso: string,
    ): Promise<void> => {
      const current = snapshotRef.current;
      const task = current.tasks.find((t) => t.id === taskId);
      if (!task) {
        return;
      }

      const startMs = new Date(startIso).getTime();
      const endMs = new Date(endIso).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        setActionError('טווח השעות שנבחר לשיבוץ אינו תקין.');
        return;
      }

      const dayOfWeek = new Date(startMs).getDay();
      const isSprintDay = dayOfWeek === 0 || dayOfWeek === 1;

      const startMinutes = parseTimeToMinutes(formatTime24h(startIso));
      const peakStart = parseTimeToMinutes(current.settings.morning_peak_start);
      const peakEnd = parseTimeToMinutes(current.settings.morning_peak_end);
      const isInMorningPeak =
        startMinutes >= peakStart && startMinutes < peakEnd;

      if (isSprintDay && isInMorningPeak) {
        const slotCheck = canScheduleTaskInSlot(task, 'morning_peak');
        if (!slotCheck.allowed) {
          setActionError(
            slotCheck.reason ??
              'משימת בית וסידורים לא יכולה להשתבץ בחלון הבוקר.',
          );
          return;
        }
      }

      const showGoogleEvents =
        googleCalendarService.isConnected() ||
        googleCalendarService.wasPreviouslyConnected();
      const activeExternalEvents = current.externalEvents.filter(
        (ev) => ev.calendar_id === 'manual' || showGoogleEvents,
      );
      const targetDateIso = getEventLocalDateIso(startIso);
      const scheduleBusy = buildScheduleBusyEventsForDate(
        targetDateIso,
        current.settings,
      );
      const conflicting = [...scheduleBusy, ...activeExternalEvents].find(
        (ev) => {
          const evStart = new Date(ev.start).getTime();
          const evEnd = new Date(ev.end).getTime();
          return intervalsOverlap(startMs, endMs, evStart, evEnd);
        },
      );
      if (conflicting) {
        setActionError(
          `קיימת התנגשות עם האירוע הנעול "${conflicting.title}".`,
        );
        return;
      }

      const nowIso = new Date().toISOString();
      let updatedTask: Task = {
        ...task,
        sprint_id: isSprintDay
          ? (task.sprint_id ?? current.activeSprint?.id ?? null)
          : task.sprint_id,
        status:
          isSprintDay && task.status === 'backlog' && current.activeSprint
            ? 'planned'
            : task.status,
        scheduled_start: startIso,
        scheduled_end: endIso,
        updated_at: nowIso,
      };

      let isConnectedForBlock = googleCalendarService.isConnected();
      if (!isConnectedForBlock && googleCalendarService.wasPreviouslyConnected()) {
        try {
          isConnectedForBlock = await googleCalendarService.trySilentRefresh();
        } catch {
          isConnectedForBlock = false;
        }
      }

      if (isConnectedForBlock) {
        try {
          const eventId = await googleCalendarService.upsertSprintBlock(
            updatedTask,
            current.settings.write_calendar_id,
          );
          updatedTask = {
            ...updatedTask,
            google_event_id: eventId,
          };
          setCalendarSync(googleCalendarService.getSyncState());
          setCalendarBlockSyncIssue((prev) => {
            if (!prev) return null;
            const remaining = prev.failedTaskIds.filter(
              (id) => id !== updatedTask.id,
            );
            if (remaining.length === 0) return null;
            return {
              ...prev,
              failedTaskIds: remaining,
              message: formatCalendarBlockSyncErrorMessage(
                remaining.length,
                Boolean(prev.isDisconnected),
              ),
            };
          });
        } catch {
          setCalendarSync(googleCalendarService.getSyncState());
          const disconnectedAfter = !googleCalendarService.isConnected();
          setCalendarBlockSyncIssue((prev) => {
            const nextIds = Array.from(
              new Set([...(prev?.failedTaskIds ?? []), updatedTask.id]),
            );
            return {
              message: formatCalendarBlockSyncErrorMessage(
                nextIds.length,
                disconnectedAfter,
              ),
              failedTaskIds: nextIds,
              isDisconnected: disconnectedAfter,
            };
          });
        }
      } else {
        setCalendarSync(googleCalendarService.getSyncState());
        setCalendarBlockSyncIssue((prev) => {
          const nextIds = Array.from(
            new Set([...(prev?.failedTaskIds ?? []), updatedTask.id]),
          );
          return {
            message:
              nextIds.length === 1
                ? 'הבלוק נשמר מקומית בלבד — היומן לא מחובר.'
                : formatCalendarBlockSyncErrorMessage(nextIds.length, true),
            failedTaskIds: nextIds,
            isDisconnected: true,
          };
        });
      }

      const syncedWriteCalId = googleCalendarService.getWriteCalendarId();
      const saved = await commitSnapshot((prev) => ({
        ...prev,
        settings:
          syncedWriteCalId &&
          syncedWriteCalId !== prev.settings.write_calendar_id
            ? { ...prev.settings, write_calendar_id: syncedWriteCalId }
            : prev.settings,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
      }));
      if (saved) {
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const unscheduleTaskBlock = useCallback(
    async (taskId: string): Promise<void> => {
      const current = snapshotRef.current;
      const existing = current.tasks.find((t) => t.id === taskId);
      if (!existing) {
        return;
      }

      if (existing.google_event_id && googleCalendarService.isConnected()) {
        try {
          await googleCalendarService.deleteSprintBlock(
            existing.google_event_id,
            current.settings.write_calendar_id,
          );
        } catch {
          // Local unschedule proceeds safely
        }
      }

      const nowIso = new Date().toISOString();
      const saved = await commitSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                scheduled_start: null,
                scheduled_end: null,
                google_event_id: null,
                updated_at: nowIso,
              }
            : t,
        ),
      }));
      if (saved) {
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const splitStuckTask = useCallback(
    async (taskId: string): Promise<void> => {
      const nowIso = new Date().toISOString();
      const saved = await commitSnapshot((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        if (!target) {
          return prev;
        }
        const [firstPart, secondPart] = splitTaskIntoTwo(
          target,
          nowIso,
          createId,
        );
        const nextTasks: Task[] = [];
        for (const task of prev.tasks) {
          if (task.id === taskId) {
            nextTasks.push(firstPart, secondPart);
          } else {
            nextTasks.push(task);
          }
        }
        return {
          ...prev,
          tasks: nextTasks,
          activeSprint:
            prev.activeSprint?.anchor_task_id === taskId
              ? { ...prev.activeSprint, anchor_task_id: null }
              : prev.activeSprint,
        };
      });
      if (saved) {
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const createTemplate = useCallback(
    async (
      input: Omit<RecurringTemplate, 'id' | 'user_id'>,
    ): Promise<RecurringTemplate> => {
      const template: RecurringTemplate = {
        ...input,
        id: createId(),
        user_id: snapshotRef.current.settings.user_id,
        title: input.title.trim(),
      };
      await commitSnapshot((prev) => ({
        ...prev,
        templates: [...prev.templates, template],
      }));
      return template;
    },
    [commitSnapshot],
  );

  const updateTemplate = useCallback(
    async (
      id: string,
      patch: Partial<Omit<RecurringTemplate, 'id' | 'user_id'>>,
    ): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        templates: prev.templates.map((tpl) =>
          tpl.id === id ? { ...tpl, ...patch } : tpl,
        ),
      }));
    },
    [commitSnapshot],
  );

  const deleteTemplate = useCallback(
    async (id: string): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        templates: prev.templates.filter((tpl) => tpl.id !== id),
      }));
    },
    [commitSnapshot],
  );

  const applyRecurringTemplatesToSprint = useCallback(
    async (sprintId?: string): Promise<Task[]> => {
      const nowIso = new Date().toISOString();
      let createdTasks: Task[] = [];

      const saved = await commitSnapshot((prev) => {
        let targetSprint = prev.activeSprint;
        if (!targetSprint) {
          targetSprint = {
            id: sprintId ?? createId(),
            user_id: prev.settings.user_id,
            week_start_date: getUpcomingSundayIso(),
            status: 'planning',
            has_active_studio_project: false,
            anchor_task_id: null,
            motzash_completed_at: null,
            completed_at: null,
          };
        }
        const resolvedSprintId = sprintId ?? targetSprint.id;
        createdTasks = instantiateTasksFromTemplates(
          prev.templates,
          prev.tasks,
          resolvedSprintId,
          prev.settings.user_id,
          nowIso,
          createId,
        );
        if (createdTasks.length === 0 && prev.activeSprint) {
          return prev;
        }
        return {
          ...prev,
          activeSprint: targetSprint,
          tasks: [...prev.tasks, ...createdTasks],
        };
      });

      if (saved) {
        scheduleWeekSummarySync();
      }
      return createdTasks;
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const syncBatchCalendarBlocks = useCallback(
    async (
      tasksToUpsert: Task[],
      eventIdsToDelete: string[],
    ): Promise<BatchCalendarSyncResult> =>
      runSyncBatchCalendarBlocks(tasksToUpsert, eventIdsToDelete, {
        commitSnapshot,
        getSnapshot: () => snapshotRef.current,
        setCalendarSync,
        setCalendarBlockSyncIssue,
      }),
    [commitSnapshot],
  );

  const uploadUnsyncedBlocks = useCallback(async (): Promise<{
    uploaded: number;
    failed: number;
  }> => {
    const unsynced = getUnsyncedScheduledTasks(
      snapshotRef.current.tasks,
      new Date(),
    );
    if (unsynced.length === 0) {
      setCalendarBlockSyncIssue(null);
      return { uploaded: 0, failed: 0 };
    }
    const result = await syncBatchCalendarBlocks(unsynced, []);
    scheduleWeekSummarySync();
    return { uploaded: result.uploaded, failed: result.failed };
  }, [syncBatchCalendarBlocks, scheduleWeekSummarySync]);

  const retryCalendarBlockSync = useCallback(async (): Promise<void> => {
    const current = snapshotRef.current;
    const failedIdSet = new Set(calendarBlockSyncIssue?.failedTaskIds ?? []);
    const unsyncedTasks = getUnsyncedScheduledTasks(current.tasks, new Date());
    const byId = new Map<string, Task>();
    for (const task of current.tasks) {
      if (
        failedIdSet.has(task.id) &&
        task.scheduled_start &&
        task.scheduled_end &&
        task.status !== 'done'
      ) {
        byId.set(task.id, task);
      }
    }
    for (const task of unsyncedTasks) {
      if (!byId.has(task.id)) {
        byId.set(task.id, task);
      }
    }
    const tasksToSync = Array.from(byId.values());
    if (tasksToSync.length === 0) {
      setCalendarBlockSyncIssue(null);
      return;
    }
    await syncBatchCalendarBlocks(tasksToSync, []);
    scheduleWeekSummarySync();
  }, [calendarBlockSyncIssue, syncBatchCalendarBlocks, scheduleWeekSummarySync]);

  const syncWeeklyCalendarReminders = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    disconnected?: boolean;
  }> => {
    const current = snapshotRef.current;
    try {
      await googleCalendarService.upsertWeeklyReminders(
        current.settings.write_calendar_id,
      );
      setCalendarSync(googleCalendarService.getSyncState());
      const syncedWriteCalId = googleCalendarService.getWriteCalendarId();
      if (
        syncedWriteCalId &&
        syncedWriteCalId !== snapshotRef.current.settings.write_calendar_id
      ) {
        await commitSnapshot((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            write_calendar_id: syncedWriteCalId,
          },
        }));
      }
      return { ok: true };
    } catch (error) {
      setCalendarSync(googleCalendarService.getSyncState());
      const disconnected = !googleCalendarService.isConnected();
      const message =
        error instanceof Error
          ? error.message
          : 'לא הצלחנו לסנכרן את התזכורות השבועיות ב-Google Calendar.';
      return { ok: false, error: message, disconnected };
    }
  }, [commitSnapshot]);

  const removeWeeklyCalendarReminders = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    disconnected?: boolean;
  }> => {
    const current = snapshotRef.current;
    try {
      await googleCalendarService.removeWeeklyReminders(
        current.settings.write_calendar_id,
      );
      setCalendarSync(googleCalendarService.getSyncState());
      return { ok: true };
    } catch (error) {
      setCalendarSync(googleCalendarService.getSyncState());
      const disconnected = !googleCalendarService.isConnected();
      const message =
        error instanceof Error
          ? error.message
          : 'לא הצלחנו להסיר את התזכורות השבועיות מ-Google Calendar.';
      return { ok: false, error: message, disconnected };
    }
  }, []);

  const startOrUpdateMotzashSprint = useCallback(
    async (payload: MotzashSprintPayload): Promise<WeeklySprint> => {
      const nowIso = new Date().toISOString();
      let resultingSprint: WeeklySprint = {
        id: createId(),
        user_id: snapshotRef.current.settings.user_id,
        week_start_date: payload.weekStartDate,
        status: payload.activateNow ? 'active' : 'planning',
        has_active_studio_project: payload.hasActiveStudioProject,
        anchor_task_id: payload.anchorTaskId,
        motzash_completed_at: payload.activateNow ? nowIso : null,
        completed_at: null,
      };

      const hasPlacementPayload =
        payload.sprintPlacements !== undefined ||
        payload.midweekPocketPlacements !== undefined ||
        payload.midweekSchoolPlacements !== undefined;

      const sprintPlacementMap = new Map<string, SprintSchedulePlacementInput>();
      for (const item of payload.sprintPlacements ?? []) {
        sprintPlacementMap.set(item.taskId, item);
      }
      const midweekPocketMap = new Map<string, MidweekPocketPlacementInput>();
      for (const item of payload.midweekPocketPlacements ?? []) {
        midweekPocketMap.set(item.taskId, item);
      }
      const midweekSchoolMap = new Map<string, MidweekSchoolPlacementInput>();
      for (const item of payload.midweekSchoolPlacements ?? []) {
        midweekSchoolMap.set(item.taskId, item);
      }

      const tasksToUpsertCalendar: Task[] = [];
      const eventIdsToDelete: string[] = [];

      const saved = await commitSnapshot((prev) => {
        const baseSprint =
          prev.activeSprint &&
          prev.activeSprint.status !== 'completed' &&
          !prev.activeSprint.is_sample
            ? prev.activeSprint
            : resultingSprint;

        const offloadedIds = new Set<string>([
          ...midweekPocketMap.keys(),
          ...midweekSchoolMap.keys(),
        ]);
        const effectiveAnchorId =
          payload.anchorTaskId && !offloadedIds.has(payload.anchorTaskId)
            ? payload.anchorTaskId
            : null;

        resultingSprint = {
          ...baseSprint,
          week_start_date: payload.weekStartDate,
          has_active_studio_project: payload.hasActiveStudioProject,
          anchor_task_id: effectiveAnchorId,
          status: payload.activateNow ? 'active' : 'planning',
          motzash_completed_at: payload.activateNow
            ? nowIso
            : baseSprint.motzash_completed_at,
          is_sample: false,
        };

        const selectedIds = new Set(payload.selectedTaskIds);
        if (effectiveAnchorId) {
          selectedIds.add(effectiveAnchorId);
        }

        const touchedForSchoolCleanup = new Set<string>([
          ...sprintPlacementMap.keys(),
          ...midweekPocketMap.keys(),
          ...midweekSchoolMap.keys(),
        ]);

        const updatedTasks = prev.tasks.map((task) => {
          const isAnchor = task.id === payload.anchorTaskId;
          const microStep =
            isAnchor && payload.anchorMicroStep !== undefined
              ? payload.anchorMicroStep
              : task.first_micro_step;
          const doneDef =
            isAnchor && payload.anchorDoneDefinition !== undefined
              ? payload.anchorDoneDefinition
              : task.done_definition;

          const schoolMove = midweekSchoolMap.get(task.id);
          if (schoolMove) {
            if (task.google_event_id) {
              eventIdsToDelete.push(task.google_event_id);
            }
            return {
              ...task,
              sprint_id: null,
              status:
                task.status === 'done' ? ('done' as const) : ('planned' as const),
              scheduled_start: null,
              scheduled_end: null,
              google_event_id: null,
              first_micro_step: microStep,
              done_definition: doneDef,
              updated_at: nowIso,
            };
          }

          const pocketMove = midweekPocketMap.get(task.id);
          if (pocketMove) {
            const nextTask: Task = {
              ...task,
              sprint_id: null,
              status:
                task.status === 'done' ? ('done' as const) : ('planned' as const),
              scheduled_start: pocketMove.startIso,
              scheduled_end: pocketMove.endIso,
              first_micro_step: microStep,
              done_definition: doneDef,
              updated_at: nowIso,
            };
            tasksToUpsertCalendar.push(nextTask);
            return nextTask;
          }

          if (selectedIds.has(task.id) || sprintPlacementMap.has(task.id)) {
            const sprintPlacement = sprintPlacementMap.get(task.id);
            const nextTask: Task = {
              ...task,
              sprint_id: resultingSprint.id,
              status:
                task.status === 'done'
                  ? ('done' as const)
                  : task.status === 'in_progress'
                    ? ('in_progress' as const)
                    : ('planned' as const),
              ...(sprintPlacement
                ? {
                    scheduled_start: sprintPlacement.startIso,
                    scheduled_end: sprintPlacement.endIso,
                    energy_slot: sprintPlacement.energySlot,
                  }
                : {}),
              first_micro_step: microStep,
              done_definition: doneDef,
              updated_at: nowIso,
            };
            if (sprintPlacement) {
              tasksToUpsertCalendar.push(nextTask);
            }
            return nextTask;
          }

          if (task.sprint_id === resultingSprint.id) {
            if (task.google_event_id) {
              eventIdsToDelete.push(task.google_event_id);
            }
            return {
              ...task,
              sprint_id: null,
              status:
                task.status === 'done' ? ('done' as const) : ('backlog' as const),
              scheduled_start: null,
              scheduled_end: null,
              google_event_id: null,
              updated_at: nowIso,
            };
          }

          return task;
        });

        let nextSchoolPlans = prev.schoolPlans ?? {};
        if (hasPlacementPayload && touchedForSchoolCleanup.size > 0) {
          const rebuilt: Record<string, string[]> = {};
          for (const [key, ids] of Object.entries(nextSchoolPlans)) {
            const filtered = ids.filter((id) => !touchedForSchoolCleanup.has(id));
            if (filtered.length > 0) {
              rebuilt[key] = filtered;
            }
          }
          for (const item of payload.midweekSchoolPlacements ?? []) {
            const planKey = item.planKey.trim();
            if (!planKey) continue;
            const currentList = rebuilt[planKey] ?? [];
            if (!currentList.includes(item.taskId)) {
              rebuilt[planKey] = [...currentList, item.taskId];
            }
          }
          nextSchoolPlans = rebuilt;
        }

        return {
          ...prev,
          activeSprint: resultingSprint,
          tasks: updatedTasks,
          schoolPlans: nextSchoolPlans,
        };
      });

      if (!saved) {
        throw new Error('לא הצלחנו לשמור את הספרינט. נסה שוב.');
      }
      if (hasPlacementPayload) {
        void syncBatchCalendarBlocks(tasksToUpsertCalendar, eventIdsToDelete);
      }
      scheduleWeekSummarySync();
      flushPendingSyncs({ keepalive: true });
      setObligationOverrideActive(false);
      return resultingSprint;
    },
    [commitSnapshot, scheduleWeekSummarySync, flushPendingSyncs, syncBatchCalendarBlocks],
  );

  const applySmartSprintPlan = useCallback(
    async (payload: ApplySmartSprintPlanPayload): Promise<void> => {
      const nowIso = new Date().toISOString();
      const sprintPlacementMap = new Map<string, SprintSchedulePlacementInput>();
      for (const item of payload.sprintPlacements) {
        sprintPlacementMap.set(item.taskId, item);
      }
      const midweekPocketMap = new Map<string, MidweekPocketPlacementInput>();
      for (const item of payload.midweekPocketPlacements) {
        midweekPocketMap.set(item.taskId, item);
      }
      const midweekSchoolMap = new Map<string, MidweekSchoolPlacementInput>();
      for (const item of payload.midweekSchoolPlacements) {
        midweekSchoolMap.set(item.taskId, item);
      }
      const touchedIds = new Set<string>([
        ...sprintPlacementMap.keys(),
        ...midweekPocketMap.keys(),
        ...midweekSchoolMap.keys(),
      ]);

      const tasksToUpsertCalendar: Task[] = [];
      const eventIdsToDelete: string[] = [];

      const saved = await commitSnapshot((prev) => {
        const sprintId = prev.activeSprint?.id ?? null;
        if (
          !sprintId &&
          payload.midweekPocketPlacements.length === 0 &&
          payload.midweekSchoolPlacements.length === 0
        ) {
          return prev;
        }

        const updatedTasks = prev.tasks.map((task) => {
          const schoolMove = midweekSchoolMap.get(task.id);
          if (schoolMove) {
            if (task.google_event_id) {
              eventIdsToDelete.push(task.google_event_id);
            }
            return {
              ...task,
              sprint_id: null,
              status:
                task.status === 'done' ? ('done' as const) : ('planned' as const),
              scheduled_start: null,
              scheduled_end: null,
              google_event_id: null,
              updated_at: nowIso,
            };
          }

          const pocketMove = midweekPocketMap.get(task.id);
          if (pocketMove) {
            const nextTask: Task = {
              ...task,
              sprint_id: null,
              status:
                task.status === 'done' ? ('done' as const) : ('planned' as const),
              scheduled_start: pocketMove.startIso,
              scheduled_end: pocketMove.endIso,
              updated_at: nowIso,
            };
            tasksToUpsertCalendar.push(nextTask);
            return nextTask;
          }

          const sprintPlacement = sprintPlacementMap.get(task.id);
          if (sprintPlacement && sprintId) {
            const nextTask: Task = {
              ...task,
              sprint_id: sprintId,
              status:
                task.status === 'done'
                  ? ('done' as const)
                  : task.status === 'in_progress'
                    ? ('in_progress' as const)
                    : ('planned' as const),
              scheduled_start: sprintPlacement.startIso,
              scheduled_end: sprintPlacement.endIso,
              energy_slot: sprintPlacement.energySlot,
              updated_at: nowIso,
            };
            tasksToUpsertCalendar.push(nextTask);
            return nextTask;
          }

          return task;
        });

        const nextSchoolPlans: Record<string, string[]> = {};
        for (const [key, ids] of Object.entries(prev.schoolPlans ?? {})) {
          const filtered = ids.filter((id) => !touchedIds.has(id));
          if (filtered.length > 0) {
            nextSchoolPlans[key] = filtered;
          }
        }
        for (const item of payload.midweekSchoolPlacements) {
          const planKey = item.planKey.trim();
          if (!planKey) continue;
          const currentList = nextSchoolPlans[planKey] ?? [];
          if (!currentList.includes(item.taskId)) {
            nextSchoolPlans[planKey] = [...currentList, item.taskId];
          }
        }

        if (!prev.activeSprint) {
          return {
            ...prev,
            tasks: updatedTasks,
            schoolPlans: nextSchoolPlans,
          };
        }

        let nextAnchorId = prev.activeSprint.anchor_task_id;
        if (payload.anchorTaskId !== undefined) {
          nextAnchorId =
            payload.anchorTaskId &&
            !midweekPocketMap.has(payload.anchorTaskId) &&
            !midweekSchoolMap.has(payload.anchorTaskId)
              ? payload.anchorTaskId
              : null;
        } else if (
          nextAnchorId &&
          (midweekPocketMap.has(nextAnchorId) || midweekSchoolMap.has(nextAnchorId))
        ) {
          nextAnchorId = null;
        }

        return {
          ...prev,
          activeSprint: {
            ...prev.activeSprint,
            anchor_task_id: nextAnchorId,
          },
          tasks: updatedTasks,
          schoolPlans: nextSchoolPlans,
        };
      });

      if (!saved) {
        throw new Error('לא הצלחנו להחיל את הסידור החכם. נסה שוב.');
      }
      void syncBatchCalendarBlocks(tasksToUpsertCalendar, eventIdsToDelete);
      scheduleWeekSummarySync();
      flushPendingSyncs({ keepalive: true });
    },
    [commitSnapshot, scheduleWeekSummarySync, flushPendingSyncs, syncBatchCalendarBlocks],
  );

  const toggleStudioProjectMode = useCallback(
    async (enabled: boolean): Promise<void> => {
      await commitSnapshot((prev) => {
        if (!prev.activeSprint) {
          return prev;
        }
        return {
          ...prev,
          activeSprint: {
            ...prev.activeSprint,
            has_active_studio_project: enabled,
          },
        };
      });
    },
    [commitSnapshot],
  );

  const completeMondayWrapUp = useCallback(async () => {
    const current = snapshotRef.current;
    if (!current.activeSprint) {
      return null;
    }
    const nowIso = new Date().toISOString();
    const result = closeSprintAndRollover(
      current.activeSprint,
      current.tasks,
      nowIso,
    );

    const saved = await commitSnapshot((prev) => ({
      ...prev,
      activeSprint: null,
      activeFocusSession: null,
      tasks: result.updatedTasks,
    }));

    if (saved) {
      clearMotzashDraft();
      scheduleWeekSummarySync(result.closedSprint);
      flushPendingSyncs({ keepalive: true });
    }
    setObligationOverrideActive(false);
    return {
      closedSprint: result.closedSprint,
      rolledOverCount: result.rolledOverCount,
      flaggedForSplitIds: result.flaggedForSplitIds,
    };
  }, [commitSnapshot, scheduleWeekSummarySync, flushPendingSyncs]);

  const startFocusSession = useCallback(
    async (
      taskId: string,
      plannedMinutesOverride?: number,
    ): Promise<FocusSession | null> => {
      const current = snapshotRef.current;
      const targetTask = current.tasks.find((t) => t.id === taskId);
      if (!targetTask) {
        return null;
      }

      const plannedMinutes =
        plannedMinutesOverride && plannedMinutesOverride > 0
          ? Math.max(5, Math.round(plannedMinutesOverride))
          : Math.max(5, targetTask.estimated_minutes);

      const nowIso = new Date().toISOString();
      const newSession: FocusSession = {
        id: createId(),
        task_id: taskId,
        started_at: nowIso,
        ended_at: null,
        planned_minutes: plannedMinutes,
        actual_minutes: 0,
        extensions_used: 0,
        focus_breaks_count: 0,
        outcome: null,
        paused_at: null,
        accumulated_paused_ms: 0,
        first_step_done: false,
      };

      const prevSession = current.activeFocusSession;
      await commitSnapshot((prev) => ({
        ...prev,
        activeFocusSession: newSession,
        tasks: prev.tasks.map((task) =>
          task.id === taskId
            ? { ...task, status: 'in_progress', updated_at: nowIso }
            : task,
        ),
      }));

      syncFocusPushForTransition(prevSession, newSession, targetTask.title);
      return newSession;
    },
    [commitSnapshot],
  );

  const pauseFocusSession = useCallback(async (): Promise<void> => {
    const prevSession = snapshotRef.current.activeFocusSession;
    const nowIso = new Date().toISOString();
    await commitSnapshot((prev) => {
      if (!prev.activeFocusSession || prev.activeFocusSession.paused_at) {
        return prev;
      }
      return {
        ...prev,
        activeFocusSession: {
          ...prev.activeFocusSession,
          paused_at: nowIso,
        },
      };
    });
    const nextSession = snapshotRef.current.activeFocusSession;
    syncFocusPushForTransition(prevSession, nextSession, '');
  }, [commitSnapshot]);

  const resumeFocusSession = useCallback(async (): Promise<void> => {
    const prevSession = snapshotRef.current.activeFocusSession;
    const nowMs = Date.now();
    await commitSnapshot((prev) => {
      const active = prev.activeFocusSession;
      if (!active || !active.paused_at) {
        return prev;
      }
      const pausedMs = new Date(active.paused_at).getTime();
      const pauseDelta = Number.isNaN(pausedMs)
        ? 0
        : Math.max(0, nowMs - pausedMs);
      return {
        ...prev,
        activeFocusSession: {
          ...active,
          paused_at: null,
          accumulated_paused_ms:
            (active.accumulated_paused_ms ?? 0) + pauseDelta,
        },
      };
    });
    const nextSession = snapshotRef.current.activeFocusSession;
    const focusTask = nextSession
      ? snapshotRef.current.tasks.find((t) => t.id === nextSession.task_id)
      : null;
    syncFocusPushForTransition(
      prevSession,
      nextSession,
      focusTask?.title ?? '',
      nowMs,
    );
  }, [commitSnapshot]);

  const extendFocusSession = useCallback(async (): Promise<void> => {
    const active = snapshotRef.current.activeFocusSession;
    if (!active) {
      return;
    }
    if (!canUseFocusExtension(active)) {
      setActionError('כבר ניצלת את ההארכה החד-פעמית של 15 דקות בסשן זה.');
      return;
    }
    const nowMs = Date.now();
    await commitSnapshot((prev) => {
      const current = prev.activeFocusSession;
      if (!current || !canUseFocusExtension(current)) {
        return prev;
      }
      const startedMs = new Date(current.started_at).getTime();
      const plannedMs = Math.max(1, current.planned_minutes) * 60_000;
      const pausedMs = current.paused_at ? new Date(current.paused_at).getTime() : nowMs;
      const validRefMs = Number.isNaN(pausedMs) ? nowMs : pausedMs;
      const extraPaused = current.paused_at ? Math.max(0, nowMs - validRefMs) : 0;
      const activeElapsedBeforeExtend = Number.isNaN(startedMs)
        ? 0
        : Math.max(0, validRefMs - startedMs - (current.accumulated_paused_ms ?? 0));
      const hardStopOvershoot = Math.max(0, activeElapsedBeforeExtend - plannedMs);
      return {
        ...prev,
        activeFocusSession: {
          ...current,
          extensions_used: 1,
          paused_at: null,
          accumulated_paused_ms:
            (current.accumulated_paused_ms ?? 0) + extraPaused + hardStopOvershoot,
        },
      };
    });
    const nextSession = snapshotRef.current.activeFocusSession;
    const focusTask = nextSession
      ? snapshotRef.current.tasks.find((t) => t.id === nextSession.task_id)
      : null;
    syncFocusPushForTransition(
      active,
      nextSession,
      focusTask?.title ?? '',
      nowMs,
    );
  }, [commitSnapshot]);

  const adjustFocusSessionMinutes = useCallback(
    async (deltaMinutes: number): Promise<void> => {
      if (!Number.isFinite(deltaMinutes) || deltaMinutes === 0) {
        return;
      }
      const prevSession = snapshotRef.current.activeFocusSession;
      const nowMs = Date.now();
      await commitSnapshot((prev) => {
        const current = prev.activeFocusSession;
        if (!current || current.outcome !== null) {
          return prev;
        }
        const startedMs = new Date(current.started_at).getTime();
        const refMs = current.paused_at
          ? new Date(current.paused_at).getTime()
          : nowMs;
        const validRefMs = Number.isNaN(refMs) ? nowMs : refMs;
        const activeElapsedMs = Number.isNaN(startedMs)
          ? 0
          : Math.max(0, validRefMs - startedMs - (current.accumulated_paused_ms ?? 0));
        const elapsedMinutes = Math.floor(activeElapsedMs / 60_000);
        const minTotalMinutes = Math.max(5, elapsedMinutes + 1);
        const currentExtra = current.extensions_used * 15;
        const nextTotalMinutes = Math.max(
          minTotalMinutes,
          Math.min(240, current.planned_minutes + currentExtra + Math.round(deltaMinutes)),
        );
        const nextPlannedMinutes = Math.max(5, nextTotalMinutes - currentExtra);
        if (nextPlannedMinutes === current.planned_minutes) {
          return prev;
        }
        return {
          ...prev,
          activeFocusSession: {
            ...current,
            planned_minutes: nextPlannedMinutes,
          },
        };
      });
      const nextSession = snapshotRef.current.activeFocusSession;
      const focusTask = nextSession
        ? snapshotRef.current.tasks.find((t) => t.id === nextSession.task_id)
        : null;
      syncFocusPushForTransition(
        prevSession,
        nextSession,
        focusTask?.title ?? '',
        nowMs,
      );
    },
    [commitSnapshot],
  );

  const recordFocusBreak = useCallback(async (): Promise<void> => {
    const prevSession = snapshotRef.current.activeFocusSession;
    const nowIso = new Date().toISOString();
    await commitSnapshot((prev) => {
      const active = prev.activeFocusSession;
      if (!active) {
        return prev;
      }
      return {
        ...prev,
        activeFocusSession: {
          ...active,
          focus_breaks_count: active.focus_breaks_count + 1,
          paused_at: active.paused_at ?? nowIso,
        },
      };
    });
    const nextSession = snapshotRef.current.activeFocusSession;
    syncFocusPushForTransition(prevSession, nextSession, '');
  }, [commitSnapshot]);

  const toggleFocusFirstStepDone = useCallback(async (): Promise<void> => {
    await commitSnapshot((prev) => {
      const active = prev.activeFocusSession;
      if (!active) {
        return prev;
      }
      return {
        ...prev,
        activeFocusSession: {
          ...active,
          first_step_done: !active.first_step_done,
        },
      };
    });
  }, [commitSnapshot]);

  const finishFocusSession = useCallback(
    async (outcome: FocusOutcome, actualMinutes: number): Promise<void> => {
      const nowIso = new Date().toISOString();
      const safeMinutes = Math.max(0, Math.round(actualMinutes));
      const prevSession = snapshotRef.current.activeFocusSession;
      const finishedTaskId = prevSession?.task_id ?? null;

      const saved = await commitSnapshot(
        (prev) => {
          const active = prev.activeFocusSession;
          if (!active) {
            return prev;
          }
          const completedSession: FocusSession = {
            ...active,
            ended_at: nowIso,
            actual_minutes: safeMinutes,
            outcome,
            paused_at: null,
          };

          const updatedTasks = prev.tasks.map((task) => {
            if (task.id !== active.task_id) {
              return task;
            }
            return {
              ...task,
              actual_minutes: task.actual_minutes + safeMinutes,
              status:
                outcome === 'completed'
                  ? ('done' as const)
                  : task.sprint_id
                    ? ('planned' as const)
                    : ('backlog' as const),
              updated_at: nowIso,
            };
          });

          return {
            ...prev,
            tasks: updatedTasks,
            focusSessions: [...prev.focusSessions, completedSession],
            activeFocusSession: null,
          };
        },
        'הסשן נשמר מקומית בזיכרון וניתן לנסות לשמור שוב.',
      );
      if (saved && prevSession) {
        syncFocusPushForTransition(prevSession, null, '');
      }
      if (saved && finishedTaskId && outcome === 'completed') {
        const updatedTask = snapshotRef.current.tasks.find(
          (task) => task.id === finishedTaskId,
        );
        if (updatedTask?.google_event_id && googleCalendarService.isConnected()) {
          try {
            await googleCalendarService.updateSprintBlockStatus(
              updatedTask,
              snapshotRef.current.settings.write_calendar_id,
            );
          } catch {
            // Non-blocking remote block status sync
          }
        }
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const exitFocusTemporarily = useCallback(async (): Promise<void> => {
    const active = snapshotRef.current.activeFocusSession;
    if (!active) {
      return;
    }
    const nowMs = Date.now();
    const startedMs = new Date(active.started_at).getTime();
    const pausedMs = active.paused_at ? new Date(active.paused_at).getTime() : nowMs;
    const referenceMs = Number.isNaN(pausedMs) ? nowMs : pausedMs;
    const elapsedMs = Number.isNaN(startedMs)
      ? 0
      : Math.max(
          0,
          referenceMs - startedMs - (active.accumulated_paused_ms ?? 0),
        );
    const elapsedMinutes = Math.max(0, Math.round(elapsedMs / 60_000));
    await finishFocusSession('paused', elapsedMinutes);
  }, [finishFocusSession]);

  const addParkingLotItem = useCallback(
    async (
      text: string,
      capturedDuringTaskId: string | null = null,
    ): Promise<void> => {
      const trimmed = text.trim();
      if (!trimmed) {
        return;
      }
      const item: ParkingLotItem = {
        id: createId(),
        user_id: snapshotRef.current.settings.user_id,
        text: trimmed,
        captured_during_task_id: capturedDuringTaskId,
        created_at: new Date().toISOString(),
        processed: false,
      };
      await commitSnapshot((prev) => ({
        ...prev,
        parkingLot: [item, ...prev.parkingLot],
      }));
    },
    [commitSnapshot],
  );

  const toggleParkingLotProcessed = useCallback(
    async (id: string): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        parkingLot: prev.parkingLot.map((item) =>
          item.id === id ? { ...item, processed: !item.processed } : item,
        ),
      }));
    },
    [commitSnapshot],
  );

  const deleteParkingLotItem = useCallback(
    async (id: string): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        parkingLot: prev.parkingLot.filter((item) => item.id !== id),
      }));
    },
    [commitSnapshot],
  );

  const grantObligationOverride = useCallback(() => {
    setObligationOverrideActive(true);
  }, []);

  const revokeObligationOverride = useCallback(() => {
    setObligationOverrideActive(false);
  }, []);

  const syncGoogleCalendar = useCallback(
    async (rangeStartIso?: string, rangeEndIso?: string): Promise<void> => {
      const baseSunday =
        snapshotRef.current.activeSprint?.week_start_date ??
        getCurrentWeekSundayIso();
      const fridayIso = getMidweekDayDateIso(baseSunday, 'friday');
      const startIso =
        rangeStartIso ?? combineDateAndTimeIso(baseSunday, '00:00');
      const endIso =
        rangeEndIso ?? addMinutesToIso(combineDateAndTimeIso(fridayIso, '23:59'), 1);

      if (
        !googleCalendarService.isConnected() &&
        !(
          googleCalendarService.wasPreviouslyConnected() &&
          googleCalendarService.isConfigured()
        )
      ) {
        setCalendarSync(googleCalendarService.getSyncState());
        return;
      }

      setCalendarSync((prev) => ({
        ...prev,
        status: 'syncing',
        error_message: prev.status === 'error' ? null : prev.error_message,
      }));

      try {
        const fetched = await googleCalendarService.fetchEvents(
          startIso,
          endIso,
          snapshotRef.current.settings.selected_calendar_ids,
        );
        const nextSyncState = googleCalendarService.getSyncState();
        setCalendarSync(nextSyncState);

        if (nextSyncState.status === 'synced' || fetched.length > 0) {
          await commitSnapshot(
            (prev) => {
              const manualEvents = prev.externalEvents.filter(
                (ev) => ev.calendar_id === 'manual',
              );
              return {
                ...prev,
                externalEvents: [...manualEvents, ...fetched],
              };
            },
            undefined,
            { markUserMutation: false, skipCloudPush: true },
          );
        }
        if (
          googleCalendarService.isConnected() &&
          !googleCalendarService.getAccountEmail()
        ) {
          void refreshUserCalendars();
        }
      } catch {
        setCalendarSync(googleCalendarService.getSyncState());
      }
    },
    [commitSnapshot, refreshUserCalendars],
  );

  syncOnInitRef.current = syncGoogleCalendar;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const unsubscribeSyncState = googleCalendarService.subscribeSyncState(
      (nextState) => {
        setCalendarSync(nextState);
      },
    );
    googleCalendarService.scheduleProactiveRenewal();

    const handleResumeOrOnline = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      googleCalendarService.preloadGisScript();
      if (
        !googleCalendarService.wasPreviouslyConnected() ||
        !googleCalendarService.isConfigured()
      ) {
        return;
      }

      const currentSync = googleCalendarService.getSyncState();
      const shouldRenew = shouldRenewToken(
        Date.now(),
        googleCalendarService.getTokenExpiresAtMs(),
        googleCalendarService.getLastRenewAttemptMs(),
      );

      if (shouldRenew) {
        const shouldSyncAfterRenew =
          !googleCalendarService.isConnected() ||
          currentSync.is_using_cache ||
          currentSync.status === 'needs_reconnect';
        void googleCalendarService.renewTokenIfNeeded().then((renewed) => {
          if (renewed && shouldSyncAfterRenew) {
            void syncOnInitRef.current?.();
          }
          if (renewed) {
            void cloudSyncRef.current?.(false);
          }
        });
        return;
      }

      // Recalculate proactive timer after iOS/background suspension
      googleCalendarService.scheduleProactiveRenewal();

      if (googleCalendarService.isConnected() && currentSync.is_using_cache) {
        void syncOnInitRef.current?.();
      }
      void cloudSyncRef.current?.(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleResumeOrOnline();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleResumeOrOnline);
    window.addEventListener('pageshow', handleResumeOrOnline);
    window.addEventListener('online', handleResumeOrOnline);
    return () => {
      unsubscribeSyncState();
      googleCalendarService.clearProactiveRenewal();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleResumeOrOnline);
      window.removeEventListener('pageshow', handleResumeOrOnline);
      window.removeEventListener('online', handleResumeOrOnline);
    };
  }, []);

  const connectGoogleCalendar = useCallback(async (): Promise<void> => {
    setActionError(null);
    try {
      const nextState = await googleCalendarService.connect();
      setCalendarSync(nextState);
      const writeCalId = await googleCalendarService.ensureSprintCalendar(
        snapshotRef.current.settings.write_calendar_id,
      );
      await commitSnapshot(
        (prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            write_calendar_id: writeCalId,
          },
        }),
        undefined,
        { markUserMutation: false, skipCloudPush: true },
      );
      await Promise.all([
        refreshUserCalendars(),
        syncGoogleCalendar(),
        cloudSyncRef.current?.(true),
      ]);
      if (nextState.error_message) {
        setActionError(nextState.error_message);
      }
    } catch (error) {
      setCalendarSync(googleCalendarService.getSyncState());
      const message =
        error instanceof Error
          ? error.message
          : 'לא ניתן היה להתחבר ל-Google Calendar.';
      setActionError(message);
    }
  }, [commitSnapshot, refreshUserCalendars, syncGoogleCalendar]);

  const reconnectGoogleCalendar = useCallback(async (): Promise<void> => {
    setActionError(null);
    try {
      const nextState = await googleCalendarService.reconnect();
      setCalendarSync(nextState);
      const writeCalId = await googleCalendarService.ensureSprintCalendar(
        snapshotRef.current.settings.write_calendar_id,
      );
      await commitSnapshot(
        (prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            write_calendar_id: writeCalId,
          },
        }),
        undefined,
        { markUserMutation: false, skipCloudPush: true },
      );
      await Promise.all([
        refreshUserCalendars(),
        syncGoogleCalendar(),
        cloudSyncRef.current?.(true),
      ]);
      if (nextState.error_message) {
        setActionError(nextState.error_message);
      }
    } catch (error) {
      setCalendarSync(googleCalendarService.getSyncState());
      const message =
        error instanceof Error
          ? error.message
          : 'לא ניתן היה להתחבר מחדש ל-Google Calendar.';
      setActionError(message);
    }
  }, [commitSnapshot, refreshUserCalendars, syncGoogleCalendar]);

  const reconnectForCloudSync = useCallback(async (): Promise<void> => {
    setActionError(null);
    try {
      const nextState = await googleCalendarService.reconnectWithConsent();
      setCalendarSync(nextState);
      await Promise.all([
        refreshUserCalendars(),
        syncGoogleCalendar(),
        cloudSyncRef.current?.(true),
      ]);
      if (nextState.error_message) {
        setActionError(nextState.error_message);
      }
    } catch (error) {
      setCalendarSync(googleCalendarService.getSyncState());
      const message =
        error instanceof Error
          ? error.message
          : 'לא הצלחנו לאשר סנכרון ענן מול Google.';
      setActionError(message);
    }
  }, [refreshUserCalendars, syncGoogleCalendar]);

  const disconnectGoogleCalendar = useCallback((): void => {
    if (cloudPushTimerRef.current !== null) {
      clearTimeout(cloudPushTimerRef.current);
      cloudPushTimerRef.current = null;
    }
    cloudFileIdRef.current = null;
    googleCalendarService.disconnect();
    setCalendarSync(googleCalendarService.getSyncState());
    setCalendarBlockSyncIssue(null);
    setCloudSync({
      status: 'disconnected',
      last_synced_at: null,
      error_message: null,
    });
    setUserCalendars([]);
    void commitSnapshot(
      (prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          write_calendar_id: null,
        },
        externalEvents: prev.externalEvents.filter(
          (ev) => ev.calendar_id === 'manual',
        ),
      }),
      undefined,
      { markUserMutation: false, skipCloudPush: true },
    );
  }, [commitSnapshot]);

  const addManualExternalEvent = useCallback(
    async (input: {
      title: string;
      start: string;
      end: string;
    }): Promise<void> => {
      const trimmed = input.title.trim();
      if (!trimmed) {
        setActionError('יש להזין כותרת לחסימת היומן.');
        return;
      }
      const event: CalendarEvent = {
        id: createId(),
        source: 'google_external',
        title: trimmed,
        start: input.start,
        end: input.end,
        calendar_id: 'manual',
        is_locked: true,
      };
      await commitSnapshot((prev) => ({
        ...prev,
        externalEvents: [...prev.externalEvents, event],
      }));
    },
    [commitSnapshot],
  );

  const deleteManualExternalEvent = useCallback(
    async (id: string): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        externalEvents: prev.externalEvents.filter((ev) => ev.id !== id),
      }));
    },
    [commitSnapshot],
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
        },
      }));
    },
    [commitSnapshot],
  );

  const updateNightGuardSettings = useCallback(
    async (patch: Partial<NightGuardSettings>): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          night_guard: {
            ...prev.settings.night_guard,
            ...patch,
          },
        },
      }));
    },
    [commitSnapshot],
  );

  const logNightOutcome = useCallback(
    async (
      entry: Omit<NightLogEntry, 'closed_at'> & { closed_at?: string },
    ): Promise<void> => {
      const normalized: NightLogEntry = {
        night_date: entry.night_date,
        status: entry.status,
        closed_at: entry.closed_at ?? new Date().toISOString(),
        ...(entry.trigger ? { trigger: entry.trigger } : {}),
        ...(entry.note?.trim() ? { note: entry.note.trim() } : {}),
      };

      await commitSnapshot((prev) => {
        const filtered = prev.nightLogs.filter(
          (item) => item.night_date !== normalized.night_date,
        );
        const sorted = [normalized, ...filtered]
          .sort((a, b) => b.night_date.localeCompare(a.night_date))
          .slice(0, 60);
        return {
          ...prev,
          nightLogs: sorted,
        };
      });
    },
    [commitSnapshot],
  );

  const syncNightGuardCalendarReminder = useCallback(async (): Promise<void> => {
    const current = snapshotRef.current;
    if (!googleCalendarService.isConnected()) {
      setActionError('יש להתחבר קודם ל-Google Calendar בהגדרות היומן.');
      return;
    }

    try {
      const eventId = await googleCalendarService.upsertNightGuardReminder(
        current.settings.night_guard,
        current.settings.write_calendar_id,
      );
      setCalendarSync(googleCalendarService.getSyncState());
      const syncedWriteCalId = googleCalendarService.getWriteCalendarId();

      await commitSnapshot((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          write_calendar_id:
            syncedWriteCalId &&
            syncedWriteCalId !== prev.settings.write_calendar_id
              ? syncedWriteCalId
              : prev.settings.write_calendar_id,
          night_guard: {
            ...prev.settings.night_guard,
            google_calendar_event_id: eventId,
          },
        },
      }));
    } catch (error) {
      setCalendarSync(googleCalendarService.getSyncState());
      const message =
        error instanceof Error
          ? error.message
          : 'לא הצלחנו ליצור תזכורת שומר לילה ב-Google Calendar.';
      setActionError(message);
    }
  }, [commitSnapshot]);

  const removeNightGuardCalendarReminder =
    useCallback(async (): Promise<void> => {
      const current = snapshotRef.current;
      const eventId = current.settings.night_guard.google_calendar_event_id;
      if (eventId && googleCalendarService.isConnected()) {
        try {
          await googleCalendarService.deleteNightGuardReminder(
            eventId,
            current.settings.write_calendar_id,
          );
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : 'לא הצלחנו למחוק את תזכורת הלילה מ-Google Calendar.';
          setActionError(message);
          return;
        }
      }
      await commitSnapshot((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          night_guard: {
            ...prev.settings.night_guard,
            google_calendar_event_id: null,
          },
        },
      }));
    }, [commitSnapshot]);

  const activateNightGuardOverride = useCallback(
    async (
      mode: NightOverrideDuration,
      password: string,
    ): Promise<{ ok: boolean; error?: string }> => {
      const ng = snapshotRef.current.settings.night_guard;
      if (hasPartnerPassword(ng)) {
        const valid = verifyNightGuardPassword(
          password,
          ng.override_password_salt,
          ng.override_password_hash,
        );
        if (!valid) {
          return { ok: false, error: 'סיסמת השותף שגויה.' };
        }
      }

      const untilIso = computeOverrideUntilIso(new Date(), mode, ng.unlock_time);
      const saved = await commitSnapshot((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          night_guard: {
            ...prev.settings.night_guard,
            active_override_until: untilIso,
          },
        },
      }));

      if (!saved) {
        return { ok: false, error: 'לא הצלחנו לשמור את הנטרול הזמני.' };
      }
      return { ok: true };
    },
    [commitSnapshot],
  );

  const cancelNightGuardOverride = useCallback(async (): Promise<void> => {
    await commitSnapshot((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        night_guard: {
          ...prev.settings.night_guard,
          active_override_until: null,
        },
      },
    }));
  }, [commitSnapshot]);

  const loadExampleSprint = useCallback(async (): Promise<void> => {
    const example = createExampleSprintSnapshot();
    setObligationOverrideActive(false);
    await commitSnapshot((prev) => {
      const cleaned = removeSampleDataFromSnapshot(prev);
      return {
        ...example,
        settings: prev.settings,
        activeSprint: cleaned.activeSprint ?? example.activeSprint,
        tasks: [...cleaned.tasks, ...example.tasks],
        templates: [...cleaned.templates, ...example.templates],
        parkingLot: [...cleaned.parkingLot, ...example.parkingLot],
        focusSessions: cleaned.focusSessions,
        activeFocusSession: cleaned.activeFocusSession,
        externalEvents: cleaned.externalEvents,
        nightLogs: [
          ...cleaned.nightLogs,
          ...example.nightLogs.filter(
            (ex) =>
              !cleaned.nightLogs.some((u) => u.night_date === ex.night_date),
          ),
        ],
        taskBank: normalizeTaskBankState(cleaned.taskBank),
        schoolPlans: cleaned.schoolPlans ?? {},
      };
    });
  }, [commitSnapshot]);

  const clearSampleData = useCallback(async (): Promise<void> => {
    setActionError(null);
    clearMotzashDraft();
    await commitSnapshot((prev) => removeSampleDataFromSnapshot(prev));
  }, [commitSnapshot]);

  const importBackup = useCallback(
    async (payload: BackupPayload): Promise<void> => {
      setActionError(null);
      setObligationOverrideActive(false);
      clearMotzashDraft();
      await repoRef.current.saveSnapshot(payload.snapshot);
      const updatedAt = new Date().toISOString();
      saveLocalSnapshotMeta(updatedAt);
      lastLocalUpdatedAtRef.current = updatedAt;
      if (typeof window !== 'undefined' && window.localStorage) {
        applyBackupExtrasToStorage(payload.extras, window.localStorage);
      }
      googleCalendarService.reloadFromStorage();
      await reload();
      scheduleWeekSummarySync();
      scheduleCloudPush(updatedAt);
    },
    [reload, scheduleWeekSummarySync, scheduleCloudPush],
  );

  const resetAllData = useCallback(async (): Promise<void> => {
    setActionError(null);
    setObligationOverrideActive(false);
    try {
      if (cloudPushTimerRef.current !== null) {
        clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = null;
      }
      if (weekSummaryTimerRef.current !== null) {
        clearTimeout(weekSummaryTimerRef.current);
        weekSummaryTimerRef.current = null;
      }
      pendingCloudPushUpdatedAtRef.current = null;
      pendingWeekSummarySprintRef.current = null;
      pendingWeekSummaryRef.current = false;
      cloudFileIdRef.current = null;
      lastLocalUpdatedAtRef.current = null;
      clearLocalSnapshotMeta();
      clearMotzashDraft();
      await repoRef.current.resetAll();
      googleCalendarService.disconnect();
      setCalendarSync(googleCalendarService.getSyncState());
      setCloudSync({
        status: 'disconnected',
        last_synced_at: null,
        error_message: null,
      });
      setUserCalendars([]);
      const empty = createEmptySnapshot();
      snapshotRef.current = empty;
      setAsyncState({ status: 'success', data: empty, error: null });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'שגיאה באיפוס הנתונים.',
      );
    }
  }, []);

  const addBankItem = useCallback(
    async (input: CreateBankItemInput): Promise<TaskBankItem> => {
      let createdItem: TaskBankItem | null = null;
      const saved = await commitSnapshot((prev) => {
        const res = addCustomBankItem(prev.taskBank, input, () => `bank-custom-${createId()}`);
        createdItem = res.item;
        return {
          ...prev,
          taskBank: res.nextState,
        };
      });
      if (!saved || !createdItem) {
        throw new Error('לא הצלחנו לשמור את התבנית החדשה.');
      }
      return createdItem;
    },
    [commitSnapshot],
  );

  const updateBankItem = useCallback(
    async (itemId: string, patch: UpdateBankItemInput): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        taskBank: updateCustomBankItem(prev.taskBank, itemId, patch),
      }));
    },
    [commitSnapshot],
  );

  const deleteBankItem = useCallback(
    async (itemId: string): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        taskBank: deleteCustomBankItem(prev.taskBank, itemId),
      }));
    },
    [commitSnapshot],
  );

  const hideBuiltinBankItem = useCallback(
    async (itemId: string): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        taskBank: hideBuiltinBankItemState(prev.taskBank, itemId),
      }));
    },
    [commitSnapshot],
  );

  const unhideBuiltinBankItem = useCallback(
    async (itemId: string): Promise<void> => {
      await commitSnapshot((prev) => ({
        ...prev,
        taskBank: unhideBuiltinBankItemState(prev.taskBank, itemId),
      }));
    },
    [commitSnapshot],
  );

  const restoreHiddenBankItems = useCallback(async (): Promise<void> => {
    await commitSnapshot((prev) => ({
      ...prev,
      taskBank: restoreHiddenBankItemsState(prev.taskBank),
    }));
  }, [commitSnapshot]);

  const addBankItemToTasks = useCallback(
    async (
      item: TaskBankItem,
      minutes?: number,
      includeInSprint = false,
    ): Promise<Task> => {
      const targetSprintId = includeInSprint
        ? (snapshotRef.current.activeSprint?.id ?? null)
        : null;
      const input = bankItemToCreateTaskInput(item, {
        estimated_minutes: clampBankMinutes(minutes ?? item.estimated_minutes),
        sprint_id: targetSprintId,
        ...(item.class_tag?.trim() ? { class_tag: item.class_tag.trim() } : {}),
      });
      return createTask(input);
    },
    [createTask],
  );

  const scheduleBankItem = useCallback(
    async (
      item: TaskBankItem,
      minutes?: number,
    ): Promise<{ task: Task; slot: FreeSlotMatch | null }> => {
      const duration = clampBankMinutes(minutes ?? item.estimated_minutes);
      const current = snapshotRef.current;
      const showGoogle =
        googleCalendarService.isConnected() ||
        googleCalendarService.wasPreviouslyConnected();
      const activeExternal = current.externalEvents.filter(
        (ev) => ev.calendar_id === 'manual' || showGoogle,
      );

      const slot = findNextFreeSlotForTask({
        durationMinutes: duration,
        now: new Date(),
        settings: current.settings,
        externalEvents: activeExternal,
        tasks: current.tasks,
        hat: item.hat,
        tier: item.tier,
      });

      const createdTask = await createTask(
        bankItemToCreateTaskInput(item, {
          estimated_minutes: duration,
          sprint_id: null,
          ...(item.class_tag?.trim() ? { class_tag: item.class_tag.trim() } : {}),
        }),
      );

      if (slot) {
        await scheduleTaskBlock(createdTask.id, slot.start_iso, slot.end_iso);
        const latest =
          snapshotRef.current.tasks.find((t) => t.id === createdTask.id) ??
          createdTask;
        return { task: latest, slot };
      }

      return { task: createdTask, slot: null };
    },
    [createTask, scheduleTaskBlock],
  );

  const setSchoolPlan = useCallback(
    async (planKey: string, taskIds: string[]): Promise<void> => {
      const trimmedKey = planKey.trim();
      if (!trimmedKey) return;
      const uniqueIds = Array.from(
        new Set(taskIds.map((id) => id.trim()).filter(Boolean)),
      );
      const saved = await commitSnapshot((prev) => {
        const nextPlans = { ...(prev.schoolPlans ?? {}) };
        if (uniqueIds.length === 0) {
          delete nextPlans[trimmedKey];
        } else {
          nextPlans[trimmedKey] = uniqueIds;
        }
        return {
          ...prev,
          schoolPlans: nextPlans,
        };
      });
      if (saved) {
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const addToSchoolPlan = useCallback(
    async (planKey: string, taskId: string): Promise<void> => {
      const trimmedKey = planKey.trim();
      const trimmedTaskId = taskId.trim();
      if (!trimmedKey || !trimmedTaskId) return;
      const saved = await commitSnapshot((prev) => {
        const currentIds = prev.schoolPlans?.[trimmedKey] ?? [];
        if (currentIds.includes(trimmedTaskId)) {
          return prev;
        }
        return {
          ...prev,
          schoolPlans: {
            ...(prev.schoolPlans ?? {}),
            [trimmedKey]: [...currentIds, trimmedTaskId],
          },
        };
      });
      if (saved) {
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const removeFromSchoolPlan = useCallback(
    async (planKey: string, taskId: string): Promise<void> => {
      const trimmedKey = planKey.trim();
      if (!trimmedKey) return;
      const saved = await commitSnapshot((prev) => {
        const currentIds = prev.schoolPlans?.[trimmedKey] ?? [];
        if (!currentIds.includes(taskId)) {
          return prev;
        }
        const filtered = currentIds.filter((id) => id !== taskId);
        const nextPlans = { ...(prev.schoolPlans ?? {}) };
        if (filtered.length === 0) {
          delete nextPlans[trimmedKey];
        } else {
          nextPlans[trimmedKey] = filtered;
        }
        return {
          ...prev,
          schoolPlans: nextPlans,
        };
      });
      if (saved) {
        scheduleWeekSummarySync();
      }
    },
    [commitSnapshot, scheduleWeekSummarySync],
  );

  const reorderSchoolPlan = useCallback(
    async (
      planKey: string,
      fromIndex: number,
      toIndex: number,
    ): Promise<void> => {
      const trimmedKey = planKey.trim();
      if (!trimmedKey || fromIndex === toIndex) return;
      await commitSnapshot((prev) => {
        const currentIds = [...(prev.schoolPlans?.[trimmedKey] ?? [])];
        if (
          fromIndex < 0 ||
          fromIndex >= currentIds.length ||
          toIndex < 0 ||
          toIndex >= currentIds.length
        ) {
          return prev;
        }
        const [moved] = currentIds.splice(fromIndex, 1);
        if (!moved) {
          return prev;
        }
        currentIds.splice(toIndex, 0, moved);
        return {
          ...prev,
          schoolPlans: {
            ...(prev.schoolPlans ?? {}),
            [trimmedKey]: currentIds,
          },
        };
      });
    },
    [commitSnapshot],
  );

  const data = asyncState.data;

  const shouldShowGoogleEvents =
    calendarSync.status !== 'disconnected' ||
    googleCalendarService.wasPreviouslyConnected();

  // Keep Google Calendar events visible when connected OR while showing cached events
  // (e.g. needs_reconnect / offline). Only hide them when explicitly disconnected.
  const visibleExternalEvents = useMemo(
    () =>
      data.externalEvents.filter(
        (ev) => ev.calendar_id === 'manual' || shouldShowGoogleEvents,
      ),
    [data.externalEvents, shouldShowGoogleEvents],
  );

  const hasSampleData = useMemo(
    () => snapshotHasSampleData(data),
    [data],
  );

  const progress = useMemo(
    () =>
      calculateSprintProgress(
        data.tasks,
        data.activeSprint?.id ?? null,
      ),
    [data.tasks, data.activeSprint?.id],
  );

  const sprintCapacity = useMemo(
    () =>
      calculateSprintCapacity({
        sprint: data.activeSprint,
        tasks: data.tasks,
        settings: data.settings,
        externalEvents: visibleExternalEvents,
      }),
    [data.activeSprint, data.tasks, data.settings, visibleExternalEvents],
  );

  const activeTask = useMemo(
    () => selectActiveTask(data.tasks, data.activeSprint),
    [data.tasks, data.activeSprint],
  );

  const taskBank = useMemo(
    () => normalizeTaskBankState(data.taskBank),
    [data.taskBank],
  );

  const schoolPlans = useMemo(
    () => data.schoolPlans ?? {},
    [data.schoolPlans],
  );

  const hasCalendarConnectionHistory = useMemo(
    () =>
      calendarSync.status !== 'disconnected' ||
      googleCalendarService.isConnected() ||
      googleCalendarService.wasPreviouslyConnected(),
    [calendarSync],
  );

  const value = useMemo<SprintContextValue>(
    () => ({
      asyncState,
      settings: data.settings,
      activeSprint: data.activeSprint,
      tasks: data.tasks,
      templates: data.templates,
      parkingLot: data.parkingLot,
      focusSessions: data.focusSessions,
      activeFocusSession: data.activeFocusSession,
      externalEvents: visibleExternalEvents,
      nightLogs: data.nightLogs,
      taskBank,
      schoolPlans,
      calendarSync,
      calendarBlockSyncIssue,
      hasCalendarConnectionHistory,
      cloudSync,
      isGoogleCalendarConfigured: googleClientId.length > 0,
      googleClientId,
      googleClientIdSource,
      userCalendars,
      progress,
      sprintCapacity,
      activeTask,
      obligationOverrideActive,
      actionError,
      clearActionError,
      reload,
      createTask,
      updateTask,
      deleteTask,
      toggleTaskInSprint,
      toggleTaskDone,
      setActiveAnchorTask,
      scheduleTaskBlock,
      unscheduleTaskBlock,
      splitStuckTask,
      createTemplate,
      updateTemplate,
      deleteTemplate,
      applyRecurringTemplatesToSprint,
      startOrUpdateMotzashSprint,
      applySmartSprintPlan,
      toggleStudioProjectMode,
      completeMondayWrapUp,
      startFocusSession,
      pauseFocusSession,
      resumeFocusSession,
      extendFocusSession,
      adjustFocusSessionMinutes,
      recordFocusBreak,
      toggleFocusFirstStepDone,
      finishFocusSession,
      exitFocusTemporarily,
      addParkingLotItem,
      toggleParkingLotProcessed,
      deleteParkingLotItem,
      grantObligationOverride,
      revokeObligationOverride,
      saveGoogleClientId,
      refreshUserCalendars,
      syncGoogleCalendar,
      retryCalendarBlockSync,
      uploadUnsyncedBlocks,
      syncWeeklyCalendarReminders,
      removeWeeklyCalendarReminders,
      syncCloudNow,
      reconnectForCloudSync,
      connectGoogleCalendar,
      reconnectGoogleCalendar,
      disconnectGoogleCalendar,
      addManualExternalEvent,
      deleteManualExternalEvent,
      updateSettings,
      updateNightGuardSettings,
      logNightOutcome,
      syncNightGuardCalendarReminder,
      removeNightGuardCalendarReminder,
      activateNightGuardOverride,
      cancelNightGuardOverride,
      loadExampleSprint,
      hasSampleData,
      clearSampleData,
      importBackup,
      resetAllData,
      addBankItem,
      updateBankItem,
      deleteBankItem,
      hideBuiltinBankItem,
      unhideBuiltinBankItem,
      restoreHiddenBankItems,
      addBankItemToTasks,
      scheduleBankItem,
      setSchoolPlan,
      addToSchoolPlan,
      removeFromSchoolPlan,
      reorderSchoolPlan,
    }),
    [
      asyncState,
      data,
      visibleExternalEvents,
      taskBank,
      schoolPlans,
      hasSampleData,
      calendarSync,
      calendarBlockSyncIssue,
      hasCalendarConnectionHistory,
      cloudSync,
      googleClientId,
      googleClientIdSource,
      userCalendars,
      progress,
      sprintCapacity,
      activeTask,
      obligationOverrideActive,
      actionError,
      clearActionError,
      reload,
      createTask,
      updateTask,
      deleteTask,
      toggleTaskInSprint,
      toggleTaskDone,
      setActiveAnchorTask,
      scheduleTaskBlock,
      unscheduleTaskBlock,
      splitStuckTask,
      createTemplate,
      updateTemplate,
      deleteTemplate,
      applyRecurringTemplatesToSprint,
      startOrUpdateMotzashSprint,
      applySmartSprintPlan,
      toggleStudioProjectMode,
      completeMondayWrapUp,
      startFocusSession,
      pauseFocusSession,
      resumeFocusSession,
      extendFocusSession,
      adjustFocusSessionMinutes,
      recordFocusBreak,
      toggleFocusFirstStepDone,
      finishFocusSession,
      exitFocusTemporarily,
      addParkingLotItem,
      toggleParkingLotProcessed,
      deleteParkingLotItem,
      grantObligationOverride,
      revokeObligationOverride,
      saveGoogleClientId,
      refreshUserCalendars,
      syncGoogleCalendar,
      retryCalendarBlockSync,
      uploadUnsyncedBlocks,
      syncWeeklyCalendarReminders,
      removeWeeklyCalendarReminders,
      syncCloudNow,
      reconnectForCloudSync,
      connectGoogleCalendar,
      reconnectGoogleCalendar,
      disconnectGoogleCalendar,
      addManualExternalEvent,
      deleteManualExternalEvent,
      updateSettings,
      updateNightGuardSettings,
      logNightOutcome,
      syncNightGuardCalendarReminder,
      removeNightGuardCalendarReminder,
      activateNightGuardOverride,
      cancelNightGuardOverride,
      loadExampleSprint,
      clearSampleData,
      importBackup,
      resetAllData,
      addBankItem,
      updateBankItem,
      deleteBankItem,
      hideBuiltinBankItem,
      unhideBuiltinBankItem,
      restoreHiddenBankItems,
      addBankItemToTasks,
      scheduleBankItem,
      setSchoolPlan,
      addToSchoolPlan,
      removeFromSchoolPlan,
      reorderSchoolPlan,
    ],
  );

  return (
    <SprintContext.Provider value={value}>{children}</SprintContext.Provider>
  );
}

export function useSprint(): SprintContextValue {
  const ctx = useContext(SprintContext);
  if (!ctx) {
    throw new Error('useSprint חייב להיקרא מתוך SprintProvider.');
  }
  return ctx;
}
