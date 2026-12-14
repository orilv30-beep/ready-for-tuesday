import { BookMarked, Plus, Search, X } from 'lucide-react';
import { Button } from '../ui/Button';

interface BacklogToolbarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onNewTask: () => void;
  onOpenTaskBank?: () => void;
}

export function BacklogToolbar({
  searchQuery,
  onSearchChange,
  onNewTask,
  onOpenTaskBank,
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

      <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
        {onOpenTaskBank && (
          <Button
            variant="outline"
            size="md"
            onClick={onOpenTaskBank}
            className="min-w-0 shrink-0"
          >
            <BookMarked className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">בנק משימות</span>
          </Button>
        )}
        <Button
          variant="primary"
          size="md"
          onClick={onNewTask}
          className={[
            'min-w-0 shrink-0',
            onOpenTaskBank ? '' : 'col-span-2',
          ].join(' ')}
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">משימה חדשה</span>
        </Button>
      </div>
    </div>
  );
}
