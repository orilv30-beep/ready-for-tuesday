import { CalendarClock, Sparkles } from 'lucide-react';
import { WEEKDAY_LABELS } from '../../lib/constants';
import { formatTime24h } from '../../lib/dateUtils';
import type { ReplanFromNowResult } from '../../lib/replanFromNow';
import { getWeekdayKeyFromDateIso } from '../../lib/scheduleEngine';
import type { Task } from '../../types';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface ReplanFromNowModalProps {
  isOpen: boolean;
  replanResult: ReplanFromNowResult | null;
  tasks: readonly Task[];
  applying: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ReplanFromNowModal({
  isOpen,
  replanResult,
  tasks,
  applying,
  onConfirm,
  onClose,
}: ReplanFromNowModalProps) {
  if (!replanResult) {
    return null;
  }

  const taskById = new Map<string, Task>();
  for (const t of tasks) {
    taskById.set(t.id, t);
  }

  const previewItems: Array<{ id: string; title: string; slotLabel: string }> =
    [];

  for (const p of replanResult.payload.sprintPlacements) {
    const task = taskById.get(p.taskId);
    if (!task) continue;
    const dayLabel = WEEKDAY_LABELS[getWeekdayKeyFromDateIso(p.startIso)];
    previewItems.push({
      id: p.taskId,
      title: task.title,
      slotLabel: `${dayLabel} ${formatTime24h(p.startIso)}–${formatTime24h(p.endIso)}`,
    });
  }

  for (const p of replanResult.payload.midweekPocketPlacements) {
    const task = taskById.get(p.taskId);
    if (!task) continue;
    const dayLabel = WEEKDAY_LABELS[getWeekdayKeyFromDateIso(p.startIso)];
    previewItems.push({
      id: p.taskId,
      title: task.title,
      slotLabel: `${dayLabel} ${formatTime24h(p.startIso)}–${formatTime24h(p.endIso)}`,
    });
  }

  for (const p of replanResult.payload.midweekSchoolPlacements) {
    const task = taskById.get(p.taskId);
    if (!task) continue;
    const dateIso = p.planKey.slice(0, 10);
    const dayLabel = WEEKDAY_LABELS[getWeekdayKeyFromDateIso(`${dateIso}T09:00:00`)];
    previewItems.push({
      id: p.taskId,
      title: task.title,
      slotLabel: `שהייה • ${dayLabel}`,
    });
  }

  const count = replanResult.movedCount;
  const headlineText =
    count === 1
      ? `משימה 1 תשובץ מחדש מהשעה ${replanResult.nowTimeLabel}`
      : `${count} משימות ישובצו מחדש מהשעה ${replanResult.nowTimeLabel}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="סדר מחדש מהשעה הזו"
      size="sm"
    >
      <div className="space-y-4 text-start">
        <div className="rounded-xl border border-[#DFCDBA] bg-white p-3.5 space-y-1.5">
          <p className="text-sm font-bold text-[#2E241C] leading-snug">
            {headlineText}
          </p>
          <p className="text-xs text-[#5E5045] leading-relaxed">
            משימות שהושלמו, משימה בפוקוס פעיל, משימת העוגן ובלוקים שכבר התחילו יישארו ללא שינוי.
          </p>
        </div>

        {previewItems.length > 0 && (
          <ul className="space-y-1.5 max-h-48 overflow-y-auto">
            {previewItems.slice(0, 5).map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E2D6C5] bg-[#FFFDF9] px-3 py-2 text-xs"
              >
                <span className="font-medium text-[#2E241C] min-w-0 flex-1 truncate">
                  {item.title}
                </span>
                <span className="inline-flex items-center gap-1 text-[#6B4423] font-semibold shrink-0 whitespace-nowrap">
                  <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span dir="ltr" className="tabular-nums">
                    {item.slotLabel}
                  </span>
                </span>
              </li>
            ))}
            {previewItems.length > 5 && (
              <li className="text-xs text-[#8C7D70] text-center pt-0.5">
                ועוד {previewItems.length - 5} משימות נוספות
              </li>
            )}
          </ul>
        )}

        {replanResult.overflowCount > 0 && (
          <p className="text-xs text-[#8C6239]">
            שים לב: {replanResult.overflowCount} משימות לא נכנסו לחלונות שנותרו השבוע ויישארו פתוחות.
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            variant="outline"
            size="md"
            onClick={onClose}
            disabled={applying}
          >
            ביטול
          </Button>
          <Button
            variant="primary"
            size="md"
            loading={applying}
            onClick={onConfirm}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>סדר מחדש</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
