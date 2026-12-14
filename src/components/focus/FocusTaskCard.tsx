import { Check } from 'lucide-react';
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
  return (
    <Card variant="default" padding="md" className="space-y-3 text-start">
      <div>
        <p className="text-xs font-medium text-[#8C7D70]">המשימה הנוכחית:</p>
        <h2 className="mt-0.5 text-base sm:text-lg font-bold text-[#2E241C] leading-snug break-words">
          {task.title}
        </h2>
      </div>

      <button
        type="button"
        onClick={onToggleFirstStep}
        className={[
          'flex w-full min-h-11 items-start gap-2.5 rounded-xl border p-3 text-start transition-colors cursor-pointer',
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
          <p className="text-xs font-bold text-[#6B4423]">צעד ראשון נוכחי:</p>
          <p
            className={[
              'mt-0.5 text-xs sm:text-sm leading-relaxed break-words',
              firstStepDone ? 'line-through text-[#8C7D70]' : 'text-[#2E241C]',
            ].join(' ')}
          >
            {task.first_micro_step || 'התחל בצעד פתיחה של 2 דקות'}
          </p>
        </div>
      </button>

      <div className="border-t border-[#E2D6C5]/70 pt-2.5 text-xs sm:text-sm">
        <p className="font-bold text-[#5E5045]">הגדרת מספיק טוב (80%):</p>
        <p className="mt-0.5 text-[#5E5045] leading-relaxed break-words">
          {task.done_definition || 'תוצר מוגדר וברור שמאפשר לסגור את הבלוק'}
        </p>
      </div>
    </Card>
  );
}
