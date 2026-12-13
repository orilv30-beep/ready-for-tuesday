import { Check } from 'lucide-react';

export type WizardStepNumber = 1 | 2 | 3;

interface WizardStepperProps {
  currentStep: WizardStepNumber;
  onStepSelect: (step: WizardStepNumber) => void;
}

const STEPS: Array<{ step: WizardStepNumber; shortLabel: string; headline: string }> = [
  { step: 1, shortLabel: '1. זמינות ויומן', headline: 'בדיקת זמינות ואירועי יומן' },
  { step: 2, shortLabel: '2. סל משימות', headline: 'בחירת משימות לספרינט' },
  { step: 3, shortLabel: '3. משימת הזנקה', headline: 'נעילת משימת הזנקה לבוקר' },
];

export function WizardStepper({ currentStep, onStepSelect }: WizardStepperProps) {
  const activeMeta = STEPS.find((item) => item.step === currentStep) ?? STEPS[0];

  return (
    <div className="rounded-2xl border border-[#E2D6C5] bg-white px-4 py-3.5 shadow-[0_1px_3px_rgba(46,36,28,0.04)]">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-sm font-bold text-[#2E241C] text-start">
          שלב <span dir="ltr" className="tabular-nums">{currentStep}</span> מתוך{' '}
          <span dir="ltr" className="tabular-nums">3</span>: {activeMeta?.headline}
        </p>
      </div>

      <nav aria-label="שלבי תכנון מוצאי שבת" className="grid grid-cols-3 sm:flex sm:items-center sm:justify-between gap-1.5">
        {STEPS.map((item, idx) => {
          const isCompleted = item.step < currentStep;
          const isCurrent = item.step === currentStep;
          const canNavigate = item.step <= currentStep;

          return (
            <div key={item.step} className="flex sm:flex-1 items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={!canNavigate}
                onClick={() => canNavigate && onStepSelect(item.step)}
                className={[
                  'w-full sm:w-auto flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-1.5 rounded-xl px-1.5 sm:px-2 py-1.5 text-[11px] sm:text-xs font-medium transition-colors text-center sm:text-start',
                  isCurrent
                    ? 'bg-[#F4EFE6] text-[#6B4423] font-bold border border-[#C49A6C]'
                    : isCompleted
                      ? 'text-[#4A6B42] hover:bg-[#FAF6F0] cursor-pointer'
                      : 'text-[#8C7D70] cursor-default',
                ].join(' ')}
              >
                <span
                  className={[
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums',
                    isCompleted
                      ? 'bg-[#4A6B42] text-white'
                      : isCurrent
                        ? 'bg-[#6B4423] text-white'
                        : 'bg-[#EFE6D5] text-[#8C7D70]',
                  ].join(' ')}
                >
                  {isCompleted ? <Check className="h-3 w-3" aria-hidden="true" /> : item.step}
                </span>
                <span className="leading-tight">{item.shortLabel.replace(/^\d+\.\s*/, '')}</span>
              </button>

              {idx < STEPS.length - 1 && (
                <div
                  aria-hidden="true"
                  className={[
                    'h-0.5 flex-1 rounded-full hidden sm:block',
                    item.step < currentStep ? 'bg-[#C49A6C]' : 'bg-[#E2D6C5]',
                  ].join(' ')}
                />
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
}
