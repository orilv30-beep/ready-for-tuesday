import type { ComponentType } from 'react';
import { Calendar, FolderKanban } from 'lucide-react';
import type { AppTab } from '../../types';
import { SprintShoeIcon } from '../ui/SprintShoeIcon';

export interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  mobileLabel: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
}> = [
  { id: 'today', label: 'היום', mobileLabel: 'היום', icon: SprintShoeIcon },
  { id: 'week', label: 'השבוע', mobileLabel: 'השבוע', icon: Calendar },
  { id: 'backlog', label: 'משימות', mobileLabel: 'משימות', icon: FolderKanban },
];

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav
      aria-label="ניווט ראשי"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t-2 border-[#C49A6C]/50 bg-[#FAF4E9]/95 backdrop-blur-md shadow-[0_-4px_16px_rgba(74,45,20,0.08)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-3 min-h-[4.25rem] max-w-lg mx-auto px-2 py-1">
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
                'flex min-h-11 min-w-11 flex-col items-center justify-center gap-1 rounded-xl mx-1 py-1.5 transition-all duration-150 active:scale-95 cursor-pointer',
                isActive
                  ? 'bg-gradient-to-b from-[#EFE3CF] to-[#E5D3B8] text-[#4E2E14] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_1px_3px_rgba(74,45,20,0.12)]'
                  : 'text-[#8C7D70] hover:text-[#5E5045] font-medium',
              ].join(' ')}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="text-xs leading-tight truncate max-w-full px-1">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
