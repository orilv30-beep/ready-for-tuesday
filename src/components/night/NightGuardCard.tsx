import { Check, Flame, Lock, Moon, Settings2, ShieldAlert, Unlock } from 'lucide-react';
import { NIGHT_SLIP_TRIGGER_LABELS } from '../../lib/constants';
import { formatTime24h } from '../../lib/dateUtils';
import { hasPartnerPassword } from '../../lib/nightGuardCrypto';
import type {
  NightGuardSettings,
  NightGuardStatus,
  NightLogEntry,
  NightWeekSummary,
} from '../../types';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export interface NightGuardCardProps {
  status: NightGuardStatus;
  config: NightGuardSettings;
  summary: NightWeekSummary;
  todayLog: NightLogEntry | null;
  onOpenNightScreen: () => void;
  onOpenNightSettings: () => void;
  onCancelOverride?: () => Promise<void> | void;
}

export function NightGuardCard({
  status,
  config,
  summary,
  todayLog,
  onOpenNightScreen,
  onOpenNightSettings,
  onCancelOverride,
}: NightGuardCardProps) {
  const isUrgentPhase =
    status.phase === 'warning' ||
    status.phase === 'locked' ||
    status.phase === 'sleep';
  const partnerLocked = hasPartnerPassword(config);

  const statusBadgeText = !config.enabled
    ? 'כבוי'
    : status.is_override_active
      ? 'מושהה זמנית'
      : status.phase === 'sleep'
        ? 'חלון הרדמה פעיל'
        : status.phase === 'locked'
          ? 'מצב נעילה פעיל'
          : status.phase === 'warning'
            ? 'אזהרת נחיתה'
            : status.is_active_night
              ? 'מופעל להערב'
              : 'ערב חופשי';

  const statusBadgeClass = !config.enabled
    ? 'bg-[#F4EFE6] text-[#8C7D70] border-[#E2D6C5]'
    : status.is_override_active
      ? 'bg-[#FDF6EC] text-[#9E7623] border-[#E8D2A6]'
      : status.phase === 'locked' || status.phase === 'sleep'
        ? 'bg-[#FDF2F0] text-[#B44332] border-[#E5B8B0]'
        : status.phase === 'warning'
          ? 'bg-[#FDF6EC] text-[#9E7623] border-[#E8D2A6]'
          : 'bg-[#EEF4E8] text-[#4A6B42] border-[#C5D4BC]';

  return (
    <Card
      variant={isUrgentPhase ? 'accent' : 'default'}
      padding="md"
      className="space-y-3.5 text-start"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 sm:flex-1">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
              isUrgentPhase
                ? 'border-[#D4A77A] bg-[#F5E8C7] text-[#6B4423]'
                : 'border-[#E2D6C5] bg-[#FAF6F0] text-[#6B4423]'
            }`}
          >
            {isUrgentPhase ? (
              <ShieldAlert className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <Moon className="h-4.5 w-4.5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm sm:text-base font-bold text-[#2E241C]">
                שומר לילה
              </h3>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass}`}
              >
                {statusBadgeText}
              </span>
              {partnerLocked && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E2D6C5] bg-[#FAF6F0] px-2 py-0.5 text-xs font-medium text-[#6B4423]">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>מוגן בסיסמה</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#8C7D70]">
              אזהרה{' '}
              <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
                {config.warning_time}
              </span>{' '}
              • נעילה{' '}
              <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
                {config.lock_time}
              </span>{' '}
              • שינה{' '}
              <span dir="ltr" className="tabular-nums font-semibold text-[#5E5045]">
                {config.sleep_time}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-full border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 py-1 text-xs font-semibold text-[#6B4423]">
          <Flame className="h-3.5 w-3.5 text-[#C49A6C]" aria-hidden="true" />
          <span>רצף:</span>
          <span dir="ltr" className="tabular-nums">
            {summary.current_streak}
          </span>
        </div>
      </div>

      {status.is_override_active && status.override_until_iso && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D2A6] bg-[#FDF6EC] px-3 py-2 text-xs text-[#7D5C1B]">
          <div className="flex items-center gap-1.5 min-w-0 sm:flex-1">
            <Unlock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              שומר הלילה מושהה זמנית עד{' '}
              <span dir="ltr" className="tabular-nums font-bold">
                {formatTime24h(status.override_until_iso)}
              </span>
            </span>
          </div>
          {onCancelOverride && (
            <button
              type="button"
              onClick={() => void onCancelOverride()}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2.5 font-semibold text-[#6B4423] hover:bg-[#F5E8C7] cursor-pointer"
            >
              הפעל נעילה מחדש
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D6C5]/80 bg-[#FAF6F0] px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {summary.cells.map((cell) => {
            const logStatus = cell.log?.status;
            const cellStyle =
              logStatus === 'on_time'
                ? 'border-[#4A6B42] bg-[#E6ECE1] text-[#3E5C37]'
                : logStatus === 'minor_slip'
                  ? 'border-[#C49A6C] bg-[#F5E8C7] text-[#7D5C1B]'
                  : logStatus === 'late_night'
                    ? 'border-[#B44332] bg-[#FDF2F0] text-[#8E2F21]'
                    : cell.is_today_night
                      ? 'border-[#6B4423] bg-white text-[#6B4423]'
                      : 'border-[#E2D6C5] bg-white/70 text-[#8C7D70]';

            return (
              <div
                key={cell.date_iso}
                title={`${cell.short_label} (${cell.date_iso})`}
                className={`flex flex-col items-center justify-center min-h-12 min-w-[2.5rem] sm:w-11 rounded-xl border text-xs font-semibold ${cellStyle}`}
              >
                <span>{cell.short_label}</span>
                <span className="mt-0.5 text-xs leading-none">
                  {logStatus === 'on_time' ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : logStatus === 'minor_slip' || logStatus === 'late_night' ? (
                    '!'
                  ) : cell.is_future ? (
                    '·'
                  ) : (
                    '–'
                  )}
                </span>
              </div>
            );
          })}
        </div>

        <div className="min-w-0 text-xs text-[#5E5045] space-y-0.5 break-words">
          <p>
            נסגרו בזמן השבוע:{' '}
            <span dir="ltr" className="tabular-nums font-bold text-[#2E241C]">
              {summary.on_time_count}/{summary.cells.length}
            </span>
          </p>
          {summary.top_trigger && (
            <p className="text-xs text-[#8C7D70]">
              טריגר חוזר:{' '}
              <span className="font-semibold text-[#A65E3E]">
                {NIGHT_SLIP_TRIGGER_LABELS[summary.top_trigger.trigger]}
              </span>{' '}
              (
              <span dir="ltr" className="tabular-nums">
                {summary.top_trigger.count}
              </span>
              )
            </p>
          )}
          {todayLog && (
            <p className="text-xs font-medium text-[#4A6B42]">
              הערב כבר תועד
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={isUrgentPhase ? 'primary' : 'outline'}
          size="sm"
          onClick={onOpenNightScreen}
        >
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>פתח טקס כיבוי</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenNightSettings}
        >
          <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>הגדרות ומנעול Mac</span>
        </Button>
      </div>
    </Card>
  );
}
