import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  ExternalLink,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  cloneDefaultNotificationSettings,
  cloneDefaultSchoolTaskKeywords,
  cloneWeeklySchedule,
  DEFAULT_SETTINGS,
  ERRANDS_CAP_MAX,
  ERRANDS_CAP_MIN,
  SPRINT_CALENDAR_NAME,
} from '../../lib/constants';
import {
  formatLastUpdatedHebrew,
  formatRelativeSyncTimeHebrew,
} from '../../lib/dateUtils';
import {
  hasPartnerPassword,
  verifyNightGuardPassword,
} from '../../lib/nightGuardCrypto';
import { validateNightGuardSettings } from '../../lib/nightGuardEngine';
import { validateWeeklySchedule } from '../../lib/scheduleEngine';
import { isValidGoogleClientId } from '../../services/googleCalendarService';
import { useSprint } from '../../store/SprintContext';
import type {
  NightGuardSettings,
  NotificationSettings,
  WeeklySchedule,
} from '../../types';
import { BackupSettingsSection } from '../settings/BackupSettingsSection';
import { NotificationsSettingsSection } from '../settings/NotificationsSettingsSection';
import { SchoolTimeSettingsSection } from '../settings/SchoolTimeSettingsSection';
import { WeeklyScheduleEditor } from '../settings/WeeklyScheduleEditor';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { ClearSampleDataModal } from './ClearSampleDataModal';
import { NightGuardSettingsSection } from './NightGuardSettingsSection';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFocus?: 'general' | 'calendar' | 'night_guard';
}

function cloneNightGuard(source: NightGuardSettings): NightGuardSettings {
  return {
    ...source,
    active_days: [...source.active_days],
    blocked_domains: [...source.blocked_domains],
    blocked_apps: [...source.blocked_apps],
  };
}

