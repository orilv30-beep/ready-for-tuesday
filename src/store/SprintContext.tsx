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
  CreateTaskInput,
  DataRepository,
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
import { isTaskInWeekSummary } from '../lib/weekSummary';
import {
  googleCalendarService,
  shouldRenewToken,
  type GoogleCalendarSummary,
} from '../services/googleCalendarService';
import { LocalStorageRepository } from '../services/localStorageRepository';
import { resolveRepository } from '../services/repository';

export interface MotzashSprintPayload {
  weekStartDate: string;
  hasActiveStudioProject: boolean;
  selectedTaskIds: string[];
  anchorTaskId: string | null;
  anchorMicroStep?: string;
  anchorDoneDefinition?: string;
  activateNow: boolean;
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
  addBankItemToTasks: (item: TaskBankItem, minutes?: number) => Promise<Task>;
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
  const syncOnInitRef = useRef<(() => Promise<void>) | null>(null);
  const weekSummaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWeekSummarySprintRef = useRef<WeeklySprint | null>(null);
  const [obligationOverrideActive, setObligationOverrideActive] =
    useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const scheduleWeekSummarySync = useCallback(
    (sprintOverride?: WeeklySprint | null) => {
      if (sprintOverride) {
        pendingWeekSummarySprintRef.current = sprintOverride;
      } else if (snapshotRef.current.activeSprint) {
        pendingWeekSummarySprintRef.current = null;
      }
      if (weekSummaryTimerRef.current !== null) {
        clearTimeout(weekSummaryTimerRef.current);
      }
      weekSummaryTimerRef.current = setTimeout(() => {
        weekSummaryTimerRef.current = null;
        const pendingOverride = pendingWeekSummarySprintRef.current;
        pendingWeekSummarySprintRef.current = null;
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
        const sprintTasks = current.tasks.filter((task) =>
          isTaskInWeekSummary(task, targetSprint.id),
        );
        void googleCalendarService
          .upsertWeekSummary(
            targetSprint,
            sprintTasks,
            current.settings.write_calendar_id,
          )
          .catch(() => {
            // Non-blocking remote week summary sync
          });
      }, WEEK_SUMMARY_SYNC_DEBOUNCE_MS);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (weekSummaryTimerRef.current !== null) {
        clearTimeout(weekSummaryTimerRef.current);
        weekSummaryTimerRef.current = null;
      }
      pendingWeekSummarySprintRef.current = null;
    };
  }, []);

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
      setAsyncState({ status: 'success', data: hydrated, error: null });
      setGoogleClientId(googleCalendarService.getClientId());
      setGoogleClientIdSource(googleCalendarService.getClientIdSource());
      setCalendarSync(googleCalendarService.getSyncState());
      if (googleCalendarService.isConnected()) {
        void refreshUserCalendars();
        void syncOnInitRef.current?.();
      } else if (
        googleCalendarService.wasPreviouslyConnected() &&
        googleCalendarService.isConfigured()
      ) {
        setUserCalendars([]);
        void syncOnInitRef.current?.();
      } else {
        setUserCalendars([]);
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
    ): Promise<boolean> => {
      const previous = snapshotRef.current;
      const next = updater(previous);
      snapshotRef.current = next;
      setAsyncState({ status: 'success', data: next, error: null });
      setActionError(null);

      try {
        await repoRef.current.saveSnapshot(next);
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
    [],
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

      if (googleCalendarService.isConnected()) {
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
        } catch (error) {
          setCalendarSync(googleCalendarService.getSyncState());
          setActionError(
            error instanceof Error
              ? error.message
              : 'הבלוק נשמר מקומית, אך סנכרון Google Calendar נכשל.',
          );
        }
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

      const saved = await commitSnapshot((prev) => {
        const baseSprint =
          prev.activeSprint && prev.activeSprint.status !== 'completed'
            ? prev.activeSprint
            : resultingSprint;

        resultingSprint = {
          ...baseSprint,
          week_start_date: payload.weekStartDate,
          has_active_studio_project: payload.hasActiveStudioProject,
          anchor_task_id: payload.anchorTaskId,
          status: payload.activateNow ? 'active' : 'planning',
          motzash_completed_at: payload.activateNow
            ? nowIso
            : baseSprint.motzash_completed_at,
        };

        const selectedIds = new Set(payload.selectedTaskIds);
        if (payload.anchorTaskId) {
          selectedIds.add(payload.anchorTaskId);
        }

        const updatedTasks = prev.tasks.map((task) => {
          if (selectedIds.has(task.id)) {
            const isAnchor = task.id === payload.anchorTaskId;
            return {
              ...task,
              sprint_id: resultingSprint.id,
              status:
                task.status === 'done'
                  ? ('done' as const)
                  : task.status === 'in_progress'
                    ? ('in_progress' as const)
                    : ('planned' as const),
              first_micro_step:
                isAnchor && payload.anchorMicroStep !== undefined
                  ? payload.anchorMicroStep
                  : task.first_micro_step,
              done_definition:
                isAnchor && payload.anchorDoneDefinition !== undefined
                  ? payload.anchorDoneDefinition
                  : task.done_definition,
              updated_at: nowIso,
            };
          }

          if (task.sprint_id === resultingSprint.id) {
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

        return {
          ...prev,
          activeSprint: resultingSprint,
          tasks: updatedTasks,
        };
      });

      if (saved) {
        scheduleWeekSummarySync();
      }
      setObligationOverrideActive(false);
      return resultingSprint;
    },
    [commitSnapshot, scheduleWeekSummarySync],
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
      scheduleWeekSummarySync(result.closedSprint);
    }
    setObligationOverrideActive(false);
    return {
      closedSprint: result.closedSprint,
      rolledOverCount: result.rolledOverCount,
      flaggedForSplitIds: result.flaggedForSplitIds,
    };
  }, [commitSnapshot, scheduleWeekSummarySync]);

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

      await commitSnapshot((prev) => ({
        ...prev,
        activeFocusSession: newSession,
        tasks: prev.tasks.map((task) =>
          task.id === taskId
            ? { ...task, status: 'in_progress', updated_at: nowIso }
            : task,
        ),
      }));

      return newSession;
    },
    [commitSnapshot],
  );

  const pauseFocusSession = useCallback(async (): Promise<void> => {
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
  }, [commitSnapshot]);

  const resumeFocusSession = useCallback(async (): Promise<void> => {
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
  }, [commitSnapshot]);

  const recordFocusBreak = useCallback(async (): Promise<void> => {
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
      const finishedTaskId = snapshotRef.current.activeFocusSession?.task_id ?? null;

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
          await commitSnapshot((prev) => {
            const manualEvents = prev.externalEvents.filter(
              (ev) => ev.calendar_id === 'manual',
            );
            return {
              ...prev,
              externalEvents: [...manualEvents, ...fetched],
            };
          });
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
        });
        return;
      }

      // Recalculate proactive timer after iOS/background suspension
      googleCalendarService.scheduleProactiveRenewal();

      if (googleCalendarService.isConnected() && currentSync.is_using_cache) {
        void syncOnInitRef.current?.();
      }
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
      await commitSnapshot((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          write_calendar_id: writeCalId,
        },
      }));
      await Promise.all([refreshUserCalendars(), syncGoogleCalendar()]);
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
      await commitSnapshot((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          write_calendar_id: writeCalId,
        },
      }));
      await Promise.all([refreshUserCalendars(), syncGoogleCalendar()]);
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

  const disconnectGoogleCalendar = useCallback((): void => {
    googleCalendarService.disconnect();
    setCalendarSync(googleCalendarService.getSyncState());
    setUserCalendars([]);
    void commitSnapshot((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        write_calendar_id: null,
      },
      externalEvents: prev.externalEvents.filter(
        (ev) => ev.calendar_id === 'manual',
      ),
    }));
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
    await commitSnapshot((prev) => removeSampleDataFromSnapshot(prev));
  }, [commitSnapshot]);

  const importBackup = useCallback(
    async (payload: BackupPayload): Promise<void> => {
      setActionError(null);
      setObligationOverrideActive(false);
      await repoRef.current.saveSnapshot(payload.snapshot);
      if (typeof window !== 'undefined' && window.localStorage) {
        applyBackupExtrasToStorage(payload.extras, window.localStorage);
      }
      googleCalendarService.reloadFromStorage();
      await reload();
      scheduleWeekSummarySync();
    },
    [reload, scheduleWeekSummarySync],
  );

  const resetAllData = useCallback(async (): Promise<void> => {
    setActionError(null);
    setObligationOverrideActive(false);
    try {
      await repoRef.current.resetAll();
      googleCalendarService.disconnect();
      setCalendarSync(googleCalendarService.getSyncState());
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
    async (item: TaskBankItem, minutes?: number): Promise<Task> => {
      const input = bankItemToCreateTaskInput(item, {
        estimated_minutes: clampBankMinutes(minutes ?? item.estimated_minutes),
        sprint_id: null,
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
      toggleStudioProjectMode,
      completeMondayWrapUp,
      startFocusSession,
      pauseFocusSession,
      resumeFocusSession,
      extendFocusSession,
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
      toggleStudioProjectMode,
      completeMondayWrapUp,
      startFocusSession,
      pauseFocusSession,
      resumeFocusSession,
      extendFocusSession,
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
