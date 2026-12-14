import { ChevronRight, Lock, Sparkles } from 'lucide-react';
import type { Task } from '../../types';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ErrorBanner } from '../ui/AsyncStateView';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

interface Step3AnchorLockProps {
  candidateTasks: Task[];
  anchorTaskId: string | null;
  anchorMicroStep: string;
  anchorDoneDefinition: string;
  submitting: boolean;
  errorMessage: string | null;
  onSelectAnchor: (taskId: string) => void;
  onChangeMicroStep: (value: string) => void;
  onChangeDoneDefinition: (value: string) => void;
  onBack: () => void;
  onConfirmLock: () => void;
}

export function Step3AnchorLock({
  candidateTasks,
  anchorTaskId,
  anchorMicroStep,
  anchorDoneDefinition,
  submitting,
  errorMessage,
  onSelectAnchor,
  onChangeMicroStep,
  onChangeDoneDefinition,
  onBack,
  onConfirmLock,
}: Step3AnchorLockProps) {
  const selectedAnchor = candidateTasks.find((t) => t.id === anchorTaskId) ?? null;

  return (
    <div className="space-y-4 text-start">
      {errorMessage && <ErrorBanner message={errorMessage} />}

      <Card variant="default" padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#6B4423]" aria-hidden="true" />
          <h3 className="text-sm sm:text-base font-bold text-[#2E241C]">
            בחר את משימת ההזנקה ליום ראשון בבוקר
          </h3>
        </div>
        <p className="text-xs text-[#5E5045] leading-relaxed">
          נעילת המשימה הראשונה מונעת התנעה מאוחרת בבוקר — האפליקציה תיפתח ישירות אליה עם צעד של 2 דקות.
        </p>

        <div className="space-y-2">
          {candidateTasks.map((task) => {
            const isSelected = task.id === anchorTaskId;
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => onSelectAnchor(task.id)}
                className={[
                  'w-full min-h-11 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-start transition-colors cursor-pointer',
                  isSelected
                    ? 'border-[#6B4423] bg-[#FAF6F0] ring-1 ring-[#6B4423]/20'
                    : 'border-[#E2D6C5] bg-white hover:bg-[#FAF6F0]/60',
                ].join(' ')}
              >
                <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className={[
                      'mt-0.5 sm:mt-0 h-4 w-4 rounded-full border-2 shrink-0 flex items-center justify-center',
                      isSelected ? 'border-[#6B4423]' : 'border-[#C4B5A3]',
                    ].join(' ')}
                  >
                    {isSelected && <span className="h-2 w-2 rounded-full bg-[#6B4423]" />}
                  </span>
                  <span className="min-w-0 flex-1 text-xs sm:text-sm font-semibold text-[#2E241C] leading-snug break-words">
                    {task.title}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-1.5 shrink-0">
                  {task.is_sample && <SampleBadge />}
                  <span className="text-xs text-[#8C7D70] whitespace-nowrap">
                    <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
                      {task.estimated_minutes}
                    </span>{' '}
                    דק&apos;
                  </span>
                  <HatBadge hat={task.hat} size="sm" showIcon={false} />
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      {selectedAnchor && (
        <Card variant="accent" padding="md" className="space-y-3">
          <h4 className="text-xs font-bold text-[#6B4423]">
            התאמת חסם פרפקציוניזם והתחלה מהירה למשימת ההזנקה:
          </h4>

          <div className="min-w-0">
            <label htmlFor="anchor-micro-step" className="block text-xs font-bold text-[#2E241C] mb-1">
              צעד ראשון (2 דק&apos;)
            </label>
            <input
              id="anchor-micro-step"
              type="text"
              value={anchorMicroStep}
              onChange={(e) => onChangeMicroStep(e.target.value)}
              placeholder="לדוגמה: לפתוח קובץ מקור של מערך 4"
              className="w-full min-w-0 max-w-full h-10 rounded-xl border border-[#E2D6C5] bg-white px-3 text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none"
            />
          </div>

          <div className="min-w-0">
            <label htmlFor="anchor-done-def" className="block text-xs font-bold text-[#2E241C] mb-1">
              הגדרת מספיק טוב (80%)
            </label>
            <input
              id="anchor-done-def"
              type="text"
              value={anchorDoneDefinition}
              onChange={(e) => onChangeDoneDefinition(e.target.value)}
              placeholder="לדוגמה: מערך שיעור מוכן להדפסה + דף עבודה אחד"
              className="w-full min-w-0 max-w-full h-10 rounded-xl border border-[#E2D6C5] bg-white px-3 text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none"
            />
          </div>
        </Card>
      )}

      <div className="flex items-center gap-2.5 pt-1">
        <Button variant="outline" size="lg" onClick={onBack} disabled={submitting} className="shrink-0">
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>חזור</span>
        </Button>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!anchorTaskId}
          onClick={onConfirmLock}
          className="min-w-0 flex-1"
        >
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>נעל ספרינט והתחל</span>
        </Button>
      </div>
    </div>
  );
}
