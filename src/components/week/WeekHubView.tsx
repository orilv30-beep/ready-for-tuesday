import { Calendar, CalendarClock, ClipboardList } from 'lucide-react';
import type { NavigationTarget, WeekSubTab } from '../../types';
import { CalendarView } from '../calendar/CalendarView';
import { MidweekView } from '../midweek/MidweekView';
import { MotzashWizardView } from '../motzash/MotzashWizardView';

export interface WeekHubViewProps {
  activeSubTab: WeekSubTab;
  onSelectSubTab: (subTab: WeekSubTab) => void;
  onStartFocus: (taskId: string, plannedMinutes?: number) => void;
  onOpenCalendarSettings: () => void;
  onNavigateTab: (target: NavigationTarget) => void;
}

const SUB_TABS: Array<{
  id: WeekSubTab;
  label: string;
  mobileLabel: string;
  icon: typeof Calendar;
}> = [
  { id: 'calendar', label: 'ראשון–שני (יומן)', mobileLabel: 'א׳–ב׳', icon: Calendar },
  { id: 'midweek', label: 'שלישי–שישי (חלונות)', mobileLabel: 'ג׳–ו׳', icon: CalendarClock },
  { id: 'motzash', label: 'תכנון מוצ"ש', mobileLabel: 'מוצ"ש', icon: ClipboardList },
];

export function WeekHubView({
  activeSubTab,
  onSelectSubTab,
  onStartFocus,
  onOpenCalendarSettings,
  onNavigateTab,
}: WeekHubViewProps) {
  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="תצוגות השבוע"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#DFCDBA] bg-[#F3EBDC]/75 p-1.5"
      >
        {SUB_TABS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSubTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectSubTab(item.id)}
              className={[
                'min-h-11 min-w-0 flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs sm:text-sm font-bold transition-all cursor-pointer',
                isActive
                  ? 'bg-[#FFFDF9] text-[#3E2412] shadow-xs border border-[#DFCDBA]'
                  : 'text-[#6B5A4C] hover:text-[#2E241C] border border-transparent',
              ].join(' ')}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden truncate">{item.mobileLabel}</span>
              <span className="hidden sm:inline truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {activeSubTab === 'calendar' && (
        <CalendarView
          onStartFocus={onStartFocus}
          onOpenCalendarSettings={onOpenCalendarSettings}
        />
      )}

      {activeSubTab === 'midweek' && (
        <MidweekView
          onStartFocus={onStartFocus}
          onOpenCalendarSettings={onOpenCalendarSettings}
          onNavigateTab={onNavigateTab}
        />
      )}

      {activeSubTab === 'motzash' && (
        <MotzashWizardView
          onComplete={() => onNavigateTab('today')}
          onOpenCalendarSettings={onOpenCalendarSettings}
        />
      )}
    </div>
  );
}
