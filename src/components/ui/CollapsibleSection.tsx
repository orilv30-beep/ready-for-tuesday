import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

export interface CollapsibleSectionProps {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  icon?: ReactNode;
  headerAction?: ReactNode;
  defaultOpen?: boolean;
  ariaLabel?: string;
  children: ReactNode;
}

export function CollapsibleSection({
  title,
  subtitle,
  badge,
  icon,
  headerAction,
  defaultOpen = false,
  ariaLabel,
  children,
}: CollapsibleSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <section
      aria-label={ariaLabel ?? title}
      className="rounded-2xl border border-[#DFCDBA] bg-[#FFFDF9]/90 shadow-[0_1px_4px_rgba(68,42,20,0.05)] overflow-hidden text-start"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-1 text-start hover:bg-[#FAF5EC]/80 transition-colors cursor-pointer"
        >
          {icon && <span className="shrink-0">{icon}</span>}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-xs sm:text-sm font-bold text-[#2E241C] truncate">
                {title}
              </span>
              {badge}
            </div>
            {subtitle && (
              <p className="text-xs text-[#8C7D70] truncate">{subtitle}</p>
            )}
          </div>
          {isOpen ? (
            <ChevronUp
              className="h-4 w-4 shrink-0 text-[#8C7D70]"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              className="h-4 w-4 shrink-0 text-[#8C7D70]"
              aria-hidden="true"
            />
          )}
        </button>

        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>

      {isOpen && (
        <div className="border-t border-[#E8DDD0] px-3.5 py-3 space-y-3">
          {children}
        </div>
      )}
    </section>
  );
}
