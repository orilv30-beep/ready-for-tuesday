import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Headphones,
  Home,
  Plus,
  Rocket,
  Search,
  X,
} from 'lucide-react';
import type { HatType, TaskTier } from '../../types';
import { HAT_META, HAT_ORDER, TIER_META } from '../../lib/constants';
import { useSprint } from '../../store/SprintContext';
import { Button } from '../ui/Button';
import { HatBadge } from '../ui/HatBadge';
import { Modal } from '../ui/Modal';

export interface AddToSprintModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenTaskBank: () => void;
}

const DURATION_PRESETS = [15, 25, 30, 45, 60];
const INPUT_CLS =
  'w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white px-3 text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:border-[#6B4423] focus:outline-none';

const HAT_ICONS: Record<HatType, ReactNode> = {
  teaching: <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />,
  studio: <Headphones className="h-3.5 w-3.5" aria-hidden="true" />,
  home_errands: <Home className="h-3.5 w-3.5" aria-hidden="true" />,
  personal_projects: <Rocket className="h-3.5 w-3.5" aria-hidden="true" />,
};

export function AddToSprintModal({
  isOpen,
  onClose,
  onOpenTaskBank,
}: AddToSprintModalProps) {
  const { activeSprint, tasks, createTask, toggleTaskInSprint } = useSprint();

  const [tab, setTab] = useState<'new' | 'backlog'>('new');
  const [title, setTitle] = useState('');
  const [hat, setHat] = useState<HatType>('teaching');
  const [tier, setTier] = useState<TaskTier>(HAT_META.teaching.defaultTier);
  const [estimatedMinutes, setEstimatedMinutes] = useState(30);
  const [firstMicroStep, setFirstMicroStep] = useState('');
  const [doneDefinition, setDoneDefinition] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab('new');
    setTitle('');
    setHat('teaching');
    setTier(HAT_META.teaching.defaultTier);
    setEstimatedMinutes(30);
    setFirstMicroStep('');
    setDoneDefinition('');
    setShowMore(false);
    setErrorText(null);
    setSearchQuery('');
    setAddingId(null);
  }, [isOpen]);

  const availableBacklogTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (t.status === 'done') return false;
      if (activeSprint && t.sprint_id === activeSprint.id) return false;
      if (!activeSprint && t.sprint_id !== null) return false;
      if (!query) return true;
      return (
        t.title.toLowerCase().includes(query) ||
        HAT_META[t.hat].label.toLowerCase().includes(query)
      );
    });
  }, [tasks, activeSprint, searchQuery]);

  const handleHatSelect = (nextHat: HatType) => {
    setHat(nextHat);
    setTier(HAT_META[nextHat].defaultTier);
    if (nextHat === 'home_errands' && estimatedMinutes > 30) {
      setEstimatedMinutes(15);
    }
  };

  const handleQuickCreate = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setErrorText('יש להזין שם למשימה.');
      return;
    }
    const clampedMinutes = Math.max(5, Math.min(360, Math.round(estimatedMinutes || 30)));
    const isErrand = hat === 'home_errands' || tier === 'errand';

    setSaving(true);
    setErrorText(null);
    try {
      await createTask({
        title: trimmed,
        hat,
        tier,
        energy_slot: isErrand ? 'afternoon_light' : HAT_META[hat].defaultEnergySlot,
        estimated_minutes: clampedMinutes,
        first_micro_step:
          firstMicroStep.trim() || 'לפתוח את הקובץ ולהתחיל בצעד קטן',
        done_definition:
          doneDefinition.trim() || 'תוצר ראשוני מוכן ועומד בהגדרת 80%',
        sprint_id: activeSprint?.id ?? null,
      });
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'שמירת המשימה נכשלה. נסה שוב.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAttachExisting = async (taskId: string) => {
    setAddingId(taskId);
    try {
      await toggleTaskInSprint(taskId);
    } finally {
      setAddingId(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="הוסף לספרינט"
      subtitle="צור משימה מהירה או צרף משימה קיימת מהמחסן"
      size="md"
    >
      <div className="space-y-4 text-start">
        <div
          role="tablist"
          aria-label="אפשרויות הוספה לספרינט"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E2D6C5] bg-[#F3EBDC]/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'new'}
            onClick={() => setTab('new')}
            className={[
              'min-h-11 sm:min-h-9 rounded-lg px-3 text-xs sm:text-sm font-bold transition-all cursor-pointer',
              tab === 'new'
                ? 'bg-white text-[#2E241C] shadow-xs border border-[#DFCDBA]'
                : 'text-[#5E5045] hover:text-[#2E241C]',
            ].join(' ')}
          >
            משימה חדשה
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'backlog'}
            onClick={() => setTab('backlog')}
            className={[
              'min-h-11 sm:min-h-9 rounded-lg px-3 text-xs sm:text-sm font-bold transition-all cursor-pointer',
              tab === 'backlog'
                ? 'bg-white text-[#2E241C] shadow-xs border border-[#DFCDBA]'
                : 'text-[#5E5045] hover:text-[#2E241C]',
            ].join(' ')}
          >
            מהמחסן ({availableBacklogTasks.length})
          </button>
        </div>

        {tab === 'new' ? (
          <form onSubmit={handleQuickCreate} className="space-y-3.5">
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
                htmlFor="sprint-quick-title"
                className="block text-xs font-bold text-[#2E241C] mb-1.5"
              >
                מה צריך להוסיף? *
              </label>
              <input
                id="sprint-quick-title"
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="למשל: לשלוח מצגת להורים / להשלים מיקס"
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
                      onClick={() => handleHatSelect(hatKey)}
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
              <span className="block text-xs font-bold text-[#2E241C] mb-1.5">
                משך זמן
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setEstimatedMinutes(mins)}
                    className={[
                      'min-h-11 min-w-11 sm:min-h-9 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors',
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
              </div>
            </div>

            <div className="rounded-xl border border-[#E2D6C5] bg-[#FFFDF9]/80 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowMore((prev) => !prev)}
                aria-expanded={showMore}
                className="flex w-full min-h-11 items-center justify-between gap-2 px-3 py-2 text-xs font-bold text-[#6B4423] hover:bg-[#F4EFE6]/60 cursor-pointer"
              >
                <span>עוד פרטים (עדיפות, צעד ראשון, 80%)</span>
                {showMore ? (
                  <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </button>

              {showMore && (
                <div className="space-y-3 border-t border-[#E2D6C5]/80 px-3 py-3">
                  <div>
                    <label
                      htmlFor="sprint-quick-tier"
                      className="block text-xs font-bold text-[#2E241C] mb-1"
                    >
                      עדיפות
                    </label>
                    <select
                      id="sprint-quick-tier"
                      value={tier}
                      onChange={(e) => setTier(e.target.value as TaskTier)}
                      className="w-full min-w-0 max-w-full h-11 sm:h-9 rounded-xl border border-[#E2D6C5] bg-white ps-3 pe-8 text-xs sm:text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none"
                    >
                      {(Object.keys(TIER_META) as TaskTier[]).map((tierKey) => (
                        <option key={tierKey} value={tierKey}>
                          {TIER_META[tierKey].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="sprint-quick-step"
                      className="block text-xs font-bold text-[#2E241C] mb-1"
                    >
                      צעד ראשון (2 דקות)
                    </label>
                    <input
                      id="sprint-quick-step"
                      type="text"
                      value={firstMicroStep}
                      onChange={(e) => setFirstMicroStep(e.target.value)}
                      placeholder="צעד פתיחה קטן"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sprint-quick-done"
                      className="block text-xs font-bold text-[#2E241C] mb-1"
                    >
                      מתי זה מספיק טוב (80%)?
                    </label>
                    <input
                      id="sprint-quick-done"
                      type="text"
                      value={doneDefinition}
                      onChange={(e) => setDoneDefinition(e.target.value)}
                      placeholder="תוצר ברור שמאפשר לסגור"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTaskBank();
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#6B4423] hover:bg-[#F3EBDC] cursor-pointer"
              >
                <BookMarked className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>בחר מבנק המשימות</span>
              </button>

              <div className="flex items-center gap-2 ms-auto">
                <Button
                  variant="outline"
                  size="md"
                  onClick={onClose}
                  disabled={saving}
                >
                  ביטול
                </Button>
                <Button type="submit" variant="primary" size="md" loading={saving}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>הוסף לספרינט</span>
                </Button>
              </div>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8C7D70]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="חפש משימה במחסן..."
                aria-label="חיפוש משימה במחסן"
                className="w-full min-w-0 max-w-full h-11 rounded-xl border border-[#E2D6C5] bg-white ps-9 pe-11 text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:border-[#6B4423] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="נקה חיפוש"
                  className="absolute end-0 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center text-[#8C7D70] hover:text-[#2E241C] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {availableBacklogTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DFCDBA] bg-white/70 p-4 text-center space-y-2">
                <p className="text-xs sm:text-sm text-[#5E5045]">
                  {searchQuery
                    ? 'לא נמצאו משימות תואמות לחיפוש.'
                    : 'כל המשימות הפתוחות כבר נמצאות בספרינט!'}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setTab('new')}
                  >
                    צור משימה חדשה
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      onClose();
                      onOpenTaskBank();
                    }}
                  >
                    <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>בחר מבנק המשימות</span>
                  </Button>
                </div>
              </div>
            ) : (
              <ul className="max-h-72 overflow-y-auto space-y-2 pe-0.5">
                {availableBacklogTasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-[#E2D6C5] bg-white px-3 py-2"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs sm:text-sm font-medium text-[#2E241C] leading-snug break-words">
                        {task.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <HatBadge hat={task.hat} size="sm" showIcon={false} />
                        <span className="text-xs text-[#8C7D70] whitespace-nowrap">
                          <span dir="ltr" className="tabular-nums font-medium">
                            {task.estimated_minutes}
                          </span>{' '}
                          דק&apos;
                        </span>
                      </div>
                    </div>

                    <Button
                      variant="primary"
                      size="sm"
                      loading={addingId === task.id}
                      onClick={() => void handleAttachExisting(task.id)}
                      className="shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>הוסף</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-[#E2D6C5] pt-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTaskBank();
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#6B4423] hover:bg-[#F3EBDC] cursor-pointer"
              >
                <BookMarked className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>בחר מבנק המשימות</span>
              </button>
              <Button variant="outline" size="sm" onClick={onClose}>
                סגור
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
