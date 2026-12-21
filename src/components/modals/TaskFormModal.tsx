import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Headphones, Home, Rocket } from 'lucide-react';
import type { EnergySlot, HatType, Task, TaskLocation, TaskTier } from '../../types';
import { HAT_META, HAT_ORDER, TASK_LOCATION_META, TIER_META } from '../../lib/constants';
import { useSprint } from '../../store/SprintContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { ToggleSwitch } from '../ui/ToggleSwitch';

export interface TaskFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTask?: Task | null;
  defaultHat?: HatType;
  defaultTier?: TaskTier;
  addToSprintByDefault?: boolean;
  onSaved?: (task: Task) => void;
}

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90];
const INPUT_CLS =
  'w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white px-3 text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:border-[#6B4423] focus:outline-none';

const HAT_ICONS: Record<HatType, ReactNode> = {
  teaching: <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />,
  studio: <Headphones className="h-3.5 w-3.5" aria-hidden="true" />,
  home_errands: <Home className="h-3.5 w-3.5" aria-hidden="true" />,
  personal_projects: <Rocket className="h-3.5 w-3.5" aria-hidden="true" />,
};

export function TaskFormModal({
  isOpen,
  onClose,
  initialTask,
  defaultHat = 'teaching',
  defaultTier,
  addToSprintByDefault = false,
  onSaved,
}: TaskFormModalProps) {
  const { activeSprint, createTask, updateTask } = useSprint();
  const isEditing = Boolean(initialTask);

  const [title, setTitle] = useState('');
  const [hat, setHat] = useState<HatType>(defaultHat);
  const [tier, setTier] = useState<TaskTier>(
    defaultTier ?? HAT_META[defaultHat].defaultTier,
  );
  const [energySlot, setEnergySlot] = useState<EnergySlot>(
    HAT_META[defaultHat].defaultEnergySlot,
  );
  const [location, setLocation] = useState<TaskLocation | ''>('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [firstMicroStep, setFirstMicroStep] = useState('');
  const [doneDefinition, setDoneDefinition] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [includeInSprint, setIncludeInSprint] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorText(null);
    if (initialTask) {
      setTitle(initialTask.title);
      setHat(initialTask.hat);
      setTier(initialTask.tier);
      setEnergySlot(initialTask.energy_slot);
      setLocation(initialTask.location ?? '');
      setEstimatedMinutes(initialTask.estimated_minutes);
      setFirstMicroStep(initialTask.first_micro_step);
      setDoneDefinition(initialTask.done_definition);
      setDueDate(initialTask.due_date ?? '');
      setIncludeInSprint(Boolean(initialTask.sprint_id));
      setShowAdvanced(true);
      return;
    }
    const nextTier = defaultTier ?? HAT_META[defaultHat].defaultTier;
    const isErrand = defaultHat === 'home_errands' || nextTier === 'errand';
    setTitle('');
    setHat(defaultHat);
    setTier(nextTier);
    setEnergySlot(
      isErrand ? 'afternoon_light' : HAT_META[defaultHat].defaultEnergySlot,
    );
    setLocation('');
    setEstimatedMinutes(defaultHat === 'home_errands' ? 15 : 45);
    setFirstMicroStep('');
    setDoneDefinition('');
    setDueDate('');
    setIncludeInSprint(addToSprintByDefault);
    setShowAdvanced(false);
  }, [isOpen, initialTask, defaultHat, defaultTier, addToSprintByDefault]);

  const isErrandLockedAfternoon = hat === 'home_errands' || tier === 'errand';

  const handleHatChange = (nextHat: HatType) => {
    setHat(nextHat);
    if (!isEditing) {
      const meta = HAT_META[nextHat];
      setTier(meta.defaultTier);
      setEnergySlot(meta.defaultEnergySlot);
      if (nextHat === 'home_errands' && estimatedMinutes > 45) {
        setEstimatedMinutes(15);
      }
    } else if (nextHat === 'home_errands') {
      setEnergySlot('afternoon_light');
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return setErrorText('יש להזין שם למשימה.');
    if (
      !Number.isFinite(estimatedMinutes) ||
      estimatedMinutes < 5 ||
      estimatedMinutes > 360
    ) {
      return setErrorText('משך המשימה חייב להיות בין 5 ל-360 דקות.');
    }

    const targetSprintId = includeInSprint
      ? (initialTask?.sprint_id ?? activeSprint?.id ?? null)
      : null;

    const normalizedDueDate = dueDate.trim() || null;

    const basePayload = {
      title: trimmedTitle,
      hat,
      tier,
      energy_slot: isErrandLockedAfternoon
        ? ('afternoon_light' as const)
        : energySlot,
      estimated_minutes: Math.round(estimatedMinutes),
      first_micro_step:
        firstMicroStep.trim() || 'לפתוח את הקובץ ולהתחיל בצעד קטן',
      done_definition:
        doneDefinition.trim() || 'תוצר ראשוני מוכן ועומד בהגדרת 80%',
      sprint_id: targetSprintId,
      due_date: normalizedDueDate,
      ...(location ? { location } : initialTask ? { location: undefined } : {}),
    };

    setSaving(true);
    setErrorText(null);
    try {
      if (initialTask) {
        const nextStatus =
          initialTask.status === 'done'
            ? ('done' as const)
            : targetSprintId
              ? initialTask.status === 'in_progress'
                ? ('in_progress' as const)
                : ('planned' as const)
              : ('backlog' as const);
        const updatePayload = {
          ...basePayload,
          status: nextStatus,
          ...(targetSprintId
            ? {}
            : {
                scheduled_start: null,
                scheduled_end: null,
                google_event_id: null,
              }),
        };
        await updateTask(initialTask.id, updatePayload);
        onSaved?.({
          ...initialTask,
          ...updatePayload,
          updated_at: new Date().toISOString(),
        });
      } else {
        const created = await createTask(basePayload);
        onSaved?.(created);
      }
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'שמירת המשימה נכשלה. נסה שוב.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'עריכת משימה' : 'משימה חדשה'}
      subtitle={
        isEditing
          ? 'עדכון פרטי המשימה, עדיפות וזמן משוער'
          : 'הוספה מהירה בשלושה פרטים — את השאר נמלא עבורך'
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-start">
        {errorText && (
          <div
            role="alert"
            className="rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] px-3 py-2 text-xs font-medium text-[#B44332]"
          >
            {errorText}
          </div>
        )}

        <div className="min-w-0">
          <label
            htmlFor="task-title-input"
            className="block text-xs font-bold text-[#2E241C] mb-1.5"
          >
            מה צריך לעשות? *
          </label>
          <input
            id="task-title-input"
            type="text"
            autoFocus={!isEditing}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="למשל: הכנת מערך שיעור כיתה ט׳"
            className={INPUT_CLS}
          />
        </div>

        <div>
          <span className="block text-xs font-bold text-[#2E241C] mb-1.5">
            תחום
          </span>
          <div className="grid grid-cols-2 gap-2">
            {HAT_ORDER.map((hatKey) => {
              const meta = HAT_META[hatKey];
              const isSelected = hat === hatKey;
              return (
                <button
                  key={hatKey}
                  type="button"
                  onClick={() => handleHatChange(hatKey)}
                  className={[
                    'min-w-0 min-h-11 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer text-start',
                    isSelected
                      ? `${meta.bgClass} ${meta.textClass} ${meta.borderClass} font-bold`
                      : 'border-[#E2D6C5] bg-white text-[#5E5045] hover:bg-[#F4EFE6]',
                  ].join(' ')}
                >
                  {HAT_ICONS[hatKey]}
                  <span className="truncate">{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="task-minutes-input"
            className="block text-xs font-bold text-[#2E241C] mb-1.5"
          >
            כמה זמן זה ייקח?
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {DURATION_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setEstimatedMinutes(mins)}
                className={[
                  'min-h-11 min-w-11 sm:min-h-9 rounded-lg border px-3 py-2 sm:py-1.5 text-xs font-medium cursor-pointer transition-colors',
                  estimatedMinutes === mins
                    ? 'border-[#6B4423] bg-[#6B4423] text-white'
                    : 'border-[#E2D6C5] bg-white text-[#5E5045] hover:bg-[#F4EFE6]',
                ].join(' ')}
              >
                <span dir="ltr" className="tabular-nums">
                  {mins}
                </span>{' '}
                דק&apos;
              </button>
            ))}
            <input
              id="task-minutes-input"
              type="number"
              min={5}
              max={360}
              step={5}
              dir="ltr"
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
              aria-label="משך מותאם בדקות"
              className="w-24 min-w-0 max-w-full h-11 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2 text-xs text-center tabular-nums focus:border-[#6B4423] focus:outline-none"
            />
          </div>
        </div>

        {activeSprint && (
          <div className="rounded-xl border border-[#E2D6C5] bg-white px-3.5 py-2.5">
            <ToggleSwitch
              checked={includeInSprint}
              onChange={setIncludeInSprint}
              label="כלול בספרינט הנוכחי"
              description="יופיע מיד במסך היום"
            />
          </div>
        )}

        <div className="rounded-xl border border-[#E2D6C5] bg-[#FFFDF9]/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            aria-expanded={showAdvanced}
            className="flex w-full min-h-11 items-center justify-between gap-2 px-3.5 py-2 text-xs font-bold text-[#6B4423] hover:bg-[#F4EFE6]/60 transition-colors cursor-pointer"
          >
            <span>אפשרויות נוספות (עדיפות, תאריך יעד, צעד ראשון)</span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showAdvanced && (
            <div className="space-y-3 border-t border-[#E2D6C5]/80 px-3.5 py-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="task-tier-select"
                    className="block text-xs font-bold text-[#2E241C] mb-1"
                  >
                    עדיפות
                  </label>
                  <select
                    id="task-tier-select"
                    value={tier}
                    onChange={(e) => {
                      const nextTier = e.target.value as TaskTier;
                      setTier(nextTier);
                      if (nextTier === 'errand') setEnergySlot('afternoon_light');
                    }}
                    className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white ps-3 pe-8 text-xs sm:text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none"
                  >
                    {(Object.keys(TIER_META) as TaskTier[]).map((tierKey) => (
                      <option key={tierKey} value={tierKey}>
                        {TIER_META[tierKey].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="task-energy-select"
                    className="block text-xs font-bold text-[#2E241C] mb-1"
                  >
                    חלון זמן
                  </label>
                  <select
                    id="task-energy-select"
                    value={isErrandLockedAfternoon ? 'afternoon_light' : energySlot}
                    disabled={isErrandLockedAfternoon}
                    onChange={(e) => setEnergySlot(e.target.value as EnergySlot)}
                    className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white ps-3 pe-8 text-xs sm:text-sm text-[#2E241C] disabled:bg-[#F4EFE6] disabled:text-[#8C7D70] focus:border-[#6B4423] focus:outline-none"
                  >
                    <option value="morning_peak">שיא הריכוז (בוקר)</option>
                    <option value="afternoon_light">צהריים / מעבר</option>
                  </select>
                  {isErrandLockedAfternoon && (
                    <p className="mt-1 text-xs text-[#7D6548]">
                      סידורים ובית משובצים לצהריים בלבד.
                    </p>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="task-location-select"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  מיקום ביצוע (לשיבוץ חכם)
                </label>
                <select
                  id="task-location-select"
                  value={location}
                  onChange={(e) => setLocation(e.target.value as TaskLocation | '')}
                  className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white ps-3 pe-8 text-xs sm:text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none"
                >
                  <option value="">אוטומטי (מומלץ)</option>
                  {(Object.keys(TASK_LOCATION_META) as TaskLocation[]).map((locKey) => (
                    <option key={locKey} value={locKey}>
                      {TASK_LOCATION_META[locKey].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="task-due-date"
                    className="block text-xs font-bold text-[#2E241C]"
                  >
                    תאריך יעד (אופציונלי)
                  </label>
                  {dueDate && (
                    <button
                      type="button"
                      onClick={() => setDueDate('')}
                      className="inline-flex min-h-11 items-center -my-2.5 px-2 text-xs font-medium text-[#8C7D70] hover:text-[#B44332] cursor-pointer"
                    >
                      נקה תאריך
                    </button>
                  )}
                </div>
                <input
                  id="task-due-date"
                  type="date"
                  dir="ltr"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className={`${INPUT_CLS} tabular-nums`}
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="task-micro-step"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  צעד ראשון (2 דקות)
                </label>
                <input
                  id="task-micro-step"
                  type="text"
                  value={firstMicroStep}
                  onChange={(e) => setFirstMicroStep(e.target.value)}
                  placeholder="למשל: לפתוח את קובץ המצגת"
                  className={INPUT_CLS}
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="task-done-def"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  הגדרת &quot;מספיק טוב (80%)&quot;
                </label>
                <input
                  id="task-done-def"
                  type="text"
                  value={doneDefinition}
                  onChange={(e) => setDoneDefinition(e.target.value)}
                  placeholder="למשל: מערך שיעור מוכן להדפסה"
                  className={INPUT_CLS}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="outline" size="md" onClick={onClose} disabled={saving}>
            ביטול
          </Button>
          <Button type="submit" variant="primary" size="md" loading={saving}>
            {isEditing
              ? 'שמור שינויים'
              : includeInSprint
                ? 'הוסף לספרינט'
                : 'צור משימה'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
