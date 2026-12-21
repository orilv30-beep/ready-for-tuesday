import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Lock,
  Moon,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { NIGHT_SLIP_TRIGGER_LABELS } from '../../lib/constants';
import { formatTime24h } from '../../lib/dateUtils';
import { hasPartnerPassword } from '../../lib/nightGuardCrypto';
import type {
  NightGuardSettings,
  NightGuardStatus,
  NightLogEntry,
  NightLogStatus,
  NightOverrideDuration,
  NightSlipTrigger,
} from '../../types';
import { Button } from '../ui/Button';

export interface NightGuardScreenProps {
  status: NightGuardStatus;
  config: NightGuardSettings;
  todayLog: NightLogEntry | null;
  cameFromSafari: boolean;
  onLogOutcome: (
    entry: Omit<NightLogEntry, 'closed_at'> & { closed_at?: string },
  ) => Promise<void>;
  onActivateOverride: (
    mode: NightOverrideDuration,
    password: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onCancelOverride: () => Promise<void>;
  onAddParkingLotItem: (text: string) => Promise<void>;
  onCloseBack: () => void;
  onOpenSettings: () => void;
}

const SLIP_TRIGGERS = Object.keys(
  NIGHT_SLIP_TRIGGER_LABELS,
) as NightSlipTrigger[];

function formatCurrentClock24h(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function NightGuardScreen({
  status,
  config,
  todayLog,
  cameFromSafari,
  onLogOutcome,
  onActivateOverride,
  onCancelOverride,
  onAddParkingLotItem,
  onCloseBack,
  onOpenSettings,
}: NightGuardScreenProps) {
  const [clockText, setClockText] = useState<string>(() =>
    formatCurrentClock24h(),
  );
  const [parkingInput, setParkingInput] = useState('');
  const [parkingSaved, setParkingSaved] = useState(false);

  const [slipOpen, setSlipOpen] = useState(false);
  const [slipSeverity, setSlipSeverity] = useState<'minor_slip' | 'late_night'>(
    todayLog?.status === 'late_night' ? 'late_night' : 'minor_slip',
  );
  const [slipTrigger, setSlipTrigger] = useState<NightSlipTrigger>(
    todayLog?.trigger ?? 'youtube',
  );
  const [slipNote, setSlipNote] = useState(todayLog?.note ?? '');
  const [savingOutcome, setSavingOutcome] = useState(false);

  const [overrideFormOpen, setOverrideFormOpen] = useState(false);
  const [overrideMode, setOverrideMode] =
    useState<NightOverrideDuration>('one_hour');
  const [overridePassword, setOverridePassword] = useState('');
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [activatingOverride, setActivatingOverride] = useState(false);
  const [overrideCmdCopied, setOverrideCmdCopied] = useState(false);

  const partnerLocked = hasPartnerPassword(config);
  const isEnforcing =
    status.phase === 'locked' || status.phase === 'sleep' || cameFromSafari;
  const hideFreeBackButton =
    partnerLocked && isEnforcing && !status.is_override_active;
  const macOverrideCommand = 'bash ~/.ready-for-tuesday/override.sh';

  useEffect(() => {
    const refreshClock = () => {
      setClockText(formatCurrentClock24h());
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshClock();
      }
    };
    const id = window.setInterval(refreshClock, 15_000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('resume', refreshClock);
    window.addEventListener('focus', refreshClock);
    window.addEventListener('pageshow', refreshClock);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('resume', refreshClock);
      window.removeEventListener('focus', refreshClock);
      window.removeEventListener('pageshow', refreshClock);
    };
  }, []);

  const handleParkingSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = parkingInput.trim();
    if (!trimmed) return;
    setParkingInput('');
    await onAddParkingLotItem(trimmed);
    setParkingSaved(true);
    window.setTimeout(() => setParkingSaved(false), 2500);
  };

  const handleMarkOnTime = async () => {
    setSavingOutcome(true);
    try {
      await onLogOutcome({
        night_date: status.night_date,
        status: 'on_time',
      });
      setSlipOpen(false);
    } finally {
      setSavingOutcome(false);
    }
  };

  const handleSaveSlip = async (event: FormEvent) => {
    event.preventDefault();
    setSavingOutcome(true);
    try {
      await onLogOutcome({
        night_date: status.night_date,
        status: slipSeverity,
        trigger: slipTrigger,
        note: slipNote.trim() || undefined,
      });
      setSlipOpen(false);
    } finally {
      setSavingOutcome(false);
    }
  };

  const stageTitle =
    status.phase === 'sleep'
      ? `חלון הרדמת מחשב (${config.sleep_time})`
      : status.phase === 'locked'
        ? `נעילת Safari ואפליקציות (${config.lock_time})`
        : status.phase === 'warning'
          ? `אזהרת נחיתה (${config.warning_time})`
          : 'טקס כיבוי ערב';

