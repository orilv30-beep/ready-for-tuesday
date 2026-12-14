import { CalendarCheck2, ChevronLeft, ChevronRight, CloudOff, RefreshCw } from 'lucide-react';
import type { CalendarSyncState, SprintDayKey } from '../../types';
import { Button } from '../ui/Button';

interface CalendarDateHeaderProps {
  selectedDay: SprintDayKey;
  formattedDate: string;
  calendarSync: CalendarSyncState;
  relativeSyncLabel: string;
  embedded?: boolean;
  onSelectDay: (day: SprintDayKey) => void;
  onJumpToday: () => void;
  onSync: () => void;
  onConnect: () => void;
}

export function CalendarDateHeader({
  selectedDay,
  formattedDate,
  calendarSync,
  relativeSyncLabel,
  embedded = false,
  onSelectDay,
  onJumpToday,
  onSync,
  onConnect,
}: CalendarDateHeaderProps) {
  const isSyncing = calendarSync.status === 'syncing';
  const isSynced = calendarSync.status === 'synced';
  const isDisconnected = calendarSync.status === 'disconnected';

  return (
    <div className="rounded-2xl border border-[#E2D6C5] bg-white px-4 py-3 shadow-[0_1px_3px_rgba(46,36,28,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 text-start">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={embedded ? 'text-base font-bold text-[#2E241C]' : 'text-lg font-bold text-[#2E241C]'}>
              {formattedDate}
            </h2>
            <span className="rounded-full bg-[#F4EFE6] border border-[#E2D6C5] px-2 py-0.5 text-[11px] font-medium text-[#5E5045] shrink-0">
              {selectedDay === 'sunday' ? 'יום 1 בספרינט' : 'יום 2 בספרינט'}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            {isSynced && (
              <span className="inline-flex items-center gap-1 text-[#4A6B42] font-medium">
                <CalendarCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>מסונכרן עם Google Calendar • {relativeSyncLabel}</span>
              </span>
            )}
            {isDisconnected && (
              <span className="inline-flex items-center gap-1 text-[#8C7D70]">
                <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Google Calendar לא מחובר (מצב מקומי)</span>
              </span>
            )}
            {isSyncing && (
              <span className="inline-flex items-center gap-1 text-[#6B4423] font-medium">
                <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                <span>מסנכרן אירועים...</span>
              </span>
            )}
            {calendarSync.status === 'error' && (
              <span className="text-[#B44332] font-medium">הסנכרון עם Google Calendar מושהה</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-0.5">
            <button
              type="button"
              onClick={() => onSelectDay('sunday')}
              aria-label="יום קודם — יום ראשון"
              disabled={selectedDay === 'sunday'}
              className="rounded-lg p-1.5 text-[#5E5045] hover:bg-white disabled:opacity-40 cursor-pointer disabled:cursor-default transition-colors"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onJumpToday}
              className="px-2.5 py-1 text-xs font-semibold text-[#2E241C] hover:bg-white rounded-lg cursor-pointer transition-colors"
            >
              היום
            </button>
            <button
              type="button"
              onClick={() => onSelectDay('monday')}
              aria-label="יום הבא — יום שני"
              disabled={selectedDay === 'monday'}
              className="rounded-lg p-1.5 text-[#5E5045] hover:bg-white disabled:opacity-40 cursor-pointer disabled:cursor-default transition-colors"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {isDisconnected ? (
            <Button variant="outline" size="sm" onClick={onConnect}>
              <span>חבר יומן</span>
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
