import { useState } from 'react';
import { AlertTriangle, Check, Pencil, Plus, Scissors, Trash2 } from 'lucide-react';
import type { Task } from '../../types';
import { HAT_META } from '../../lib/constants';
import { isRolloverSplitRecommended } from '../../lib/gatekeeperEngine';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

interface BacklogTaskRowProps {
  task: Task;
  inSprint: boolean;
  showHatBadge?: boolean;
  onToggleInSprint: (taskId: string) => void;
  onEdit: (task: Task) => void;
  onSplit: (taskId: string) => void;
  onDelete: (taskId: string) => void;
}

export function BacklogTaskRow({
  task,
  inSprint,
  showHatBadge = false,
  onToggleInSprint,
  onEdit,
  onSplit,
  onDelete,
}: BacklogTaskRowProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const needsSplitWarning = isRolloverSplitRecommended(task);
  const isDone = task.status === 'done';

  return (
    <div className="min-w-0 max-w-full rounded-xl border border-[#E2D6C5] bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(46,36,28,0.03)] [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 text-start">
          <div className="flex flex-wrap items-center gap-1.5">
            <p
              className={[
                'min-w-0 text-sm font-semibold text-[#2E241C] leading-snug break-words',
                isDone ? 'line-through text-[#8C7D70]' : '',
              ].join(' ')}
            >
              {task.title}
            </p>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#5E5045]">
            {showHatBadge && (
              <HatBadge
                hat={task.hat}
                label={HAT_META[task.hat].label}
                size="sm"
              />
            )}
            <HatBadge tier={task.tier} size="sm" showIcon={false} />
            {task.is_sample && <SampleBadge />}
            <span className="text-[#8C7D70]">
              <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
                {task.estimated_minutes}
              </span>{' '}
              דק&apos;
            </span>
            {task.first_micro_step && (
              <span className="min-w-0 truncate max-w-full text-xs text-[#8C7D70]">
                צעד ראשון: {task.first_micro_step}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onToggleInSprint(task.id)}
            className={[
              'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
              inSprint
                ? 'border-[#5A6E4D] bg-[#E6ECE1] text-[#4A6B42]'
                : 'border-[#E2D6C5] bg-[#FAF6F0] text-[#5E5045] hover:bg-[#F4EFE6]',
            ].join(' ')}
          >
            {inSprint ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>בספרינט</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>לספרינט</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onEdit(task)}
            aria-label={`ערוך את ${task.title}`}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-[#F4EFE6] hover:text-[#2E241C] transition-colors cursor-pointer"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>

          {confirmDelete ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onDelete(task.id)}
                className="min-h-11 min-w-11 rounded-lg bg-[#B44332] px-3 py-2 text-xs font-semibold text-white hover:bg-[#963526] cursor-pointer"
              >
                אשר מחיקה
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-11 min-w-11 rounded-lg border border-[#E2D6C5] bg-white px-3 py-2 text-xs font-medium text-[#5E5045] hover:bg-[#F4EFE6] cursor-pointer"
              >
                בטל
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`מחק את ${task.title}`}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8C7D70] hover:bg-[#FDF2F0] hover:text-[#B44332] transition-colors cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {needsSplitWarning && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5C9A8] bg-[#FDF6EC] px-2.5 py-2 text-xs text-[#7D4E1D]">
          <div className="flex items-center gap-1.5 min-w-0 sm:flex-1 font-medium">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#B44332]" aria-hidden="true" />
            <span className="min-w-0 break-words">
              נדחתה{' '}
              <span dir="ltr" className="tabular-nums font-bold">
                {task.rollover_count}
              </span>{' '}
              ספרינטים – מומלץ לפצל או למחוק
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSplit(task.id)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg border border-[#C49A6C] bg-white px-3 py-2 text-xs font-semibold text-[#6B4423] hover:bg-[#FAF6F0] cursor-pointer"
            >
              <Scissors className="h-3 w-3" aria-hidden="true" />
              <span>פצל ל-2</span>
            </button>
            <button
              type="button"
              onClick={() => onDelete(task.id)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#E5B8B0] bg-white px-3 py-2 text-xs font-semibold text-[#B44332] hover:bg-[#FDF2F0] cursor-pointer"
            >
              מחק
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
