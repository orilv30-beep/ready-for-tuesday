import type { ReactNode } from 'react';
import { CalendarCheck2, Moon, Settings } from 'lucide-react';
import type { AppTab, NightGuardPhase } from '../../types';
import { SprintBrandMedallion } from '../ui/SprintShoeIcon';
import { BottomNav, NAV_ITEMS } from './BottomNav';

export interface DesktopShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  header: ReactNode;
  children: ReactNode;
  hasActiveSprint: boolean;
  nightPhase?: NightGuardPhase;
  onOpenNightGuard?: () => void;
  onOpenSettings: () => void;
  onOpenWrapUp?: () => void;
}

export function DesktopShell({
  activeTab,
  onSelectTab,
  header,
  children,
  hasActiveSprint,
  nightPhase = 'daytime',
  onOpenNightGuard,
  onOpenSettings,
  onOpenWrapUp,
}: DesktopShellProps) {
  const isNightActive = nightPhase !== 'daytime';

  return (
    <div className="min-h-dvh bg-studio-canvas text-[#2E241C] flex flex-col">
      <div className="flex flex-1 min-h-0">
        {/* סרגל צד מעץ אגוז בדסקטופ */}
        <aside
          aria-label="ניווט צדדי"
          className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between border-e border-[#C49A6C]/35 bg-wood-sidebar sticky top-0 h-dvh p-4"
        >
          <div className="space-y-6">
            <div className="flex items-center gap-3 px-1.5 py-1 border-b border-white/12 pb-4">
              <SprintBrandMedallion size="md" variant="dark" />
              <div className="text-start">
                <p className="text-sm font-bold text-[#FAF3E8] leading-tight">מוכן לשלישי</p>
                <p className="text-xs text-[#DFCBB3]">ספרינט ראשון–שני</p>
              </div>
            </div>

            <nav className="space-y-1.5" aria-label="תפריט ראשי">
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
                      'flex w-full min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-150 cursor-pointer text-start',
                      isActive
                        ? 'bg-[#FAF5EC] text-[#3E2412] font-bold shadow-[0_4px_12px_rgba(20,10,4,0.28)] border border-[#E9D7BC]'
                        : 'text-[#EFE2D0]/90 hover:bg-white/10 hover:text-white font-medium border border-transparent',
                    ].join(' ')}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="flex-1">{item.label}</span>
                    {isActive && (
                      <span
                        className="h-4 w-1 rounded-full bg-[#C49A6C] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-2 border-t border-white/15 pt-4">
            {hasActiveSprint && onOpenWrapUp && (
              <button
                type="button"
                onClick={onOpenWrapUp}
                className="flex w-full min-h-11 items-center gap-2.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-medium text-[#FAF3E8] hover:bg-white/18 transition-colors cursor-pointer text-start"
              >
                <CalendarCheck2 className="h-4 w-4 shrink-0 text-[#E5C69A]" aria-hidden="true" />
                <span>סיכום ספרינט – שני בערב</span>
              </button>
            )}
            {onOpenNightGuard && (
              <button
                type="button"
                onClick={onOpenNightGuard}
                className={[
                  'flex w-full min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer text-start',
                  isNightActive
                    ? 'border border-[#E5C69A]/50 bg-[#E5C69A]/20 text-[#FAF3E8] hover:bg-[#E5C69A]/30'
                    : 'text-[#EFE2D0]/90 hover:bg-white/10 hover:text-white',
                ].join(' ')}
              >
                <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>שומר לילה וכיבוי</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex w-full min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#EFE2D0]/90 hover:bg-white/10 hover:text-white transition-colors cursor-pointer text-start"
            >
              <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>הגדרות ויומן Google</span>
            </button>
          </div>
        </aside>

        {/* תוכן ראשי */}
        <div className="flex-1 min-w-0 flex flex-col">
          {header}
          <main className="flex-1 min-w-0 mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-8 animate-surface-in">
            {children}
          </main>
        </div>
      </div>

      <BottomNav activeTab={activeTab} onSelectTab={onSelectTab} />
    </div>
  );
}
