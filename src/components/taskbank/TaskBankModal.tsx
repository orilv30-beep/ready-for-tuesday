import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  HatType,
  Task,
  TaskBankCategory,
  TaskBankItem,
  TaskTier,
} from '../../types';
import {
  HAT_META,
  HAT_ORDER,
  TASK_BANK_CATEGORY_LABELS,
  TASK_BANK_CATEGORY_ORDER,
  TASK_BANK_DEFAULT_HAT,
  TIER_META,
} from '../../lib/constants';
import {
  clampBankMinutes,
  getHiddenBuiltinItems,
  getVisibleBankItems,
  TASK_BANK_MAX_MINUTES,
  TASK_BANK_MIN_MINUTES,
} from '../../lib/taskBankEngine';
import { useSprint } from '../../store/SprintContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface TaskBankModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: TaskBankCategory | 'all';
  addToSprintByDefault?: boolean;
  onTaskAdded?: (task: Task) => void;
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info';
  undoBuiltinId?: string;
}

const INPUT_CLS =
  'w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white px-3 text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:border-[#6B4423] focus:outline-none';
const SELECT_CLS =
  'w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white ps-3 pe-8 text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none';

const STEP_MINUTES = 5;
const TOAST_DURATION_MS = 4000;

export function TaskBankModal({
  isOpen,
  onClose,
  defaultCategory = 'all',
  addToSprintByDefault = false,
  onTaskAdded,
}: TaskBankModalProps) {
  const {
    taskBank,
    addBankItem,
    updateBankItem,
    deleteBankItem,
    hideBuiltinBankItem,
    unhideBuiltinBankItem,
    restoreHiddenBankItems,
    addBankItemToTasks,
    scheduleBankItem,
  } = useSprint();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    TaskBankCategory | 'all'
  >(defaultCategory);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [selectedMinutes, setSelectedMinutes] = useState<number>(30);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [showHiddenSection, setShowHiddenSection] = useState(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Create / edit custom template form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TaskBankItem | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<TaskBankCategory>('school');
  const [formGroup, setFormGroup] = useState('');
  const [formClassTag, setFormClassTag] = useState('');
  const [formMinutes, setFormMinutes] = useState(30);
  const [formHat, setFormHat] = useState<HatType>('teaching');
  const [formTier, setFormTier] = useState<TaskTier>('must_this_week');
  const [formMicroStep, setFormMicroStep] = useState('');
  const [formDoneDef, setFormDoneDef] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSaving, setFormSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      setToast(null);
      return;
    }
    setSelectedCategory(defaultCategory);
    setConfirmDeleteId(null);
  }, [isOpen, defaultCategory]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const dismissToast = () => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  };

  const showToast = (
    text: string,
    tone: 'success' | 'info' = 'success',
    undoBuiltinId?: string,
  ) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone, undoBuiltinId });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, TOAST_DURATION_MS);
  };

  const visibleItems = useMemo(
    () =>
      getVisibleBankItems(taskBank, {
        category: selectedCategory,
        query: searchQuery,
      }),
    [taskBank, selectedCategory, searchQuery],
  );

  const hiddenBuiltins = useMemo(
    () => getHiddenBuiltinItems(taskBank),
    [taskBank],
  );

  const groupedItems = useMemo(() => {
    const groups: Array<{ group: string; items: TaskBankItem[] }> = [];
    const byName = new Map<string, TaskBankItem[]>();
    for (const item of visibleItems) {
      const existing = byName.get(item.group);
      if (existing) {
        existing.push(item);
      } else {
        const list = [item];
        byName.set(item.group, list);
        groups.push({ group: item.group, items: list });
      }
    }
    return groups;
  }, [visibleItems]);

  const handleToggleRow = (item: TaskBankItem) => {
    setConfirmDeleteId(null);
    if (expandedItemId === item.id) {
      setExpandedItemId(null);
      return;
    }
    setExpandedItemId(item.id);
    setSelectedMinutes(clampBankMinutes(item.estimated_minutes));
  };

  const adjustSelectedMinutes = (delta: number) => {
    setSelectedMinutes((prev) => clampBankMinutes(prev + delta));
  };

  const handleAddToTasks = async (item: TaskBankItem) => {
    setBusyItemId(item.id);
    try {
      const created = await addBankItemToTasks(
        item,
        selectedMinutes,
        Boolean(addToSprintByDefault),
      );
      onTaskAdded?.(created);
      setExpandedItemId((current) => (current === item.id ? null : current));
      showToast(
        addToSprintByDefault
          ? `נוספה לספרינט: ${item.title} (${selectedMinutes} דק')`
          : `נוספה למחסן המשימות: ${item.title} (${selectedMinutes} דק')`,
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const handleScheduleItem = async (item: TaskBankItem) => {
    setBusyItemId(item.id);
    try {
      const { task, slot } = await scheduleBankItem(item, selectedMinutes);
      onTaskAdded?.(task);
      setExpandedItemId((current) => (current === item.id ? null : current));
      if (slot) {
        showToast(`נוסף ל${slot.day_label} ${slot.start_time}`, 'success');
      } else {
        showToast('אין חלון פנוי בשבוע הקרוב, נוספה למחסן', 'info');
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const handleHideBuiltin = async (item: TaskBankItem) => {
    await hideBuiltinBankItem(item.id);
    if (expandedItemId === item.id) {
      setExpandedItemId(null);
    }
    showToast(`התבנית "${item.title}" הוסתרה`, 'info', item.id);
  };

  const handleUndoHide = async (builtinId: string) => {
    await unhideBuiltinBankItem(builtinId);
    showToast('התבנית שוחזרה לבנק המשימות', 'success');
  };

  const handleDeleteCustom = async (item: TaskBankItem) => {
    await deleteBankItem(item.id);
    setConfirmDeleteId(null);
    if (expandedItemId === item.id) {
      setExpandedItemId(null);
    }
    showToast(`התבנית "${item.title}" נמחקה`, 'info');
  };

  const openCreateForm = () => {
    const initialCat: TaskBankCategory =
      selectedCategory === 'all' ? 'school' : selectedCategory;
    const defaultHat = TASK_BANK_DEFAULT_HAT[initialCat];
    setEditingItem(null);
    setFormTitle('');
    setFormCategory(initialCat);
    setFormGroup('');
    setFormClassTag('');
    setFormMinutes(30);
    setFormHat(defaultHat);
    setFormTier(HAT_META[defaultHat].defaultTier);
    setFormMicroStep('');
    setFormDoneDef('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (item: TaskBankItem) => {
    setEditingItem(item);
    setFormTitle(item.title);
    setFormCategory(item.category);
    setFormGroup(item.group);
    setFormClassTag(item.class_tag ?? '');
    setFormMinutes(clampBankMinutes(item.estimated_minutes));
    setFormHat(item.hat);
    setFormTier(item.tier);
    setFormMicroStep(item.first_micro_step);
    setFormDoneDef(item.done_definition);
    setFormError(null);
    setFormOpen(true);
  };

  const handleFormCategoryChange = (nextCategory: TaskBankCategory) => {
    setFormCategory(nextCategory);
    if (!editingItem) {
      const nextHat = TASK_BANK_DEFAULT_HAT[nextCategory];
      setFormHat(nextHat);
      setFormTier(HAT_META[nextHat].defaultTier);
    }
  };

  const handleFormHatChange = (nextHat: HatType) => {
    setFormHat(nextHat);
    if (!editingItem) {
      setFormTier(HAT_META[nextHat].defaultTier);
    }
  };

  const handleSubmitForm = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = formTitle.trim();
    if (!trimmedTitle) {
      setFormError('יש להזין שם לתבנית.');
      return;
    }

    setFormSaving(true);
    setFormError(null);
    try {
      const payload = {
        title: trimmedTitle,
        category: formCategory,
        group: formGroup.trim() || 'כללי',
        class_tag: formClassTag.trim() || undefined,
        estimated_minutes: clampBankMinutes(formMinutes),
        hat: formHat,
        tier: formTier,
        first_micro_step: formMicroStep.trim() || undefined,
        done_definition: formDoneDef.trim() || undefined,
      };

      if (editingItem) {
        await updateBankItem(editingItem.id, payload);
        showToast(`התבנית "${trimmedTitle}" עודכנה`, 'success');
      } else {
        await addBankItem(payload);
        showToast(`נוצרה תבנית חדשה: ${trimmedTitle}`, 'success');
      }
      setFormOpen(false);
      setEditingItem(null);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'שמירת התבנית נכשלה.',
      );
    } finally {
      setFormSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="בנק משימות"
      subtitle="בחר משימה מוכנה והוסף למחסן או תזמן לחלון הפנוי הקרוב בלחיצה אחת"
      size="lg"
    >
      <div className="space-y-3.5 text-start min-w-0">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8C7D70]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="חפש לפי שם, קבוצה או כיתה..."
              aria-label="חיפוש בבנק המשימות"
              className="w-full min-w-0 max-w-full h-11 rounded-xl border border-[#E2D6C5] bg-white ps-9 pe-11 text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:border-[#6B4423] focus:outline-none"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="נקה חיפוש"
                className="absolute end-0 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <Button
            variant={formOpen ? 'outline' : 'caramel'}
            size="md"
            onClick={() => {
              if (formOpen) {
                setFormOpen(false);
                setEditingItem(null);
              } else {
                openCreateForm();
              }
            }}
            className="shrink-0"
          >
            {formOpen ? (
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{formOpen ? 'סגור טופס' : 'תבנית חדשה'}</span>
          </Button>
        </div>

        {formOpen && (
          <form
            onSubmit={handleSubmitForm}
            className="rounded-2xl border border-[#DECBB4] bg-white p-3.5 space-y-3 min-w-0"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#2E241C]">
                {editingItem ? 'עריכת תבנית מותאמת' : 'תבנית משימה חדשה'}
              </h3>
              <span className="text-xs text-[#8C7D70]">נשמרת בבנק המקומי</span>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-3 py-2 text-xs font-medium text-[#B44332]"
              >
                {formError}
              </div>
            )}

            <div className="min-w-0">
              <label
                htmlFor="bank-form-title"
                className="block text-xs font-bold text-[#2E241C] mb-1"
              >
                שם התבנית *
              </label>
              <input
                id="bank-form-title"
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="לדוגמה: הכנת שאלון חזרה לכיתה ט'"
                className={INPUT_CLS}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <div className="min-w-0">
                <label
                  htmlFor="bank-form-category"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  קטגוריה
                </label>
                <select
                  id="bank-form-category"
                  value={formCategory}
                  onChange={(e) =>
                    handleFormCategoryChange(e.target.value as TaskBankCategory)
                  }
                  className={SELECT_CLS}
                >
                  {TASK_BANK_CATEGORY_ORDER.map((cat) => (
                    <option key={cat} value={cat}>
                      {TASK_BANK_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="bank-form-group"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  תת-קבוצה (אופציונלי)
                </label>
                <input
                  id="bank-form-group"
                  type="text"
                  value={formGroup}
                  onChange={(e) => setFormGroup(e.target.value)}
                  placeholder="למשל: הוראה, לקוחות, ארגון"
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <div className="min-w-0">
                <label
                  htmlFor="bank-form-hat"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  כובע
                </label>
                <select
                  id="bank-form-hat"
                  value={formHat}
                  onChange={(e) => handleFormHatChange(e.target.value as HatType)}
                  className={SELECT_CLS}
                >
                  {HAT_ORDER.map((hatKey) => (
                    <option key={hatKey} value={hatKey}>
                      {HAT_META[hatKey].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="bank-form-tier"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  שכבה בספרינט (אופציונלי)
                </label>
                <select
                  id="bank-form-tier"
                  value={formTier}
                  onChange={(e) => setFormTier(e.target.value as TaskTier)}
                  className={SELECT_CLS}
                >
                  {(Object.keys(TIER_META) as TaskTier[]).map((tierKey) => (
                    <option key={tierKey} value={tierKey}>
                      {TIER_META[tierKey].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0 items-end">
              <div className="min-w-0">
                <span className="block text-xs font-bold text-[#2E241C] mb-1">
                  משך משוער
                </span>
                <div className="inline-flex items-center gap-2 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-1">
                  <button
                    type="button"
                    aria-label="הפחת 5 דקות"
                    disabled={formMinutes <= TASK_BANK_MIN_MINUTES}
                    onClick={() =>
                      setFormMinutes((prev) =>
                        clampBankMinutes(prev - STEP_MINUTES),
                      )
                    }
                    className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-[#E2D6C5] bg-white text-[#2E241C] hover:bg-[#F4EFE6] disabled:opacity-40 cursor-pointer"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="min-w-[4.5rem] text-center text-sm font-bold text-[#2E241C]">
                    <span dir="ltr" className="tabular-nums">
                      {formMinutes}
                    </span>{' '}
                    דק&apos;
                  </span>
                  <button
                    type="button"
                    aria-label="הוסף 5 דקות"
                    disabled={formMinutes >= TASK_BANK_MAX_MINUTES}
                    onClick={() =>
                      setFormMinutes((prev) =>
                        clampBankMinutes(prev + STEP_MINUTES),
                      )
                    }
                    className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-[#E2D6C5] bg-white text-[#2E241C] hover:bg-[#F4EFE6] disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="bank-form-class-tag"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  תגית כיתה / הקשר (אופציונלי)
                </label>
                <input
                  id="bank-form-class-tag"
                  type="text"
                  value={formClassTag}
                  onChange={(e) => setFormClassTag(e.target.value)}
                  placeholder="למשל: היסטוריה ט'"
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <div className="min-w-0">
                <label
                  htmlFor="bank-form-micro"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  צעד ראשון קטן (אופציונלי)
                </label>
                <input
                  id="bank-form-micro"
                  type="text"
                  value={formMicroStep}
                  onChange={(e) => setFormMicroStep(e.target.value)}
                  placeholder="למשל: לפתוח את קובץ השיעור הקודם"
                  className={INPUT_CLS}
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="bank-form-done"
                  className="block text-xs font-bold text-[#2E241C] mb-1"
                >
                  הגדרת השלמה (אופציונלי)
                </label>
                <input
                  id="bank-form-done"
                  type="text"
                  value={formDoneDef}
                  onChange={(e) => setFormDoneDef(e.target.value)}
                  placeholder="הושלם כש..."
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                disabled={formSaving}
                onClick={() => {
                  setFormOpen(false);
                  setEditingItem(null);
                }}
              >
                ביטול
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={formSaving}
              >
                {editingItem ? 'שמור שינויים' : 'שמור תבנית'}
              </Button>
            </div>
          </form>
        )}

        <div
          role="tablist"
          aria-label="סינון קטגוריות בבנק המשימות"
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto max-w-full pb-1"
        >
          {(['all', ...TASK_BANK_CATEGORY_ORDER] as const).map((cat) => {
            const isActive = selectedCategory === cat;
            const label =
              cat === 'all' ? 'הכל' : TASK_BANK_CATEGORY_LABELS[cat];
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedCategory(cat)}
                className={[
                  'shrink-0 whitespace-nowrap min-h-11 sm:min-h-9 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  isActive
                    ? 'border-[#6B4423] bg-[#6B4423] text-white font-bold shadow-2xs'
                    : 'border-[#E2D6C5] bg-white text-[#5E5045] hover:bg-[#F4EFE6]',
                ].join(' ')}
              >
                {label}
              </button>
            );
          })}
        </div>

        {groupedItems.length === 0 ? (
          <div className="rounded-2xl border border-[#E2D6C5] bg-white px-4 py-6 text-center space-y-2">
            <p className="text-sm font-bold text-[#2E241C]">
              לא נמצאו תבניות תואמות
            </p>
            <p className="text-xs text-[#8C7D70]">
              נסה לנקות את החיפוש, להחליף קטגוריה או להוסיף תבנית חדשה משלך.
            </p>
            {(searchQuery || selectedCategory !== 'all') && (
              <div className="pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }}
                >
                  נקה סינון
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {groupedItems.map(({ group, items }) => (
              <div key={group} className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h3 className="text-xs font-bold text-[#5E5045] min-w-0 break-words">
                    {group}
                  </h3>
                  <span
                    dir="ltr"
                    className="tabular-nums text-xs text-[#8C7D70] shrink-0"
                  >
                    {items.length}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {items.map((item) => {
                    const isExpanded = expandedItemId === item.id;
                    const isBusy = busyItemId === item.id;
                    const isConfirmingDelete = confirmDeleteId === item.id;
                    const hatMeta = HAT_META[item.hat];

                    return (
                      <div
                        key={item.id}
                        className={[
                          'rounded-xl border bg-white transition-colors min-w-0 overflow-hidden',
                          isExpanded
                            ? 'border-[#C49A6C] shadow-xs'
                            : 'border-[#E2D6C5] hover:border-[#DECBB4]',
                        ].join(' ')}
                      >
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => handleToggleRow(item)}
                          className="w-full min-h-11 flex items-center justify-between gap-2 px-3 py-2.5 text-start cursor-pointer hover:bg-[#FAF6F0]/60 transition-colors"
                        >
                          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: hatMeta.dotColor }}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-semibold text-[#2E241C] leading-snug break-words">
                              {item.title}
                            </span>
                            {item.class_tag && (
                              <span className="rounded-full border border-[#5A6E4D]/25 bg-[#E6ECE1] px-2 py-0.5 text-xs font-medium text-[#5A6E4D] whitespace-nowrap">
                                {item.class_tag}
                              </span>
                            )}
                            {!item.builtin && (
                              <span className="rounded-full border border-[#C49A6C]/40 bg-[#FAF5EC] px-2 py-0.5 text-xs font-medium text-[#6B4423] whitespace-nowrap">
                                מותאם
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-xs font-semibold text-[#5E5045] whitespace-nowrap">
                              <span dir="ltr" className="tabular-nums">
                                {item.estimated_minutes}
                              </span>{' '}
                              דק&apos;
                            </span>
                            {isExpanded ? (
                              <ChevronUp
                                className="h-4 w-4 text-[#8C7D70]"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronDown
                                className="h-4 w-4 text-[#8C7D70]"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="border-t border-[#EFE5D8] bg-[#FAF6F0]/75 px-3 py-3 space-y-3 min-w-0">
                            <div className="space-y-1 text-xs text-[#5E5045]">
                              <p className="break-words">
                                <span className="font-bold text-[#2E241C]">
                                  צעד ראשון:{' '}
                                </span>
                                {item.first_micro_step}
                              </p>
                              <p className="break-words">
                                <span className="font-bold text-[#2E241C]">
                                  סיום:{' '}
                                </span>
                                {item.done_definition}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-[#2E241C]">
                                  משך:
                                </span>
                                <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2D6C5] bg-white p-1">
                                  <button
                                    type="button"
                                    aria-label="הפחת 5 דקות"
                                    disabled={
                                      selectedMinutes <= TASK_BANK_MIN_MINUTES
                                    }
                                    onClick={() =>
                                      adjustSelectedMinutes(-STEP_MINUTES)
                                    }
                                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] text-[#2E241C] hover:bg-[#EFE5D8] disabled:opacity-40 cursor-pointer"
                                  >
                                    <Minus
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                  </button>
                                  <span className="min-w-[4.25rem] text-center text-xs sm:text-sm font-bold text-[#2E241C]">
                                    <span dir="ltr" className="tabular-nums">
                                      {selectedMinutes}
                                    </span>{' '}
                                    דק&apos;
                                  </span>
                                  <button
                                    type="button"
                                    aria-label="הוסף 5 דקות"
                                    disabled={
                                      selectedMinutes >= TASK_BANK_MAX_MINUTES
                                    }
                                    onClick={() =>
                                      adjustSelectedMinutes(STEP_MINUTES)
                                    }
                                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] text-[#2E241C] hover:bg-[#EFE5D8] disabled:opacity-40 cursor-pointer"
                                  >
                                    <Plus
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                  </button>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                                <Button
                                  variant="primary"
                                  size="sm"
                                  loading={isBusy}
                                  onClick={() => void handleAddToTasks(item)}
                                  className="flex-1 sm:flex-none"
                                >
                                  <Plus
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>{addToSprintByDefault ? 'הוסף לספרינט' : 'הוסף למשימות'}</span>
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() => void handleScheduleItem(item)}
                                  className="flex-1 sm:flex-none"
                                >
                                  <CalendarPlus
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>תזמן</span>
                                </Button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[#E8DDD0] pt-2">
                              {item.builtin ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => void handleHideBuiltin(item)}
                                >
                                  <EyeOff
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>הסתר</span>
                                </Button>
                              ) : isConfirmingDelete ? (
                                <div className="flex flex-wrap items-center justify-end gap-1.5 w-full">
                                  <span className="text-xs font-semibold text-[#8E2F21] me-auto">
                                    למחוק את התבנית?
                                  </span>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setConfirmDeleteId(null)}
                                  >
                                    ביטול
                                  </Button>
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    onClick={() =>
                                      void handleDeleteCustom(item)
                                    }
                                  >
                                    אישור מחיקה
                                  </Button>
                                </div>
                              ) : (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openEditForm(item)}
                                  >
                                    <Pencil
                                      className="h-3.5 w-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>ערוך</span>
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setConfirmDeleteId(item.id)}
                                    className="text-[#B44332] hover:text-[#8E2F21]"
                                  >
                                    <Trash2
                                      className="h-3.5 w-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>מחק</span>
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {hiddenBuiltins.length > 0 && (
          <div className="rounded-xl border border-[#E2D6C5] bg-white p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowHiddenSection((prev) => !prev)}
                className="min-h-11 sm:min-h-9 inline-flex items-center gap-1.5 text-xs font-bold text-[#5E5045] hover:text-[#2E241C] cursor-pointer"
              >
                <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {showHiddenSection
                    ? `הסתר רשימת תבניות מוסתרות (${hiddenBuiltins.length})`
                    : `הצג/שחזר תבניות מוסתרות (${hiddenBuiltins.length})`}
                </span>
              </button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void restoreHiddenBankItems();
                  setShowHiddenSection(false);
                  showToast('כל התבניות המובנות שוחזרו', 'success');
                }}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>שחזר הכל</span>
              </Button>
            </div>

            {showHiddenSection && (
              <div className="space-y-1.5 border-t border-[#EFE5D8] pt-2">
                {hiddenBuiltins.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#EFE5D8] bg-[#FAF6F0]/60 px-2.5 py-1.5"
                  >
                    <span className="min-w-0 flex-1 text-xs text-[#5E5045] break-words">
                      {item.title}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleUndoHide(item.id)}
                      className="shrink-0"
                    >
                      שחזר
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {toast && (
          <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 pointer-events-none pt-1">
            <div
              key={toast.id}
              role="status"
              aria-live="polite"
              onClick={dismissToast}
              className={[
                'pointer-events-auto mx-auto w-full max-w-xl flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-lg cursor-pointer animate-surface-in',
                toast.tone === 'success'
                  ? 'border-[#B6CAA9] bg-[#EEF4E8] text-[#2F4A29]'
                  : 'border-[#D8C2A8] bg-[#FAF5EC] text-[#4E4137]',
              ].join(' ')}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <CheckCircle2
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 break-words">{toast.text}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {toast.undoBuiltinId && (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleUndoHide(toast.undoBuiltinId!);
                    }}
                    className="min-h-11 sm:min-h-8 rounded-lg border border-[#C49A6C] bg-white px-2.5 py-1 text-xs font-bold text-[#6B4423] hover:bg-[#FAF5EC] cursor-pointer"
                  >
                    בטל
                  </button>
                )}
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    dismissToast();
                  }}
                  aria-label="סגור הודעה"
                  className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-current/75 hover:bg-black/5 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
