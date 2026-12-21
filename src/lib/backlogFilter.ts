import type { HatType, RecurringTemplate, Task } from '../types';

export type BacklogTierFilter =
  | 'all'
  | 'must_this_week'
  | 'buffer_next_week'
  | 'recurring';

export interface FilterBacklogTasksParams {
  tasks: readonly Task[];
  selectedHat: HatType;
  selectedFilter: BacklogTierFilter;
  searchQuery: string;
}

export interface FilterBacklogTemplatesParams {
  templates: readonly RecurringTemplate[];
  selectedHat: HatType;
  selectedFilter: BacklogTierFilter;
  searchQuery: string;
}

export function isBacklogCrossHatSearch(searchQuery: string): boolean {
  return searchQuery.trim().length > 0;
}

export function filterBacklogTasks({
  tasks,
  selectedHat,
  selectedFilter,
  searchQuery,
}: FilterBacklogTasksParams): Task[] {
  if (selectedFilter === 'recurring') {
    return [];
  }

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const searchAllHats = normalizedSearch.length > 0;

  return tasks.filter((task) => {
    if (task.status === 'done') {
      return false;
    }
    if (!searchAllHats && task.hat !== selectedHat) {
      return false;
    }
    if (selectedFilter === 'must_this_week' && task.tier !== 'must_this_week') {
      return false;
    }
    if (
      selectedFilter === 'buffer_next_week' &&
      task.tier !== 'buffer_next_week'
    ) {
      return false;
    }
    if (!searchAllHats) {
      return true;
    }
    return (
      task.title.toLowerCase().includes(normalizedSearch) ||
      task.done_definition.toLowerCase().includes(normalizedSearch) ||
      task.first_micro_step.toLowerCase().includes(normalizedSearch)
    );
  });
}

export function filterBacklogTemplates({
  templates,
  selectedHat,
  selectedFilter,
  searchQuery,
}: FilterBacklogTemplatesParams): RecurringTemplate[] {
  if (selectedFilter !== 'all' && selectedFilter !== 'recurring') {
    return [];
  }

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const searchAllHats = normalizedSearch.length > 0;

  return templates.filter((tpl) => {
    if (!searchAllHats && tpl.hat !== selectedHat) {
      return false;
    }
    if (!searchAllHats) {
      return true;
    }
    return tpl.title.toLowerCase().includes(normalizedSearch);
  });
}
