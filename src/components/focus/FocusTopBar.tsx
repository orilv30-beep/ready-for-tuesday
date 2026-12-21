import {
  BookOpen,
  ChevronDown,
  Headphones,
  Home,
  Rocket,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HAT_META } from '../../lib/constants';
import type { HatType } from '../../types';

export interface FocusTopBarProps {
  hat: HatType;
  currentIndex: number;
  totalCount: number;
  keepScreenAwake: boolean;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  soundEnabled: boolean;
  onMinimize: () => void;
  onToggleKeepAwake: () => void;
  onToggleSound: () => void;
}

const HAT_ICONS: Record<HatType, typeof BookOpen> = {
  teaching: BookOpen,
  studio: Headphones,
  home_errands: Home,
  personal_projects: Rocket,
};

export function FocusTopBar({
  hat,
  currentIndex,
  totalCount,
  keepScreenAwake,
  wakeLockSupported,
  wakeLockActive,
  soundEnabled,
  onMinimize,
  onToggleKeepAwake,
  onToggleSound,
}: FocusTopBarProps) {
  const meta = HAT_META[hat];
  const Icon = HAT_ICONS[hat];

  return (
    <header className="sticky top-0 z-30 border-b border-[#DCCBB4] bg-[#FAF4E9]/92 backdrop-blur-md shadow-[0_2px_10px_rgba(74,45,20,0.05)]">
      <div className="h-1 w-full bg-wood-rail" aria-hidden="true" />
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={onMinimize}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl border border-[#DECBB4] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#5E5045] shadow-2xs hover:bg-[#F3EBDC] hover:text-[#2E241C] transition-colors cursor-pointer shrink-0"
          aria-label="מזער טיימר וחזור לאפליקציה"
        >
          <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>מזער</span>
        </button>

        <div className="flex items-center gap-1.5 min-w-0 text-center">
          <Icon className={`h-4 w-4 shrink-0 ${meta.textClass}`} aria-hidden="true" />
          <span className="text-xs sm:text-sm font-bold text-[#2E241C] truncate">
            {meta.shortLabel}
          </span>
          <span className="text-xs text-[#8C7D70] shrink-0" aria-hidden="true">
            •
          </span>
          <span dir="ltr" className="text-xs font-semibold text-[#5E5045] tabular-nums shrink-0">
            {currentIndex}/{totalCount}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {wakeLockSupported && (
            <button
              type="button"
              onClick={onToggleKeepAwake}
              aria-pressed={keepScreenAwake}
              aria-label={keepScreenAwake ? 'כבה שמירת מסך ער' : 'השאר מסך ער בזמן פוקוס'}
              title={
                keepScreenAwake
                  ? wakeLockActive
                    ? 'המסך נשאר ער בזמן הטיימר'
                    : 'שמירת מסך ער מופעלת'
                  : 'שמירת מסך ער כבויה'
              }
              className={[
                'flex h-11 w-11 items-center justify-center rounded-xl border transition-colors cursor-pointer',
                keepScreenAwake
                  ? 'border-[#C49A6C] bg-[#F5E8C7] text-[#6B4423]'
                  : 'border-[#DECBB4] bg-[#FFFDF9] text-[#8C7D70] hover:bg-[#F3EBDC] hover:text-[#2E241C]',
              ].join(' ')}
            >
              <Sun className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'השתק צליל סיום' : 'הפעל צליל סיום'}
            title={soundEnabled ? 'צליל סיום מופעל' : 'צליל סיום מושתק'}
            className={[
              'flex h-11 w-11 items-center justify-center rounded-xl border transition-colors cursor-pointer',
              soundEnabled
                ? 'border-[#DECBB4] bg-[#FFFDF9] text-[#6B4423] hover:bg-[#F3EBDC]'
                : 'border-[#DECBB4] bg-[#F3EBDC]/60 text-[#8C7D70] hover:bg-[#F3EBDC]',
            ].join(' ')}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
