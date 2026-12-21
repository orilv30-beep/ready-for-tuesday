import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudOff,
  CloudUpload,
  Copy,
  Database,
  ExternalLink,
  Moon,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  formatBlocksUploadedMessage,
  getUnsyncedScheduledTasks,
} from '../../lib/calendarSyncHelpers';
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
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ClearSampleDataModal } from './ClearSampleDataModal';
import { NightGuardSettingsSection } from './NightGuardSettingsSection';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFocus?: 'general' | 'calendar' | 'focus' | 'night_guard';
}

type SettingsTab = 'schedule' | 'sync' | 'focus' | 'night' | 'data';

const SETTINGS_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: typeof Clock;
}> = [
  { id: 'schedule', label: 'לו"ז ושעות', icon: Clock },
  { id: 'sync', label: 'יומן וסנכרון', icon: Cloud },
  { id: 'focus', label: 'פוקוס והתראות', icon: Bell },
  { id: 'night', label: 'שומר לילה', icon: Moon },
  { id: 'data', label: 'נתונים', icon: Database },
];

function mapInitialFocusToTab(
  focus: SettingsModalProps['initialFocus'],
): SettingsTab {
  switch (focus) {
    case 'calendar':
      return 'sync';
    case 'focus':
      return 'focus';
    case 'night_guard':
      return 'night';
    default:
      return 'schedule';
  }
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
    tasks,
    calendarSync,
    hasCalendarConnectionHistory,
    cloudSync,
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
    reconnectForCloudSync,
    disconnectGoogleCalendar,
    syncGoogleCalendar,
    uploadUnsyncedBlocks,
    syncWeeklyCalendarReminders,
    removeWeeklyCalendarReminders,
    syncCloudNow,
    loadExampleSprint,
    hasSampleData,
    clearSampleData,
    importBackup,
    resetAllData,
  } = useSprint();

  const wasOpenRef = useRef(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    mapInitialFocusToTab(initialFocus),
  );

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
  const [focusPauseOnLeave, setFocusPauseOnLeave] = useState(
    Boolean(settings.focus_pause_on_leave),
  );
  const [focusKeepAwake, setFocusKeepAwake] = useState(
    settings.focus_keep_screen_awake !== false,
  );
  const [focusSoundEnabled, setFocusSoundEnabled] = useState(
    settings.focus_sound_enabled !== false,
  );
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
  const [cloudBusy, setCloudBusy] = useState(false);
  const [uploadingBlocks, setUploadingBlocks] = useState(false);
  const [uploadBlocksFeedback, setUploadBlocksFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [weeklyRemindersBusy, setWeeklyRemindersBusy] = useState(false);
  const [weeklyRemindersStatus, setWeeklyRemindersStatus] = useState<
    'idle' | 'synced' | 'disconnected' | 'error'
  >('idle');
  const [weeklyRemindersFeedback, setWeeklyRemindersFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const unsyncedBlocksCount = useMemo(
    () => getUnsyncedScheduledTasks(tasks, new Date()).length,
    [tasks],
  );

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
    setActiveTab(mapInitialFocusToTab(initialFocus));
    setMorningStart(settings.morning_peak_start);
    setMorningEnd(settings.morning_peak_end);
    setAfternoonEnd(settings.afternoon_end);
    setErrandsCap(settings.daily_home_errands_cap_minutes);
    setWeeklyScheduleDraft(cloneWeeklySchedule(settings.weekly_schedule));
    setMidweekMinPocket(
      settings.midweek_min_pocket_minutes ?? DEFAULT_SETTINGS.midweek_min_pocket_minutes ?? 20,
    );
    setShortcutUrl(settings.os_focus_shortcut_url ?? '');
    setFocusPauseOnLeave(Boolean(settings.focus_pause_on_leave));
    setFocusKeepAwake(settings.focus_keep_screen_awake !== false);
    setFocusSoundEnabled(settings.focus_sound_enabled !== false);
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
    setUploadBlocksFeedback(null);
    setWeeklyRemindersStatus('idle');
    setWeeklyRemindersFeedback(null);
    setShowClientConfig(!isGoogleCalendarConfigured);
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

  const handleSave = async () => {
    if (morningStart >= morningEnd) {
      setActiveTab('schedule');
      setFormError('שעת סיום שיא הבוקר חייבת להיות מאוחרת משעת ההתחלה.');
      return;
    }
    if (morningEnd > afternoonEnd) {
      setActiveTab('schedule');
      setFormError('שעת סיום יום העבודה חייבת להיות מאוחרת או שווה לסיום חלון הבוקר.');
      return;
    }
    const scheduleError = validateWeeklySchedule(weeklyScheduleDraft);
    if (scheduleError) {
      setActiveTab('schedule');
      setFormError(scheduleError);
      return;
    }
    const nightError = validateNightGuardSettings(nightGuardDraft);
    if (nightError) {
      setActiveTab('night');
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
        focus_pause_on_leave: focusPauseOnLeave,
        focus_keep_screen_awake: focusKeepAwake,
        focus_sound_enabled: focusSoundEnabled,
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

  const handleUploadUnsyncedBlocks = async () => {
    setUploadingBlocks(true);
    setUploadBlocksFeedback(null);
    try {
      const result = await uploadUnsyncedBlocks();
      if (result.uploaded > 0 && result.failed === 0) {
        setUploadBlocksFeedback({
          type: 'success',
          text: formatBlocksUploadedMessage(result.uploaded),
        });
      } else if (result.uploaded > 0 && result.failed > 0) {
        setUploadBlocksFeedback({
          type: 'error',
          text: `${formatBlocksUploadedMessage(result.uploaded)}, אך ${result.failed} בלוקים לא סונכרנו.`,
        });
      } else if (result.failed > 0) {
        setUploadBlocksFeedback({
          type: 'error',
          text: 'לא הצלחנו להעלות את הלו"ז ליומן. ודא שהחיבור פעיל ונסה שוב.',
        });
      }
    } finally {
      setUploadingBlocks(false);
    }
  };

  const handleToggleWeeklyCalendarReminders = async (enabled: boolean) => {
    const next: NotificationSettings = {
      ...notificationsDraft,
      calendar_weekly_reminders: enabled,
    };
    setNotificationsDraft(next);
    await updateSettings({ notifications: next });

    setWeeklyRemindersBusy(true);
    setWeeklyRemindersFeedback(null);
    try {
      if (enabled) {
        const res = await syncWeeklyCalendarReminders();
        if (res.ok) {
          setWeeklyRemindersStatus('synced');
          setWeeklyRemindersFeedback({
            type: 'success',
            text: 'התזכורות השבועיות סונכרנו ליומן בהצלחה.',
          });
        } else if (res.disconnected) {
          setWeeklyRemindersStatus('disconnected');
          setWeeklyRemindersFeedback({
            type: 'info',
            text: 'היומן לא מחובר כרגע. התחבר ל-Google Calendar ולחץ "סנכרן תזכורות".',
          });
        } else {
          setWeeklyRemindersStatus('error');
          setWeeklyRemindersFeedback({
            type: 'error',
            text: res.error ?? 'לא הצלחנו לסנכרן את התזכורות השבועיות.',
          });
        }
      } else {
        const res = await removeWeeklyCalendarReminders();
        if (res.ok) {
          setWeeklyRemindersStatus('idle');
          setWeeklyRemindersFeedback({
            type: 'info',
            text: 'התזכורות השבועיות הוסרו מהיומן.',
          });
        } else if (res.disconnected) {
          setWeeklyRemindersStatus('disconnected');
          setWeeklyRemindersFeedback({
            type: 'info',
            text: 'התזכורות כובו באפליקציה. כדי להסיר אירועים קיימים מהיומן, התחבר ל-Google Calendar.',
          });
        } else {
          setWeeklyRemindersStatus('error');
          setWeeklyRemindersFeedback({
            type: 'error',
            text: res.error ?? 'לא הצלחנו להסיר את התזכורות השבועיות מהיומן.',
          });
        }
      }
    } finally {
      setWeeklyRemindersBusy(false);
    }
  };

  const handleSyncWeeklyRemindersNow = async () => {
    setWeeklyRemindersBusy(true);
    setWeeklyRemindersFeedback(null);
    try {
      if (!notificationsDraft.calendar_weekly_reminders) {
        const next: NotificationSettings = {
          ...notificationsDraft,
          calendar_weekly_reminders: true,
        };
        setNotificationsDraft(next);
        await updateSettings({ notifications: next });
      }
      const res = await syncWeeklyCalendarReminders();
      if (res.ok) {
        setWeeklyRemindersStatus('synced');
        setWeeklyRemindersFeedback({
          type: 'success',
          text: 'התזכורות השבועיות סונכרנו ליומן בהצלחה.',
        });
      } else if (res.disconnected) {
        setWeeklyRemindersStatus('disconnected');
        setWeeklyRemindersFeedback({
          type: 'info',
          text: 'לא מחובר ליומן — יש להתחבר ל-Google Calendar לפני סנכרון התזכורות.',
        });
      } else {
        setWeeklyRemindersStatus('error');
        setWeeklyRemindersFeedback({
          type: 'error',
          text: res.error ?? 'לא הצלחנו לסנכרן את התזכורות השבועיות.',
        });
      }
    } finally {
      setWeeklyRemindersBusy(false);
    }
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
      title="הגדרות"
      subtitle="ארגנו את ההגדרות לפי קטגוריות כדי שיהיה נוח למצוא כל דבר"
      size="lg"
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
      <div className="space-y-4 text-start">
        <div
          role="tablist"
          aria-label="קטגוריות הגדרות"
          className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
        >
          {SETTINGS_TABS.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={[
                  'inline-flex min-h-11 sm:min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap',
                  isSelected
                    ? 'border-[#6B4423] bg-[#6B4423] text-white shadow-xs'
                    : 'border-[#E2D6C5] bg-white text-[#5E5045] hover:bg-[#F3EBDC]',
                ].join(' ')}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {formError && (
          <p className="rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] px-3 py-2 text-xs font-medium text-[#8E2F21]">
            {formError}
          </p>
        )}

        {activeTab === 'schedule' && (
          <div className="space-y-4">
            <section className="space-y-3 rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-4">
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
            </section>

            <section className="rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-4">
              <SchoolTimeSettingsSection
                keywords={schoolKeywordsDraft}
                onChange={setSchoolKeywordsDraft}
              />
            </section>
          </div>
        )}

        {activeTab === 'sync' && (
          <div className="space-y-4">
            {/* Cross-device Cloud Sync (Google Drive appDataFolder) */}
            <section className="space-y-3 rounded-xl border border-[#DFCDBA] bg-[#FFFDF9] p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#2E241C]">
                  {cloudSync.status === 'needs_drive_api' ||
                  cloudSync.status === 'needs_scope' ||
                  cloudSync.status === 'error' ? (
                    <CloudOff className="h-4 w-4 shrink-0 text-[#9E5A1E]" aria-hidden="true" />
                  ) : (
                    <Cloud className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
                  )}
                  <span className="min-w-0 break-words">סנכרון בין מכשירים (Google Drive)</span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    cloudSync.status === 'synced'
                      ? 'bg-[#EEF4E8] text-[#4A6B42]'
                      : cloudSync.status === 'syncing'
                        ? 'bg-[#F3EBDC] text-[#6B4423]'
                        : cloudSync.status === 'needs_drive_api' ||
                            cloudSync.status === 'needs_scope'
                          ? 'bg-[#FBF4EA] text-[#9E5A1E]'
                          : cloudSync.status === 'error'
                            ? 'bg-[#FDF2F0] text-[#B44332]'
                            : 'bg-[#F4EFE6] text-[#5E5045]'
                  }`}
                >
                  {cloudSync.status === 'synced'
                    ? 'מסונכרן'
                    : cloudSync.status === 'syncing'
                      ? 'מסנכרן...'
                      : cloudSync.status === 'needs_drive_api'
                        ? 'דורש הפעלת API'
                        : cloudSync.status === 'needs_scope'
                          ? 'דורש אישור הרשאה'
                          : cloudSync.status === 'error'
                            ? 'שגיאה'
                            : 'לא מחובר'}
                </span>
              </div>

              <p className="text-xs text-[#5E5045] leading-relaxed">
                הספרינטים, המשימות וההגדרות נשמרים בתיקייה פרטית ומוסתרת בחשבון Google Drive שלך, כדי שתוכל לתכנן במחשב ולהמשיך בטלפון.
              </p>

              {cloudSync.last_synced_at && (
                <p className="text-xs text-[#8C7D70]">
                  סנכרון אחרון: {formatRelativeSyncTimeHebrew(cloudSync.last_synced_at)}
                </p>
              )}

              {cloudSync.error_message && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#E4BE94] bg-[#FDF6EC] px-3 py-2 text-xs text-[#7D4B1B] space-y-2"
                >
                  <p>{cloudSync.error_message}</p>
                  {cloudSync.status === 'needs_drive_api' && (
                    <a
                      href="https://console.cloud.google.com/apis/library/drive.googleapis.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg bg-[#6B4423] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#523319] transition-colors"
                    >
                      <span>פתח והפעל Google Drive API</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {cloudSync.status === 'needs_scope' && isGoogleCalendarConfigured && (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={cloudBusy}
                    onClick={() => {
                      setCloudBusy(true);
                      void reconnectForCloudSync().finally(() => setCloudBusy(false));
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>חבר מחדש לאישור סנכרון</span>
                  </Button>
                )}

                {cloudSync.status !== 'disconnected' && (
                  <Button
                    variant="outline"
                    size="sm"
                    loading={cloudBusy || cloudSync.status === 'syncing'}
                    onClick={() => {
                      setCloudBusy(true);
                      void syncCloudNow().finally(() => setCloudBusy(false));
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>סנכרן נתונים עכשיו</span>
                  </Button>
                )}
              </div>
            </section>

            {/* Google Calendar */}
            <section className="space-y-3 rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-4">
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
                      <span>סנכרן יומן עכשיו</span>
                    </Button>
                    {unsyncedBlocksCount > 0 && hasCalendarConnectionHistory && (
                      <Button
                        variant="primary"
                        size="sm"
                        loading={uploadingBlocks}
                        onClick={() => void handleUploadUnsyncedBlocks()}
                      >
                        <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          העלה לוז ליומן (
                          <span dir="ltr" className="tabular-nums">
                            {unsyncedBlocksCount}
                          </span>
                          )
                        </span>
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => disconnectGoogleCalendar()}
                    >
                      נתק Google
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
                          ? 'התחבר מחדש'
                          : 'חבר חשבון Google'}
                      </span>
                    </Button>
                  )}

                  {unsyncedBlocksCount > 0 && hasCalendarConnectionHistory && (
                    <Button
                      variant="outline"
                      size="sm"
                      loading={uploadingBlocks}
                      onClick={() => void handleUploadUnsyncedBlocks()}
                    >
                      <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        העלה לוז ליומן (
                        <span dir="ltr" className="tabular-nums">
                          {unsyncedBlocksCount}
                        </span>
                        )
                      </span>
                    </Button>
                  )}

                  {calendarSync.status === 'needs_reconnect' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => disconnectGoogleCalendar()}
                    >
                      נתק Google
                    </Button>
                  )}

                  {isGoogleCalendarConfigured && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowClientConfig((prev) => !prev)}
                    >
                      <span>מתקדם: מזהה לקוח (Client ID)</span>
                      {showClientConfig ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </Button>
                  )}
                </div>
              )}

              {uploadBlocksFeedback && (
                <p
                  role={uploadBlocksFeedback.type === 'error' ? 'alert' : 'status'}
                  aria-live="polite"
                  className={`rounded-lg border px-2.5 py-2 text-xs ${
                    uploadBlocksFeedback.type === 'error'
                      ? 'border-[#E5B8B0] bg-[#FDF2F0] text-[#8E2F21]'
                      : 'border-[#C5D4BC] bg-[#EEF4E8] text-[#3E5C37]'
                  }`}
                >
                  {uploadBlocksFeedback.text}
                </p>
              )}

              {/* Weekly Google Calendar reminders */}
              <div className="space-y-2.5 border-t border-[#E2D6C5] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm font-bold text-[#2E241C]">
                    <Bell className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
                    <span className="min-w-0 break-words">תזכורות שבועיות ביומן Google</span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      weeklyRemindersStatus === 'error'
                        ? 'bg-[#FDF2F0] text-[#B44332]'
                        : weeklyRemindersStatus === 'disconnected' ||
                            calendarSync.status !== 'synced'
                          ? 'bg-[#FBF4EA] text-[#9E5A1E]'
                          : weeklyRemindersStatus === 'synced' ||
                              notificationsDraft.calendar_weekly_reminders
                            ? 'bg-[#EEF4E8] text-[#4A6B42]'
                            : 'bg-[#F4EFE6] text-[#5E5045]'
                    }`}
                  >
                    {weeklyRemindersStatus === 'error'
                      ? 'שגיאה'
                      : weeklyRemindersStatus === 'disconnected' ||
                          calendarSync.status !== 'synced'
                        ? 'לא מחובר'
                        : weeklyRemindersStatus === 'synced' ||
                            notificationsDraft.calendar_weekly_reminders
                          ? 'מסונכרן'
                          : 'כבוי'}
                  </span>
                </div>

                <ToggleSwitch
                  checked={Boolean(notificationsDraft.calendar_weekly_reminders)}
                  disabled={weeklyRemindersBusy}
                  onChange={(checked) =>
                    void handleToggleWeeklyCalendarReminders(checked)
                  }
                  label='תזכורות שבועיות ביומן (תכנון מוצ"ש ביום שבת 20:00, סיכום ספרינט ביום שני 20:00)'
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={weeklyRemindersBusy}
                    onClick={() => void handleSyncWeeklyRemindersNow()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>סנכרן תזכורות</span>
                  </Button>
                </div>

                {weeklyRemindersFeedback && (
                  <p
                    role={
                      weeklyRemindersFeedback.type === 'error' ? 'alert' : 'status'
                    }
                    aria-live="polite"
                    className={`rounded-lg border px-2.5 py-2 text-xs ${
                      weeklyRemindersFeedback.type === 'error'
                        ? 'border-[#E5B8B0] bg-[#FDF2F0] text-[#8E2F21]'
                        : weeklyRemindersFeedback.type === 'success'
                          ? 'border-[#C5D4BC] bg-[#EEF4E8] text-[#3E5C37]'
                          : 'border-[#E4BE94] bg-[#FDF6EC] text-[#7D4B1B]'
                    }`}
                  >
                    {weeklyRemindersFeedback.text}
                  </p>
                )}

                <p className="text-xs text-[#8C7D70] leading-relaxed">
                  כדי לקבל התראה באייפון, ודא שהיומן &apos;{SPRINT_CALENDAR_NAME}&apos; מוצג ושההתראות פעילות באפליקציית היומן.
                </p>
              </div>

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
                      <span>שמור וחבר</span>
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
                              <Check className="h-3.5 w-3.5 text-[#4A6B42]" aria-hidden="true" />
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
                            , הפעל את <strong>Google Calendar API</strong> ואת <strong>Google Drive API</strong>.
                          </li>
                          <li>
                            תחת <code dir="ltr" className="rounded border border-[#E2D6C5] bg-white px-1 py-0.5 text-xs">OAuth consent screen</code>, הוסף את ה-Gmail שלך תחת <strong>Test users</strong>.
                          </li>
                          <li>
                            תחת <code dir="ltr" className="rounded border border-[#E2D6C5] bg-white px-1 py-0.5 text-xs">Credentials → OAuth client ID</code>, בחר <strong>Web application</strong> והוסף את כתובת המקור שהעתקת תחת <strong>Authorized JavaScript origins</strong>.
                          </li>
                          <li>
                            הדבק את ה-<strong>Client ID</strong> למעלה ולחץ <strong>&quot;שמור וחבר&quot;</strong>.
                          </li>
                        </ol>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'focus' && (
          <div className="space-y-4">
            <section className="space-y-3 rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-4">
              <h3 className="text-sm font-bold text-[#2E241C]">התנהגות מצב פוקוס</h3>

              <div className="space-y-2.5">
                <ToggleSwitch
                  checked={focusKeepAwake}
                  onChange={setFocusKeepAwake}
                  label="השאר מסך ער בזמן פוקוס"
                  description="מונע כיבוי אוטומטי של המסך כשהטלפון על השולחן (Wake Lock)"
                />
                <ToggleSwitch
                  checked={focusSoundEnabled}
                  onChange={setFocusSoundEnabled}
                  label="צליל עדין בסיום הטיימר"
                  description="מנגן צלצול קצר ורטט כשהזמן מגיע ל-00:00"
                />
                <ToggleSwitch
                  checked={focusPauseOnLeave}
                  onChange={setFocusPauseOnLeave}
                  label="עצור טיימר אוטומטית ביציאה מהמסך"
                  description="כבוי כברירת מחדל — כך הטיימר ממשיך לספור גם כשהמסך נכבה או כשעוברים לאפליקציה אחרת"
                />
              </div>

              <label className="block space-y-1 pt-2 border-t border-[#E8DDD0] min-w-0">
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

            <section className="rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-4">
              <NotificationsSettingsSection
                draft={notificationsDraft}
                weeklySchedule={weeklyScheduleDraft}
                nightGuard={nightGuardDraft}
                onChange={handleNotificationsChange}
              />
            </section>
          </div>
        )}

        {activeTab === 'night' && (
          <section className="rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-4">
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
        )}

        {activeTab === 'data' && (
          <div className="space-y-4">
            <section className="rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-4">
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
                  setFocusPauseOnLeave(Boolean(imported.focus_pause_on_leave));
                  setFocusKeepAwake(imported.focus_keep_screen_awake !== false);
                  setFocusSoundEnabled(imported.focus_sound_enabled !== false);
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

            <section className="space-y-2.5 rounded-xl border border-[#E2D6C5] bg-white p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#2E241C]">
                  <Database className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
                  <span className="min-w-0 break-words">ניהול נתונים ואחסון</span>
                </div>
                <span className="text-xs text-[#8C7D70]">
                  {cloudSync.status === 'synced'
                    ? 'מקומי + מגובה בענן'
                    : 'אחסון מקומי בדפדפן'}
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

            <div className="flex flex-wrap items-center justify-start pt-1">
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
        )}
      </div>

      <ClearSampleDataModal
        isOpen={clearSampleModalOpen}
        onClose={() => setClearSampleModalOpen(false)}
        onConfirm={clearSampleData}
      />
    </Modal>
  );
}
