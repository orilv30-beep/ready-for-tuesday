import { Calendar, ClipboardList, FolderKanban, Sprout } from 'lucide-react';
import type { AppTab } from '../../types';

export interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  icon: typeof Sprout;
}> = [
  { id: 'today', label: 'היום', icon: Sprout },
  { id: 'calendar', label: 'היומן שלי', icon: Calendar },
  { id: 'motzash', label: 'תכנון מוצ"ש', icon: ClipboardList },
  { id: 'backlog', label: 'מחסן משימות', icon: FolderKanban },
];

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav
      aria-label="ניווט ראשי"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#E2D6C5] bg-[#FAF6F0]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-16 max-w-lg mx-auto px-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={[
                'flex flex-col items-center justify-center gap-1 rounded-xl mx-1 my-1.5 transition-colors cursor-pointer',
                isActive
                  ? 'bg-[#EFE6D5] text-[#6B4423] font-bold'
                  : 'text-[#8C7D70] hover:text-[#5E5045] font-medium',
              ].join(' ')}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="text-[11px] leading-none truncate max-w-full px-1">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
