import { useState } from 'react';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { Task } from '../../types';
import { Card } from '../ui/Card';

export interface FocusTaskCardProps {
  task: Task;
  firstStepDone: boolean;
  onToggleFirstStep: () => void;
}

export function FocusTaskCard({
  task,
  firstStepDone,
  onToggleFirstStep,
}: FocusTaskCardProps) {
  const [showDoneDef, setShowDoneDef] = useState(false);

  return (
    <Card variant="default" padding="sm" className="space-y-1.5 text-start">
      <button
        type="button"
        onClick={onToggleFirstStep}
        className={[
          'flex w-full min-h-11 items-start gap-2.5 rounded-xl border p-2.5 text-start transition-colors cursor-pointer',
          firstStepDone
            ? 'border-[#C5D4BC] bg-[#F2F6EE]'
            : 'border-[#E2D6C5] bg-[#FAF6F0] hover:bg-[#F4EFE6]',
        ].join(' ')}
      >
        <span
          className={[
            'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
            firstStepDone
              ? 'animate-check-pop border-[#4A6B42] bg-[#4A6B42] text-white'
              : 'border-[#C49A6C] bg-white text-transparent',
          ].join(' ')}
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[#6B4423]">צעד ראשון:</p>
          <p
            className={[
              'text-xs sm:text-sm leading-snug break-words',
              firstStepDone ? 'line-through text-[#8C7D70]' : 'text-[#2E241C]',
            ].join(' ')}
          >
            {task.first_micro_step || 'התחל בצעד פתיחה של 2 דקות'}
          </p>
        </div>
      </button>

      <div>
        <button
          type="button"
          onClick={() => setShowDoneDef((prev) => !prev)}
          aria-expanded={showDoneDef}
          className="flex w-full min-h-11 sm:min-h-9 items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs font-medium text-[#5E5045] hover:bg-[#FAF6F0] transition-colors cursor-pointer"
        >
          <span>מתי זה מספיק טוב (80%)?</span>
          {showDoneDef ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#8C7D70]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#8C7D70]" aria-hidden="true" />
          )}
        </button>

        {showDoneDef && (
          <p className="px-2 pb-2 text-xs sm:text-sm text-[#5E5045] leading-relaxed break-words">
            {task.done_definition || 'תוצר מוגדר וברור שמאפשר לסגור את הבלוק'}
          </p>
        )}
      </div>
    </Card>
  );
}
