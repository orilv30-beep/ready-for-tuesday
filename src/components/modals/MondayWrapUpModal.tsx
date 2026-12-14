import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Scissors,
  Trash2,
} from 'lucide-react';
import { NIGHT_SLIP_TRIGGER_LABELS } from '../../lib/constants';
import {
  formatMinutesAsHoursHebrew,
  getCurrentWeekSundayIso,
} from '../../lib/dateUtils';
import {
  calculateMidweekSummary,
  detectMidweekDayPlans,
} from '../../lib/midweekEngine';
import { getWeekNightSummary } from '../../lib/nightGuardEngine';
import { getMidweekDefaultPickupLabel } from '../../lib/scheduleEngine';
import { buildMondayWrapUpSummary } from '../../lib/sprintLifecycle';
import { useSprint } from '../../store/SprintContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface MondayWrapUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompleted?: () => void;
  onGoToMidweek?: () => void;
}

export function MondayWrapUpModal({
  isOpen,
  onClose,
  onCompleted,
  onGoToMidweek,
}: MondayWrapUpModalProps) {
  const {
    settings,
    activeSprint,
    tasks,
    parkingLot,
    focusSessions,
    externalEvents,
    nightLogs,
    completeMondayWrapUp,
    splitStuckTask,
    deleteTask,
  } = useSprint();

  const [submitting, setSubmitting] = useState(false);
  const [wrappedResult, setWrappedResult] = useState<{
    rolledOverCount: number;
    flaggedCount: number;
  } | null>(null);

  const handleClose = () => {
    setWrappedResult(null);
    onClose();
  };

  const handleComplete = async () => {
    setSubmitting(true);
    try {
      const result = await completeMondayWrapUp();
      if (result) {
        setWrappedResult({
          rolledOverCount: result.rolledOverCount,
          flaggedCount: result.flaggedForSplitIds.length,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const summary = activeSprint
    ? buildMondayWrapUpSummary(activeSprint, tasks, focusSessions)
    : null;
  const nightSummary = getWeekNightSummary(
    nightLogs,
    settings.night_guard.active_days,
  );

  const weekStartDate =
    activeSprint?.week_start_date ?? getCurrentWeekSundayIso();

  const midweekSummary = useMemo(() => {
    const dayPlans = detectMidweekDayPlans({
      weekStartDate,
      settings,
      tasks,
      externalEvents,
    });
    return calculateMidweekSummary(dayPlans, tasks);
  }, [weekStartDate, settings, tasks, externalEvents]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="סיכום ספרינט – שני בערב"
      subtitle="סגירת השבוע, מדידת זמן והעברת שאריות מסודרת למחסן"
      size="md"
      footer={
        wrappedResult ? (
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button variant="ghost" onClick={handleClose}>
              סגור
            </Button>
            {onCompleted && (
              <Button
                variant="outline"
                onClick={() => {
                  handleClose();
                  onCompleted();
                }}
              >
                לתכנון מוצ&quot;ש הבא
              </Button>
            )}
            {onGoToMidweek && (
              <Button
                variant="primary"
                onClick={() => {
                  handleClose();
                  onGoToMidweek();
                }}
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                <span>תכנן חלונות לשאר השבוע (שלישי–שישי)</span>
              </Button>
            )}
          </div>
        ) : summary ? (
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button variant="outline" onClick={handleClose}>
              חזרה
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              onClick={() => void handleComplete()}
            >
              סגור ספרינט והעבר שאריות למחסן
            </Button>
          </div>
        ) : undefined
      }
    >
      {wrappedResult ? (
        <div className="space-y-3 text-start">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#C5D4BC] bg-[#F2F6EE] p-4">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#4A6B42] mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[#2E241C]">הספרינט נסגר בהצלחה!</p>
              <p className="mt-1 text-xs sm:text-sm text-[#5E5045] leading-relaxed">
                הועברו{' '}
                <span dir="ltr" className="tabular-nums font-bold">
                  {wrappedResult.rolledOverCount}
                </span>{' '}
                משימות פתוחות למחסן המשימות.
                {wrappedResult.flaggedCount > 0 && (
                  <>
                    {' '}
                    (מתוכן{' '}
                    <span dir="ltr" className="tabular-nums font-bold">
                      {wrappedResult.flaggedCount}
                    </span>{' '}
                    סומנו במחסן לפיצול או מחיקה).
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[#DFCDBA] bg-[#FAF5EC] p-4">
            <CalendarClock className="h-5 w-5 shrink-0 text-[#6B4423] mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[#2E241C]">
                מוכנות רגועה להמשך השבוע (שלישי–שישי)
              </p>
              <p className="mt-1 text-xs sm:text-sm text-[#5E5045] leading-relaxed">
                זוהו{' '}
                <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
                  {midweekSummary.pockets_count}
                </span>{' '}
                חלונות עבודה פנויים בשעות היום (סה&quot;כ{' '}
                {formatMinutesAsHoursHebrew(midweekSummary.total_free_minutes)}) לפני{' '}
                <span dir="ltr" className="tabular-nums font-semibold">
                  {getMidweekDefaultPickupLabel(settings)}
                </span>
                , שיאפשרו להשלים שאריות ולהתקדם ברגוע בלי לפגוע בערבים.
              </p>
            </div>
          </div>
        </div>
      ) : !summary ? (
        <p className="py-4 text-sm text-[#5E5045] text-center">
          אין ספרינט פעיל לסיכום כרגע.
        </p>
      ) : (
        <div className="space-y-4 text-start">
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 rounded-xl border border-[#E2D6C5] bg-white p-3">
              <p className="text-xs text-[#8C7D70]">חובות השבוע</p>
              <p className="mt-1 text-xl font-bold text-[#2E241C] text-start">
                <span dir="ltr" className="tabular-nums">
                  {summary.progress.must_percent}%
                </span>
              </p>
              <p className="text-xs text-[#5E5045]">
                <span dir="ltr" className="tabular-nums">
                  {summary.progress.must_done}/{summary.progress.must_total}
                </span>{' '}
                הושלמו
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[#E2D6C5] bg-white p-3">
              <p className="text-xs text-[#8C7D70]">מקדמה (בופר)</p>
              <p className="mt-1 text-xl font-bold text-[#2E241C] text-start">
                <span dir="ltr" className="tabular-nums">
                  {summary.progress.buffer_percent}%
                </span>
              </p>
              <p className="text-xs text-[#5E5045]">
                <span dir="ltr" className="tabular-nums">
                  {summary.progress.buffer_done}/{summary.progress.buffer_total}
                </span>{' '}
                הושלמו
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-3.5 space-y-1.5 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#5E5045] min-w-0">זמן מתוכנן בספרינט:</span>
              <span className="font-bold text-[#2E241C]">
                {formatMinutesAsHoursHebrew(summary.planned_minutes_total)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#5E5045] min-w-0">זמן ביצוע בפועל:</span>
              <span className="font-bold text-[#2E241C]">
                {formatMinutesAsHoursHebrew(summary.actual_minutes_total)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2D6C5]/70 pt-1.5">
              <span className="text-[#5E5045] min-w-0">יציאות מיקוד (מעבר טאב):</span>
              <span dir="ltr" className="font-semibold text-[#2E241C] tabular-nums">
                {summary.total_focus_breaks}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#5E5045] min-w-0">פריטים שנלכדו במגרסת ההסחות:</span>
              <span dir="ltr" className="font-semibold text-[#2E241C] tabular-nums">
                {parkingLot.length}
              </span>
            </div>
            {nightSummary.total_logged_count > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2D6C5]/70 pt-1.5">
                <span className="text-[#5E5045] min-w-0">לילות שנסגרו בזמן השבוע:</span>
                <span className="font-semibold text-[#2E241C] min-w-0 break-words">
                  <span dir="ltr" className="tabular-nums">
                    {nightSummary.on_time_count}/{nightSummary.total_logged_count}
                  </span>
                  {nightSummary.top_trigger && (
                    <span className="ms-1.5 text-xs text-[#8C7D70]">
                      (טריגר מוביל: {NIGHT_SLIP_TRIGGER_LABELS[nightSummary.top_trigger.trigger]})
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>

          <p className="text-xs sm:text-sm text-[#5E5045]">
            משימות פתוחות שיוחזרו למחסן בסגירה:{' '}
            <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
              {summary.unfinished_tasks.length}
            </span>
          </p>

          {summary.repeated_rollover_tasks.length > 0 && (
            <div className="rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-xs sm:text-sm font-bold text-[#8E2F21]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words">משימות שנדחו 2 ספרינטים רצופים – מומלץ לפצל או למחוק:</span>
              </div>

              <ul className="space-y-2">
                {summary.repeated_rollover_tasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/85 px-3 py-2 border border-[#E5B8B0]/70"
                  >
                    <span className="text-xs sm:text-sm font-medium text-[#2E241C] min-w-0 flex-1 break-words">
                      {task.title}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void splitStuckTask(task.id)}
                      >
                        <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>פצל ל-2</span>
                      </Button>
                      <button
                        type="button"
                        onClick={() => void deleteTask(task.id)}
                        aria-label={`מחק ${task.title}`}
                        className="flex h-11 w-11 items-center justify-center rounded-lg text-[#B44332] hover:bg-[#F5DDD9] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
