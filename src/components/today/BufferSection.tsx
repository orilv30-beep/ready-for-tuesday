import { Check, Pencil, Play } from 'lucide-react';
import type { Task } from '../../types';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface BufferSectionProps {
  tasks: Task[];
  mustCompleted: boolean;
  onToggleDone: (taskId: string) => void;
  onStartFocus: (taskId: string) => void;
  onEditTask?: (task: Task) => void;
}

export function BufferSection({
  tasks,
  mustCompleted,
  onToggleDone,
  onStartFocus,
  onEditTask,
}: BufferSectionProps) {
  if (tasks.length === 0) {
    return null;
  }

  return (
    <section aria-label="מקדמה לשבוע הבא בופר" className="space-y-2.5 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs sm:text-sm font-bold text-[#2E241C]">
          מקדמה לשבוע הבא (בופר):
        </h2>
        {!mustCompleted && (
          <span className="text-xs text-[#8C7D70]">
            מומלץ להתחיל לאחר סגירת חובות השבוע
          </span>
        )}
      </div>

      <div className="space-y-2">
        {tasks.map((task) => {
          const isDone = task.status === 'done';
          return (
            <Card key={task.id} variant="default" padding="sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleDone(task.id)}
                    aria-label={isDone ? `בטל סימון של ${task.title}` : `סמן את ${task.title} כהושלם`}
                    className="-ms-2 -my-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl cursor-pointer group"
                  >
                    <span
                      className={[
                        'flex h-5 w-5 items-center justify-center rounded-md border transition-colors',
                        isDone
                          ? 'animate-check-pop border-[#6B4423] bg-[#6B4423] text-white'
                          : 'border-[#C4B4A2] bg-white text-transparent group-hover:border-[#6B4423]',
                      ].join(' ')}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>

                  <p
                    className={[
                      'min-w-0 flex-1 text-sm font-medium leading-snug break-words',
                      isDone ? 'line-through text-[#8C7D70]' : 'text-[#2E241C]',
                    ].join(' ')}
                  >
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

                <div className="flex flex-wrap items-center justify-end gap-1.5 max-w-full sm:shrink-0">
                  {task.is_sample && <SampleBadge />}
                  <HatBadge hat={task.hat} tier="buffer_next_week" />
                  {onEditTask && (
                    <button
                      type="button"
                      onClick={() => onEditTask(task)}
                      title="ערוך משימה"
                      aria-label="ערוך משימה"
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => onStartFocus(task.id)}
                      title="התחל פוקוס"
                      aria-label={`התחל פוקוס על ${task.title}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F5E8C7]/70 text-[#9E7623] hover:bg-[#F5E8C7] transition-colors cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