  const loggedLabel: Record<NightLogStatus, string> = {
    on_time: 'נסגר בזמן – לילה טוב',
    minor_slip: 'נרשמה חריגה קלה',
    late_night: 'נרשם לילה מאוחר',
  };

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#1D1713] text-[#FAF6F0] flex flex-col justify-between px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8">
      <div className="mx-auto w-full max-w-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#3D3128] bg-[#28201A] px-3 py-1.5 text-xs font-medium text-[#D6AE80]">
            <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>שומר לילה • מוכן לשלישי</span>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#3D3128] bg-[#28201A] px-3 py-2 text-xs font-medium text-[#D8CFC5] hover:bg-[#332922] transition-colors cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            <span>הגדרות לילה</span>
          </button>
        </div>

        {cameFromSafari && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-2xl border border-[#8E563B] bg-[#36231B] p-3.5 text-start"
          >
            <ShieldAlert
              className="h-5 w-5 shrink-0 text-[#E6A47E] mt-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 break-words">
              <p className="text-sm font-bold text-[#FAF6F0]">
                האתר נחסם והופנה על ידי שומר הלילה של מוכן לשלישי
              </p>
              <p className="mt-0.5 text-xs text-[#D8CFC5]">
                ב-
                <span dir="ltr" className="tabular-nums font-semibold">
                  {config.lock_time}
                </span>{' '}
                הגלישה ב-Safari נעצרת כדי לשמור על שיא הריכוז של מחר בבוקר.
              </p>
            </div>
          </div>
        )}

