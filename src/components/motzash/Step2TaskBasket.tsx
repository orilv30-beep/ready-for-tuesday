import { AlertTriangle, ArrowLeft, BookMarked, ChevronRight, Headphones, Home, Layers, Plus, Target } from 'lucide-react';
import type { CapacitySummary, HatType, Task, TaskTier } from '../../types';
import { validateErrandsCap } from '../../lib/gatekeeperEngine';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/AsyncStateView';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { CapacityCheckCard } from './CapacityCheckCard';

interface Step2TaskBasketProps {
  tasks: Task[];
  selectedTaskIds: string[];
  hasActiveStudioProject: boolean;
  capacity: CapacitySummary;
  dailyErrandsCap: number;
  onToggleTask: (taskId: string) => void;
  onToggleStudioMode: (enabled: boolean) => void;
  onOpenQuickAdd: (hat: HatType, tier: TaskTier) => void;
  onOpenTaskBank?: () => void;
  onBack: () => void;
  onNext: () => void;
}

export function Step2TaskBasket({
  tasks, selectedTaskIds, hasActiveStudioProject, capacity, dailyErrandsCap,
  onToggleTask, onToggleStudioMode, onOpenQuickAdd, onOpenTaskBank, onBack, onNext,
}: Step2TaskBasketProps) {
  const selectedSet = new Set(selectedTaskIds);
  const errandTasks = tasks.filter((t) => t.hat === 'home_errands' || t.tier === 'errand');
  const errandIdSet = new Set(errandTasks.map((t) => t.id));
  const bufferTasks = tasks.filter((t) => !errandIdSet.has(t.id) && t.tier === 'buffer_next_week');
  const studioTasks = tasks.filter(
    (t) => !errandIdSet.has(t.id) && t.hat === 'studio' && t.tier !== 'buffer_next_week',
  );
  const mustTasks = tasks.filter(
    (t) => !errandIdSet.has(t.id) && t.hat !== 'studio' && t.tier === 'must_this_week',
  );
  const bonusTasks = tasks.filter(
    (t) =>
      !errandIdSet.has(t.id) &&
      t.hat !== 'studio' &&
      t.tier !== 'must_this_week' &&
      t.tier !== 'buffer_next_week',
  );

  const selectedErrandMinutes = errandTasks
    .filter((t) => selectedSet.has(t.id))
    .reduce((sum, t) => sum + t.estimated_minutes, 0);
  const errandsCheck = validateErrandsCap(selectedErrandMinutes, 0, dailyErrandsCap, 1);

  const renderCheckList = (groupTasks: Task[], emptyText: string) =>
    groupTasks.length === 0 ? (
      <p className="text-xs text-[#8C7D70] py-1">{emptyText}</p>
    ) : (
      <div className="space-y-1.5">
        {groupTasks.map((task) => {
          const checked = selectedSet.has(task.id);
          return (
            <label key={task.id} className={['flex min-h-11 flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border px-3 py-2 cursor-pointer transition-colors', checked ? 'border-[#C49A6C] bg-[#FAF6F0]' : 'border-[#E2D6C5] bg-white hover:bg-[#FAF6F0]/60'].join(' ')}>
              <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                <input type="checkbox" checked={checked} onChange={() => onToggleTask(task.id)} className="mt-0.5 sm:mt-0 h-4 w-4 rounded accent-[#6B4423] cursor-pointer shrink-0" />
                <span className="min-w-0 flex-1 text-xs sm:text-sm font-medium text-[#2E241C] leading-snug break-words">{task.title}</span>
              </div>
              <div className="flex items-center justify-end gap-1.5 shrink-0">
                {task.is_sample && <SampleBadge />}
                <span className="text-xs text-[#8C7D70] whitespace-nowrap">
                  <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">{task.estimated_minutes}</span> דק&apos;
                </span>
                <HatBadge hat={task.hat} size="sm" showIcon={false} />
              </div>
            </label>
          );
        })}
      </div>
    );

  if (tasks.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState
          title="עדיין אין משימות במחסן"
          description="הוסף משימת חובה ראשונה כדי להתחיל לבנות את סל המשימות של הספרינט."
          primaryAction={{ label: '+ הוסף משימת חובה', onClick: () => onOpenQuickAdd('teaching', 'must_this_week') }}
          secondaryAction={
            onOpenTaskBank
              ? { label: 'מבנק המשימות', onClick: onOpenTaskBank }
              : undefined
          }
        />
        <Button variant="outline" size="md" onClick={onBack}>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span>חזור לשלב 1</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-[#2E241C] min-w-0 break-words">
          מה המשימות שיגרמו לך להגיע לשלישי רגוע?
        </h2>
        {onOpenTaskBank && (
          <button
            type="button"
            onClick={onOpenTaskBank}
            className="min-h-11 sm:min-h-9 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#6B4423] hover:bg-[#F3EBDC] underline-offset-4 hover:underline cursor-pointer shrink-0"
          >
            <BookMarked className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>מבנק המשימות</span>
          </button>
        )}
      </div>

      <Card variant="default" padding="md" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 text-sm font-bold text-[#2E241C]">
            <Target className="h-4 w-4 text-[#5A6E4D] shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">חובות השבוע (שלישי–שישי) • חייב להשלים</span>
          </div>
          <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" onClick={() => onOpenQuickAdd('teaching', 'must_this_week')}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /><span>הוסף משימת חובה</span>
          </Button>
        </div>
        {renderCheckList(mustTasks, 'אין משימות חובה פתוחות במחסן.')}
      </Card>

      <Card variant="default" padding="md" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-bold text-[#2E241C]">
            <Headphones className="h-4 w-4 text-[#A65E3E] shrink-0" aria-hidden="true" />
            <span>אולפן</span>
          </div>
          <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" onClick={() => onOpenQuickAdd('studio', 'must_this_week')}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /><span>הוסף משימת אולפן</span>
          </Button>
        </div>
        <div className="rounded-xl border border-[#E2D6C5] bg-[#F4E1D5]/35 px-3 py-2">
          <ToggleSwitch checked={hasActiveStudioProject} onChange={onToggleStudioMode} label="פרויקט אולפן פתוח" description="משריין בלוק בוקר מוגן ומעדכן בהתאמה את יעד הבופר" />
        </div>
        {renderCheckList(studioTasks, 'אין משימות אולפן פתוחות.')}
      </Card>

      <Card variant="default" padding="md" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 text-sm font-bold text-[#2E241C]">
            <Layers className="h-4 w-4 text-[#9E7623] shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">מקדמה לשבוע הבא (בופר)</span>
          </div>
          <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" onClick={() => onOpenQuickAdd('teaching', 'buffer_next_week')}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /><span>הוסף בופר</span>
          </Button>
        </div>
        {renderCheckList(bufferTasks, 'אין משימות בופר ממתינות.')}
      </Card>

      <Card variant="default" padding="md" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 text-sm font-bold text-[#2E241C]">
            <Home className="h-4 w-4 text-[#7D6548] shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">סידורים ובית • מוגבל ל-<span dir="ltr" className="tabular-nums">{dailyErrandsCap}</span> דק&apos;</span>
          </div>
          <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" onClick={() => onOpenQuickAdd('home_errands', 'errand')}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /><span>הוסף סידור</span>
          </Button>
        </div>
        {!errandsCheck.withinCap && (
          <div className="flex items-center gap-1.5 rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-1.5 text-xs font-medium text-[#B44332]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">חריגה של <span dir="ltr" className="tabular-nums">{errandsCheck.excessMinutes}</span> דק&apos; מתקרת הסידורים היומית</span>
          </div>
        )}
        {renderCheckList(errandTasks, 'אין משימות בית וסידורים.')}
      </Card>

      {bonusTasks.length > 0 && (
        <Card variant="muted" padding="md" className="space-y-2">
          <p className="text-xs font-bold text-[#5C5266]">פרויקטים אישיים (ייפתחו לאחר סגירת החובות)</p>
          {renderCheckList(bonusTasks, '')}
        </Card>
      )}

      <CapacityCheckCard capacity={capacity} hasActiveStudioProject={hasActiveStudioProject} />

      <div className="flex items-center gap-2.5 pt-1">
        <Button variant="outline" size="lg" onClick={onBack} className="shrink-0">
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" /><span>חזור</span>
        </Button>
        <Button variant="primary" size="lg" fullWidth disabled={selectedTaskIds.length === 0} onClick={onNext} className="min-w-0 flex-1">
          <span>המשך לשלב 3: נעילת משימת הזנקה</span>
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
