import { useEffect, useState, type KeyboardEvent } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  KeyRound,
  Lock,
  Moon,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { HEBREW_WEEKDAY_SHORT } from '../../lib/constants';
import {
  downloadMacNightGuardInstaller,
  MAC_INSTALLER_FILENAME,
} from '../../lib/macNightGuardGenerator';
import {
  generatePasswordSalt,
  hashNightGuardPassword,
  hasPartnerPassword,
  verifyNightGuardPassword,
} from '../../lib/nightGuardCrypto';
import {
  normalizeDomainInput,
  sanitizeAppName,
} from '../../lib/nightGuardEngine';
import type { NightGuardSettings, WeekdayIndex } from '../../types';
import { Button } from '../ui/Button';
import { ToggleSwitch } from '../ui/ToggleSwitch';

export interface NightGuardSettingsSectionProps {
  draft: NightGuardSettings;
  savedConfig: NightGuardSettings;
  isModalOpen: boolean;
  onChange: (next: NightGuardSettings) => void;
  isCalendarConnected: boolean;
  onSyncCalendarReminder: () => Promise<void>;
  onRemoveCalendarReminder: () => Promise<void>;
}

const WEEKDAYS_ORDERED: WeekdayIndex[] = [0, 1, 2, 3, 4, 5, 6];

