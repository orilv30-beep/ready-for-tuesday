import { useEffect, useMemo, useRef, useState } from 'react';
import type { HatType, SprintDayKey, Task, TaskTier, WeeklySprint } from '../../types';
import { calculateSprintCapacity } from '../../lib/capacityEngine';
import {
  getMidweekDayDateIso,
  getSprintDayDateIso,
  getUpcomingSundayIso,
} from '../../lib/dateUtils';
import {
  clearMotzashDraft,
  loadMotzashDraft,
  saveMotzashDraft,
  type MotzashDraft,
} from '../../lib/motzashDraft';
import {
  generateSmartSprintPlan,
  type SmartSprintPlanOverrides,
} from '../../lib/sprintAutoPlanner';
import { useSprint } from '../../store/SprintContext';
import { ErrorBanner, LoadingSkeleton } from '../ui/AsyncStateView';
import { TaskFormModal } from '../modals/TaskFormModal';
import { TaskBankModal } from '../taskbank/TaskBankModal';
import { Step1Availability } from './Step1Availability';
import { Step2TaskBasket } from './Step2TaskBasket';
import { Step3AnchorLock } from './Step3AnchorLock';
import { WizardStepper, type WizardStepNumber } from './WizardStepper';

export function MotzashWizardView({
  onComplete,
  onOpenCalendarSettings,
}: {
  onComplete: () => void;
  onOpenCalendarSettings?: () => void;
}) {
  const {
    asyncState, settings, activeSprint, tasks, templates, externalEvents, schoolPlans,
    calendarSync, isGoogleCalendarConfigured,
    actionError, clearActionError, reload, resetAllData, syncGoogleCalendar, connectGoogleCalendar,
    reconnectGoogleCalendar, addManualExternalEvent, deleteManualExternalEvent, applyRecurringTemplatesToSprint,
    startOrUpdateMotzashSprint,
  } = useSprint();

  const initializedRef = useRef(false);
  const [step, setStep] = useState<WizardStepNumber>(1);
  const [hasActiveStudioProject, setHasActiveStudioProject] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [anchorTaskId, setAnchorTaskId] = useState<string | null>(null);
  const [anchorMicroStep, setAnchorMicroStep] = useState('');
  const [anchorDoneDefinition, setAnchorDoneDefinition] = useState('');
  const [autoScheduleEnabled, setAutoScheduleEnabled] = useState(true);
  const [planOverrides, setPlanOverrides] = useState<SmartSprintPlanOverrides>({});
  const [templatesLoaded, setTemplatesLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [quickAdd, setQuickAdd] = useState<{ isOpen: boolean; hat: HatType; tier: TaskTier }>({
    isOpen: false, hat: 'teaching', tier: 'must_this_week',
  });
  const [taskBankOpen, setTaskBankOpen] = useState(false);

  const weekStartDate = activeSprint?.week_start_date ?? getUpcomingSundayIso();

  useEffect(() => {
    if (asyncState.status !== 'success' || initializedRef.current) return;
    initializedRef.current = true;
    const validOpenIds = new Set(tasks.filter((t) => t.status !== 'done').map((t) => t.id));
    const draft = loadMotzashDraft(weekStartDate);
    if (draft) {
      const filteredIds = draft.selectedTaskIds.filter((id) => validOpenIds.has(id));
      const validAnchor =
        draft.anchorTaskId && validOpenIds.has(draft.anchorTaskId)
          ? draft.anchorTaskId
          : null;
      const rawOv = draft.planOverrides ?? {};
      const cleanedOverrides: SmartSprintPlanOverrides = {
        forceSprintTaskIds: (rawOv.forceSprintTaskIds ?? []).filter((id) => validOpenIds.has(id)),
        forceMidweekTaskIds: (rawOv.forceMidweekTaskIds ?? []).filter((id) => validOpenIds.has(id)),
        pinnedSprintDay: Object.fromEntries(
          Object.entries(rawOv.pinnedSprintDay ?? {}).filter(([id]) => validOpenIds.has(id)),
        ),
      };
      setStep(draft.step);
      setHasActiveStudioProject(draft.hasActiveStudioProject);
      setSelectedTaskIds(filteredIds);
      setAnchorTaskId(validAnchor);
      setAnchorMicroStep(draft.anchorMicroStep);
      setAnchorDoneDefinition(draft.anchorDoneDefinition);
      setAutoScheduleEnabled(draft.autoScheduleEnabled ?? true);
      setPlanOverrides(cleanedOverrides);
      return;
    }

    setHasActiveStudioProject(activeSprint?.has_active_studio_project ?? false);
    const initialIds = activeSprint
      ? tasks.filter((t) => t.sprint_id === activeSprint.id && t.status !== 'done').map((t) => t.id)
      : tasks.filter((t) => t.status !== 'done' && t.tier === 'must_this_week').map((t) => t.id);
    const initialAnchorId = activeSprint?.anchor_task_id ?? null;
    setSelectedTaskIds(initialIds);
    setAnchorTaskId(initialAnchorId);
    if (initialAnchorId) {
      const anchorTask = tasks.find((t) => t.id === initialAnchorId);
      if (anchorTask) {
        setAnchorMicroStep(anchorTask.first_micro_step);
        setAnchorDoneDefinition(anchorTask.done_definition);
      }
    }
  }, [asyncState.status, activeSprint, tasks, weekStartDate]);

  useEffect(() => {
    if (!initializedRef.current) {
      return;
    }
    const draft: MotzashDraft = {
      step,
      weekStartDate,
      hasActiveStudioProject,
      selectedTaskIds,
      anchorTaskId,
      anchorMicroStep,
      anchorDoneDefinition,
      autoScheduleEnabled,
      planOverrides,
    };
    saveMotzashDraft(draft);
  }, [
    step,
    weekStartDate,
    hasActiveStudioProject,
    selectedTaskIds,
    anchorTaskId,
    anchorMicroStep,
    anchorDoneDefinition,
    autoScheduleEnabled,
    planOverrides,
  ]);
  const openTasks = useMemo(() => tasks.filter((t) => t.status !== 'done'), [tasks]);

  const previewCapacity = useMemo(() => {
    const selectedSet = new Set(selectedTaskIds);
    const previewId = activeSprint?.id ?? '__wizard_preview__';
    const sundayIso = getSprintDayDateIso(weekStartDate, 'sunday');
    const mondayIso = getSprintDayDateIso(weekStartDate, 'monday');
    const previewSprint: WeeklySprint = {
      id: previewId, user_id: settings.user_id, week_start_date: weekStartDate, status: 'planning',
      has_active_studio_project: hasActiveStudioProject, anchor_task_id: anchorTaskId, motzash_completed_at: null, completed_at: null,
    };
    const previewTasks: Task[] = openTasks.map((task) => {
      const d = task.scheduled_start?.slice(0, 10);
      const keepSchedule = d === sundayIso || d === mondayIso;
      return {
        ...task,
        sprint_id: selectedSet.has(task.id) ? previewId : null,
        scheduled_start: keepSchedule ? task.scheduled_start : null,
        scheduled_end: keepSchedule ? task.scheduled_end : null,
      };
    });
    return calculateSprintCapacity({
      sprint: previewSprint, tasks: previewTasks, settings, externalEvents, days: ['sunday', 'monday'], weekStartDate,
    });
  }, [selectedTaskIds, activeSprint?.id, weekStartDate, settings, hasActiveStudioProject, anchorTaskId, openTasks, externalEvents]);

  const smartPlan = useMemo(
    () =>
      generateSmartSprintPlan({
        weekStartDate,
        selectedTaskIds,
        allTasks: tasks,
        settings,
        externalEvents,
        schoolPlans,
        hasActiveStudioProject,
        overrides: planOverrides,
        now: new Date(),
      }),
    [
      weekStartDate,
      selectedTaskIds,
      tasks,
      settings,
      externalEvents,
      schoolPlans,
      hasActiveStudioProject,
      planOverrides,
    ],
  );

  const manualAnchorCandidates = useMemo(() => {
    const selectedSet = new Set(selectedTaskIds);
    return openTasks.filter((t) => selectedSet.has(t.id)).sort((a, b) => {
      if (a.energy_slot !== b.energy_slot) return a.energy_slot === 'morning_peak' ? -1 : 1;
      if (a.tier === 'must_this_week' && b.tier !== 'must_this_week') return -1;
      if (b.tier === 'must_this_week' && a.tier !== 'must_this_week') return 1;
      return a.created_at.localeCompare(b.created_at);
    });
  }, [selectedTaskIds, openTasks]);

  const anchorCandidates = useMemo(() => {
    if (!autoScheduleEnabled) {
      return manualAnchorCandidates;
    }
    const ordered = [
      ...smartPlan.sunday.map((p) => p.task),
      ...smartPlan.monday.map((p) => p.task),
    ];
    if (ordered.length > 0) {
      return ordered;
    }
    return smartPlan.overflow.map((o) => o.task);
  }, [autoScheduleEnabled, manualAnchorCandidates, smartPlan]);

  useEffect(() => {
    if (anchorCandidates.length === 0) {
      setAnchorTaskId(null);
      return;
    }
    const existing = anchorCandidates.find((t) => t.id === anchorTaskId);
    if (existing) {
      return;
    }
    const recommended = autoScheduleEnabled
      ? anchorCandidates.find((t) => t.id === smartPlan.recommendedAnchorTaskId)
      : undefined;
    const target = recommended ?? anchorCandidates[0] ?? null;
    if (target && target.id !== anchorTaskId) {
      setAnchorTaskId(target.id);
      setAnchorMicroStep(target.first_micro_step);
      setAnchorDoneDefinition(target.done_definition);
    }
  }, [anchorCandidates, anchorTaskId, autoScheduleEnabled, smartPlan.recommendedAnchorTaskId]);

  const hasPlanOverrides =
    (planOverrides.forceSprintTaskIds?.length ?? 0) > 0 ||
    (planOverrides.forceMidweekTaskIds?.length ?? 0) > 0 ||
    Object.keys(planOverrides.pinnedSprintDay ?? {}).length > 0;

  if (asyncState.status === 'loading') {
    return <LoadingSkeleton variant="wizard" />;
  }

  if (asyncState.status === 'error') {
    return (
      <ErrorBanner
        message={asyncState.error ?? 'לא הצלחנו לטעון את אשף התכנון'}
        onRetry={() => void reload()}
        secondaryAction={{
          label: 'אפס נתונים',
          onClick: () => void resetAllData(),
        }}
      />
    );
  }

  const handleLoadTemplates = async () => {
    const created = await applyRecurringTemplatesToSprint(activeSprint?.id);
    const tplKeys = new Set(templates.map((tpl) => `${tpl.hat}::${tpl.title.trim()}`));
    const existingMatchedIds = openTasks
      .filter((t) => tplKeys.has(`${t.hat}::${t.title.trim()}`))
      .map((t) => t.id);
    setSelectedTaskIds((prev) =>
      Array.from(new Set([...prev, ...existingMatchedIds, ...created.map((t) => t.id)])),
    );
    setTemplatesLoaded(true);
  };

  const handleMoveTaskToDay = (taskId: string, dayKey: SprintDayKey) => {
    setPlanOverrides((prev) => ({
      forceSprintTaskIds: Array.from(new Set([...(prev.forceSprintTaskIds ?? []), taskId])),
      forceMidweekTaskIds: (prev.forceMidweekTaskIds ?? []).filter((id) => id !== taskId),
      pinnedSprintDay: {
        ...(prev.pinnedSprintDay ?? {}),
        [taskId]: dayKey,
      },
    }));
  };

  const handleMoveTaskToMidweek = (taskId: string) => {
    setPlanOverrides((prev) => {
      const nextPinned = { ...(prev.pinnedSprintDay ?? {}) };
      delete nextPinned[taskId];
      return {
        forceSprintTaskIds: (prev.forceSprintTaskIds ?? []).filter((id) => id !== taskId),
        forceMidweekTaskIds: Array.from(new Set([...(prev.forceMidweekTaskIds ?? []), taskId])),
        pinnedSprintDay: nextPinned,
      };
    });
  };

  const handleKeepTaskInSprint = (taskId: string) => {
    setPlanOverrides((prev) => ({
      ...prev,
      forceSprintTaskIds: Array.from(new Set([...(prev.forceSprintTaskIds ?? []), taskId])),
      forceMidweekTaskIds: (prev.forceMidweekTaskIds ?? []).filter((id) => id !== taskId),
    }));
  };

  const handleConfirmLock = async () => {
    const canLockMidweekOnly =
      autoScheduleEnabled && selectedTaskIds.length > 0 && smartPlan.midweek.length > 0;
    if (!anchorTaskId && !canLockMidweekOnly) return;

    setSubmitting(true);
    setWizardError(null);
    try {
      const sprintPlacements = autoScheduleEnabled
        ? [...smartPlan.sunday, ...smartPlan.monday].map((p) => ({
            taskId: p.taskId,
            startIso: p.startIso,
            endIso: p.endIso,
            energySlot: p.energySlot,
          }))
        : undefined;
      const midweekPocketPlacements = autoScheduleEnabled
        ? smartPlan.midweek
            .filter((m) => m.destination === 'pocket' && m.startIso && m.endIso)
            .map((m) => ({
              taskId: m.taskId,
              startIso: m.startIso!,
              endIso: m.endIso!,
            }))
        : undefined;
      const midweekSchoolPlacements = autoScheduleEnabled
        ? smartPlan.midweek
            .filter((m) => m.destination === 'school_block' && m.schoolPlanKey)
            .map((m) => ({
              taskId: m.taskId,
              planKey: m.schoolPlanKey!,
            }))
        : undefined;

      await startOrUpdateMotzashSprint({
        weekStartDate,
        hasActiveStudioProject,
        selectedTaskIds,
        anchorTaskId,
        anchorMicroStep: anchorMicroStep.trim(),
        anchorDoneDefinition: anchorDoneDefinition.trim(),
        activateNow: true,
        sprintPlacements,
        midweekPocketPlacements,
        midweekSchoolPlacements,
      });
      clearMotzashDraft();
      onComplete();
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : 'שמירת הספרינט נכשלה. נסה שוב.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="אשף תכנון מוצאי שבת" className="space-y-4">
      {actionError && <ErrorBanner message={actionError} onDismiss={clearActionError} onRetry={() => void reload()} />}
      <WizardStepper currentStep={step} onStepSelect={setStep} />

      {step === 1 && (
        <Step1Availability
          weekStartDate={weekStartDate} settings={settings} externalEvents={externalEvents}
          calendarSync={calendarSync} templates={templates} templatesLoaded={templatesLoaded}
          onSyncCalendar={async () => {
            await syncGoogleCalendar(
              `${weekStartDate}T00:00:00`,
              `${getMidweekDayDateIso(weekStartDate, 'friday')}T23:59:59`,
            );
          }}
          onConnectCalendar={async () => {
            if (calendarSync.status === 'needs_reconnect') {
              await reconnectGoogleCalendar();
              return;
            }
            if (!isGoogleCalendarConfigured && onOpenCalendarSettings) {
              onOpenCalendarSettings();
              return;
            }
            await connectGoogleCalendar();
          }}
          onAddManualBlock={async (input) => { await addManualExternalEvent(input); }}
          onDeleteManualBlock={async (id) => { await deleteManualExternalEvent(id); }}
          onLoadTemplates={handleLoadTemplates}
          onNext={() => setStep(2)}
        />
      )}

      {step === 2 && (
        <Step2TaskBasket
          tasks={openTasks} selectedTaskIds={selectedTaskIds} hasActiveStudioProject={hasActiveStudioProject}
          capacity={previewCapacity} dailyErrandsCap={settings.daily_home_errands_cap_minutes}
          onToggleTask={(id) => setSelectedTaskIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
          onToggleStudioMode={setHasActiveStudioProject}
          onOpenQuickAdd={(hat, tier) => setQuickAdd({ isOpen: true, hat, tier })}
          onOpenTaskBank={() => setTaskBankOpen(true)}
          onBack={() => setStep(1)}
          onNext={() => setStep(3)}
        />
      )}

      {step === 3 && (
        <Step3AnchorLock
          candidateTasks={anchorCandidates}
          anchorTaskId={anchorTaskId}
          anchorMicroStep={anchorMicroStep}
          anchorDoneDefinition={anchorDoneDefinition}
          autoScheduleEnabled={autoScheduleEnabled}
          smartPlan={smartPlan}
          hasPlanOverrides={hasPlanOverrides}
          submitting={submitting}
          errorMessage={wizardError}
          onToggleAutoSchedule={setAutoScheduleEnabled}
          onMoveTaskToDay={handleMoveTaskToDay}
          onMoveTaskToMidweek={handleMoveTaskToMidweek}
          onKeepTaskInSprint={handleKeepTaskInSprint}
          onResetPlanOverrides={() => setPlanOverrides({})}
          onSelectAnchor={(id) => {
            setAnchorTaskId(id);
            const found = anchorCandidates.find((t) => t.id === id);
            if (found) {
              setAnchorMicroStep(found.first_micro_step);
              setAnchorDoneDefinition(found.done_definition);
            }
          }}
          onChangeMicroStep={setAnchorMicroStep}
          onChangeDoneDefinition={setAnchorDoneDefinition}
          onBack={() => setStep(2)}
          onConfirmLock={() => void handleConfirmLock()}
        />
      )}

      <TaskFormModal
        isOpen={quickAdd.isOpen}
        onClose={() => setQuickAdd((p) => ({ ...p, isOpen: false }))}
        defaultHat={quickAdd.hat}
        defaultTier={quickAdd.tier}
        addToSprintByDefault={false}
        onSaved={(saved) => setSelectedTaskIds((p) => (p.includes(saved.id) ? p : [...p, saved.id]))}
      />

      <TaskBankModal
        isOpen={taskBankOpen}
        onClose={() => setTaskBankOpen(false)}
        onTaskAdded={(added) =>
          setSelectedTaskIds((p) => (p.includes(added.id) ? p : [...p, added.id]))
        }
      />
    </section>
  );
}
