import type { ReactNode } from 'react';
import { CalendarCheck2, Settings, Sprout } from 'lucide-react';
import type { AppTab } from '../../types';
import { BottomNav, NAV_ITEMS } from './BottomNav';

export interface DesktopShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  header: ReactNode;
  children: ReactNode;
  hasActiveSprint: boolean;
  onOpenSettings: () => void;
  onOpenWrapUp?: () => void;
}

export function DesktopShell({
  activeTab,
  onSelectTab,
  header,
  children,
  hasActiveSprint,
  onOpenSettings,
  onOpenWrapUp,
}: DesktopShellProps) {
  return (
    <div className="min-h-dvh bg-[#FAF6F0] text-[#2E241C] flex flex-col">
      <div className="flex flex-1 min-h-0">
        {/* סרגל צד לדסקטופ */}
        <aside
          aria-label="ניווט צדדי"
          className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col lg:justify-between border-e border-[#E2D6C5] bg-white/80 sticky top-0 h-dvh p-4"
        >
          <div className="space-y-6">
            <div className="flex items-center gap-2.5 px-2 py-1">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6ECE1] text-[#5A6E4D] border border-[#C5D4BC]">
                <Sprout className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="text-start">
                <p className="text-sm font-bold text-[#2E241C] leading-tight">מוכן לשלישי</p>
                <p className="text-[11px] text-[#8C7D70]">ספרינט ראשון–שני</p>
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
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors cursor-pointer text-start',
                      isActive
                        ? 'bg-[#6B4423] text-white font-semibold shadow-xs'
                        : 'text-[#5E5045] hover:bg-[#F4EFE6] hover:text-[#2E241C] font-medium',
                    ].join(' ')}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-2 border-t border-[#E2D6C5] pt-4">
            {hasActiveSprint && onOpenWrapUp && (
              <button
                type="button"
                onClick={onOpenWrapUp}
                className="flex w-full items-center gap-2.5 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] px-3 py-2 text-xs font-medium text-[#6B4423] hover:bg-[#F4EFE6] transition-colors cursor-pointer text-start"
              >
                <CalendarCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>סיכום ספרינט – שני בערב</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#5E5045] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer text-start"
            >
              <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>הגדרות ויומן Google</span>
            </button>
          </div>
        </aside>

        {/* תוכן ראשי */}
        <div className="flex-1 min-w-0 flex flex-col">
          {header}
          <main className="flex-1 min-w-0 mx-auto w-full max-w-6xl px-4 py-4 sm:px-6 sm:py-6 pb-24 lg:pb-8">
            {children}
          </main>
        </div>
      </div>

      <BottomNav activeTab={activeTab} onSelectTab={onSelectTab} />
    </div>
  );
}
