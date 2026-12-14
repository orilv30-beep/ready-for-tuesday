import { useState, type FormEvent } from 'react';
import {
  ArrowLeft, Calendar, CalendarCheck2, CloudOff, Lock, Plus, RefreshCw, Repeat, Trash2,
} from 'lucide-react';
import type {
  CalendarEvent, CalendarSyncState, RecurringTemplate, SprintDayKey, UserSettings,
} from '../../types';
import { calculateDayExternalBlockedMorningMinutes } from '../../lib/capacityEngine';
import {
  combineDateAndTimeIso, formatHebrewFullDate, formatLastUpdatedHebrew, formatMinutesAsHoursHebrew, formatTime24h, getSprintDayDateIso, parseTimeToMinutes,
} from '../../lib/dateUtils';
import { buildScheduleBusyEventsForDate } from '../../lib/scheduleEngine';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ErrorBanner } from '../ui/AsyncStateView';

interface Step1AvailabilityProps {
  weekStartDate: string;
  settings: UserSettings;
  externalEvents: CalendarEvent[];
  calendarSync: CalendarSyncState;
  templates: RecurringTemplate[];
  templatesLoaded: boolean;
  onSyncCalendar: () => Promise<void>;
  onConnectCalendar: () => Promise<void>;
  onAddManualBlock: (input: { title: string; start: string; end: string }) => Promise<void>;
  onDeleteManualBlock: (id: string) => Promise<void>;
  onLoadTemplates: () => Promise<void>;
  onNext: () => void;
}

