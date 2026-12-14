import { ArrowRight, BookOpen, Headphones, Home, Rocket } from 'lucide-react';
import { HAT_META } from '../../lib/constants';
import type { HatType } from '../../types';

export interface FocusTopBarProps {
  hat: HatType;
  currentIndex: number;
  totalCount: number;
  onExitTemporarily: () => void;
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
  onExitTemporarily,
}: FocusTopBarProps) {
  const meta = HAT_META[hat];
  const Icon = HAT_ICONS[hat];

  return (
    <header className="sticky top-0 z-30 border-b border-[#DCCBB4] bg-[#FAF4E9]/92 backdrop-blur-md shadow-[0_2px_10px_rgba(74,45,20,0.05)]">
      <div className="h-1.5 w-full bg-wood-rail" aria-hidden="true" />
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={onExitTemporarily}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-[#DECBB4] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#5E5045] shadow-2xs hover:bg-[#F3EBDC] hover:text-[#2E241C] transition-colors cursor-pointer shrink-0"
        >
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span>יציאה זמנית</span>
        </button>

        <div className="flex items-center gap-1.5 min-w-0 text-center">
          <Icon className={`h-4 w-4 shrink-0 ${meta.textClass}`} aria-hidden="true" />
          <span className="text-xs sm:text-sm font-bold text-[#2E241C] truncate">
            מצב פוקוס • כובע: {meta.label}
          </span>
        </div>

        <div className="hidden sm:block text-xs font-medium text-[#8C7D70] shrink-0">
          משימה{' '}
          <span dir="ltr" className="tabular-nums font-bold text-[#5E5045]">
            {currentIndex}/{totalCount}
          </span>
        </div>
      </div>

      <div className="border-t border-[#E2D6C5]/50 bg-[#F4EFE6]/60 px-4 py-1 text-center text-xs font-medium text-[#5E5045]">
        משימה{' '}
        <span dir="ltr" className="tabular-nums font-bold">
          {currentIndex}
        </span>{' '}
        מתוך{' '}
        <span dir="ltr" className="tabular-nums font-bold">
          {totalCount}
        </span>{' '}
        להיום
      </div>
    </header>
  );
}
