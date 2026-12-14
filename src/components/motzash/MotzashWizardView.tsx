import { useEffect, useMemo, useRef, useState } from 'react';
import type { HatType, Task, TaskTier, WeeklySprint } from '../../types';
import { calculateSprintCapacity } from '../../lib/capacityEngine';
import { getSprintDayDateIso, getUpcomingSundayIso } from '../../lib/dateUtils';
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
    asyncState, settings, activeSprint, tasks, templates, externalEvents, calendarSync, isGoogleCalendarConfigured,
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
  const [templatesLoaded, setTemplatesLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [quickAdd, setQuickAdd] = useState<{ isOpen: boolean; hat: HatType; tier: TaskTier }>({
    isOpen: false, hat: 'teaching', tier: 'must_this_week',
  });
  const [taskBankOpen, setTaskBankOpen] = useState(false);

  useEffect(() => {
    if (asyncState.status !== 'success' || initializedRef.current) return;
    initializedRef.current = true;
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
  }, [asyncState.status, activeSprint, tasks]);

  const weekStartDate = activeSprint?.week_start_date ?? getUpcomingSundayIso();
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

  const anchorCandidates = useMemo(() => {
    const selectedSet = new Set(selectedTaskIds);
    return openTasks.filter((t) => selectedSet.has(t.id)).sort((a, b) => {
      if (a.energy_slot !== b.energy_slot) return a.energy_slot === 'morning_peak' ? -1 : 1;
      if (a.tier === 'must_this_week' && b.tier !== 'must_this_week') return -1;
      if (b.tier === 'must_this_week' && a.tier !== 'must_this_week') return 1;
      return a.created_at.localeCompare(b.created_at);
    });
  }, [selectedTaskIds, openTasks]);

  useEffect(() => {
    if (anchorCandidates.length === 0) {
      setAnchorTaskId(null);
      return;
    }
    const target = anchorCandidates.find((t) => t.id === anchorTaskId) ?? anchorCandidates[0] ?? null;
    if (target && target.id !== anchorTaskId) {
      setAnchorTaskId(target.id);
      setAnchorMicroStep(target.first_micro_step);
      setAnchorDoneDefinition(target.done_definition);
    }
  }, [anchorCandidates, anchorTaskId]);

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
      Array.from(new Set([...prev, ...existingMatchedIds, ...created.map((t) => t.id)]))
    );
    setTemplatesLoaded(true);
  };

  const handleConfirmLock = async () => {
    if (!anchorTaskId) return;
    setSubmitting(true);
    setWizardError(null);
    try {
      await startOrUpdateMotzashSprint({
        weekStartDate, hasActiveStudioProject, selectedTaskIds, anchorTaskId,
        anchorMicroStep: anchorMicroStep.trim(), anchorDoneDefinition: anchorDoneDefinition.trim(), activateNow: true,
      });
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
          onSyncCalendar={async () => { await syncGoogleCalendar(`${weekStartDate}T00:00:00`, `${getSprintDayDateIso(weekStartDate, 'monday')}T23:59:59`); }}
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
          candidateTasks={anchorCandidates} anchorTaskId={anchorTaskId} anchorMicroStep={anchorMicroStep}
          anchorDoneDefinition={anchorDoneDefinition} submitting={submitting} errorMessage={wizardError}
          onSelectAnchor={(id) => {
            setAnchorTaskId(id);
            const found = anchorCandidates.find((t) => t.id === id);
            if (found) { setAnchorMicroStep(found.first_micro_step); setAnchorDoneDefinition(found.done_definition); }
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
