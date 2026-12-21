import { Check, Lock, Pencil, Play, Sparkles, Unlock } from 'lucide-react';
import type { SprintProgress, Task } from '../../types';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface ObligationGateSectionProps {
  progress: SprintProgress;
  bonusTasks: Task[];
  overrideActive: boolean;
  onRequestOverride: () => void;
  onRevokeOverride: () => void;
  onToggleDone: (taskId: string) => void;
  onStartFocus: (taskId: string) => void;
  onEditTask?: (task: Task) => void;
}

export function ObligationGateSection({
  progress,
  bonusTasks,
  overrideActive,
  onRequestOverride,
  onRevokeOverride,
  onToggleDone,
  onStartFocus,
  onEditTask,
}: ObligationGateSectionProps) {
  const isUnlocked = progress.obligation_gate_unlocked || overrideActive;
  const remainingMust = Math.max(0, progress.must_total - progress.must_done);

  if (!isUnlocked && bonusTasks.length === 0 && progress.must_total === 0) {
    return null;
  }

  return (
    <section aria-label="שער החובה ופרויקטים אישיים" className="space-y-2.5 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs sm:text-sm font-bold text-[#2E241C]">
          פרויקטים אישיים ופיתוח (שער החובה):
        </h2>
        {isUnlocked && overrideActive && !progress.obligation_gate_unlocked && (
          <button
            type="button"
            onClick={onRevokeOverride}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2.5 text-xs font-medium text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] underline cursor-pointer"
          >
            נעל בחזרה
          </button>
        )}
      </div>

      {!isUnlocked ? (
        <Card variant="muted" padding="md" className="border-[#D6C7B4]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EAE6EE] text-[#5C5266]">
                <Lock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#2E241C]">
                  אזור זה נעול עד להשלמת חובות השבוע
                </p>
                <p className="mt-0.5 text-xs text-[#5E5045] leading-relaxed">
                  {remainingMust === 1 ? (
                    <>
                      נותרה משימת חובה{' '}
                      <span dir="ltr" className="tabular-nums font-bold">
                        1
                      </span>{' '}
                      לסיום.
                    </>
                  ) : (
                    <>
                      נותרו{' '}
                      <span dir="ltr" className="tabular-nums font-bold">
                        {remainingMust}
                      </span>{' '}
                      משימות חובה לסיום.
                    </>
                  )}
                  {bonusTasks.length > 0 && (
                    <>
                      {' '}
                      <span className="inline-block">
                        {bonusTasks.length === 1 ? (
                          <>
                            (ממתינה משימת בונוס{' '}
                            <span dir="ltr" className="tabular-nums font-semibold">
                              1
                            </span>
                            )
                          </>
                        ) : (
                          <>
                            (ממתינות{' '}
                            <span dir="ltr" className="tabular-nums font-semibold">
                              {bonusTasks.length}
                            </span>{' '}
                            משימות בונוס)
                          </>
                        )}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={onRequestOverride}
              className="shrink-0"
            >
              <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>פתח בכל זאת</span>
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2 rounded-xl border border-[#C5D4BC] bg-[#F2F6EE] px-3 py-2 text-xs font-medium text-[#4A6B42]">
            {progress.obligation_gate_unlocked ? (
              <>
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words">כל חובות השבוע הושלמו — הפרויקטים האישיים פתוחים!</span>
              </>
            ) : (
              <>
                <Unlock className="h-4 w-4 shrink-0 text-[#9E7623]" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words text-[#7D6548]">
                  נפתח זמנית לבקשתך
                </span>
              </>
            )}
          </div>

          {bonusTasks.length === 0 ? (
            <Card variant="default" padding="sm">
              <p className="text-xs text-[#8C7D70]">
                אין פרויקטים אישיים משובצים בספרינט הנוכחי. ניתן להוסיף מהמחסן.
              </p>
            </Card>
          ) : (
            bonusTasks.map((task) => {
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
                              ? 'animate-check-pop border-[#5C5266] bg-[#5C5266] text-white'
                              : 'border-[#C4B4A2] bg-white text-transparent group-hover:border-[#5C5266]',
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
                      <HatBadge hat="personal_projects" />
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
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAE6EE] text-[#5C5266] hover:bg-[#DCD5E3] transition-colors cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