export function NightGuardSettingsSection({
  draft,
  savedConfig,
  isModalOpen,
  onChange,
  isCalendarConnected,
  onSyncCalendarReminder,
  onRemoveCalendarReminder,
}: NightGuardSettingsSectionProps) {
  const [domainInput, setDomainInput] = useState('');
  const [appInput, setAppInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [installCopied, setInstallCopied] = useState(false);
  const [overrideCmdCopied, setOverrideCmdCopied] = useState(false);
  const [uninstallCopied, setUninstallCopied] = useState(false);
  const [syncingCal, setSyncingCal] = useState(false);
  const [bunkerOpen, setBunkerOpen] = useState(false);

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isModalOpen) {
      setIsUnlocked(false);
      setUnlockInput('');
      setUnlockError(null);
      setNewPassword('');
      setConfirmPassword('');
      setChangePwOpen(false);
      setPasswordFeedback(null);
    }
  }, [isModalOpen]);

  const hasSavedPassword = hasPartnerPassword(savedConfig);
  const hasDraftPassword = hasPartnerPassword(draft);
  const controlsLocked = hasSavedPassword && !isUnlocked;

  const installCommand = `bash ~/Downloads/${MAC_INSTALLER_FILENAME}`;
  const overrideCommand = 'bash ~/.ready-for-tuesday/override.sh';
  const uninstallCommand = 'bash ~/.ready-for-tuesday/uninstall.sh';

  const appBaseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://orilv30-beep.github.io/ready-for-tuesday/';

  const handleUnlockEditing = () => {
    if (
      verifyNightGuardPassword(
        unlockInput,
        savedConfig.override_password_salt,
        savedConfig.override_password_hash,
      )
    ) {
      setIsUnlocked(true);
      setUnlockInput('');
      setUnlockError(null);
    } else {
      setUnlockError('סיסמת השותף שגויה.');
    }
  };

  const handleSetPassword = () => {
    if (newPassword.length < 4) {
      setPasswordFeedback({
        type: 'error',
        text: 'יש לבחור סיסמה באורך של 4 תווים לפחות.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: 'error',
        text: 'שתי הסיסמאות אינן תואמות.',
      });
      return;
    }
    const salt = generatePasswordSalt();
    const hash = hashNightGuardPassword(newPassword, salt);
    onChange({
      ...draft,
      override_password_salt: salt,
      override_password_hash: hash,
    });
    setNewPassword('');
    setConfirmPassword('');
    setChangePwOpen(false);
    setPasswordFeedback({
      type: 'success',
      text: 'סיסמת השותף הוגדרה! לחץ "שמור הגדרות" למטה והורד מחדש את מתקין ה-Mac.',
    });
  };

  const handleClearPassword = () => {
    onChange({
      ...draft,
      override_password_salt: null,
      override_password_hash: null,
    });
    setNewPassword('');
    setConfirmPassword('');
    setChangePwOpen(false);
    setPasswordFeedback({
      type: 'success',
      text: 'נעילת הסיסמה הוסרה מהטיוטה. לחץ "שמור הגדרות" והורד מחדש את מתקין ה-Mac לעדכון.',
    });
  };

  const toggleDay = (day: WeekdayIndex) => {
    if (controlsLocked) return;
    const exists = draft.active_days.includes(day);
    const nextDays = exists
      ? draft.active_days.filter((d) => d !== day)
      : ([...draft.active_days, day].sort((a, b) => a - b) as WeekdayIndex[]);
    onChange({ ...draft, active_days: nextDays });
  };

  const handleAddDomain = () => {
    if (controlsLocked) return;
    const clean = normalizeDomainInput(domainInput);
    if (!clean) {
      setLocalError('יש להזין דומיין תקין (למשל youtube.com).');
      return;
    }
    setLocalError(null);
    if (!draft.blocked_domains.includes(clean)) {
      onChange({
        ...draft,
        blocked_domains: [...draft.blocked_domains, clean],
      });
    }
    setDomainInput('');
  };

  const handleRemoveDomain = (domain: string) => {
    if (controlsLocked) return;
    onChange({
      ...draft,
      blocked_domains: draft.blocked_domains.filter((d) => d !== domain),
    });
  };

  const handleAddApp = () => {
    if (controlsLocked) return;
    const clean = sanitizeAppName(appInput);
    if (!clean) {
      setLocalError(
        'שם אפליקציה ל-Mac יכול להכיל אותיות באנגלית, ספרות, רווחים ומקפים בלבד.',
      );
      return;
    }
    setLocalError(null);
    if (!draft.blocked_apps.includes(clean)) {
      onChange({
        ...draft,
        blocked_apps: [...draft.blocked_apps, clean],
      });
    }
    setAppInput('');
  };

  const handleRemoveApp = (appName: string) => {
    if (controlsLocked) return;
    onChange({
      ...draft,
      blocked_apps: draft.blocked_apps.filter((a) => a !== appName),
    });
  };

  const handleDomainKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddDomain();
    }
  };

  const handleAppKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddApp();
    }
  };

  const handleCopyText = async (
    value: string,
    setFlag: (copied: boolean) => void,
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setFlag(true);
      window.setTimeout(() => setFlag(false), 2000);
    } catch {
      setLocalError(`העתק ידנית: ${value}`);
    }
  };

  const handleSyncCalendar = async () => {
    if (controlsLocked) return;
    setSyncingCal(true);
    try {
      await onSyncCalendarReminder();
    } finally {
      setSyncingCal(false);
    }
  };

  const handleRemoveCalendar = async () => {
    if (controlsLocked) return;
    setSyncingCal(true);
    try {
      await onRemoveCalendarReminder();
    } finally {
      setSyncingCal(false);
    }
  };

  const passwordChangedFromSaved =
    draft.override_password_hash !== savedConfig.override_password_hash ||
    draft.override_password_salt !== savedConfig.override_password_salt;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#2E241C]">
          <Moon className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
          <span className="min-w-0 break-words">שומר לילה ומנעול Mac (Safari + כיבוי)</span>
        </div>
        {hasSavedPassword && (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              isUnlocked
                ? 'border-[#C5D4BC] bg-[#EEF4E8] text-[#4A6B42]'
                : 'border-[#E8D2A6] bg-[#FDF6EC] text-[#6B4423]'
            }`}
          >
            {isUnlocked ? (
              <Unlock className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Lock className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{isUnlocked ? 'פתוח לעריכה' : 'מוגן בסיסמת שותף'}</span>
          </span>
        )}
      </div>

      {/* נעילת סיסמת שותף */}
      <div className="rounded-xl border border-[#D4A77A] bg-[#FBF4EA] p-2.5 sm:p-3 space-y-2.5">
        <div className="flex items-center gap-2 min-w-0 text-xs font-bold text-[#2E241C]">
          <KeyRound className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
          <span className="min-w-0 break-words">נעילת סיסמת שותף (קביעה ע&quot;י אשתי / שותף)</span>
        </div>

        {passwordFeedback && (
          <p
            role={passwordFeedback.type === 'error' ? 'alert' : 'status'}
            className={`rounded-lg border px-2.5 py-1.5 text-xs ${
              passwordFeedback.type === 'error'
                ? 'border-[#E5B8B0] bg-[#FDF2F0] text-[#8E2F21]'
                : 'border-[#C5D4BC] bg-[#EEF4E8] text-[#3E5C37]'
            }`}
          >
            {passwordFeedback.text}
          </p>
        )}

        {!hasSavedPassword && !hasDraftPassword ? (
          <div className="space-y-2.5">
            <p className="text-xs text-[#5E5045] leading-relaxed">
              תן לאשתך להקליד כאן סיסמה שרק היא יודעת. בלעדיה אי אפשר יהיה לכבות את שומר הלילה, לשנות שעות, לאפס נתונים או להסיר את מנעול ה-Mac — ובמקרה חירום היא תוכל לשחרר את המחשב תוך שניות.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                dir="ltr"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (passwordFeedback) setPasswordFeedback(null);
                }}
                placeholder="סיסמה חדשה (לפחות 4 תווים)"
                aria-label="סיסמת שותף חדשה"
                className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs text-[#2E241C] placeholder:text-[#8C7D70]"
              />
              <input
                type="password"
                dir="ltr"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (passwordFeedback) setPasswordFeedback(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSetPassword();
                  }
                }}
                placeholder="אימות סיסמה"
                aria-label="אימות סיסמת שותף"
                className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs text-[#2E241C] placeholder:text-[#8C7D70]"
              />
            </div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleSetPassword}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>נעל עם סיסמה</span>
            </Button>
          </div>
        ) : !hasSavedPassword && hasDraftPassword ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A6B42]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>סיסמה נקבעה בטיוטה (לחץ &quot;שמור הגדרות&quot; להחלה)</span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearPassword}
            >
              בטל הגדרת סיסמה
            </Button>
          </div>
        ) : controlsLocked ? (
          <div className="space-y-2">
            <p className="text-xs text-[#5E5045] leading-relaxed">
              הגדרות שומר הלילה נעולות כדי למנוע עקיפה עצמית. לעריכה, הסרה או שינוי שעות יש להזין את סיסמת השותף:
            </p>
            {unlockError && (
              <p
                role="alert"
                className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-1.5 text-xs text-[#8E2F21]"
              >
                {unlockError}
              </p>
            )}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="password"
                dir="ltr"
                value={unlockInput}
                onChange={(e) => {
                  setUnlockInput(e.target.value);
                  if (unlockError) setUnlockError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleUnlockEditing();
                  }
                }}
                placeholder="הזן סיסמת שותף..."
                aria-label="הזן סיסמת שותף לשחרור עריכה"
                className="w-full min-w-0 max-w-full flex-1 h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs text-[#2E241C] placeholder:text-[#8C7D70]"
              />
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="min-h-11 sm:h-9 shrink-0"
                onClick={handleUnlockEditing}
              >
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>שחרר עריכה</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A6B42]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>העריכה שוחררה למושב זה</span>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setChangePwOpen((prev) => !prev)}
                >
                  <span>{changePwOpen ? 'סגור החלפת סיסמה' : 'החלף סיסמה'}</span>
                </Button>
                {hasDraftPassword && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearPassword}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[#B44332]" aria-hidden="true" />
                    <span className="text-[#B44332]">הסר נעילת סיסמה</span>
                  </Button>
                )}
              </div>
            </div>

            {changePwOpen && (
              <div className="space-y-2 rounded-lg border border-[#E2D6C5] bg-white p-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    dir="ltr"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="סיסמה חדשה (לפחות 4 תווים)"
                    aria-label="סיסמה חדשה"
                    className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-xs text-[#2E241C]"
                  />
                  <input
                    type="password"
                    dir="ltr"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="אימות סיסמה חדשה"
                    aria-label="אימות סיסמה חדשה"
                    className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-xs text-[#2E241C]"
                  />
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleSetPassword}
                >
                  עדכן סיסמה
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <ToggleSwitch
        checked={draft.enabled}
        disabled={controlsLocked}
        onChange={(checked) => onChange({ ...draft, enabled: checked })}
        label="הפעל שומר לילה בימי השבוע"
        description="חוסם אתרי הסחה ב-Safari, סוגר נגני וידאו ומשחקים, ומרדים את ה-Mac כל 15 דקות."
      />

      {localError && (
        <p
          role="alert"
          className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-2 text-xs text-[#8E2F21]"
        >
          {localError}
        </p>
      )}

      <div className={controlsLocked ? 'space-y-4 opacity-60 pointer-events-none select-none' : 'space-y-4'}>
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-[#5E5045]">
            ערבים פעילים:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS_ORDERED.map((day) => {
              const active = draft.active_days.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  disabled={controlsLocked}
                  aria-pressed={active}
                  onClick={() => toggleDay(day)}
                  className={`min-h-11 min-w-11 rounded-xl border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[#6B4423] bg-[#6B4423] text-white'
                      : 'border-[#E2D6C5] bg-[#FAF6F0] text-[#5E5045] hover:bg-[#F4EFE6]'
                  }`}
                >
                  {HEBREW_WEEKDAY_SHORT[day]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5 items-end">
          <label className="block space-y-1 min-w-0">
            <span className="block text-xs font-medium text-[#5E5045] leading-snug">
              התראת נחיתה
            </span>
            <input
              type="time"
              dir="ltr"
              disabled={controlsLocked}
              value={draft.warning_time}
              onChange={(e) =>
                onChange({ ...draft, warning_time: e.target.value })
              }
              className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-sm text-[#2E241C] tabular-nums"
            />
          </label>
          <label className="block space-y-1 min-w-0">
            <span className="block text-xs font-medium text-[#5E5045] leading-snug">
              נעילת Safari
            </span>
            <input
              type="time"
              dir="ltr"
              disabled={controlsLocked}
              value={draft.lock_time}
              onChange={(e) => onChange({ ...draft, lock_time: e.target.value })}
              className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-sm text-[#2E241C] tabular-nums"
            />
          </label>
          <label className="block space-y-1 min-w-0">
            <span className="block text-xs font-medium text-[#5E5045] leading-snug">
              הרדמת Mac
            </span>
            <input
              type="time"
              dir="ltr"
              disabled={controlsLocked}
              value={draft.sleep_time}
              onChange={(e) =>
                onChange({ ...draft, sleep_time: e.target.value })
              }
              className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-sm text-[#2E241C] tabular-nums"
            />
          </label>
          <label className="block space-y-1 min-w-0">
            <span className="block text-xs font-medium text-[#5E5045] leading-snug">
              פתיחה בבוקר
            </span>
            <input
              type="time"
              dir="ltr"
              disabled={controlsLocked}
              value={draft.unlock_time}
              onChange={(e) =>
                onChange({ ...draft, unlock_time: e.target.value })
              }
              className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-sm text-[#2E241C] tabular-nums"
            />
          </label>
          <label className="block space-y-1 min-[400px]:col-span-2 min-w-0">
            <span className="block text-xs font-medium text-[#5E5045] leading-snug">
              מרווח חזרה להרדמה (דק&apos;)
            </span>
            <input
              type="number"
              dir="ltr"
              min={5}
              max={60}
              step={5}
              disabled={controlsLocked}
              value={draft.repeat_interval_minutes}
              onChange={(e) =>
                onChange({
                  ...draft,
                  repeat_interval_minutes: Number(e.target.value) || 15,
                })
              }
              className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-sm text-[#2E241C] tabular-nums"
            />
          </label>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-[#2E241C]">
            אתרים חסומים ב-Safari ובמערכת:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {draft.blocked_domains.map((domain) => (
              <span
                key={domain}
                className="inline-flex max-w-full min-h-11 items-center gap-1 rounded-full border border-[#E2D6C5] bg-[#FAF6F0] ps-3 pe-0.5 text-xs text-[#2E241C]"
              >
                <span dir="ltr" className="break-all">
                  {domain}
                </span>
                <button
                  type="button"
                  disabled={controlsLocked}
                  onClick={() => handleRemoveDomain(domain)}
                  aria-label={`הסר ${domain}`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#8C7D70] hover:bg-[#FDF2F0] hover:text-[#B44332] transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              dir="ltr"
              disabled={controlsLocked}
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              onKeyDown={handleDomainKeyDown}
              placeholder="youtube.com"
              aria-label="הוסף דומיין לחסימה"
              className="w-full min-w-0 max-w-full flex-1 h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-xs text-[#2E241C] placeholder:text-[#8C7D70]"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 sm:h-9 shrink-0"
              disabled={controlsLocked}
              onClick={handleAddDomain}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>הוסף אתר</span>
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-[#2E241C]">
            אפליקציות ונגני וידאו מקומיים שייסגרו:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {draft.blocked_apps.map((appName) => (
              <span
                key={appName}
                className="inline-flex max-w-full min-h-11 items-center gap-1 rounded-full border border-[#E2D6C5] bg-[#FAF6F0] ps-3 pe-0.5 text-xs text-[#2E241C]"
              >
                <span dir="ltr" className="break-all">
                  {appName}
                </span>
                <button
                  type="button"
                  disabled={controlsLocked}
                  onClick={() => handleRemoveApp(appName)}
                  aria-label={`הסר ${appName}`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#8C7D70] hover:bg-[#FDF2F0] hover:text-[#B44332] transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              dir="ltr"
              disabled={controlsLocked}
              value={appInput}
              onChange={(e) => setAppInput(e.target.value)}
              onKeyDown={handleAppKeyDown}
              placeholder="VLC / Steam / IINA"
              aria-label="הוסף אפליקציה לסגירה"
              className="w-full min-w-0 max-w-full flex-1 h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-xs text-[#2E241C] placeholder:text-[#8C7D70]"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 sm:h-9 shrink-0"
              disabled={controlsLocked}
              onClick={handleAddApp}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>הוסף אפליקציה</span>
            </Button>
          </div>
        </div>

        <div className="space-y-2.5 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-2.5 sm:p-3">
          <ToggleSwitch
            checked={draft.enable_forced_sleep}
            disabled={controlsLocked}
            onChange={(checked) =>
              onChange({ ...draft, enable_forced_sleep: checked })
            }
            label="הרדמה אוטומטית של ה-Mac"
            description="מעביר את המק לשינה בטוחה (pmset sleepnow) משעת השינה וחוזר בכל מרווח."
          />
          <ToggleSwitch
            checked={draft.enable_hosts_block}
            disabled={controlsLocked}
            onChange={(checked) =>
              onChange({ ...draft, enable_hosts_block: checked })
            }
            label="חסימת דומיינים ברמת המערכת (/etc/hosts)"
            description="חוסם את הדומיינים גם בדפדפנים אחרים מעבר ל-Safari (אופציונלי בהתקנה)."
          />
        </div>

        <div className="rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-2.5 sm:p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#2E241C] min-w-0 break-words">
              תזכורות Push דרך Google Calendar
            </span>
            {draft.google_calendar_event_id && (
              <span className="rounded-full bg-[#EEF4E8] px-2 py-0.5 text-xs font-medium text-[#4A6B42]">
                מסונכרן ליומן
              </span>
            )}
          </div>
          {isCalendarConnected ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={controlsLocked}
                loading={syncingCal}
                onClick={() => void handleSyncCalendar()}
              >
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {draft.google_calendar_event_id
                    ? 'עדכן תזכורת לילה ביומן'
                    : 'צור תזכורת לילה ביומן'}
                </span>
              </Button>
              {draft.google_calendar_event_id && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={controlsLocked}
                  loading={syncingCal}
                  onClick={() => void handleRemoveCalendar()}
                >
                  <Trash2 className="h-3.5 w-3.5 text-[#B44332]" aria-hidden="true" />
                  <span className="text-[#B44332]">הסר תזכורת</span>
                </Button>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#8C7D70]">
              חבר את Google Calendar למטה כדי ליצור אירוע חוזר עם התראות Push לנייד ול-Mac.
            </p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[#D4A77A] bg-[#FBF4EA] p-2.5 sm:p-3.5 space-y-3">
        <div className="flex items-start gap-2">
          <Terminal
            className="h-4 w-4 shrink-0 text-[#6B4423] mt-0.5"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#2E241C]">
              התקנת מנעול Mac ל-Safari ולהרדמה אוטומטית
            </p>
            <p className="mt-0.5 text-xs text-[#5E5045] leading-relaxed">
              יוצר אוטומציית רקע מקומית ב-Mac שמפנה טאבים של יוטיוב ב-Safari למסך הכיבוי, סוגרת נגנים/משחקים ומרדימה את המק — ומתקין את אפליקציית &quot;שחרור שומר לילה&quot; לשחרור חירום עם סיסמת השותף.
            </p>
          </div>
        </div>

        {passwordChangedFromSaved && (
          <p className="rounded-lg border border-[#C49A6C] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B4423]">
            הסיסמה עודכנה בטיוטה — לחץ &quot;שמור הגדרות&quot; והורד מחדש את המתקין כדי להחיל על ה-Mac.
          </p>
        )}

        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() => downloadMacNightGuardInstaller(draft, appBaseUrl)}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>הורד מתקין ל-Mac</span>
        </Button>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#2E241C]">
            התקנה ב-3 צעדים:
          </p>
          <ol className="list-decimal ps-4 space-y-1 text-xs text-[#5E5045] leading-relaxed">
            <li>לחץ על &quot;הורד מתקין ל-Mac&quot; (לאחר שמירת השעות והסיסמה).</li>
            <li>פתח Terminal והדבק את פקודת ההתקנה:</li>
          </ol>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2D6C5] bg-white px-2.5 py-1.5">
            <code
              dir="ltr"
              className="text-xs font-medium text-[#2E241C] break-all"
            >
              {installCommand}
            </code>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void handleCopyText(installCommand, setInstallCopied)}
            >
              {installCopied ? (
                <Check className="h-3.5 w-3.5 text-[#4A6B42]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{installCopied ? 'הועתק' : 'העתק'}</span>
            </Button>
          </div>

          <p className="text-xs text-[#5E5045]">
            3. אשר ל-macOS גישת אוטומציה ל-Safari ו-System Events כשהחלון יקפוץ.
          </p>

          {(hasSavedPassword || hasDraftPassword) && (
            <div className="mt-2 rounded-lg border border-[#E2D6C5] bg-white p-2.5 space-y-1.5">
              <p className="text-xs font-bold text-[#2E241C]">
                שחרור חירום על ה-Mac (במידת הצורך):
              </p>
              <p className="text-xs text-[#5E5045] leading-relaxed">
                פשוט פתחו ב-Spotlight או בתיקיית Applications את{' '}
                <strong>שחרור שומר לילה</strong> והזינו את סיסמת השותף (ללא צורך ב-Terminal) — או הריצו:
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2 py-1">
                <code dir="ltr" className="text-xs text-[#2E241C] break-all">
                  {overrideCommand}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(overrideCommand, setOverrideCmdCopied)
                  }
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-xs font-medium text-[#6B4423] hover:bg-white cursor-pointer"
                >
                  {overrideCmdCopied ? 'הועתק' : 'העתק'}
                </button>
              </div>
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#8C7D70]">
            <span>להסרה מלאה מה-Mac (דורש סיסמה):</span>
            <button
              type="button"
              onClick={() =>
                void handleCopyText(uninstallCommand, setUninstallCopied)
              }
              className="inline-flex min-h-11 min-w-11 max-w-full items-center gap-1 rounded-lg px-2 py-1.5 text-start font-medium text-[#6B4423] hover:bg-white/70 cursor-pointer"
            >
              <code dir="ltr" className="break-all">
                {uninstallCommand}
              </code>
              <span className="shrink-0">{uninstallCopied ? '✓' : ''}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#E2D6C5] bg-white p-3">
        <button
          type="button"
          aria-expanded={bunkerOpen}
          onClick={() => setBunkerOpen((prev) => !prev)}
          className="flex w-full min-h-11 items-center justify-between text-xs font-bold text-[#6B4423] cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>מצב בונקר (אכיפה בלתי עקיפה – גיבוי)</span>
          </span>
          {bunkerOpen ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {bunkerOpen && (
          <div className="mt-2.5 space-y-2 text-xs text-[#5E5045] leading-relaxed">
            <div className="flex items-start gap-2 rounded-lg bg-[#FAF6F0] p-2.5 border border-[#E2D6C5]/70">
              <ShieldAlert
                className="h-4 w-4 shrink-0 text-[#A65E3E] mt-0.5"
                aria-hidden="true"
              />
              <p>
                סקריפט מקומי מוגן בסיסמה מונע הסרה או שינוי שגרה בקלות. אם תרצו שכבה מערכתית ברמת Apple/שורש, הפעילו גם:
              </p>
            </div>
            <ul className="list-disc ps-4 space-y-1.5 text-xs">
              <li>
                <strong>זמן מסך מובנה של macOS (Screen Time):</strong> בהגדרות המערכת ← זמן מסך ← השבתה (Downtime) מ-
                <span dir="ltr" className="tabular-nums">
                  {draft.lock_time}
                </span>{' '}
                והגבלת אתרים ל-YouTube עם קוד נעילה שאשתך מגדירה.
              </li>
              <li>
                <strong>Cold Turkey Blocker (מצב Frozen Turkey):</strong> מאפשר לנעול את כל המחשב או את הדפדפן על פי לוח זמנים בלי אפשרות ביטול עד הבוקר.
              </li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