function getEventLocalDateIso(isoDateTime: string): string {
  if (/^\d{4}-\d{2}-\d{2}T/.test(isoDateTime) && !isoDateTime.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(isoDateTime)) {
    return isoDateTime.slice(0, 10);
  }
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) return isoDateTime.slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function Step1Availability({
  weekStartDate, settings, externalEvents, calendarSync, templates, templatesLoaded,
  onSyncCalendar, onConnectCalendar, onAddManualBlock, onDeleteManualBlock, onLoadTemplates, onNext,
}: Step1AvailabilityProps) {
  const [showManualForm, setShowManualForm] = useState(false);
  const [blockTitle, setBlockTitle] = useState('');
  const [blockDay, setBlockDay] = useState<SprintDayKey>('sunday');
  const [blockStart, setBlockStart] = useState('10:00');
  const [blockEnd, setBlockEnd] = useState('11:00');
  const [manualError, setManualError] = useState<string | null>(null);
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  const sundayIso = getSprintDayDateIso(weekStartDate, 'sunday');
  const mondayIso = getSprintDayDateIso(weekStartDate, 'monday');
  const dailyPeak = Math.max(0, parseTimeToMinutes(settings.morning_peak_end) - parseTimeToMinutes(settings.morning_peak_start));
  const sundayBlocked = calculateDayExternalBlockedMorningMinutes(sundayIso, settings, externalEvents);
  const mondayBlocked = calculateDayExternalBlockedMorningMinutes(mondayIso, settings, externalEvents);
  const scheduleEvents = [
    ...buildScheduleBusyEventsForDate(sundayIso, settings),
    ...buildScheduleBusyEventsForDate(mondayIso, settings),
  ];
  const dayEvents = [
    ...scheduleEvents,
    ...externalEvents.filter((ev) => {
      const evDate = getEventLocalDateIso(ev.start);
      return evDate === sundayIso || evDate === mondayIso;
    }),
  ].sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!blockTitle.trim()) {
      setManualError('יש להזין כותרת לחסימה.');
      return;
    }
    if (parseTimeToMinutes(blockEnd) <= parseTimeToMinutes(blockStart)) {
      setManualError('שעת הסיום חייבת להיות מאוחרת משעת ההתחלה.');
      return;
    }
    setManualError(null);
    const targetDate = blockDay === 'sunday' ? sundayIso : mondayIso;
    await onAddManualBlock({
      title: blockTitle.trim(),
      start: combineDateAndTimeIso(targetDate, blockStart),
      end: combineDateAndTimeIso(targetDate, blockEnd),
    });
    setBlockTitle('');
    setShowManualForm(false);
  };

  return (
    <div className="space-y-4 text-start">
      {calendarSync.status === 'error' && (
        <ErrorBanner message="היומן לא זמין כרגע – ניתן להמשיך בתכנון ידני" onRetry={() => void onSyncCalendar()} />
      )}

      <Card variant="default" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[#2E241C] min-w-0 break-words">זמינות בוקר ויומן Google Calendar</h3>
          </div>
          {calendarSync.status === 'disconnected' ? (
            <Button variant="outline" size="sm" onClick={() => void onConnectCalendar()}>חבר Google Calendar</Button>
          ) : calendarSync.status === 'needs_reconnect' ? (
            <Button variant="primary" size="sm" onClick={() => void onConnectCalendar()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>התחבר מחדש</span>
            </Button>
          ) : (
            <Button variant="outline" size="sm" loading={calendarSync.status === 'syncing'} onClick={() => void onSyncCalendar()}>
              {calendarSync.status !== 'syncing' && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>משוך אירועים</span>
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E5045]">
          {calendarSync.status === 'synced' && !calendarSync.is_using_cache ? (
            <>
              <CalendarCheck2 className="h-4 w-4 text-[#4A6B42]" aria-hidden="true" />
              <span className="font-medium text-[#4A6B42]">היומן מסונכרן</span>
            </>
          ) : calendarSync.status === 'needs_reconnect' || calendarSync.is_using_cache ? (
            <>
              <CloudOff className="h-4 w-4 text-[#9E5A1E] shrink-0" aria-hidden="true" />
              <span className="font-medium text-[#9E5A1E]">
                {calendarSync.status === 'needs_reconnect'
                  ? 'החיבור ליומן פג — מוצגים אירועים שמורים'
                  : 'מוצגים אירועים שמורים'}
                {calendarSync.last_synced_at
                  ? ` • ${formatLastUpdatedHebrew(calendarSync.last_synced_at)}`
                  : ''}
              </span>
            </>
          ) : (
            <>
              <CloudOff className="h-4 w-4 text-[#8C7D70] shrink-0" aria-hidden="true" />
              <span>עבודה במצב תכנון ידני — שעות שיא בוקר:</span>
              <span dir="ltr" className="tabular-nums font-semibold text-[#2E241C] whitespace-nowrap">{settings.morning_peak_start}–{settings.morning_peak_end}</span>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            { label: formatHebrewFullDate(sundayIso), available: Math.max(0, dailyPeak - sundayBlocked), blocked: sundayBlocked },
            { label: formatHebrewFullDate(mondayIso), available: Math.max(0, dailyPeak - mondayBlocked), blocked: mondayBlocked },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] px-3 py-2.5">
              <p className="text-xs font-bold text-[#2E241C]">{item.label}</p>
              <p className="mt-1 text-xs text-[#4A6B42] font-semibold">פנוי בשיא הריכוז: {formatMinutesAsHoursHebrew(item.available)}</p>
              {item.blocked > 0 && <p className="mt-0.5 text-xs text-[#8C7D70]">חסום ביומן: {formatMinutesAsHoursHebrew(item.blocked)}</p>}
            </div>
          ))}
        </div>

        {dayEvents.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-xs font-semibold text-[#5E5045]">חסימות יומן בראשון–שני:</p>
            {dayEvents.map((ev) => (
              <div key={ev.id} className="flex items-start justify-between gap-2 rounded-lg bg-[#EAE7E1] px-3 py-2 text-xs text-[#5E5045]">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="font-medium text-[#2E241C] leading-snug min-w-0 break-words">{ev.title}</span>
                  <span dir="ltr" className="tabular-nums text-[#6E6862] whitespace-nowrap">({formatTime24h(ev.start)}–{formatTime24h(ev.end)})</span>
                  <span className="rounded-full bg-white/75 px-1.5 py-0.5 text-xs text-[#6E6862]">
                    {ev.source === 'schedule_fixed' ? 'לו"ז קבוע' : ev.calendar_id === 'manual' ? 'ידני' : 'יומן'}
                  </span>
                </div>
                {ev.calendar_id === 'manual' && (
                  <button type="button" onClick={() => void onDeleteManualBlock(ev.id)} aria-label={`מחק חסימה ${ev.title}`} className="flex h-11 w-11 items-center justify-center rounded-lg text-[#6E6862] hover:bg-white/70 hover:text-[#B44332] cursor-pointer shrink-0">
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div>
          <Button variant="ghost" size="sm" onClick={() => setShowManualForm((p) => !p)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>הוסף חסימת יומן ידנית</span>
          </Button>
          {showManualForm && (
            <form onSubmit={handleManualSubmit} className="mt-2 space-y-2.5 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-2 sm:p-2.5">
              {manualError && (
                <p role="alert" className="text-xs font-medium text-[#B44332]">
                  {manualError}
                </p>
              )}
              <input
                type="text"
                value={blockTitle}
                onChange={(e) => setBlockTitle(e.target.value)}
                placeholder="כותרת החסימה..."
                aria-label="כותרת החסימה"
                className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs"
              />
              <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                <label className="block space-y-1 min-[400px]:col-span-2 sm:col-span-1 min-w-0">
                  <span className="block text-xs font-medium text-[#5E5045]">יום</span>
                  <select
                    value={blockDay}
                    onChange={(e) => setBlockDay(e.target.value as SprintDayKey)}
                    className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white ps-2 pe-8 text-xs"
                  >
                    <option value="sunday">ראשון</option>
                    <option value="monday">שני</option>
                  </select>
                </label>
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-[#5E5045]">משעה</span>
                  <input
                    type="time"
                    dir="ltr"
                    value={blockStart}
                    onChange={(e) => setBlockStart(e.target.value)}
                    className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs tabular-nums"
                  />
                </label>
                <label className="block space-y-1 min-w-0">
                  <span className="block text-xs font-medium text-[#5E5045]">עד שעה</span>
                  <input
                    type="time"
                    dir="ltr"
                    value={blockEnd}
                    onChange={(e) => setBlockEnd(e.target.value)}
                    className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs tabular-nums"
                  />
                </label>
                <Button type="submit" variant="primary" size="sm" className="min-[400px]:col-span-2 sm:col-span-1 min-h-11 sm:h-9">
                  הוסף
                </Button>
              </div>
            </form>
          )}
        </div>
      </Card>

      {templates.length > 0 && (
        <Card variant="muted" padding="md" className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#2E241C]">
              <Repeat className="h-4 w-4 text-[#6B4423]" aria-hidden="true" />
              <span>תבניות קבועות לספרינט (<span dir="ltr" className="tabular-nums">{templates.length}</span>)</span>
            </div>
            <p className="mt-0.5 text-xs text-[#5E5045]">{templatesLoaded ? 'התבניות הקבועות נטענו לסל המשימות שלך.' : 'טען אוטומטית את משימות ההוראה והאולפן השבועיות הקבועות.'}</p>
          </div>
          <Button variant={templatesLoaded ? 'outline' : 'caramel'} size="sm" loading={loadingTemplates} disabled={templatesLoaded} onClick={async () => { setLoadingTemplates(true); try { await onLoadTemplates(); } finally { setLoadingTemplates(false); } }}>
            {templatesLoaded ? 'נטענו לסל' : 'טען תבניות קבועות'}
          </Button>
        </Card>
      )}

      <Button variant="primary" size="lg" fullWidth onClick={onNext}>
        <span>המשך לשלב 2: בניית סל משימות</span>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
