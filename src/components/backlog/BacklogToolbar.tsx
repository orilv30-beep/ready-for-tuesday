import { Plus, Search, X } from 'lucide-react';
import { Button } from '../ui/Button';

interface BacklogToolbarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onNewTask: () => void;
}

export function BacklogToolbar({
  searchQuery,
  onSearchChange,
  onNewTask,
}: BacklogToolbarProps) {
  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
      <div className="relative flex-1 min-w-0">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8C7D70]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="חפש משימה..."
          aria-label="חיפוש משימה במחסן"
          className="w-full min-w-0 max-w-full h-11 rounded-xl border border-[#E2D6C5] bg-white ps-9 pe-11 text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:border-[#6B4423] focus:outline-none"
        />
        {searchQuery.length > 0 && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="נקה חיפוש"
            className="absolute end-0 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <Button variant="primary" size="md" onClick={onNewTask} className="shrink-0">
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>משימה חדשה</span>
      </Button>
    </div>
  );
}
