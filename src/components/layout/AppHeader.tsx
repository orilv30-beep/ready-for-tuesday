import { CalendarCheck2, Headphones, Moon, Settings } from 'lucide-react';
import type { AppTab, NightGuardPhase } from '../../types';
import { SprintBrandMedallion } from '../ui/SprintShoeIcon';

export interface AppHeaderProps {
  activeTab: AppTab;
  dateLabel: string;
  hasActiveStudioProject: boolean;
  hasActiveSprint: boolean;
  nightPhase?: NightGuardPhase;
  onOpenNightGuard?: () => void;
  onOpenSettings: () => void;
  onOpenWrapUp?: () => void;
}

const TAB_SUBTITLES: Record<AppTab, string> = {
  today: 'ספרינט ראשון–שני',
  midweek: 'שאר השבוע (שלישי–שישי)',
  calendar: 'סנכרון יומן',
  motzash: 'תכנון מוצ"ש',
  backlog: 'מחסן משימות',
};

export function AppHeader({
  activeTab,
  dateLabel,
  hasActiveStudioProject,
  hasActiveSprint,
  nightPhase = 'daytime',
  onOpenNightGuard,
  onOpenSettings,
  onOpenWrapUp,
}: AppHeaderProps) {
  const isNightActive = nightPhase !== 'daytime';

  return (
    <header className="sticky top-0 z-30 border-b border-[#DCCBB4] bg-[#FAF4E9]/92 backdrop-blur-md shadow-[0_2px_10px_rgba(74,45,20,0.05)]">
      <div className="h-1.5 w-full bg-wood-rail" aria-hidden="true" />

      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <SprintBrandMedallion size="sm" variant="warm" />
          <div className="min-w-0 flex-1 text-start">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm sm:text-base font-bold text-[#2E241C] shrink-0">
                מוכן לשלישי
              </span>
              <span className="text-xs text-[#8C7D70] shrink-0" aria-hidden="true">
                •
              </span>
              <span className="text-xs sm:text-sm font-medium text-[#5E5045] truncate min-w-0">
                {TAB_SUBTITLES[activeTab]}
              </span>
            </div>
            <p className="text-xs text-[#8C7D70] truncate">{dateLabel}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {hasActiveStudioProject && (
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#E7C6B3] bg-[#F4E1D5] px-3 py-1 text-xs font-medium text-[#A65E3E] shadow-2xs">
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
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-[#DECBB4] bg-[#FFFDF9] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#6B4423] shadow-[0_1px_2px_rgba(74,45,20,0.05)] hover:bg-[#F3EBDC] transition-colors cursor-pointer"
            >
              <CalendarCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">סיכום</span>
              <span className="hidden sm:inline">סיכום שני בערב</span>
            </button>
          )}

          {onOpenNightGuard && (
            <button
              type="button"
              onClick={onOpenNightGuard}
              aria-label="שומר לילה"
              title="שומר לילה"
              className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                isNightActive
                  ? 'border-[#C49A6C] bg-[#F5E8C7] text-[#6B4423] hover:bg-[#EFE0B5]'
                  : 'border-[#DECBB4] bg-[#FFFDF9] text-[#5E5045] shadow-[0_1px_2px_rgba(74,45,20,0.05)] hover:bg-[#F3EBDC] hover:text-[#2E241C]'
              }`}
            >
              <Moon className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="הגדרות מערכת"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DECBB4] bg-[#FFFDF9] text-[#5E5045] shadow-[0_1px_2px_rgba(74,45,20,0.05)] hover:bg-[#F3EBDC] hover:text-[#2E241C] transition-colors cursor-pointer"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {hasActiveStudioProject && (
        <div className="sm:hidden border-t border-[#E2D6C5]/60 bg-[#FAF6F0] px-4 py-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7C6B3] bg-[#F4E1D5] px-2.5 py-0.5 text-xs font-medium text-[#A65E3E]">
            <Headphones className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>אולפן: פרויקט פתוח פעיל</span>
          </span>
        </div>
      )}
    </header>
  );
}
