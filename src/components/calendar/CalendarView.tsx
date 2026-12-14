import { useMemo, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import type { CalendarEvent, SchoolTaskBlock, SprintDayKey } from '../../types';
import { calculateSprintCapacity } from '../../lib/capacityEngine';
import {
  formatHebrewFullDate, formatLastUpdatedHebrew, formatRelativeSyncTimeHebrew, getMidweekDayDateIso, getSprintDayDateIso, getTodaySprintDayKey, getUpcomingSundayIso,
} from '../../lib/dateUtils';
import { buildScheduleBusyEventsForDate } from '../../lib/scheduleEngine';
import {
  calculateSchoolTaskMinutes,
  getSchoolTaskBlocksForDate,
} from '../../lib/schoolTimeEngine';
import { useSprint } from '../../store/SprintContext';
import { SchoolTimePlanner } from '../school/SchoolTimePlanner';
import { Button } from '../ui/Button';
import { ErrorBanner, LoadingSkeleton } from '../ui/AsyncStateView';
import { AddBlockModal } from './AddBlockModal';
import { CalendarDateHeader } from './CalendarDateHeader';
import { DayTimeline } from './DayTimeline';
import { MorningCapacityStrip } from './MorningCapacityStrip';

function getEventLocalDateIso(isoDateTime: string): string {
  if (/^\d{4}-\d{2}-\d{2}T/.test(isoDateTime) && !isoDateTime.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(isoDateTime)) {
    return isoDateTime.slice(0, 10);
  }
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) return isoDateTime.slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function CalendarView({
  embedded = false,
  onStartFocus,
  onOpenCalendarSettings,
}: {
  embedded?: boolean;
  onStartFocus?: (taskId: string) => void;
  onOpenCalendarSettings?: () => void;
}) {
  const {
    asyncState, settings, activeSprint, tasks, externalEvents, schoolPlans, calendarSync, isGoogleCalendarConfigured,
    actionError, clearActionError, reload, resetAllData, syncGoogleCalendar, connectGoogleCalendar,
    reconnectGoogleCalendar, unscheduleTaskBlock, deleteManualExternalEvent,
  } = useSprint();

  const [selectedDay, setSelectedDay] = useState<SprintDayKey>(() => getTodaySprintDayKey());
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [plannerBlock, setPlannerBlock] = useState<SchoolTaskBlock | null>(null);

  const weekStartSundayIso = activeSprint?.week_start_date ?? getUpcomingSundayIso();

  const dayEventsByDay = useMemo(() => {
    const buildForDay = (dayKey: SprintDayKey): CalendarEvent[] => {
      const targetDate = getSprintDayDateIso(weekStartSundayIso, dayKey);
      const scheduleBlocks = buildScheduleBusyEventsForDate(targetDate, settings);
      const externals = externalEvents.filter((ev) => getEventLocalDateIso(ev.start) === targetDate);
      const sprintBlocks: CalendarEvent[] = tasks
        .filter((t) => t.scheduled_start && t.scheduled_end && getEventLocalDateIso(t.scheduled_start) === targetDate)
        .map((t) => ({
          id: `block-${t.id}`,
          source: 'sprint_block',
          title: t.title,
          start: t.scheduled_start!,
          end: t.scheduled_end!,
          is_locked: false,
          task_id: t.id,
          hat: t.hat,
          tier: t.tier,
          is_anchor: activeSprint?.anchor_task_id === t.id,
          is_sample: t.is_sample,
        }));
      return [...scheduleBlocks, ...externals, ...sprintBlocks];
    };
    return { sunday: buildForDay('sunday'), monday: buildForDay('monday') };
  }, [weekStartSundayIso, settings, externalEvents, tasks, activeSprint?.anchor_task_id]);

  if (asyncState.status === 'loading') {
    return <LoadingSkeleton variant="calendar" />;
  }

  if (asyncState.status === 'error') {
    return (
      <ErrorBanner
        message={asyncState.error ?? 'לא הצלחנו לטעון את נתוני היומן'}
        onRetry={() => void reload()}
        secondaryAction={{
          label: 'אפס נתונים',
          onClick: () => void resetAllData(),
        }}
      />
    );
  }

  const selectedDateIso = getSprintDayDateIso(weekStartSundayIso, selectedDay);
  const dayCapacity = calculateSprintCapacity({
    sprint: activeSprint, tasks, settings, externalEvents, days: [selectedDay], weekStartDate: weekStartSundayIso,
  });
  const daySchoolBlocks = getSchoolTaskBlocksForDate(
    selectedDateIso,
    settings,
    externalEvents,
  );
  const daySchoolMinutes = calculateSchoolTaskMinutes(
    selectedDateIso,
    settings,
    externalEvents,
  );

  const handleSync = () => {
    const sundayStart = `${weekStartSundayIso}T00:00:00`;
    const fridayEnd = `${getMidweekDayDateIso(weekStartSundayIso, 'friday')}T23:59:59`;
    void syncGoogleCalendar(sundayStart, fridayEnd);
  };

  const showSyncErrorBanner =
    calendarSync.status === 'error' &&
    (!actionError || actionError !== calendarSync.error_message);

  return (
    <section aria-label="היומן שלי" className="space-y-3.5">
      {!embedded && actionError && (
        <ErrorBanner message={actionError} onDismiss={clearActionError} onRetry={() => void reload()} />
      )}
      {showSyncErrorBanner && (
        <ErrorBanner message={calendarSync.error_message ?? 'הסנכרון עם Google Calendar מושהה'} onRetry={handleSync} />
      )}

      <CalendarDateHeader
        selectedDay={selectedDay}
        formattedDate={formatHebrewFullDate(selectedDateIso)}
        calendarSync={calendarSync}
        relativeSyncLabel={formatRelativeSyncTimeHebrew(calendarSync.last_synced_at)}
        cachedUpdatedLabel={formatLastUpdatedHebrew(calendarSync.last_synced_at)}
        embedded={embedded}
        onSelectDay={setSelectedDay}
        onJumpToday={() => setSelectedDay(getTodaySprintDayKey())}
        onSync={handleSync}
        onReconnect={() => void reconnectGoogleCalendar()}
        onConnect={() => {
          if (!isGoogleCalendarConfigured && onOpenCalendarSettings) {
            onOpenCalendarSettings();
            return;
          }
          void connectGoogleCalendar();
        }}
      />

      <MorningCapacityStrip
        availableMinutes={dayCapacity.morning_peak_available_minutes}
        plannedMinutes={dayCapacity.planned_morning_minutes}
        remainingMinutes={dayCapacity.remaining_morning_minutes}
        schoolTaskMinutes={daySchoolMinutes}
      />

      <DayTimeline
        events={dayEventsByDay[selectedDay]}
        selectedDateIso={selectedDateIso}
        morningPeakStart={settings.morning_peak_start}
        morningPeakEnd={settings.morning_peak_end}
        afternoonEnd={settings.afternoon_end}
        autoScrollToNow={!embedded}
        schoolTaskKeywords={settings.school_task_keywords}
        schoolBlocks={daySchoolBlocks}
        schoolPlans={schoolPlans}
        tasks={tasks}
        onAddBlock={() => setIsAddModalOpen(true)}
        onStartFocus={onStartFocus}
        onUnscheduleTask={(taskId) => void unscheduleTaskBlock(taskId)}
        onDeleteManualEvent={(eventId) => void deleteManualExternalEvent(eventId)}
        onOpenSchoolPlanner={setPlannerBlock}
      />

      <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-1">
        <Button variant="caramel" size="md" fullWidth={embedded} onClick={() => setIsAddModalOpen(true)}>
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          <span>הוסף בלוק ליומן</span>
        </Button>
        <p className="text-xs text-[#8C7D70] text-center sm:text-end">
          {calendarSync.status === 'synced'
            ? 'בלוקי הספרינט נשמרים ליומן Google Calendar; לחץ "סנכרן" לעדכון אירועים חיצוניים.'
            : 'מצב מקומי — ניתן לשבץ בלוקים ידנית ולחבר יומן מההגדרות.'}
        </p>
      </div>

      <AddBlockModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        initialDay={selectedDay}
        weekStartSundayIso={weekStartSundayIso}
        dayEventsByDay={dayEventsByDay}
      />

      <SchoolTimePlanner
        block={plannerBlock}
        onClose={() => setPlannerBlock(null)}
        onStartFocus={onStartFocus}
      />
    </section>
  );
}
