import { CalendarCheck2, Headphones, Settings, Sprout } from 'lucide-react';
import type { AppTab } from '../../types';

export interface AppHeaderProps {
  activeTab: AppTab;
  dateLabel: string;
  hasActiveStudioProject: boolean;
  hasActiveSprint: boolean;
  onOpenSettings: () => void;
  onOpenWrapUp?: () => void;
}

const TAB_SUBTITLES: Record<AppTab, string> = {
  today: 'ספרינט ראשון–שני',
  calendar: 'סנכרון יומן',
  motzash: 'תכנון מוצ"ש',
  backlog: 'מחסן משימות',
};

export function AppHeader({
  activeTab,
  dateLabel,
  hasActiveStudioProject,
  hasActiveSprint,
  onOpenSettings,
  onOpenWrapUp,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2D6C5] bg-[#FAF6F0]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6ECE1] text-[#5A6E4D] border border-[#C5D4BC]">
            <Sprout className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 text-start">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm sm:text-base font-bold text-[#2E241C] truncate">
                מוכן לשלישי
              </span>
              <span className="text-xs text-[#8C7D70]" aria-hidden="true">
                •
              </span>
              <span className="text-xs sm:text-sm font-medium text-[#5E5045] truncate">
                {TAB_SUBTITLES[activeTab]}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-[#8C7D70] truncate">{dateLabel}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasActiveStudioProject && (
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#E7C6B3] bg-[#F4E1D5] px-3 py-1 text-xs font-medium text-[#A65E3E]">
              <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>אולפן: פרויקט פתוח פעיל</span>
            </span>
          )}

          {hasActiveSprint && onOpenWrapUp && (
            <button
              type="button"
              onClick={onOpenWrapUp}
              aria-label="סיכום ספרינט – שני בערב"
              title="סיכום ספרינט – שני בערב"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E2D6C5] bg-white px-3 py-1.5 text-xs font-medium text-[#6B4423] hover:bg-[#F4EFE6] transition-colors cursor-pointer"
            >
              <CalendarCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">סיכום</span>
              <span className="hidden sm:inline">סיכום שני בערב</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="הגדרות מערכת"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2D6C5] bg-white text-[#5E5045] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {hasActiveStudioProject && (
        <div className="sm:hidden border-t border-[#E2D6C5]/60 bg-[#FAF6F0] px-4 py-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7C6B3] bg-[#F4E1D5] px-2.5 py-0.5 text-[11px] font-medium text-[#A65E3E]">
            <Headphones className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>אולפן: פרויקט פתוח פעיל</span>
          </span>
        </div>
      )}
    </header>
  );
}
