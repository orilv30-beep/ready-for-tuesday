import { useMemo, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import type { HatType, Task, TaskTier } from '../../types';
import {
  filterBacklogTasks,
  filterBacklogTemplates,
  isBacklogCrossHatSearch,
} from '../../lib/backlogFilter';
import { HAT_META, TIER_META } from '../../lib/constants';
import { useSprint } from '../../store/SprintContext';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../ui/AsyncStateView';
import { TaskFormModal } from '../modals/TaskFormModal';
import { TaskBankModal } from '../taskbank/TaskBankModal';
import { BacklogTaskRow } from './BacklogTaskRow';
import { BacklogToolbar } from './BacklogToolbar';
import { HatTabsBar } from './HatTabsBar';
import { RecurringTemplatesSection } from './RecurringTemplatesSection';
import { TierFilterPills, type BacklogTierFilter } from './TierFilterPills';

const TIER_GROUP_ORDER: TaskTier[] = ['must_this_week', 'buffer_next_week', 'errand', 'bonus_project'];

export function BacklogView({ onOpenNewTask }: { onOpenNewTask?: () => void }) {
  const {
    asyncState, activeSprint, tasks, templates, actionError, clearActionError, reload, resetAllData,
    toggleTaskInSprint, splitStuckTask, deleteTask,
    createTemplate, updateTemplate, deleteTemplate, applyRecurringTemplatesToSprint,
  } = useSprint();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHat, setSelectedHat] = useState<HatType>('teaching');
  const [selectedFilter, setSelectedFilter] = useState<BacklogTierFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskBankOpen, setTaskBankOpen] = useState(false);

  const openTasks = useMemo(() => tasks.filter((task) => task.status !== 'done'), [tasks]);

  const countsByHat = useMemo<Record<HatType, number>>(() => {
    const counts: Record<HatType, number> = { teaching: 0, studio: 0, home_errands: 0, personal_projects: 0 };
    for (const task of openTasks) counts[task.hat] += 1;
    return counts;
  }, [openTasks]);

  const searchingAllHats = isBacklogCrossHatSearch(searchQuery);

  const filteredTasks = useMemo(
    () =>
      filterBacklogTasks({
        tasks: openTasks,
        selectedHat,
        selectedFilter,
        searchQuery,
      }),
    [openTasks, selectedHat, selectedFilter, searchQuery],
  );

  const filteredTemplates = useMemo(
    () =>
      filterBacklogTemplates({
        templates,
        selectedHat,
        selectedFilter,
        searchQuery,
      }),
    [templates, selectedHat, selectedFilter, searchQuery],
  );

  if (asyncState.status === 'loading') {
    return <LoadingSkeleton variant="backlog" />;
  }

  if (asyncState.status === 'error') {
    return (
      <ErrorBanner
        message={asyncState.error ?? 'לא הצלחנו לטעון את מחסן המשימות'}
        onRetry={() => void reload()}
        secondaryAction={{
          label: 'אפס נתונים',
          onClick: () => void resetAllData(),
        }}
      />
    );
  }

  const handleOpenNew = () => {
    if (onOpenNewTask) {
      onOpenNewTask();
      return;
    }
    setEditingTask(null);
    setModalOpen(true);
  };

  const hatInSprintCount = openTasks.filter(
    (t) =>
      t.hat === selectedHat &&
      (activeSprint ? t.sprint_id === activeSprint.id : t.sprint_id !== null),
  ).length;
  const groupedTasks = TIER_GROUP_ORDER.map((tier) => ({
    tier,
    items: filteredTasks.filter((t) => t.tier === tier),
  })).filter((group) => group.items.length > 0);
  const showEmptyState = filteredTasks.length === 0 && filteredTemplates.length === 0;

  return (
    <section aria-label="מחסן משימות" className="space-y-4">
      {actionError && <ErrorBanner message={actionError} onDismiss={clearActionError} onRetry={() => void reload()} />}
      <BacklogToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNewTask={handleOpenNew}
        onOpenTaskBank={() => setTaskBankOpen(true)}
      />
      <HatTabsBar selectedHat={selectedHat} countsByHat={countsByHat} onSelectHat={setSelectedHat} />
      <TierFilterPills selectedFilter={selectedFilter} onSelectFilter={setSelectedFilter} />

      {showEmptyState ? (
        <EmptyState
          icon={<FolderOpen className="h-6 w-6" aria-hidden="true" />}
          title="לא נמצאו משימות תואמות"
          description="נסה לנקות את החיפוש או הסינון, או הוסף משימה חדשה לכובע הזה."
          primaryAction={{ label: 'נקה סינון', onClick: () => { setSearchQuery(''); setSelectedFilter('all'); } }}
          secondaryAction={{ label: '+ משימה חדשה', onClick: handleOpenNew }}
        />
      ) : (
        <div className="space-y-4">
          {searchingAllHats && (
            <p className="text-xs font-medium text-[#6B4423] text-start px-1">
              תוצאות מכל הכובעים
            </p>
          )}
          {groupedTasks.map((group) => (
            <div key={group.tier} className="space-y-2">
              <h3 className="text-xs font-bold text-[#5E5045] text-start px-1">{TIER_META[group.tier].label}</h3>
              <div className="space-y-2">
                {group.items.map((task) => (
                  <BacklogTaskRow
                    key={task.id}
                    task={task}
                    inSprint={Boolean(activeSprint ? task.sprint_id === activeSprint.id : task.sprint_id)}
                    showHatBadge={searchingAllHats}
                    onToggleInSprint={(id) => void toggleTaskInSprint(id)}
                    onEdit={(t) => { setEditingTask(t); setModalOpen(true); }}
                    onSplit={(id) => void splitStuckTask(id)}
                    onDelete={(id) => void deleteTask(id)}
                  />
                ))}
              </div>
            </div>
          ))}

          {(selectedFilter === 'all' || selectedFilter === 'recurring') && (
            <RecurringTemplatesSection
              templates={filteredTemplates}
              selectedHat={selectedHat}
              hasActiveSprint={Boolean(activeSprint)}
              showFullHatLabel={searchingAllHats}
              onCreateTemplate={async (input) => { await createTemplate(input); }}
              onUpdateTemplate={async (id, patch) => { await updateTemplate(id, patch); }}
              onDeleteTemplate={async (id) => { await deleteTemplate(id); }}
              onApplyToSprint={async () => { await applyRecurringTemplatesToSprint(activeSprint?.id); }}
            />
          )}
        </div>
      )}

      <div className="rounded-xl border border-[#E2D6C5] bg-[#F4EFE6] px-4 py-2.5 text-center text-xs text-[#5E5045]">
        {searchingAllHats ? (
          <>
            נמצאו{' '}
            <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
              {filteredTasks.length + filteredTemplates.length}
            </span>{' '}
            תוצאות מכל הכובעים
          </>
        ) : (
          <>
            סך הכל <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">{countsByHat[selectedHat]}</span> משימות בכובע {HAT_META[selectedHat].shortLabel} •{' '}
            <span dir="ltr" className="tabular-nums font-bold text-[#6B4423]">{hatInSprintCount}</span> כבר בספרינט הנוכחי
          </>
        )}
      </div>

      <TaskFormModal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); setEditingTask(null); }}
        initialTask={editingTask}
        defaultHat={selectedHat}
      />

      <TaskBankModal
        isOpen={taskBankOpen}
        onClose={() => setTaskBankOpen(false)}
      />
    </section>
  );
}