        <section className="rounded-3xl border border-[#3D3128] bg-[#28201A] p-4 sm:p-6 text-start space-y-4 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#3A2E25] px-3 py-1 text-xs font-semibold text-[#E5C198]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{stageTitle}</span>
            </span>
            <span
              dir="ltr"
              className="text-3xl sm:text-4xl font-bold tracking-tight text-[#FAF6F0] tabular-nums"
            >
              {clockText}
            </span>
          </div>

          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold text-[#FAF6F0] leading-snug">
              זה הזמן לסגור את המסך ולשמור על המחר
            </h1>
            <p className="text-sm text-[#CFC4B8] leading-relaxed">
              נותרו{' '}
              <span dir="ltr" className="tabular-nums font-bold text-[#E5C198]">
                {status.hours_until_morning_peak}
              </span>{' '}
              שעות עד שיא הריכוז של הבוקר.
              {status.next_stage_label && status.minutes_until_next_stage !== null && (
                <>
                  {' '}
                  השלב הבא: {status.next_stage_label} (בעוד{' '}
                  <span dir="ltr" className="tabular-nums font-semibold">
                    {status.minutes_until_next_stage}
                  </span>{' '}
                  דק&apos;).
                </>
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-[#3D3128] bg-[#1D1713] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="night-parking-lot-input"
                className="text-xs sm:text-sm font-bold text-[#E5C198]"
              >
                פריקת ראש למחר (Parking Lot)
              </label>
              {parkingSaved && (
                <span className="text-xs font-medium text-[#95C28A]">
                  נשמר למגרסת ההסחות
                </span>
              )}
            </div>
            <p className="text-xs text-[#A89B8E]">
              צצה משימה או סידור בראש? זרוק לכאן כדי לא להישאר ער בגללו.
            </p>
            <form
              onSubmit={(event) => void handleParkingSubmit(event)}
              className="flex items-center gap-2"
            >
              <input
                id="night-parking-lot-input"
                type="text"
                value={parkingInput}
                onChange={(event) => setParkingInput(event.target.value)}
                placeholder="למשל: להחזיר מייל מחר בבוקר..."
                className="min-w-0 max-w-full flex-1 rounded-xl border border-[#3D3128] bg-[#28201A] px-3 py-2 text-sm text-[#FAF6F0] placeholder:text-[#8C7D70] focus:border-[#C49A6C] focus:outline-none"
              />
              <Button
                type="submit"
                variant="caramel"
                size="md"
                disabled={!parkingInput.trim()}
                aria-label="שמור במגרסת ההסחות"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>שמור</span>
              </Button>
            </form>
          </div>

          {todayLog && !slipOpen && (
            <div className="rounded-2xl border border-[#4E6947] bg-[#222D1F] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0 sm:flex-1">
                <CheckCircle2
                  className="h-5 w-5 shrink-0 text-[#95C28A] mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1 break-words">
                  <p className="text-sm font-bold text-[#FAF6F0]">
                    {loggedLabel[todayLog.status]}
                  </p>
                  {todayLog.trigger && (
                    <p className="mt-0.5 text-xs text-[#C7D8C2]">
                      טריגר: {NIGHT_SLIP_TRIGGER_LABELS[todayLog.trigger]}
                      {todayLog.note ? ` • ${todayLog.note}` : ''}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSlipOpen(true)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-xs font-medium text-[#D6AE80] hover:bg-[#2B3928] cursor-pointer"
              >
                עדכן תיעוד
              </button>
            </div>
          )}

          {(!todayLog || todayLog.status !== 'on_time') && (
            <Button
              type="button"
              variant="caramel"
              size="lg"
              fullWidth
              loading={savingOutcome}
              onClick={() => void handleMarkOnTime()}
              className="bg-[#4A6B42] hover:bg-[#3D5936] text-white"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>סגרתי את הערב בזמן – לילה טוב</span>
            </Button>
          )}

          {!slipOpen ? (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setSlipOpen(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 py-2 text-xs font-medium text-[#B8ABA0] hover:text-[#FAF6F0] underline underline-offset-4 cursor-pointer"
              >
                חרגתי הערב – תיעוד מהיר (זיהוי טריגרים)
              </button>
            </div>
          ) : (
            <form
              onSubmit={(event) => void handleSaveSlip(event)}
              className="rounded-2xl border border-[#3D3128] bg-[#1D1713] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#E5C198]">
                  תיעוד חריגה מהירה
                </span>
                <button
                  type="button"
                  onClick={() => setSlipOpen(false)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-xs text-[#8C7D70] hover:text-[#FAF6F0] cursor-pointer"
                >
                  ביטול
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSlipSeverity('minor_slip')}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    slipSeverity === 'minor_slip'
                      ? 'border-[#C49A6C] bg-[#3A2E25] text-[#FAF6F0]'
                      : 'border-[#3D3128] bg-[#28201A] text-[#A89B8E]'
                  }`}
                >
                  גלישה קלה (עד 30 דק&apos;)
                </button>
                <button
                  type="button"
                  onClick={() => setSlipSeverity('late_night')}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    slipSeverity === 'late_night'
                      ? 'border-[#C46652] bg-[#3B231E] text-[#FAF6F0]'
                      : 'border-[#3D3128] bg-[#28201A] text-[#A89B8E]'
                  }`}
                >
                  לילה מאוחר
                </button>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs text-[#CFC4B8]">מה משך אותך להישאר ער?</p>
                <div className="flex flex-wrap gap-1.5">
                  {SLIP_TRIGGERS.map((trigger) => {
                    const active = slipTrigger === trigger;
                    return (
                      <button
                        key={trigger}
                        type="button"
                        onClick={() => setSlipTrigger(trigger)}
                        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#C49A6C] bg-[#C49A6C] text-[#1D1713] font-bold'
                            : 'border-[#3D3128] bg-[#28201A] text-[#D8CFC5] hover:bg-[#332922]'
                        }`}
                      >
                        {NIGHT_SLIP_TRIGGER_LABELS[trigger]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="text"
                value={slipNote}
                onChange={(event) => setSlipNote(event.target.value)}
                placeholder="הערה קצרה לעצמי (אופציונלי)..."
                className="w-full min-w-0 max-w-full rounded-xl border border-[#3D3128] bg-[#28201A] px-3 py-2 text-xs text-[#FAF6F0] placeholder:text-[#8C7D70] focus:border-[#C49A6C] focus:outline-none"
              />

              <Button
                type="submit"
                variant="outline"
                size="sm"
                fullWidth
                loading={savingOutcome}
                className="border-[#5A483A] bg-[#332922] text-[#FAF6F0] hover:bg-[#3F322A]"
              >
                שמור תיעוד לילה
              </Button>
            </form>
          )}

          {status.is_override_active && status.override_until_iso ? (
            <div className="rounded-2xl border border-[#7A6144] bg-[#2D231A] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 sm:flex-1">
                  <Unlock
                    className="h-4 w-4 shrink-0 text-[#E5C198]"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-bold text-[#FAF6F0] min-w-0 break-words">
                    שומר הלילה מושהה זמנית עד{' '}
                    <span dir="ltr" className="tabular-nums text-[#E5C198]">
                      {formatTime24h(status.override_until_iso)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onCancelOverride()}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-xs font-medium text-[#E5C198] hover:bg-[#3A2E25] cursor-pointer"
                >
                  הפעל נעילה מחדש
                </button>
              </div>
              <p className="text-xs text-[#CFC4B8] leading-relaxed">
                האפליקציה משוחררת. כדי לשחרר גם את Safari והרדמת ה-Mac עצמו, פתחו ב-Spotlight את{' '}
                <strong className="text-[#FAF6F0]">שחרור שומר לילה</strong> והזינו את הסיסמה (או הריצו בטרמינל):
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3D3128] bg-[#1D1713] px-3 py-1.5">
                <code dir="ltr" className="text-xs text-[#E5C198] break-all">
                  {macOverrideCommand}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(macOverrideCommand);
                      setOverrideCmdCopied(true);
                      window.setTimeout(() => setOverrideCmdCopied(false), 2000);
                    } catch {
                      // Clipboard may be restricted
                    }
                  }}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-3 text-xs font-medium text-[#D6AE80] hover:bg-[#28201A] hover:text-[#FAF6F0] cursor-pointer"
                >
                  {overrideCmdCopied ? (
                    <Check className="h-3.5 w-3.5 text-[#95C28A]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{overrideCmdCopied ? 'הועתק' : 'העתק'}</span>
                </button>
              </div>
            </div>
          ) : (
            partnerLocked && (
              <div className="border-t border-[#3D3128] pt-3">
                {!overrideFormOpen ? (
                  <button
                    type="button"
                    onClick={() => setOverrideFormOpen(true)}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#4D3D30] bg-[#1D1713] px-4 py-2.5 text-xs font-medium text-[#E5C198] hover:bg-[#332922] transition-colors cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>צריך את המחשב בדחיפות? נטרול עם סיסמת שותף</span>
                  </button>
                ) : (
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setActivatingOverride(true);
                      setOverrideError(null);
                      try {
                        const result = await onActivateOverride(
                          overrideMode,
                          overridePassword,
                        );
                        if (result.ok) {
                          setOverridePassword('');
                          setOverrideFormOpen(false);
                        } else {
                          setOverrideError(
                            result.error ?? 'סיסמת השותף שגויה.',
                          );
                        }
                      } finally {
                        setActivatingOverride(false);
                      }
                    }}
                    className="rounded-2xl border border-[#5A483A] bg-[#1D1713] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E5C198]">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>שחרור חירום (סיסמת שותף)</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOverrideFormOpen(false);
                          setOverrideError(null);
                          setOverridePassword('');
                        }}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-xs text-[#8C7D70] hover:text-[#FAF6F0] cursor-pointer"
                      >
                        ביטול
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setOverrideMode('one_hour')}
                        className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-medium leading-snug transition-colors cursor-pointer ${
                          overrideMode === 'one_hour'
                            ? 'border-[#C49A6C] bg-[#3A2E25] text-[#FAF6F0]'
                            : 'border-[#3D3128] bg-[#28201A] text-[#A89B8E]'
                        }`}
                      >
                        שעה אחת
                      </button>
                      <button
                        type="button"
                        onClick={() => setOverrideMode('rest_of_night')}
                        className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-medium leading-snug transition-colors cursor-pointer ${
                          overrideMode === 'rest_of_night'
                            ? 'border-[#C49A6C] bg-[#3A2E25] text-[#FAF6F0]'
                            : 'border-[#3D3128] bg-[#28201A] text-[#A89B8E]'
                        }`}
                      >
                        לשאר הלילה (עד{' '}
                        <span dir="ltr" className="tabular-nums">
                          {config.unlock_time}
                        </span>
                        )
                      </button>
                    </div>

                    {overrideError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-[#8E563B] bg-[#36231B] px-3 py-2 text-xs text-[#F2B5A7]"
                      >
                        {overrideError}
                      </p>
                    )}

                    <input
                      type="password"
                      dir="ltr"
                      value={overridePassword}
                      onChange={(e) => {
                        setOverridePassword(e.target.value);
                        if (overrideError) setOverrideError(null);
                      }}
                      placeholder="הזן סיסמת שותף..."
                      aria-label="סיסמת שותף לנטרול זמני"
                      className="w-full min-w-0 max-w-full h-10 rounded-xl border border-[#3D3128] bg-[#28201A] px-3 text-sm text-[#FAF6F0] placeholder:text-[#8C7D70] focus:border-[#C49A6C] focus:outline-none"
                    />

                    <Button
                      type="submit"
                      variant="caramel"
                      size="sm"
                      fullWidth
                      loading={activatingOverride}
                      disabled={!overridePassword}
                    >
                      אשר נטרול זמני
                    </Button>
                  </form>
                )}
              </div>
            )
          )}
        </section>
      </div>

      <div className="mx-auto w-full max-w-xl pt-6 flex items-center justify-center">
        {hideFreeBackButton ? (
          <p className="inline-flex items-center gap-1.5 text-xs text-[#A89B8E] text-center">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>מצב נעילה פעיל — לנטרול זמני יש להזין סיסמת שותף למעלה.</span>
          </p>
        ) : (
          <button
            type="button"
            onClick={onCloseBack}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium text-[#A89B8E] hover:text-[#FAF6F0] hover:bg-[#28201A] transition-colors cursor-pointer"
          >
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {status.is_override_active
                ? 'חזרה לאפליקציה'
                : "חזרה לאפליקציה (השהיה ל-15 דק')"}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
