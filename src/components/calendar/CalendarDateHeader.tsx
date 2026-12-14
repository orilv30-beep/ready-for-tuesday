import { AlertCircle, CalendarCheck2, ChevronLeft, ChevronRight, CloudOff, RefreshCw } from 'lucide-react';
import type { CalendarSyncState, SprintDayKey } from '../../types';
import { Button } from '../ui/Button';

interface CalendarDateHeaderProps {
  selectedDay: SprintDayKey;
  formattedDate: string;
  calendarSync: CalendarSyncState;
  relativeSyncLabel: string;
  cachedUpdatedLabel?: string;
  embedded?: boolean;
  onSelectDay: (day: SprintDayKey) => void;
  onJumpToday: () => void;
  onSync: () => void;
  onConnect: () => void;
  onReconnect?: () => void;
}

export function CalendarDateHeader({
  selectedDay,
  formattedDate,
  calendarSync,
  relativeSyncLabel,
  cachedUpdatedLabel = '',
  embedded = false,
  onSelectDay,
  onJumpToday,
  onSync,
  onConnect,
  onReconnect,
}: CalendarDateHeaderProps) {
  const isSyncing = calendarSync.status === 'syncing';
  const isSynced = calendarSync.status === 'synced';
  const isDisconnected = calendarSync.status === 'disconnected';
  const needsReconnect = calendarSync.status === 'needs_reconnect';
  const isUsingCache = Boolean(calendarSync.is_using_cache);
  const commaIndex = formattedDate.indexOf(', ');
  const dateHeadingContent =
    commaIndex > -1 ? (
      <>
        <span className="whitespace-nowrap">{formattedDate.slice(0, commaIndex + 1)}</span>{' '}
        <span className="whitespace-nowrap">{formattedDate.slice(commaIndex + 2)}</span>
      </>
    ) : (
      formattedDate
    );

  return (
    <div className="rounded-2xl border border-[#E2D6C5] bg-white px-4 py-3 shadow-[0_1px_3px_rgba(46,36,28,0.04)]">
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3">
        <div className="min-w-0 max-w-full text-start flex flex-col gap-1.5 sm:grid sm:grid-cols-[auto_1fr] sm:items-center sm:gap-x-2 sm:gap-y-1">
          <h2 className={embedded ? 'text-base font-bold text-[#2E241C]' : 'text-lg font-bold text-[#2E241C]'}>
            {dateHeadingContent}
          </h2>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:contents">
            <span className="rounded-full bg-[#F4EFE6] border border-[#E2D6C5] px-2 py-0.5 text-xs font-medium text-[#5E5045] shrink-0 sm:justify-self-start">
              {selectedDay === 'sunday' ? 'יום 1 בספרינט' : 'יום 2 בספרינט'}
            </span>

            <div className="flex flex-wrap items-center gap-2 text-xs min-w-0 sm:col-span-2">
              {isSynced && !isUsingCache && (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-[#4A6B42] font-medium">
                  <CalendarCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">מסונכרן עם Google Calendar • {relativeSyncLabel}</span>
                </span>
              )}
              {isSynced && isUsingCache && (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-[#8C6239] font-medium">
                  <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    מוצגים אירועים שמורים
                    {cachedUpdatedLabel ? ` • ${cachedUpdatedLabel}` : ''}
                  </span>
                </span>
              )}
              {needsReconnect && (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-[#9E5A1E] font-medium">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    החיבור ליומן פג
                    {cachedUpdatedLabel ? ` • ${cachedUpdatedLabel}` : ''}
                  </span>
                </span>
              )}
              {isDisconnected && (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-[#8C7D70]">
                  <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">Google Calendar לא מחובר (מצב מקומי)</span>
                </span>
              )}
              {isSyncing && (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-[#6B4423] font-medium">
                  <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                  <span className="min-w-0">מסנכרן אירועים...</span>
                </span>
              )}
              {calendarSync.status === 'error' && (
                <span className="min-w-0 text-[#B44332] font-medium">
                  הסנכרון עם Google Calendar מושהה
                  {cachedUpdatedLabel ? ` • ${cachedUpdatedLabel}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex w-full sm:w-auto min-w-0 flex-wrap items-center justify-between sm:justify-start gap-1.5">
          <div className="inline-flex items-center rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-0.5">
            <button
              type="button"
              onClick={() => onSelectDay('sunday')}
              aria-label="יום קודם — יום ראשון"
              disabled={selectedDay === 'sunday'}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[#5E5045] hover:bg-white disabled:opacity-40 cursor-pointer disabled:cursor-default transition-colors"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onJumpToday}
              className="inline-flex min-h-11 min-w-11 items-center justify-center px-3 py-1 text-xs font-semibold text-[#2E241C] hover:bg-white rounded-lg cursor-pointer transition-colors"
            >
              היום
            </button>
            <button
              type="button"
              onClick={() => onSelectDay('monday')}
              aria-label="יום הבא — יום שני"
              disabled={selectedDay === 'monday'}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[#5E5045] hover:bg-white disabled:opacity-40 cursor-pointer disabled:cursor-default transition-colors"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {isDisconnected ? (
            <Button variant="outline" size="sm" onClick={onConnect}>
              <span>חבר יומן</span>
            </Button>
          ) : needsReconnect ? (
            <Button variant="primary" size="sm" onClick={onReconnect ?? onConnect}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>התחבר מחדש</span>
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={onSync} loading={isSyncing} aria-label="סנכרן יומן">
              {!isSyncing && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              <span className="hidden sm:inline">סנכרן</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
