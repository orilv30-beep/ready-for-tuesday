import { ArrowUpRight, Check, Play } from 'lucide-react';
import type { Task } from '../../types';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';

export interface UpNextListProps {
  tasks: Task[];
  hasActiveStudioProject: boolean;
  onSetActive: (taskId: string) => void;
  onStartFocus: (taskId: string) => void;
  onToggleDone: (taskId: string) => void;
}

export function UpNextList({
  tasks,
  hasActiveStudioProject,
  onSetActive,
  onStartFocus,
  onToggleDone,
}: UpNextListProps) {
  if (tasks.length === 0) {
    return null;
  }

  return (
    <section aria-label="הבאים בתור הבוקר" className="space-y-2.5 text-start">
      <h2 className="text-xs sm:text-sm font-bold text-[#2E241C]">הבאים בתור (הבוקר):</h2>

      <div className="space-y-2">
        {tasks.map((task) => {
          const customLabel =
            task.hat === 'studio' && hasActiveStudioProject
              ? 'אולפן • עדיפות 1'
              : undefined;

          return (
            <Card
              key={task.id}
              variant="default"
              padding="sm"
              className="transition-all duration-150 hover:border-[#CCA97E] hover:shadow-[0_4px_14px_rgba(74,45,20,0.08)]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleDone(task.id)}
                    aria-label={`סמן את ${task.title} כהושלם`}
                    className="mt-0.5 sm:mt-0 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#C4B4A2] bg-white text-transparent hover:border-[#6B4423] hover:text-[#6B4423] transition-colors cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[#2E241C] leading-snug break-words">
                      {task.title}
                      <span className="text-[#8C7D70] font-normal whitespace-nowrap">
                        {' '}
                        •{' '}
                        <span dir="ltr" className="tabular-nums">
                          {task.estimated_minutes}
                        </span>{' '}
                        דק&apos;
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                  <HatBadge hat={task.hat} tier={task.tier} label={customLabel} />
                  <button
                    type="button"
                    onClick={() => onSetActive(task.id)}
                    title="קבע כמשימה פעילה"
                    aria-label={`קבע את ${task.title} כמשימה פעילה`}
                    className="rounded-lg p-1.5 text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#6B4423] transition-colors cursor-pointer"
                  >
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartFocus(task.id)}
                    title="התחל פוקוס"
                    aria-label={`התחל פוקוס על ${task.title}`}
                    className="rounded-lg bg-[#F4EFE6] p-1.5 text-[#6B4423] hover:bg-[#E7DAC7] transition-colors cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
