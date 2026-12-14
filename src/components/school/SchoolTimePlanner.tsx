import { useEffect, useMemo, useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Check,
  GraduationCap,
  GripVertical,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { SchoolTaskBlock, Task } from '../../types';
import { SCHOOL_TASK_BLOCK_STYLE } from '../../lib/constants';
import { formatHebrewFullDate } from '../../lib/dateUtils';
import {
  getSchoolPlanKey,
  suggestTasksForSchoolBlock,
  swapSuggestion,
  type SchoolTaskSuggestion,
} from '../../lib/schoolTimeEngine';
import { getVisibleBankItems } from '../../lib/taskBankEngine';
import { useSprint } from '../../store/SprintContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface SchoolTimePlannerProps {
  block: SchoolTaskBlock | null;
  onClose: () => void;
  onStartFocus?: (taskId: string) => void;
}

const MAX_VISIBLE_SUGGESTIONS = 4;

type DragPayload =
  | { type: 'planned'; index: number; taskId: string }
  | { type: 'suggestion'; suggestionId: string };

export function SchoolTimePlanner({
  block,
  onClose,
  onStartFocus,
}: SchoolTimePlannerProps) {
  const {
    tasks,
    taskBank,
    schoolPlans,
    addBankItemToTasks,
    setSchoolPlan,
    addToSchoolPlan,
    removeFromSchoolPlan,
    reorderSchoolPlan,
    toggleTaskDone,
  } = useSprint();

  const [swappedOutIds, setSwappedOutIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedOpenTaskId, setSelectedOpenTaskId] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [autoFilling, setAutoFilling] = useState(false);
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dragOverPlannedZone, setDragOverPlannedZone] = useState(false);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const planKey = block ? getSchoolPlanKey(block.date_iso, block.id) : '';

  useEffect(() => {
    setSwappedOutIds([]);
    setPickerOpen(false);
    setSelectedOpenTaskId('');
    setDragPayload(null);
    setDragOverPlannedZone(false);
    setDragOverIndex(null);
  }, [planKey]);

  const taskById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of tasks) {
      map.set(t.id, t);
    }
    return map;
  }, [tasks]);

  const plannedIds = useMemo(
    () => (planKey ? (schoolPlans[planKey] ?? []) : []),
    [planKey, schoolPlans],
  );

  const plannedTasks = useMemo(
    () =>
      plannedIds
        .map((id) => taskById.get(id))
        .filter((t): t is Task => Boolean(t)),
    [plannedIds, taskById],
  );

  const plannedMinutes = useMemo(
    () =>
      plannedTasks.reduce(
        (sum, t) => sum + Math.max(0, Math.round(t.estimated_minutes)),
        0,
      ),
    [plannedTasks],
  );

  const visibleSchoolBankItems = useMemo(
    () => getVisibleBankItems(taskBank, { category: 'school' }),
    [taskBank],
  );

  const allSuggestions = useMemo(() => {
    if (!block) {
      return [];
    }
    return suggestTasksForSchoolBlock({
      block,
      tasks,
      bankItems: visibleSchoolBankItems,
      now: new Date(),
      planned: plannedTasks.map((t) => t.id),
    });
  }, [block, tasks, visibleSchoolBankItems, plannedTasks]);

  const displayedSuggestions = useMemo(() => {
    const dismissed = new Set(swappedOutIds);
    const active = allSuggestions.filter((s) => !dismissed.has(s.id));
    if (active.length > 0) {
      return active.slice(0, MAX_VISIBLE_SUGGESTIONS);
    }
    return allSuggestions.slice(0, MAX_VISIBLE_SUGGESTIONS);
  }, [allSuggestions, swappedOutIds]);

  const availableOpenTasks = useMemo(() => {
    const plannedSet = new Set(plannedTasks.map((t) => t.id));
    return tasks
      .filter((t) => t.status !== 'done' && !plannedSet.has(t.id))
      .sort((a, b) => {
        const aTeaching = a.hat === 'teaching' ? 0 : 1;
        const bTeaching = b.hat === 'teaching' ? 0 : 1;
        if (aTeaching !== bTeaching) return aTeaching - bTeaching;
        return a.title.localeCompare(b.title, 'he');
      });
  }, [tasks, plannedTasks]);

  if (!block) {
    return null;
  }

  const remainingMinutes = Math.max(0, block.minutes - plannedMinutes);
  const isOverBudget = plannedMinutes > block.minutes;
  const progressPct = Math.min(
    100,
    Math.round((plannedMinutes / Math.max(1, block.minutes)) * 100),
  );

  const handleAcceptSuggestion = async (suggestion: SchoolTaskSuggestion) => {
    setBusyId(suggestion.id);
    try {
      let taskId = suggestion.id;
      if (suggestion.kind === 'bank' && suggestion.bankItem) {
        const created = await addBankItemToTasks(
          suggestion.bankItem,
          suggestion.minutes,
        );
        taskId = created.id;
      }
      await addToSchoolPlan(planKey, taskId);
      setSwappedOutIds((prev) => prev.filter((id) => id !== suggestion.id));
    } finally {
      setBusyId(null);
    }
  };

  const handleSwapSuggestion = (suggestion: SchoolTaskSuggestion) => {
    const currentlyShownIds = displayedSuggestions.map((s) => s.id);
    const excludeSet = new Set([...swappedOutIds, ...currentlyShownIds]);
    const replacement = swapSuggestion(suggestion, allSuggestions, excludeSet);
    if (replacement) {
      setSwappedOutIds((prev) =>
        prev.includes(suggestion.id) ? prev : [...prev, suggestion.id],
      );
      return;
    }
    // If we exhausted all unseen candidates, cycle back cleanly
    const anyAlternative = swapSuggestion(suggestion, allSuggestions, []);
    if (anyAlternative) {
      setSwappedOutIds([suggestion.id]);
    }
  };

  const handleAutoSuggestPlan = async () => {
    setAutoFilling(true);
    try {
      const nextIds = plannedTasks.map((t) => t.id);
      const workingTasks: Task[] = [...tasks];
      let budgetLeft = Math.max(0, block.minutes - plannedMinutes);
      let safety = 0;

      while (budgetLeft > 0 && safety < 10) {
        safety += 1;
        const candidates = suggestTasksForSchoolBlock({
          block,
          tasks: workingTasks,
          bankItems: visibleSchoolBankItems,
          now: new Date(),
          planned: nextIds,
        });
        const topFit = candidates.find((c) => c.fits && c.minutes <= budgetLeft);
        if (!topFit) {
          break;
        }
        if (topFit.kind === 'bank' && topFit.bankItem) {
          const created = await addBankItemToTasks(
            topFit.bankItem,
            topFit.minutes,
          );
          workingTasks.push(created);
          nextIds.push(created.id);
          budgetLeft = Math.max(0, budgetLeft - created.estimated_minutes);
        } else {
          nextIds.push(topFit.id);
          budgetLeft = Math.max(0, budgetLeft - topFit.minutes);
        }
      }

      if (nextIds.length > plannedTasks.length) {
        await setSchoolPlan(planKey, nextIds);
      }
    } finally {
      setAutoFilling(false);
    }
  };

  const handleAddOpenTask = async () => {
    if (!selectedOpenTaskId) return;
    setBusyId(selectedOpenTaskId);
    try {
      await addToSchoolPlan(planKey, selectedOpenTaskId);
      setSelectedOpenTaskId('');
      setPickerOpen(false);
    } finally {
      setBusyId(null);
    }
  };

  // HTML5 Drag & Drop handlers
  const handlePlannedDragStart = (
    event: DragEvent<HTMLElement>,
    index: number,
    taskId: string,
  ) => {
    const payload: DragPayload = { type: 'planned', index, taskId };
    setDragPayload(payload);
    event.dataTransfer.effectAllowed = 'move';
    try {
      event.dataTransfer.setData('application/json', JSON.stringify(payload));
    } catch {
      // Some browsers restrict setData
    }
  };

  const handleSuggestionDragStart = (
    event: DragEvent<HTMLElement>,
    suggestionId: string,
  ) => {
    const payload: DragPayload = { type: 'suggestion', suggestionId };
    setDragPayload(payload);
    event.dataTransfer.effectAllowed = 'copy';
    try {
      event.dataTransfer.setData('application/json', JSON.stringify(payload));
    } catch {
      // Non-fatal
    }
  };

  const readDragPayload = (event: DragEvent<HTMLElement>): DragPayload | null => {
    if (dragPayload) return dragPayload;
    try {
      const raw = event.dataTransfer.getData('application/json');
      if (raw) {
        return JSON.parse(raw) as DragPayload;
      }
    } catch {
      // Ignore parse errors
    }
    return null;
  };

  const handleDropOnPlannedZone = async (
    event: DragEvent<HTMLElement>,
    targetIndex?: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const payload = readDragPayload(event);
    setDragPayload(null);
    setDragOverPlannedZone(false);
    setDragOverIndex(null);

    if (!payload) return;

    if (payload.type === 'planned') {
      const destination =
        targetIndex !== undefined ? targetIndex : plannedTasks.length - 1;
      if (payload.index !== destination && destination >= 0) {
        await reorderSchoolPlan(planKey, payload.index, destination);
      }
      return;
    }

    if (payload.type === 'suggestion') {
      const found = allSuggestions.find((s) => s.id === payload.suggestionId);
      if (found) {
        await handleAcceptSuggestion(found);
      }
    }
  };

  const handleDragEnd = () => {
    setDragPayload(null);
    setDragOverPlannedZone(false);
    setDragOverIndex(null);
  };

  const subtitle = (
    <>
      {formatHebrewFullDate(block.date_iso)} •{' '}
      <bdi dir="ltr" className="inline-block tabular-nums">
        {block.start_time}–{block.end_time}
      </bdi>{' '}
      (
      <bdi dir="ltr" className="inline-block tabular-nums">
        {block.minutes}
      </bdi>{' '}
      דק&apos;)
    </>
  );

  return (
    <Modal
      isOpen={Boolean(block)}
      onClose={onClose}
      title={`תכנון שהייה: ${block.title}`}
      subtitle={subtitle}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={autoFilling}
            disabled={remainingMinutes <= 0 || allSuggestions.length === 0}
            onClick={() => void handleAutoSuggestPlan()}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>הצע לי תכנון</span>
          </Button>
          <Button type="button" variant="primary" size="md" onClick={onClose}>
            סיום
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-start">
        {/* Budget summary card */}
        <div
          className={`rounded-xl border p-3 space-y-2 ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <GraduationCap
                className={`h-4 w-4 shrink-0 ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
                aria-hidden="true"
              />
              <span
                className={`text-xs sm:text-sm font-bold ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
              >
                תוכננו{' '}
                <span dir="ltr" className="tabular-nums">
                  {plannedMinutes}
                </span>{' '}
                מתוך{' '}
                <span dir="ltr" className="tabular-nums">
                  {block.minutes}
                </span>{' '}
                דק&apos;
              </span>
            </div>
            <span
              className={`text-xs font-semibold ${
                isOverBudget
                  ? 'text-[#B44332]'
                  : SCHOOL_TASK_BLOCK_STYLE.mutedTextClass
              }`}
            >
              {isOverBudget ? (
                <>
                  חריגה של{' '}
                  <span dir="ltr" className="tabular-nums">
                    {plannedMinutes - block.minutes}
                  </span>{' '}
                  דק&apos;
                </>
              ) : remainingMinutes === 0 ? (
                'הזמן מלא בדיוק'
              ) : (
                <>
                  נותרו{' '}
                  <span dir="ltr" className="tabular-nums">
                    {remainingMinutes}
                  </span>{' '}
                  דק&apos;
                </>
              )}
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-white/80">
            <div
              className={`h-full rounded-full transition-all ${
                isOverBudget ? 'bg-[#B44332]' : 'bg-[#2B6E70]'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Planned tasks list (drop target) */}
        <section
          aria-label="משימות מתוכננות לשעת השהייה"
          onDragOver={(e) => {
            e.preventDefault();
            if (!dragOverPlannedZone) setDragOverPlannedZone(true);
          }}
          onDragLeave={() => setDragOverPlannedZone(false)}
          onDrop={(e) => void handleDropOnPlannedZone(e)}
          className={[
            'rounded-xl border p-3 space-y-2.5 transition-colors',
            dragOverPlannedZone
              ? 'border-[#2B6E70] bg-[#E1F0F0]/70 border-dashed'
              : 'border-[#E2D6C5] bg-white',
          ].join(' ')}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-bold text-[#2E241C]">
              בתוכנית לשהייה (
              <span dir="ltr" className="tabular-nums">
                {plannedTasks.length}
              </span>
              )
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPickerOpen((prev) => !prev)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>הוסף ממשימות פתוחות</span>
              </Button>
            </div>
          </div>

          {pickerOpen && (
            <div className="rounded-xl border border-[#DFCDBA] bg-[#FAF6F0] p-2.5 space-y-2">
              {availableOpenTasks.length === 0 ? (
                <p className="text-xs text-[#8C7D70]">
                  אין משימות פתוחות נוספות להוספה כרגע.
                </p>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <select
                    value={selectedOpenTaskId}
                    onChange={(e) => setSelectedOpenTaskId(e.target.value)}
                    aria-label="בחר משימה פתוחה להוספה לשעת השהייה"
                    className="w-full min-w-0 max-w-full flex-1 h-11 sm:h-10 rounded-lg border border-[#DECBB4] bg-white ps-3 pe-8 text-xs sm:text-sm text-[#2E241C]"
                  >
                    <option value="">בחר משימה פתוחה...</option>
                    {availableOpenTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.estimated_minutes} דק&apos;)
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={!selectedOpenTaskId}
                    loading={busyId === selectedOpenTaskId}
                    onClick={() => void handleAddOpenTask()}
                    className="shrink-0"
                  >
                    הוסף לתוכנית
                  </Button>
                </div>
              )}
            </div>
          )}

          {plannedTasks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#DFCDBA] bg-[#FAF6F0]/75 px-3 py-4 text-center text-xs text-[#5E5045] leading-relaxed">
              עדיין לא נבחרו משימות לשהייה זו. אפשר ללחוץ <strong>&quot;הצע לי תכנון&quot;</strong>, לקבל הצעה למטה, או לגרור הצעה ישירות לכאן.
            </p>
          ) : (
            <ul className="space-y-2">
              {plannedTasks.map((task, index) => {
                const isDone = task.status === 'done';
                const isDropTarget = dragOverIndex === index;
                return (
                  <li
                    key={task.id}
                    draggable
                    onDragStart={(e) => handlePlannedDragStart(e, index, task.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIndex(index);
                    }}
                    onDragLeave={() => {
                      if (dragOverIndex === index) setDragOverIndex(null);
                    }}
                    onDrop={(e) => void handleDropOnPlannedZone(e, index)}
                    onDragEnd={handleDragEnd}
                    className={[
                      'rounded-xl border p-2.5 transition-colors',
                      isDropTarget
                        ? 'border-[#2B6E70] bg-[#E1F0F0]/60'
                        : isDone
                          ? 'border-[#C5D4BC] bg-[#F2F6EE]'
                          : 'border-[#E2D6C5] bg-[#FAF6F0]',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <span
                          className="mt-1 hidden sm:inline-flex text-[#8C7D70] cursor-grab active:cursor-grabbing shrink-0"
                          aria-hidden="true"
                          title="גרור לשינוי סדר"
                        >
                          <GripVertical className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              dir="ltr"
                              className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white border border-[#DFCDBA] px-1 text-xs font-bold text-[#5E5045] tabular-nums"
                            >
                              {index + 1}
                            </span>
                            <p
                              className={`text-sm font-bold leading-snug break-words ${
                                isDone
                                  ? 'line-through text-[#5E5045]'
                                  : 'text-[#2E241C]'
                              }`}
                            >
                              {task.title}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5E5045]">
                            <span>
                              <span dir="ltr" className="tabular-nums font-semibold">
                                {task.estimated_minutes}
                              </span>{' '}
                              דק&apos;
                            </span>
                            {task.class_tag && (
                              <span className="rounded-full bg-white border border-[#E2D6C5] px-2 py-0.5 text-xs font-medium text-[#5A6E4D]">
                                {task.class_tag}
                              </span>
                            )}
                            {isDone && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#E6ECE1] px-2 py-0.5 text-xs font-semibold text-[#4A6B42]">
                                <Check className="h-3 w-3" aria-hidden="true" />
                                <span>הושלם</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() =>
                            void reorderSchoolPlan(planKey, index, index - 1)
                          }
                          aria-label={`העלה את ${task.title} למעלה`}
                          title="למעלה"
                          className="flex h-11 w-11 items-center justify-center rounded-lg text-[#5E5045] hover:bg-white disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={index === plannedTasks.length - 1}
                          onClick={() =>
                            void reorderSchoolPlan(planKey, index, index + 1)
                          }
                          aria-label={`הורד את ${task.title} למטה`}
                          title="למטה"
                          className="flex h-11 w-11 items-center justify-center rounded-lg text-[#5E5045] hover:bg-white disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeFromSchoolPlan(planKey, task.id)}
                          aria-label={`הסר את ${task.title} מתוכנית השהייה`}
                          title="הסר"
                          className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-white hover:text-[#B44332] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {onStartFocus && !isDone && (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            onClose();
                            onStartFocus(task.id);
                          }}
                        >
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>התחל פוקוס</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void toggleTaskDone(task.id)}
                      >
                        <Check className="h-3.5 w-3.5 text-[#4A6B42]" aria-hidden="true" />
                        <span>{isDone ? 'בטל השלמה' : 'סמן כהושלם'}</span>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Suggestions list */}
        <section
          aria-label="הצעות למשימות בית ספר"
          className="rounded-xl border border-[#E2D6C5] bg-white p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-bold text-[#2E241C]">
              הצעות מותאמות לזמן שנותר
            </h3>
            <span className="text-xs text-[#8C7D70]">
              אפשר ללחוץ &quot;קבל&quot; או לגרור לתוכנית
            </span>
          </div>

          {remainingMinutes <= 0 ? (
            <p className="rounded-xl border border-[#C5D4BC] bg-[#F2F6EE] px-3 py-2.5 text-xs font-medium text-[#4A6B42]">
              הבלוק מלא — אם תרצה להחליף משימה, הסר פריט מהתוכנית למעלה.
            </p>
          ) : displayedSuggestions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#DFCDBA] bg-[#FAF6F0] px-3 py-2.5 text-xs text-[#8C7D70]">
              אין כרגע הצעות נוספות של משימות בית ספר.
            </p>
          ) : (
            <ul className="space-y-2">
              {displayedSuggestions.map((suggestion) => {
                const isBusy = busyId === suggestion.id;
                const canSwap = allSuggestions.length > 1;
                return (
                  <li
                    key={suggestion.id}
                    draggable
                    onDragStart={(e) =>
                      handleSuggestionDragStart(e, suggestion.id)
                    }
                    onDragEnd={handleDragEnd}
                    className="rounded-xl border border-[#E2D6C5] bg-[#FAF6F0]/80 p-2.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              suggestion.fits
                                ? `${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`
                                : 'bg-[#FDF2F0] text-[#B44332]'
                            }`}
                          >
                            {suggestion.reason}
                          </span>
                          {suggestion.kind === 'bank' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#E2D6C5] px-2 py-0.5 text-xs text-[#6B4423]">
                              <BookMarked className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>מבנק המשימות</span>
                            </span>
                          )}
                          {suggestion.class_tag && (
                            <span className="rounded-full bg-[#E6ECE1] px-2 py-0.5 text-xs font-medium text-[#5A6E4D]">
                              {suggestion.class_tag}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-[#2E241C] leading-snug break-words">
                          {suggestion.title}
                        </p>
                        <p className="text-xs text-[#5E5045]">
                          משך משוער:{' '}
                          <span dir="ltr" className="tabular-nums font-semibold">
                            {suggestion.minutes}
                          </span>{' '}
                          דק&apos;
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={isBusy}
                        onClick={() => void handleAcceptSuggestion(suggestion)}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>קבל</span>
                      </Button>
                      {canSwap && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleSwapSuggestion(suggestion)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>החלף</span>
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}
