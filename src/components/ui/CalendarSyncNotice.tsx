import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  CloudOff,
  CloudUpload,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  formatBlocksUploadedMessage,
  getUnsyncedScheduledTasks,
} from '../../lib/calendarSyncHelpers';
import { useSprint } from '../../store/SprintContext';
import { Button } from './Button';

export interface CalendarSyncNoticeProps {
  onOpenCalendarSettings?: () => void;
}

export function CalendarSyncNotice({
  onOpenCalendarSettings,
}: CalendarSyncNoticeProps) {
  const {
    tasks,
    calendarSync,
    calendarBlockSyncIssue,
    hasCalendarConnectionHistory,
    isGoogleCalendarConfigured,
    retryCalendarBlockSync,
    uploadUnsyncedBlocks,
    connectGoogleCalendar,
    reconnectGoogleCalendar,
  } = useSprint();

  const [busyAction, setBusyAction] = useState<'retry' | 'upload' | 'connect' | null>(
    null,
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [dismissedSignature, setDismissedSignature] = useState<string | null>(
    null,
  );

  const unsyncedTasks = useMemo(
    () => getUnsyncedScheduledTasks(tasks, new Date()),
    [tasks],
  );
  const unsyncedCount = unsyncedTasks.length;

  const currentSignature = `${calendarBlockSyncIssue?.message ?? ''}|${
    calendarBlockSyncIssue?.failedTaskIds.join(',') ?? ''
  }|${unsyncedCount}`;

  useEffect(() => {
    if (!successMessage) return;
    const timer = window.setTimeout(() => {
      setSuccessMessage(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [successMessage]);

  const showUploadPrompt =
    !calendarBlockSyncIssue && unsyncedCount > 0 && hasCalendarConnectionHistory;
  const hasNoticeContent = Boolean(calendarBlockSyncIssue || showUploadPrompt);

  if (!successMessage && (!hasNoticeContent || dismissedSignature === currentSignature)) {
    return null;
  }

  const isDisconnectedIssue = Boolean(
    calendarBlockSyncIssue &&
      (calendarBlockSyncIssue.isDisconnected ||
        calendarSync.status === 'disconnected' ||
        calendarSync.status === 'needs_reconnect'),
  );

  const handleConnect = () => {
    if (calendarSync.status === 'needs_reconnect') {
      setBusyAction('connect');
      void reconnectGoogleCalendar().finally(() => setBusyAction(null));
      return;
    }
    if (!isGoogleCalendarConfigured && onOpenCalendarSettings) {
      onOpenCalendarSettings();
      return;
    }
    setBusyAction('connect');
    void connectGoogleCalendar().finally(() => setBusyAction(null));
  };

  const handleRetry = () => {
    setBusyAction('retry');
    void retryCalendarBlockSync().finally(() => setBusyAction(null));
  };

  const handleUpload = async () => {
    setBusyAction('upload');
    setSuccessMessage(null);
    try {
      const result = await uploadUnsyncedBlocks();
      if (result.uploaded > 0 && result.failed === 0) {
        setSuccessMessage(formatBlocksUploadedMessage(result.uploaded));
      } else if (result.uploaded > 0) {
        setSuccessMessage(formatBlocksUploadedMessage(result.uploaded));
      }
    } finally {
      setBusyAction(null);
    }
  };

  if (successMessage && !calendarBlockSyncIssue && unsyncedCount === 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-between gap-2 rounded-2xl border border-[#C5D4BC] bg-[#EEF4E8] px-3.5 py-2.5 text-start shadow-2xs"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-[#4A6B42]"
            aria-hidden="true"
          />
          <p className="text-xs sm:text-sm font-medium text-[#3E5C37] min-w-0 break-words">
            {successMessage}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSuccessMessage(null)}
          aria-label="סגור הודעת הצלחה"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#4A6B42] hover:bg-white/70 transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#D4A77A] bg-[#FBF4EA] px-3.5 py-2.5 text-start shadow-2xs"
    >
      <div className="flex items-start gap-2 min-w-0 flex-1">
        {calendarBlockSyncIssue ? (
          <CloudOff
            className="h-4 w-4 shrink-0 text-[#9E5A1E] mt-0.5"
            aria-hidden="true"
          />
        ) : (
          <CloudUpload
            className="h-4 w-4 shrink-0 text-[#6B4423] mt-0.5"
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-xs sm:text-sm font-medium text-[#2E241C] leading-snug break-words">
            {calendarBlockSyncIssue
              ? calendarBlockSyncIssue.message
              : unsyncedCount === 1
                ? 'יש בלוק אחד בלו"ז שטרם הועלה ליומן.'
                : `יש ${unsyncedCount} בלוקים בלו"ז שטרם הועלו ליומן.`}
          </p>
          {successMessage && (
            <p className="text-xs font-medium text-[#3E5C37]">{successMessage}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
        {calendarBlockSyncIssue && isDisconnectedIssue && (
          <Button
            variant="primary"
            size="sm"
            loading={busyAction === 'connect'}
            onClick={handleConnect}
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>התחבר ליומן</span>
          </Button>
        )}

        {calendarBlockSyncIssue && !isDisconnectedIssue && (
          <Button
            variant="outline"
            size="sm"
            loading={busyAction === 'retry'}
            onClick={handleRetry}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>נסה שוב</span>
          </Button>
        )}

        {unsyncedCount > 0 &&
          hasCalendarConnectionHistory &&
          !isDisconnectedIssue && (
            <Button
              variant={calendarBlockSyncIssue ? 'ghost' : 'outline'}
              size="sm"
              loading={busyAction === 'upload'}
              onClick={() => void handleUpload()}
            >
              <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                העלה לוז ליומן (
                <span dir="ltr" className="tabular-nums">
                  {unsyncedCount}
                </span>
                )
              </span>
            </Button>
          )}

        <button
          type="button"
          onClick={() => {
            setDismissedSignature(currentSignature);
            setSuccessMessage(null);
          }}
          aria-label="סגור הודעת סנכרון יומן"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#8C7D70] hover:bg-white/75 hover:text-[#2E241C] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
