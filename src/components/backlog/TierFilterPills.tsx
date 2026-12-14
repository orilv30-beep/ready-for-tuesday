export type BacklogTierFilter =
  | 'all'
  | 'must_this_week'
  | 'buffer_next_week'
  | 'recurring';

interface TierFilterPillsProps {
  selectedFilter: BacklogTierFilter;
  onSelectFilter: (filter: BacklogTierFilter) => void;
}

const FILTER_OPTIONS: Array<{ id: BacklogTierFilter; label: string }> = [
  { id: 'all', label: 'הכל' },
  { id: 'must_this_week', label: 'חובה לשבוע הקרוב' },
  { id: 'buffer_next_week', label: 'בופר שבוע הבא' },
  { id: 'recurring', label: 'משימות חוזרות' },
];

export function TierFilterPills({
  selectedFilter,
  onSelectFilter,
}: TierFilterPillsProps) {
  return (
    <div
      role="group"
      aria-label="סינון משימות לפי שכבה"
      className="flex flex-wrap items-center gap-1.5"
    >
      {FILTER_OPTIONS.map((option) => {
        const isActive = selectedFilter === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelectFilter(option.id)}
            className={[
              'inline-flex min-h-11 min-w-11 sm:min-h-9 items-center justify-center rounded-full border px-3.5 py-2 sm:py-1.5 text-xs font-medium transition-colors cursor-pointer',
              isActive
                ? 'border-[#6B4423] bg-[#6B4423] text-white font-semibold'
                : 'border-[#E2D6C5] bg-white text-[#5E5045] hover:bg-[#F4EFE6]',
            ].join(' ')}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
