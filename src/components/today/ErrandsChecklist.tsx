import { AlertTriangle, Check, Inbox, Pencil, PlusCircle, Trash2 } from 'lucide-react';
import type { ParkingLotItem, Task } from '../../types';
import { Card } from '../ui/Card';
import { SampleBadge } from '../ui/SampleBadge';

export interface ErrandsChecklistProps {
  errands: Task[];
  parkingLotItems: ParkingLotItem[];
  dailyCapMinutes: number;
  embedded?: boolean;
  onToggleTaskDone: (taskId: string) => void;
  onEditTask?: (task: Task) => void;
  onToggleParkingProcessed: (id: string) => void;
  onDeleteParkingItem: (id: string) => void;
  onPromoteParkingItem?: (item: ParkingLotItem) => void;
}

export function ErrandsChecklist({
  errands,
  parkingLotItems,
  dailyCapMinutes,
  embedded = false,
  onToggleTaskDone,
  onEditTask,
  onToggleParkingProcessed,
  onDeleteParkingItem,
  onPromoteParkingItem,
}: ErrandsChecklistProps) {
  const totalErrandsMinutes = errands
    .filter((t) => t.status !== 'done')
    .reduce((sum, t) => sum + t.estimated_minutes, 0);
  const excessMinutes = Math.max(0, totalErrandsMinutes - dailyCapMinutes);
  const isOverCap = excessMinutes > 0;

  const content = (
    <div className="space-y-2.5">
      {isOverCap && (
        <div className="flex items-center gap-1.5 rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] px-3 py-1.5 text-xs font-medium text-[#B44332]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            חריגה של{' '}
            <span dir="ltr" className="tabular-nums font-bold">
              {excessMinutes}
            </span>{' '}
            דק&apos; מעל התקרה (
            <span dir="ltr" className="tabular-nums">
              {totalErrandsMinutes}/{dailyCapMinutes}
            </span>{' '}
            דק&apos;)
          </span>
        </div>
      )}

      {errands.length === 0 && parkingLotItems.length === 0 ? (
        <p className="py-1 text-xs text-[#8C7D70]">
          אין סידורים או הערות ממתינות כרגע.
        </p>
      ) : (
        <>
          {errands.length > 0 && (
            <ul className="space-y-1">
              {errands.map((task) => {
                const isDone = task.status === 'done';
                return (
                  <li key={task.id} className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleTaskDone(task.id)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 min-h-11 py-1.5 text-start cursor-pointer group"
                    >
                      <span
                        className={[
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                          isDone
                            ? 'animate-check-pop border-[#6B4423] bg-[#6B4423] text-white'
                            : 'border-[#C4B4A2] bg-white text-transparent group-hover:border-[#6B4423]',
                        ].join(' ')}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span
                        className={[
                          'min-w-0 flex-1 text-sm leading-snug break-words',
                          isDone ? 'line-through text-[#8C7D70]' : 'text-[#2E241C]',
                        ].join(' ')}
                      >
                        {task.title}
                      </span>
                      {task.is_sample && <SampleBadge />}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs text-[#8C7D70] whitespace-nowrap">
                        <span dir="ltr" className="tabular-nums">
                          {task.estimated_minutes}
                        </span>{' '}
                        דק&apos;
                      </span>
                      {onEditTask && (
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          title="ערוך משימה"
                          aria-label="ערוך משימה"
                          className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {parkingLotItems.length > 0 && (
            <div
              className={
                errands.length > 0
                  ? 'border-t border-[#E2D6C5] pt-2.5 space-y-1.5'
                  : 'space-y-1.5'
              }
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7D6548]">
                <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                <span>הערות לאחר כך:</span>
              </div>
              <ul className="space-y-1">
                {parkingLotItems.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleParkingProcessed(item.id)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 min-h-11 py-1.5 text-start cursor-pointer group"
                    >
                      <span
                        className={[
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                          item.processed
                            ? 'animate-check-pop border-[#7D6548] bg-[#7D6548] text-white'
                            : 'border-[#C4B4A2] bg-white text-transparent group-hover:border-[#7D6548]',
                        ].join(' ')}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span
                        className={[
                          'min-w-0 flex-1 text-xs sm:text-sm leading-snug break-words',
                          item.processed ? 'line-through text-[#8C7D70]' : 'text-[#5E5045]',
                        ].join(' ')}
                      >
                        {item.text}
                      </span>
                      {item.is_sample && <SampleBadge />}
                    </button>
                    <div className="flex items-center shrink-0">
                      {onPromoteParkingItem && !item.processed && (
                        <button
                          type="button"
                          onClick={() => onPromoteParkingItem(item)}
                          title="הפוך למשימה בספרינט"
                          aria-label={`הוסף את ${item.text} לספרינט`}
                          className="flex h-11 w-11 items-center justify-center rounded-lg text-[#6B4423] hover:bg-[#F3EBDC] transition-colors cursor-pointer"
                        >
                          <PlusCircle className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteParkingItem(item.id)}
                        aria-label={`מחק ${item.text}`}
                        className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-[#FDF2F0] hover:text-[#B44332] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <section aria-label="סידורים ובית לחלון צהריים" className="space-y-2.5 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs sm:text-sm font-bold text-[#2E241C]">
          סידורים ובית • חלון צהריים (עד{' '}
          <span dir="ltr" className="tabular-nums">
            {dailyCapMinutes}
          </span>{' '}
          דק&apos;):
        </h2>
      </div>

      <Card variant="default" padding="sm">
        {content}
      </Card>
    </section>
  );
}