export function SettingsModal({
  isOpen,
  onClose,
  initialFocus = 'general',
}: SettingsModalProps) {
  const {
    asyncState,
    settings,
    calendarSync,
    isGoogleCalendarConfigured,
    googleClientId,
    googleClientIdSource,
    userCalendars,
    actionError,
    clearActionError,
    updateSettings,
    updateNightGuardSettings,
    syncNightGuardCalendarReminder,
    removeNightGuardCalendarReminder,
    saveGoogleClientId,
    connectGoogleCalendar,
    reconnectGoogleCalendar,
    disconnectGoogleCalendar,
    syncGoogleCalendar,
    loadExampleSprint,
    hasSampleData,
    clearSampleData,
    importBackup,
    resetAllData,
  } = useSprint();

  const calendarSectionRef = useRef<HTMLElement | null>(null);
  const nightGuardSectionRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const [morningStart, setMorningStart] = useState(settings.morning_peak_start);
  const [morningEnd, setMorningEnd] = useState(settings.morning_peak_end);
  const [afternoonEnd, setAfternoonEnd] = useState(settings.afternoon_end);
  const [errandsCap, setErrandsCap] = useState(settings.daily_home_errands_cap_minutes);
  const [weeklyScheduleDraft, setWeeklyScheduleDraft] = useState<WeeklySchedule>(
    () => cloneWeeklySchedule(settings.weekly_schedule),
  );
  const [midweekMinPocket, setMidweekMinPocket] = useState(
    settings.midweek_min_pocket_minutes ?? DEFAULT_SETTINGS.midweek_min_pocket_minutes ?? 20,
  );
  const [shortcutUrl, setShortcutUrl] = useState(settings.os_focus_shortcut_url ?? '');
  const [nightGuardDraft, setNightGuardDraft] = useState<NightGuardSettings>(() =>
    cloneNightGuard(settings.night_guard),
  );
  const [notificationsDraft, setNotificationsDraft] =
    useState<NotificationSettings>(() => ({
      ...cloneDefaultNotificationSettings(),
      ...settings.notifications,
    }));
  const [schoolKeywordsDraft, setSchoolKeywordsDraft] = useState<string[]>(() =>
    settings.school_task_keywords
      ? [...settings.school_task_keywords]
      : cloneDefaultSchoolTaskKeywords(),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [clearSampleModalOpen, setClearSampleModalOpen] = useState(false);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [resetPasswordError, setResetPasswordError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [clientIdInput, setClientIdInput] = useState(googleClientId);
  const [showClientConfig, setShowClientConfig] = useState(!isGoogleCalendarConfigured);
  const [guideOpen, setGuideOpen] = useState(!isGoogleCalendarConfigured);
  const [clientIdFeedback, setClientIdFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [originCopied, setOriginCopied] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const currentOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://orilv30-beep.github.io';

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setMorningStart(settings.morning_peak_start);
    setMorningEnd(settings.morning_peak_end);
    setAfternoonEnd(settings.afternoon_end);
    setErrandsCap(settings.daily_home_errands_cap_minutes);
    setWeeklyScheduleDraft(cloneWeeklySchedule(settings.weekly_schedule));
    setMidweekMinPocket(
      settings.midweek_min_pocket_minutes ?? DEFAULT_SETTINGS.midweek_min_pocket_minutes ?? 20,
    );
    setShortcutUrl(settings.os_focus_shortcut_url ?? '');
    setNightGuardDraft(cloneNightGuard(settings.night_guard));
    setNotificationsDraft({
      ...cloneDefaultNotificationSettings(),
      ...settings.notifications,
    });
    setSchoolKeywordsDraft(
      settings.school_task_keywords
        ? [...settings.school_task_keywords]
        : cloneDefaultSchoolTaskKeywords(),
    );
    setFormError(null);
    setConfirmReset(false);
    setClearSampleModalOpen(false);
    setResetPasswordInput('');
    setResetPasswordError(null);
    setClientIdInput(googleClientId);
    setClientIdFeedback(null);
    setShowClientConfig(!isGoogleCalendarConfigured || initialFocus === 'calendar');
    setGuideOpen(!isGoogleCalendarConfigured);
  }, [isOpen, settings, googleClientId, isGoogleCalendarConfigured, initialFocus]);

  useEffect(() => {
    if (!isOpen) return;
    setNightGuardDraft((prev) =>
      prev.google_calendar_event_id === settings.night_guard.google_calendar_event_id
        ? prev
        : {
            ...prev,
            google_calendar_event_id: settings.night_guard.google_calendar_event_id,
          },
    );
  }, [isOpen, settings.night_guard.google_calendar_event_id]);

  useEffect(() => {
    if (!isOpen) return;
    if (initialFocus === 'calendar') {
      const timer = window.setTimeout(() => {
        calendarSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      }, 80);
      return () => window.clearTimeout(timer);
    }
    if (initialFocus === 'night_guard') {
      const timer = window.setTimeout(() => {
        nightGuardSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 80);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, initialFocus]);

  const handleSave = async () => {
    if (morningStart >= morningEnd) {
      setFormError('שעת סיום שיא הבוקר חייבת להיות מאוחרת משעת ההתחלה.');
      return;
    }
    if (morningEnd > afternoonEnd) {
      setFormError('שעת סיום יום העבודה חייבת להיות מאוחרת או שווה לסיום חלון הבוקר.');
      return;
    }
    const scheduleError = validateWeeklySchedule(weeklyScheduleDraft);
    if (scheduleError) {
      setFormError(scheduleError);
      return;
    }
    const nightError = validateNightGuardSettings(nightGuardDraft);
    if (nightError) {
      setFormError(nightError);
      return;
    }
    const clampedCap = Math.max(ERRANDS_CAP_MIN, Math.min(ERRANDS_CAP_MAX, errandsCap));
    const clampedMidweekMin = Math.max(10, Math.min(90, Math.round(midweekMinPocket || 20)));
    setSaving(true);
    try {
      await updateSettings({
        morning_peak_start: morningStart,
        morning_peak_end: morningEnd,
        afternoon_end: afternoonEnd,
        daily_home_errands_cap_minutes: clampedCap,
        weekly_schedule: weeklyScheduleDraft,
        midweek_min_pocket_minutes: clampedMidweekMin,
        os_focus_shortcut_url: shortcutUrl.trim(),
        night_guard: nightGuardDraft,
        notifications: notificationsDraft,
        school_task_keywords: schoolKeywordsDraft,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNightGuardCalendar = async () => {
    const nightError = validateNightGuardSettings(nightGuardDraft);
    if (nightError) {
      setFormError(nightError);
      return;
    }
    setFormError(null);
    await updateNightGuardSettings(nightGuardDraft);
    await syncNightGuardCalendarReminder();
  };

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(currentOrigin);
      setOriginCopied(true);
      window.setTimeout(() => setOriginCopied(false), 2000);
    } catch {
      setClientIdFeedback({
        type: 'error',
        text: `העתק ידנית את כתובת המקור: ${currentOrigin}`,
      });
    }
  };

  const handleSaveClientId = () => {
    try {
      saveGoogleClientId(clientIdInput);
      const trimmed = clientIdInput.trim();
      setClientIdFeedback({
        type: 'success',
        text: trimmed
          ? 'מזהה הלקוח נשמר בדפדפן בהצלחה.'
          : 'מזהה הלקוח המקומי הוסר.',
      });
    } catch (error) {
      setClientIdFeedback({
        type: 'error',
        text:
          error instanceof Error ? error.message : 'שגיאה בשמירת מזהה הלקוח.',
      });
    }
  };

  const handleConnectWithClientId = async () => {
    const trimmed = clientIdInput.trim();
    if (!trimmed) {
      setClientIdFeedback({
        type: 'error',
        text: 'יש להזין מזהה לקוח (Client ID) לפני ההתחברות.',
      });
      return;
    }
    try {
      saveGoogleClientId(trimmed);
      setClientIdFeedback(null);
    } catch (error) {
      setClientIdFeedback({
        type: 'error',
        text:
          error instanceof Error ? error.message : 'מזהה הלקוח אינו תקין.',
      });
      return;
    }

    setConnecting(true);
    try {
      await connectGoogleCalendar();
    } finally {
      setConnecting(false);
    }
  };

  const handleNotificationsChange = (next: NotificationSettings) => {
    setNotificationsDraft(next);
    void updateSettings({ notifications: next });
  };

  const handleDirectConnect = async () => {
    clearActionError();
    setClientIdFeedback(null);
    setConnecting(true);
    try {
      if (calendarSync.status === 'needs_reconnect') {
        await reconnectGoogleCalendar();
      } else {
        await connectGoogleCalendar();
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleClearCustomClientId = () => {
    saveGoogleClientId('');
    setClientIdInput(googleClientIdSource === 'env' ? googleClientId : '');
    setClientIdFeedback({
      type: 'success',
      text: 'המזהה המקומי הוסר.',
    });
  };

  const handleToggleCalendarSelection = async (calendarId: string, isPrimary: boolean) => {
    const primaryCal = userCalendars.find((c) => c.primary);
    const normalizedSelected = new Set(
      settings.selected_calendar_ids.map((id) =>
        id === 'primary' && primaryCal ? primaryCal.id : id,
      ),
    );
    const targetId = isPrimary && primaryCal ? primaryCal.id : calendarId;

    if (normalizedSelected.has(targetId)) {
      if (normalizedSelected.size <= 1) {
        setClientIdFeedback({
          type: 'error',
          text: 'יש להשאיר לפחות יומן אחד מסומן לקריאת אילוצים.',
        });
        return;
      }
      normalizedSelected.delete(targetId);
    } else {
      normalizedSelected.add(targetId);
    }

    setClientIdFeedback(null);
    await updateSettings({
      selected_calendar_ids: Array.from(normalizedSelected),
    });
    void syncGoogleCalendar();
  };

  const trimmedClientInput = clientIdInput.trim();
  const isDirtyClientId = trimmedClientInput !== googleClientId;
  const activeWriteCalendarName =
    settings.write_calendar_id === 'primary'
      ? 'יומן ראשי'
      : userCalendars.find((c) => c.id === settings.write_calendar_id)?.summary ??
        SPRINT_CALENDAR_NAME;

  const selectableCalendars = userCalendars.filter(
    (c) =>
      !settings.write_calendar_id ||
      settings.write_calendar_id === 'primary' ||
      c.id !== settings.write_calendar_id,
  );

  const displayedCalendarError =
    calendarSync.error_message ||
    (calendarSync.status !== 'synced' ? actionError : null);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="הגדרות מערכת ויומן"
      subtitle="חלונות אנרגיה, תקרת סידורים, סנכרון Google Calendar וניהול נתונים"
      size="md"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            ביטול
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void handleSave()}>
            שמור הגדרות
          </Button>
        </div>
      }
    >
      <div className="space-y-5 text-start">
        {formError && (
          <p className="rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] px-3 py-2 text-xs font-medium text-[#8E2F21]">
            {formError}
          </p>
        )}

        <section className="space-y-3 rounded-xl border border-[#E2D6C5] bg-white p-2.5 sm:p-3.5">
          <h3 className="text-sm font-bold text-[#2E241C]">חלונות אנרגיה ותקרת סידורים</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <label className="block space-y-1 min-w-0">
              <span className="block text-xs font-medium text-[#5E5045]">תחילת בוקר</span>
              <input
                type="time"
                dir="ltr"
                value={morningStart}
                onChange={(e) => setMorningStart(e.target.value)}
                className="w-full min-w-0 max-w-full h-11 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-sm text-[#2E241C] tabular-nums"
              />
            </label>
            <label className="block space-y-1 min-w-0">
              <span className="block text-xs font-medium text-[#5E5045]">סיום בוקר</span>
              <input
                type="time"
                dir="ltr"
                value={morningEnd}
                onChange={(e) => setMorningEnd(e.target.value)}
                className="w-full min-w-0 max-w-full h-11 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-sm text-[#2E241C] tabular-nums"
              />
            </label>
            <label className="block space-y-1 min-w-0">
              <span className="block text-xs font-medium text-[#5E5045]">סיום יום</span>
              <input
                type="time"
                dir="ltr"
                value={afternoonEnd}
                onChange={(e) => setAfternoonEnd(e.target.value)}
                className="w-full min-w-0 max-w-full h-11 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2.5 text-sm text-[#2E241C] tabular-nums"
              />
            </label>
          </div>

          <label className="block space-y-1 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#5E5045]">תקרת בית וסידורים ליום:</span>
              <span className="font-bold text-[#6B4423]">
                <span dir="ltr" className="tabular-nums">
                  {errandsCap}
                </span>{' '}
                דק&apos;
              </span>
            </div>
            <input
              type="range"
              min={ERRANDS_CAP_MIN}
              max={ERRANDS_CAP_MAX}
              step={5}
              value={errandsCap}
              onChange={(e) => setErrandsCap(Number(e.target.value))}
              className="w-full accent-[#6B4423]"
            />
          </label>

          <div className="rounded-lg border border-[#E2D6C5] bg-[#FAF6F0]/70 p-2 sm:p-2.5">
            <WeeklyScheduleEditor
              schedule={weeklyScheduleDraft}
              onChange={setWeeklyScheduleDraft}
              minPocketMinutes={midweekMinPocket}
              onMinPocketMinutesChange={setMidweekMinPocket}
            />
          </div>

          <label className="block space-y-1 pt-1 min-w-0">
            <span className="text-xs font-medium text-[#5E5045]">
              קיצור דרך להפעלת Focus במערכת ההפעלה (אופציונלי)
            </span>
            <input
              type="text"
              inputMode="url"
              dir="ltr"
              value={shortcutUrl}
              onChange={(e) => setShortcutUrl(e.target.value)}
              placeholder="shortcuts://run-shortcut?name=Focus"
              className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-3 text-xs sm:text-sm text-[#2E241C] placeholder:text-[#8C7D70]"
            />
          </label>
        </section>

        <section className="rounded-xl border border-[#E2D6C5] bg-white p-2.5 sm:p-3.5">
          <SchoolTimeSettingsSection
            keywords={schoolKeywordsDraft}
            onChange={setSchoolKeywordsDraft}
          />
        </section>

        <section
          ref={nightGuardSectionRef}
          className="rounded-xl border border-[#E2D6C5] bg-white p-2.5 sm:p-3.5"
        >
          <NightGuardSettingsSection
            draft={nightGuardDraft}
            savedConfig={settings.night_guard}
            isModalOpen={isOpen}
            onChange={setNightGuardDraft}
            isCalendarConnected={calendarSync.status === 'synced'}
            onSyncCalendarReminder={handleSyncNightGuardCalendar}
            onRemoveCalendarReminder={removeNightGuardCalendarReminder}
          />
        </section>

        <section
          ref={calendarSectionRef}
          className="space-y-3 rounded-xl border border-[#E2D6C5] bg-white p-2.5 sm:p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#2E241C]">
              <Calendar className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
              <span className="min-w-0 break-words">חיבור Google Calendar</span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                calendarSync.status === 'synced'
                  ? 'bg-[#EEF4E8] text-[#4A6B42]'
                  : calendarSync.status === 'needs_reconnect'
                    ? 'bg-[#FBF4EA] text-[#9E5A1E]'
                    : calendarSync.status === 'error'
                      ? 'bg-[#FDF2F0] text-[#B44332]'
                      : !isGoogleCalendarConfigured
                        ? 'bg-[#FDF6EC] text-[#6B4423]'
                        : 'bg-[#F4EFE6] text-[#5E5045]'
              }`}
            >
              {calendarSync.status === 'synced'
                ? 'מחובר ומסונכרן'
                : calendarSync.status === 'syncing'
                  ? 'מסנכרן...'
                  : calendarSync.status === 'needs_reconnect'
                    ? 'נדרש חיבור מחדש'
                    : calendarSync.status === 'error'
                      ? 'שגיאה'
                      : !isGoogleCalendarConfigured
                        ? 'ממתין להגדרה'
                        : 'לא מחובר'}
            </span>
          </div>

          <p className="text-xs text-[#8C7D70]">
            {calendarSync.status === 'needs_reconnect' || calendarSync.is_using_cache
              ? formatLastUpdatedHebrew(calendarSync.last_synced_at) ||
                `מצב סנכרון: ${formatRelativeSyncTimeHebrew(calendarSync.last_synced_at)}`
              : `מצב סנכרון: ${formatRelativeSyncTimeHebrew(calendarSync.last_synced_at)}`}
          </p>

          {displayedCalendarError && (
            <p
              role="alert"
              className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-2 text-xs text-[#8E2F21]"
            >
              {displayedCalendarError}
            </p>
          )}

          {clientIdFeedback && (
            <p
              role={clientIdFeedback.type === 'error' ? 'alert' : 'status'}
              className={`rounded-lg border px-2.5 py-2 text-xs ${
                clientIdFeedback.type === 'error'
                  ? 'border-[#E5B8B0] bg-[#FDF2F0] text-[#8E2F21]'
                  : 'border-[#C5D4BC] bg-[#EEF4E8] text-[#3E5C37]'
              }`}
            >
              {clientIdFeedback.text}
            </p>
          )}

          {calendarSync.status === 'synced' ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-3 py-2 text-xs text-[#5E5045]">
                <span>יומן כתיבת בלוקים: </span>
                <span className="font-semibold text-[#2E241C]">
                  {activeWriteCalendarName}
                </span>
              </div>

              {selectableCalendars.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#2E241C]">
                    יומנים שייקראו כזמן תפוס:
                  </p>
                  <div className="max-h-36 overflow-y-auto space-y-1 rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] p-2">
                    {selectableCalendars.map((cal) => {
                      const isChecked =
                        settings.selected_calendar_ids.includes(cal.id) ||
                        (cal.primary &&
                          settings.selected_calendar_ids.includes('primary'));
                      return (
                        <label
                          key={cal.id}
                          className="flex min-h-11 items-center gap-2.5 rounded-md px-2 py-1.5 text-xs text-[#2E241C] hover:bg-white cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              void handleToggleCalendarSelection(cal.id, cal.primary)
                            }
                            className="h-4 w-4 rounded accent-[#6B4423]"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {cal.summary}
                            {cal.primary ? ' (ראשי)' : ''}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void syncGoogleCalendar()}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>סנכרן עכשיו</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => disconnectGoogleCalendar()}
                >
                  נתק יומן
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {isGoogleCalendarConfigured && !isDirtyClientId && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={connecting}
                  onClick={() => void handleDirectConnect()}
                >
                  {calendarSync.status === 'needs_reconnect' ? (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {calendarSync.status === 'needs_reconnect'
                      ? 'התחבר מחדש ליומן'
                      : 'חבר Google Calendar'}
                  </span>
                </Button>
              )}

              {calendarSync.status === 'needs_reconnect' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => disconnectGoogleCalendar()}
                >
                  נתק יומן
                </Button>
              )}

              {isGoogleCalendarConfigured && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowClientConfig((prev) => !prev)}
                >
                  <span>הגדרת מזהה לקוח</span>
                  {showClientConfig ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </Button>
              )}
            </div>
          )}

          {showClientConfig && calendarSync.status !== 'synced' && (
            <div className="space-y-3 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-2.5 sm:p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#2E241C]">
                  מזהה לקוח Google OAuth (Client ID)
                </span>
                {googleClientIdSource === 'env' && (
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-[#5E5045] border border-[#E2D6C5]">
                    מוגדר מהשרת (ניתן לדרוס מקומית)
                  </span>
                )}
                {googleClientIdSource === 'custom' && (
                  <button
                    type="button"
                    onClick={handleClearCustomClientId}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2.5 text-xs font-medium text-[#8C7D70] hover:bg-white hover:text-[#B44332] cursor-pointer"
                  >
                    נקה
                  </button>
                )}
              </div>

              <input
                type="text"
                dir="ltr"
                value={clientIdInput}
                onChange={(e) => {
                  setClientIdInput(e.target.value);
                  if (clientIdFeedback) setClientIdFeedback(null);
                }}
                placeholder="1234567890-xxxx.apps.googleusercontent.com"
                aria-label="מזהה לקוח Google OAuth"
                className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2.5 text-xs text-[#2E241C] placeholder:text-[#8C7D70]"
              />

              {trimmedClientInput.length > 0 &&
                !isValidGoogleClientId(trimmedClientInput) && (
                  <p className="text-xs text-[#B44332]">
                    המזהה צריך להסתיים ב-<span dir="ltr">.apps.googleusercontent.com</span>
                  </p>
                )}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSaveClientId}
                >
                  <span>שמור מזהה לקוח</span>
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={connecting}
                  onClick={() => void handleConnectWithClientId()}
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>שמור וחבר יומן</span>
                </Button>
              </div>

              <div className="border-t border-[#E2D6C5] pt-2.5">
                <button
                  type="button"
                  aria-expanded={guideOpen}
                  onClick={() => setGuideOpen((prev) => !prev)}
                  className="flex w-full min-h-11 items-center justify-between text-xs font-bold text-[#6B4423] cursor-pointer"
                >
                  <span>מדריך הגדרה מהיר (2 דקות)</span>
                  {guideOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                {guideOpen && (
                  <div className="mt-2.5 space-y-2.5 text-xs text-[#5E5045] leading-relaxed">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2D6C5] bg-white px-2.5 py-1.5">
                      <code
                        dir="ltr"
                        className="text-xs font-medium text-[#2E241C] break-all"
                      >
                        {currentOrigin}
                      </code>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleCopyOrigin()}
                      >
                        {originCopied ? (
                          <Check
                            className="h-3.5 w-3.5 text-[#4A6B42]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{originCopied ? 'הועתק' : 'העתק כתובת מקור'}</span>
                      </Button>
                    </div>

                    <ol className="list-decimal ps-4 space-y-1.5">
                      <li>
                        ב-
                        <a
                          href="https://console.cloud.google.com/apis/credentials"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-1 -my-2.5 py-2.5 px-1 font-semibold text-[#6B4423] underline underline-offset-2"
                        >
                          <span>Google Cloud Console</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                        , צור פרויקט והפעל את <strong>Google Calendar API</strong> תחת{' '}
                        <code
                          dir="ltr"
                          className="inline-block max-w-full break-words whitespace-normal rounded border border-[#E2D6C5] bg-white px-1 py-0.5 text-xs"
                        >
                          APIs &amp; Services → Library
                        </code>
                        .
                      </li>
                      <li>
                        תחת{' '}
                        <code
                          dir="ltr"
                          className="inline-block max-w-full break-words whitespace-normal rounded border border-[#E2D6C5] bg-white px-1 py-0.5 text-xs"
                        >
                          Google Auth platform → Audience
                        </code>{' '}
                        (או{' '}
                        <code
                          dir="ltr"
                          className="inline-block max-w-full break-words whitespace-normal rounded border border-[#E2D6C5] bg-white px-1 py-0.5 text-xs"
                        >
                          OAuth consent screen
                        </code>
                        ), בחר{' '}
                        <code
                          dir="ltr"
                          className="inline-block max-w-full break-words whitespace-normal rounded border border-[#E2D6C5] bg-white px-1 py-0.5 text-xs"
                        >
                          External
                        </code>{' '}
                        והוסף את כתובת ה-Gmail שלך תחת <strong>Test users</strong>.
                      </li>
                      <li>
                        תחת{' '}
                        <code
                          dir="ltr"
                          className="inline-block max-w-full break-words whitespace-normal rounded border border-[#E2D6C5] bg-white px-1 py-0.5 text-xs"
                        >
                          Credentials → Create Credentials → OAuth client ID
                        </code>
                        , בחר <strong>Web application</strong>, והוסף את כתובת המקור שהעתקת תחת{' '}
                        <strong>Authorized JavaScript origins</strong>.
                      </li>
                      <li>
                        העתק את ה-<strong>Client ID</strong> (מסתיים ב-
                        <code
                          dir="ltr"
                          className="inline-block max-w-full break-words whitespace-normal rounded border border-[#E2D6C5] bg-white px-1 py-0.5 text-xs"
                        >
                          .apps.googleusercontent.com
                        </code>
                        ), הדבק בשדה למעלה ולחץ <strong>&quot;שמור וחבר יומן&quot;</strong>.
                      </li>
                    </ol>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-[#E2D6C5] bg-white p-2.5 sm:p-3.5">
          <NotificationsSettingsSection
            draft={notificationsDraft}
            weeklySchedule={weeklyScheduleDraft}
            nightGuard={nightGuardDraft}
            onChange={handleNotificationsChange}
          />
        </section>

        <section className="rounded-xl border border-[#E2D6C5] bg-white p-2.5 sm:p-3.5">
          <BackupSettingsSection
            snapshot={asyncState.data}
            onImportBackup={async (payload) => {
              await importBackup(payload);
              const imported = payload.snapshot.settings;
              setMorningStart(imported.morning_peak_start);
              setMorningEnd(imported.morning_peak_end);
              setAfternoonEnd(imported.afternoon_end);
              setErrandsCap(imported.daily_home_errands_cap_minutes);
              setWeeklyScheduleDraft(cloneWeeklySchedule(imported.weekly_schedule));
              setMidweekMinPocket(
                imported.midweek_min_pocket_minutes ??
                  DEFAULT_SETTINGS.midweek_min_pocket_minutes ??
                  20,
              );
              setShortcutUrl(imported.os_focus_shortcut_url ?? '');
              setNightGuardDraft(cloneNightGuard(imported.night_guard));
              setNotificationsDraft({
                ...cloneDefaultNotificationSettings(),
                ...imported.notifications,
              });
              setSchoolKeywordsDraft(
                imported.school_task_keywords
                  ? [...imported.school_task_keywords]
                  : cloneDefaultSchoolTaskKeywords(),
              );
            }}
          />
        </section>

        <section className="space-y-2.5 rounded-xl border border-[#E2D6C5] bg-white p-2.5 sm:p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#2E241C]">
              <Database className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
              <span className="min-w-0 break-words">ניהול נתונים ואחסון</span>
            </div>
            <span className="text-xs text-[#8C7D70]">
              אחסון מקומי בדפדפן
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void loadExampleSprint();
                onClose();
              }}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>טען ספרינט לדוגמה</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              disabled={!hasSampleData}
              onClick={() => setClearSampleModalOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5 text-[#7A541F]" aria-hidden="true" />
              <span>נקה נתוני דוגמה</span>
            </Button>

            {!confirmReset ? (
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
                <Trash2 className="h-3.5 w-3.5 text-[#B44332]" aria-hidden="true" />
                <span className="text-[#B44332]">איפוס כל הנתונים</span>
              </Button>
            ) : (
              <div className="w-full space-y-2 rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] p-2.5">
                {hasPartnerPassword(settings.night_guard) && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-[#8E2F21]">
                      איפוס הנתונים דורש סיסמת שותף כדי למנוע עקיפה של שומר הלילה:
                    </p>
                    <input
                      type="password"
                      dir="ltr"
                      value={resetPasswordInput}
                      onChange={(e) => {
                        setResetPasswordInput(e.target.value);
                        if (resetPasswordError) setResetPasswordError(null);
                      }}
                      placeholder="הזן סיסמת שותף..."
                      aria-label="סיסמת שותף לאישור איפוס נתונים"
                      className="w-full min-w-0 max-w-full h-10 sm:h-9 rounded-lg border border-[#E5B8B0] bg-white px-2.5 text-xs text-[#2E241C]"
                    />
                    {resetPasswordError && (
                      <p role="alert" className="text-xs font-medium text-[#8E2F21]">
                        {resetPasswordError}
                      </p>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      if (hasPartnerPassword(settings.night_guard)) {
                        const valid = verifyNightGuardPassword(
                          resetPasswordInput,
                          settings.night_guard.override_password_salt,
                          settings.night_guard.override_password_hash,
                        );
                        if (!valid) {
                          setResetPasswordError('סיסמת השותף שגויה.');
                          return;
                        }
                      }
                      void resetAllData();
                      setConfirmReset(false);
                      setResetPasswordInput('');
                      setResetPasswordError(null);
                      onClose();
                    }}
                  >
                    אשר מחיקה מלאה
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setConfirmReset(false);
                      setResetPasswordInput('');
                      setResetPasswordError(null);
                    }}
                  >
                    בטל
                  </Button>
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-start border-t border-[#E2D6C5] pt-2">
          <a
            href={`${import.meta.env.BASE_URL}privacy.html`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium text-[#6B4423] underline underline-offset-2 hover:bg-[#FAF6F0] hover:text-[#523319]"
          >
            <span>מדיניות פרטיות</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>

      <ClearSampleDataModal
        isOpen={clearSampleModalOpen}
        onClose={() => setClearSampleModalOpen(false)}
        onConfirm={clearSampleData}
      />
    </Modal>
  );
}
