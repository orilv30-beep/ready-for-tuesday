import { CalendarClock, ChevronRight, Lock, Sparkles } from 'lucide-react';
import type { SmartSprintPlanResult } from '../../lib/sprintAutoPlanner';
import type { SprintDayKey, Task } from '../../types';
import { ErrorBanner } from '../ui/AsyncStateView';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { SmartSprintPlanPanel } from './SmartSprintPlanPanel';

interface Step3AnchorLockProps {
  candidateTasks: Task[];
  anchorTaskId: string | null;
  anchorMicroStep: string;
  anchorDoneDefinition: string;
  autoScheduleEnabled: boolean;
  smartPlan: SmartSprintPlanResult;
  hasPlanOverrides: boolean;
  submitting: boolean;
  errorMessage: string | null;
  onToggleAutoSchedule: (enabled: boolean) => void;
  onMoveTaskToDay: (taskId: string, dayKey: SprintDayKey) => void;
  onMoveTaskToMidweek: (taskId: string) => void;
  onKeepTaskInSprint: (taskId: string) => void;
  onResetPlanOverrides: () => void;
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
  autoScheduleEnabled,
  smartPlan,
  hasPlanOverrides,
  submitting,
  errorMessage,
  onToggleAutoSchedule,
  onMoveTaskToDay,
  onMoveTaskToMidweek,
  onKeepTaskInSprint,
  onResetPlanOverrides,
  onSelectAnchor,
  onChangeMicroStep,
  onChangeDoneDefinition,
  onBack,
  onConfirmLock,
}: Step3AnchorLockProps) {
  const selectedAnchor = candidateTasks.find((t) => t.id === anchorTaskId) ?? null;
  const allMovedToMidweek =
    autoScheduleEnabled &&
    candidateTasks.length === 0 &&
    smartPlan.midweek.length > 0;
  const canConfirm = Boolean(anchorTaskId) || allMovedToMidweek;

  return (
    <div className="space-y-4 text-start">
      {errorMessage && <ErrorBanner message={errorMessage} />}

      <Card variant="default" padding="md" className="space-y-3">
        <div className="rounded-xl border border-[#DFCDBA] bg-[#FAF6F0] px-3.5 py-2.5">
          <ToggleSwitch
            checked={autoScheduleEnabled}
            onChange={onToggleAutoSchedule}
            label="סדר ושבץ אוטומטית את ראשון–שני והמשך השבוע"
            description="מנתח את המשימות, מתמקד במשימות בית בא׳–ב׳ ומעביר משימות מתאימות לשעות שהייה וחלונות ג׳–ו׳"
          />
        </div>

        {autoScheduleEnabled ? (
          <SmartSprintPlanPanel
            plan={smartPlan}
            anchorTaskId={anchorTaskId}
            hasOverrides={hasPlanOverrides}
            onSelectAnchor={candidateTasks.length > 0 ? onSelectAnchor : undefined}
            onMoveTaskToDay={onMoveTaskToDay}
            onMoveTaskToMidweek={onMoveTaskToMidweek}
            onKeepTaskInSprint={onKeepTaskInSprint}
            onResetOverrides={onResetPlanOverrides}
          />
        ) : (
          <div className="space-y-3 pt-1">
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
          </div>
        )}
      </Card>

      {allMovedToMidweek && (
        <Card variant="muted" padding="md" className="border-[#A5CCCC] bg-[#F2FAFA]">
          <div className="flex items-start gap-2 text-xs sm:text-sm text-[#1F5658]">
            <CalendarClock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              כל המשימות שבחרת הועברו לחלונות שלישי–שישי ולשעות שהייה. אפשר לנעול את התוכנית כך או להחזיר משימה לראשון–שני.
            </p>
          </div>
        </Card>
      )}

      {selectedAnchor && (
        <Card variant="accent" padding="md" className="space-y-3">
          <div className="space-y-0.5">
            <h4 className="text-xs font-bold text-[#6B4423]">
              משימת ההזנקה לבוקר: {selectedAnchor.title}
            </h4>
            <p className="text-xs text-[#5E5045]">
              הגדרת צעד ראשון של 2 דקות ותוצר מספיק טוב (80%) למניעת דחיינות.
            </p>
          </div>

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
              className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white px-3 text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none"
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
              className="w-full min-w-0 max-w-full h-11 sm:h-10 rounded-xl border border-[#E2D6C5] bg-white px-3 text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none"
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
          disabled={!canConfirm}
          onClick={onConfirmLock}
          className="min-w-0 flex-1"
        >
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {autoScheduleEnabled ? 'נעל ספרינט ושבץ תוכנית' : 'נעל ספרינט והתחל'}
          </span>
        </Button>
      </div>
    </div>
  );
}
