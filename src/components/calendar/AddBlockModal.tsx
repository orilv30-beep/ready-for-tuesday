import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import type { CalendarEvent, EnergySlot, SprintDayKey } from '../../types';
import { findSlotConflict } from '../../lib/capacityEngine';
import { HAT_META } from '../../lib/constants';
import {
  addMinutesToIso, combineDateAndTimeIso, formatTime24h, getSprintDayDateIso, parseTimeToMinutes,
} from '../../lib/dateUtils';
import { canScheduleTaskInSlot } from '../../lib/gatekeeperEngine';
import { useSprint } from '../../store/SprintContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface AddBlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDay: SprintDayKey;
  weekStartSundayIso: string;
  dayEventsByDay: Record<SprintDayKey, CalendarEvent[]>;
}

export function AddBlockModal({
  isOpen, onClose, initialDay, weekStartSundayIso, dayEventsByDay,
}: AddBlockModalProps) {
  const { tasks, activeSprint, settings, scheduleTaskBlock } = useSprint();

  const candidateTasks = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'done');
    return [...open].sort((a, b) => {
      const aIn = activeSprint && a.sprint_id === activeSprint.id ? 0 : 1;
      const bIn = activeSprint && b.sprint_id === activeSprint.id ? 0 : 1;
      return aIn !== bIn ? aIn - bIn : a.created_at.localeCompare(b.created_at);
    });
  }, [tasks, activeSprint]);

  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [day, setDay] = useState<SprintDayKey>(initialDay);
  const [startTime, setStartTime] = useState(settings.morning_peak_start);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDay(initialDay);
    setSubmitError(null);
    const first = candidateTasks.find((t) => !t.scheduled_start) ?? candidateTasks[0];
    setSelectedTaskId(first?.id ?? '');
    const isErrand = first && (first.hat === 'home_errands' || first.tier === 'errand');
    setStartTime(isErrand ? settings.morning_peak_end : settings.morning_peak_start);
  }, [isOpen, initialDay, candidateTasks, settings.morning_peak_start, settings.morning_peak_end]);

  const selectedTask = candidateTasks.find((t) => t.id === selectedTaskId) ?? null;
  const dateIso = getSprintDayDateIso(weekStartSundayIso, day);
  const durationMinutes = selectedTask?.estimated_minutes ?? 45;
  const startIso = combineDateAndTimeIso(dateIso, startTime);
  const endIso = addMinutesToIso(startIso, durationMinutes);

  const slotCheck = useMemo(() => {
    if (!selectedTask) return { allowed: true, reason: null };
    const startMin = parseTimeToMinutes(startTime);
    const peakStart = parseTimeToMinutes(settings.morning_peak_start);
    const peakEnd = parseTimeToMinutes(settings.morning_peak_end);
    const slot: EnergySlot = startMin >= peakStart && startMin < peakEnd ? 'morning_peak' : 'afternoon_light';
    return canScheduleTaskInSlot(selectedTask, slot);
  }, [selectedTask, startTime, settings.morning_peak_start, settings.morning_peak_end]);

  const conflict = useMemo(() => {
    if (!selectedTask) return { hasConflict: false, conflictingEvent: null, suggestedStart: null };
    return findSlotConflict(dateIso, startTime, durationMinutes, dayEventsByDay[day], selectedTask.id);
  }, [selectedTask, dateIso, startTime, durationMinutes, dayEventsByDay, day]);

  const handleTaskSelect = (taskId: string) => {
    setSelectedTaskId(taskId);
    const task = candidateTasks.find((t) => t.id === taskId);
    if (task && (task.hat === 'home_errands' || task.tier === 'errand')) {
      const startMin = parseTimeToMinutes(startTime);
      if (startMin >= parseTimeToMinutes(settings.morning_peak_start) && startMin < parseTimeToMinutes(settings.morning_peak_end)) {
        setStartTime(settings.morning_peak_end);
      }
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedTask || conflict.hasConflict || !slotCheck.allowed) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await scheduleTaskBlock(selectedTask.id, startIso, endIso);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'שמירת הבלוק ביומן נכשלה.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="הוספת בלוק ליומן" subtitle="שבץ משימה בחלון פנוי ללא התנגשות עם אירועי Google Calendar נעולים" size="md">
      {candidateTasks.length === 0 ? (
        <p className="py-4 text-center text-sm text-[#5E5045]">אין משימות פתוחות לשיבוץ. הוסף משימה חדשה ממחסן המשימות תחילה.</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 text-start">
          {submitError && <div role="alert" className="rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] px-3 py-2 text-xs text-[#B44332]">{submitError}</div>}

          <div className="min-w-0">
            <label htmlFor="block-task-select" className="block text-xs font-bold text-[#2E241C] mb-1">משימה לשיבוץ</label>
            <select id="block-task-select" value={selectedTaskId} onChange={(e) => handleTaskSelect(e.target.value)} className="w-full min-w-0 max-w-full h-10 rounded-xl border border-[#E2D6C5] bg-white ps-3 pe-8 text-sm text-[#2E241C] focus:border-[#6B4423] focus:outline-none">
              {candidateTasks.map((task) => (
                <option key={task.id} value={task.id}>{task.title} ({HAT_META[task.hat].shortLabel} • {task.estimated_minutes} דק&apos;)</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div className="min-w-0">
              <span className="block text-xs font-bold text-[#2E241C] mb-1">יום בספרינט</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['sunday', 'monday'] as const).map((dayKey) => (
                  <button key={dayKey} type="button" onClick={() => setDay(dayKey)} className={['min-w-0 min-h-11 sm:h-10 rounded-xl border text-xs font-semibold cursor-pointer transition-colors', day === dayKey ? 'border-[#6B4423] bg-[#6B4423] text-white' : 'border-[#E2D6C5] bg-white text-[#5E5045] hover:bg-[#F4EFE6]'].join(' ')}>
                    {dayKey === 'sunday' ? 'יום ראשון' : 'יום שני'}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0">
              <label htmlFor="block-start-time" className="block text-xs font-bold text-[#2E241C] mb-1">שעת התחלה</label>
              <input id="block-start-time" type="time" dir="ltr" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full min-w-0 max-w-full h-10 rounded-xl border border-[#E2D6C5] bg-white px-3 text-sm text-[#2E241C] tabular-nums focus:border-[#6B4423] focus:outline-none" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2D6C5] bg-white px-3.5 py-2.5 text-xs text-[#5E5045]">
            <span className="inline-flex items-center gap-1.5 font-medium"><Clock className="h-3.5 w-3.5 text-[#6B4423]" aria-hidden="true" /><span>טווח הבלוק</span></span>
            <span className="font-bold text-[#2E241C]">
              <span dir="ltr" className="tabular-nums">{startTime}–{formatTime24h(endIso)}</span>{' '}
              (<span dir="ltr" className="tabular-nums">{durationMinutes}</span> דק&apos;)
            </span>
          </div>

          {!slotCheck.allowed && slotCheck.reason && (
            <div role="alert" className="rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] p-3 text-xs text-[#B44332] space-y-2">
              <div className="flex items-start gap-2 font-medium"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" /><span className="min-w-0 flex-1 break-words">{slotCheck.reason}</span></div>
              <Button variant="outline" size="sm" onClick={() => setStartTime(settings.morning_peak_end)}>
                <span>
                  העבר לחלון הצהריים (<span dir="ltr">{settings.morning_peak_end}</span>)
                </span>
              </Button>
            </div>
          )}

          {conflict.hasConflict && conflict.conflictingEvent && (
            <div role="alert" className="rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] p-3 text-xs text-[#B44332] space-y-2">
              <div className="flex items-start gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words">
                  חפיפה עם {conflict.conflictingEvent.is_locked ? 'אירוע נעול' : 'בלוק קיים'}: {conflict.conflictingEvent.title} (
                  <span dir="ltr" className="tabular-nums">{formatTime24h(conflict.conflictingEvent.start)}–{formatTime24h(conflict.conflictingEvent.end)}</span>)
                </span>
              </div>
              {conflict.suggestedStart && (
                <Button variant="outline" size="sm" onClick={() => setStartTime(conflict.suggestedStart!)}>
                  <span>
                    העבר לחלון הפנוי הקרוב (<span dir="ltr" className="tabular-nums">{conflict.suggestedStart}</span>)
                  </span>
                </Button>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" size="md" onClick={onClose} disabled={saving}>ביטול</Button>
            <Button type="submit" variant="primary" size="md" loading={saving} disabled={!selectedTask || conflict.hasConflict || !slotCheck.allowed}>שבץ ביומן</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
