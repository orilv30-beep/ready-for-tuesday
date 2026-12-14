import type { ReactNode } from 'react';
import { BookOpen, Headphones, Home, Rocket } from 'lucide-react';
import type { HatType } from '../../types';

interface HatTabsBarProps {
  selectedHat: HatType;
  countsByHat: Record<HatType, number>;
  onSelectHat: (hat: HatType) => void;
}

const HAT_TABS: Array<{
  id: HatType;
  label: string;
  icon: ReactNode;
  activeClass: string;
}> = [
  {
    id: 'teaching',
    label: 'הוראה',
    icon: <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />,
    activeClass: 'border-[#5A6E4D] bg-[#E6ECE1] text-[#2E241C]',
  },
  {
    id: 'studio',
    label: 'אולפן',
    icon: <Headphones className="h-4 w-4 shrink-0" aria-hidden="true" />,
    activeClass: 'border-[#A65E3E] bg-[#F4E1D5] text-[#2E241C]',
  },
  {
    id: 'home_errands',
    label: 'בית וסידורים',
    icon: <Home className="h-4 w-4 shrink-0" aria-hidden="true" />,
    activeClass: 'border-[#7D6548] bg-[#EFE6D5] text-[#2E241C]',
  },
  {
    id: 'personal_projects',
    label: 'פרויקטים',
    icon: <Rocket className="h-4 w-4 shrink-0" aria-hidden="true" />,
    activeClass: 'border-[#5C5266] bg-[#EAE6EE] text-[#2E241C]',
  },
];

export function HatTabsBar({
  selectedHat,
  countsByHat,
  onSelectHat,
}: HatTabsBarProps) {
  return (
    <div
      role="tablist"
      aria-label="בחירת כובע במחסן המשימות"
      className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2"
    >
      {HAT_TABS.map((tab) => {
        const isActive = selectedHat === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelectHat(tab.id)}
            className={[
              'min-w-0 inline-flex min-h-11 items-center justify-between sm:justify-start gap-1.5 rounded-xl border px-3 py-2 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors cursor-pointer',
              isActive
                ? `${tab.activeClass} font-bold shadow-xs`
                : 'border-[#E2D6C5] bg-white text-[#5E5045] hover:bg-[#F4EFE6]',
            ].join(' ')}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              {tab.icon}
              <span className="truncate">{tab.label}</span>
            </span>
            <span
              dir="ltr"
              className="tabular-nums rounded-full bg-white/75 px-1.5 py-0.5 text-xs font-semibold text-[#5E5045] shrink-0"
            >
              ({countsByHat[tab.id]})
            </span>
          </button>
        );
      })}
    </div>
  );
}
