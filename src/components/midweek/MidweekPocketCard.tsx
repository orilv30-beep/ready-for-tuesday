import { useState } from 'react';
import { CalendarPlus, Clock, Play } from 'lucide-react';
import type {
  MidweekPocket,
  MidweekTaskSuggestion,
  Task,
} from '../../types';
import { addMinutesToIso } from '../../lib/dateUtils';
import { Button } from '../ui/Button';
import { CalendarSyncBadge } from '../ui/CalendarSyncBadge';
import { Card } from '../ui/Card';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

export interface MidweekPocketCardProps {
  pocket: MidweekPocket;
  suggestions: MidweekTaskSuggestion[];
  otherOpenTasks: Task[];
  onScheduleTask: (taskId: string, startIso: string, endIso: string) => void;
  onStartPocketFocus: (taskId: string, plannedMinutes: number) => void;
}

export function MidweekPocketCard({
  pocket,
  suggestions,
  otherOpenTasks,
  onScheduleTask,
  onStartPocketFocus,
}: MidweekPocketCardProps) {
  const [selectedExtraId, setSelectedExtraId] = useState('');

  const handleScheduleExtra = (taskId: string) => {
    setSelectedExtraId('');
    const task = otherOpenTasks.find((t) => t.id === taskId);
    if (!task) {
      return;
    }
    const blockMinutes = Math.max(
      5,
      Math.min(task.estimated_minutes, pocket.duration_minutes),
    );
    onScheduleTask(
      task.id,
      pocket.start_iso,
      addMinutesToIso(pocket.start_iso, blockMinutes),
    );
  };

  return (
    <Card
      variant={pocket.quality === 'prime' ? 'accent' : 'default'}
      padding="md"
      className={[
        'space-y-3 text-start',
        pocket.quality === 'prime'
          ? 'border-s-4 border-s-[#C49A6C]'
          : 'border-s-4 border-s-[#DFCDBA]',
      ].join(' ')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DECBB4] bg-[#FFFDF9] px-2.5 py-0.5 text-xs font-bold text-[#2E241C]">
            <Clock className="h-3.5 w-3.5 text-[#6B4423]" aria-hidden="true" />
            <span dir="ltr" className="tabular-nums">
              {pocket.start_time}–{pocket.end_time}
            </span>
          </span>
          <span className="rounded-full bg-[#EEF4E8] border border-[#C5D4BC] px-2.5 py-0.5 text-xs font-semibold text-[#3E5C37]">
            <span dir="ltr" className="tabular-nums">
              {pocket.duration_minutes}
            </span>{' '}
            דק&apos; פנויות
          </span>
        </div>

        <span className="rounded-full bg-[#F3EBDC] px-2.5 py-0.5 text-xs font-medium text-[#5E5045]">
          {pocket.period_label}
        </span>
      </div>

      {suggestions.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#8C7D70]">
            משימות מתאימות לחלון זה:
          </p>
          {suggestions.map((suggestion) => {
            const { task, fit_label, is_partial_chunk, recommended_minutes } =
              suggestion;
            const targetEndIso = addMinutesToIso(
              pocket.start_iso,
              recommended_minutes,
            );
            return (
              <div
                key={task.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-[#DFCDBA] bg-[#FFFDF9] p-3 shadow-2xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <HatBadge hat={task.hat} tier={task.tier} />
                    {task.is_sample && <SampleBadge />}
                    <span className="rounded-full bg-[#FAF5EC] border border-[#E2D6C5] px-2 py-0.5 text-xs font-medium text-[#6B4423]">
                      {fit_label}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#2E241C] leading-snug break-words">
                    {task.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#8C7D70]">
                    <span>
                      <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
                        {recommended_minutes}
                      </span>{' '}
                      דק&apos; בחלון
                      {is_partial_chunk && (
                        <span>
                          {' '}
                          (מתוך{' '}
                          <span dir="ltr" className="tabular-nums">
                            {task.estimated_minutes}
                          </span>{' '}
                          דק&apos;)
                        </span>
                      )}
                    </span>
                    <CalendarSyncBadge
                      scheduledStart={task.scheduled_start}
                      scheduledEnd={task.scheduled_end}
                      googleEventId={task.google_event_id}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onScheduleTask(task.id, pocket.start_iso, targetEndIso)
                    }
                  >
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>שבץ לחלון</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      onStartPocketFocus(task.id, recommended_minutes)
                    }
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>פוקוס עכשיו</span>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-[#E2D6C5] bg-[#FFFDF9] px-3 py-2.5 text-xs text-[#5E5045]">
          אין כרגע משימות קצרות המתאימות לחלון זה — אפשר לבחור משימה מהרשימה מטה או לשמור אותו להפוגה רגועה.
        </p>
      )}

      {otherOpenTasks.length > 0 && (
        <div className="pt-1 min-w-0">
          <select
            aria-label={`בחר משימה לשיבוץ בחלון ${pocket.start_time}`}
            value={selectedExtraId}
            onChange={(e) => {
              if (e.target.value) {
                handleScheduleExtra(e.target.value);
              }
            }}
            className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#DECBB4] bg-[#FFFDF9] ps-2.5 pe-8 text-xs text-[#5E5045]"
          >
            <option value="">+ בחר משימה אחרת מהמחסן לשיבוץ בחלון זה...</option>
            {otherOpenTasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.estimated_minutes} דק&apos;)
              </option>
            ))}
          </select>
        </div>
      )}
    </Card>
  );
}
