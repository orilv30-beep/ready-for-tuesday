import { useCallback, useEffect, useState } from 'react';
import { Bell, BellRing, Info, Send, Smartphone } from 'lucide-react';
import type {
  NightGuardSettings,
  NotificationSettings,
  WeeklySchedule,
} from '../../types';
import {
  getBrowserNotificationPermission,
  isIosSafariNotStandalone,
  isNotificationApiSupported,
  type BrowserNotificationPermission,
} from '../../lib/notificationEngine';
import {
  getCurrentSubscription,
  getPushPermissionState,
  getPushWorkerUrl,
  isPushSupported,
  sendTestPush,
  subscribeToPush,
  unsubscribeFromPush,
} from '../../lib/pushClient';
import { Button } from '../ui/Button';
import { ToggleSwitch } from '../ui/ToggleSwitch';

export interface NotificationsSettingsSectionProps {
  draft: NotificationSettings;
  weeklySchedule: WeeklySchedule;
  nightGuard: NightGuardSettings;
  onChange: (next: NotificationSettings) => void;
}

const PERMISSION_LABELS: Record<
  BrowserNotificationPermission,
  { text: string; badgeClass: string }
> = {
  granted: {
    text: 'מאושר',
    badgeClass: 'bg-[#EEF4E8] text-[#4A6B42]',
  },
  denied: {
    text: 'חסום בדפדפן',
    badgeClass: 'bg-[#FDF2F0] text-[#B44332]',
  },
  default: {
    text: 'ממתין לאישור',
    badgeClass: 'bg-[#F4EFE6] text-[#5E5045]',
  },
  unsupported: {
    text: 'לא נתמך',
    badgeClass: 'bg-[#F4EFE6] text-[#8C7D70]',
  },
};

type PushUiStatus =
  | 'unsupported'
  | 'needs_home_screen'
  | 'pending'
  | 'active'
  | 'blocked';

const PUSH_STATUS_META: Record<
  PushUiStatus,
  { text: string; badgeClass: string }
> = {
  active: {
    text: 'פעיל',
    badgeClass: 'bg-[#EEF4E8] text-[#4A6B42]',
  },
  pending: {
    text: 'ממתין להפעלה',
    badgeClass: 'bg-[#F4EFE6] text-[#5E5045]',
  },
  blocked: {
    text: 'נחסם',
    badgeClass: 'bg-[#FDF2F0] text-[#B44332]',
  },
  needs_home_screen: {
    text: 'דורש הוספה למסך הבית',
    badgeClass: 'bg-[#FBF4EA] text-[#8B5A2B]',
  },
  unsupported: {
    text: 'לא נתמך',
    badgeClass: 'bg-[#F4EFE6] text-[#8C7D70]',
  },
};

export function NotificationsSettingsSection({
  draft,
  weeklySchedule,
  nightGuard,
  onChange,
}: NotificationsSettingsSectionProps) {
  const [permission, setPermission] = useState<BrowserNotificationPermission>(
    () => getBrowserNotificationPermission(),
  );
  const [permissionNote, setPermissionNote] = useState<string | null>(null);
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
  const [pushLoading, setPushLoading] = useState<
    'idle' | 'subscribe' | 'unsubscribe' | 'test'
  >('idle');
  const [pushFeedback, setPushFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const supported = isNotificationApiSupported();
  const pushSupported = isPushSupported();
  const pushWorkerUrl = getPushWorkerUrl();
  const isPushConfigured = pushWorkerUrl.length > 0;
  const iosNeedsHomeScreen = isIosSafariNotStandalone();

  const refreshPushState = useCallback(async () => {
    setPermission(getBrowserNotificationPermission());
    if (!pushSupported) {
      setPushSubscribed(false);
      return;
    }
    const existing = await getCurrentSubscription();
    setPushSubscribed(Boolean(existing));
  }, [pushSupported]);

  useEffect(() => {
    void refreshPushState();
  }, [refreshPushState]);

  const pushPermission = getPushPermissionState();
  const pushStatus: PushUiStatus = iosNeedsHomeScreen
    ? 'needs_home_screen'
    : !pushSupported
      ? 'unsupported'
      : pushPermission === 'denied'
        ? 'blocked'
        : pushSubscribed && pushPermission === 'granted'
          ? 'active'
          : 'pending';
  const pushStatusBadge = PUSH_STATUS_META[pushStatus];

  const handleSubscribePush = async () => {
    setPushFeedback(null);
    setPushLoading('subscribe');
    const result = await subscribeToPush();
    setPushLoading('idle');
    await refreshPushState();
    if (result.ok) {
      setPushFeedback({
        kind: 'success',
        text: 'התראות הפוש הופעלו בהצלחה. תקבל התראה בסיום טיימר הפוקוס גם כשהמסך נעול.',
      });
    } else {
      setPushFeedback({
        kind: 'error',
        text: result.error ?? 'הפעלת התראות הפוש נכשלה.',
      });
    }
  };

  const handleUnsubscribePush = async () => {
    setPushFeedback(null);
    setPushLoading('unsubscribe');
    const result = await unsubscribeFromPush();
    setPushLoading('idle');
    await refreshPushState();
    if (result.ok) {
      setPushFeedback({
        kind: 'success',
        text: 'התראות הפוש כובו במכשיר זה.',
      });
    } else {
      setPushFeedback({
        kind: 'error',
        text: result.error ?? 'כיבוי התראות הפוש נכשל.',
      });
    }
  };

  const handleSendTestPush = async () => {
    setPushFeedback(null);
    setPushLoading('test');
    const result = await sendTestPush();
    setPushLoading('idle');
    if (result.ok) {
      setPushFeedback({
        kind: 'success',
        text: 'התראת בדיקה תוזמנה! ניתן לנעול את המסך — ההתראה תגיע בתוך כדקה.',
      });
    } else {
      setPushFeedback({
        kind: 'error',
        text: result.error ?? 'שליחת התראת הבדיקה נכשלה.',
      });
    }
  };

  const enabledPickupDaysCount = Object.values(weeklySchedule).filter(
    (day) => day.pickup.enabled,
  ).length;

  const handleToggleMaster = async (nextChecked: boolean) => {
    setPermissionNote(null);
    if (!nextChecked) {
      onChange({ ...draft, enabled: false });
      return;
    }

    if (!supported) {
      setPermission('unsupported');
      return;
    }

    const currentPerm = getBrowserNotificationPermission();
    if (currentPerm === 'granted') {
      setPermission('granted');
      onChange({ ...draft, enabled: true });
      return;
    }

    if (currentPerm === 'denied') {
      setPermission('denied');
      setPermissionNote(
        'התראות חסומות כרגע בהגדרות הדפדפן עבור אתר זה. יש לאפשר אותן בהגדרות הדפדפן ולאחר מכן להפעיל שוב.',
      );
      return;
    }

    try {
      const result = await window.Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        onChange({ ...draft, enabled: true });
      } else if (result === 'denied') {
        onChange({ ...draft, enabled: false });
        setPermissionNote(
          'הרשאת ההתראות נדחתה בדפדפן. ניתן לאשר אותה מחדש בהגדרות האתר בדפדפן.',
        );
      } else {
        onChange({ ...draft, enabled: false });
      }
    } catch {
      setPermission(getBrowserNotificationPermission());
      setPermissionNote('לא ניתן היה לבקש הרשאת התראות בדפדפן זה.');
    }
  };

  const permBadge = PERMISSION_LABELS[permission];

  return (
    <div className="space-y-3 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#2E241C]">
          <Bell className="h-4 w-4 shrink-0 text-[#6B4423]" aria-hidden="true" />
          <span className="min-w-0 break-words">התראות</span>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${permBadge.badgeClass}`}
        >
          הרשאה: {permBadge.text}
        </span>
      </div>

      {iosNeedsHomeScreen && (
        <div className="flex items-start gap-2 rounded-xl border border-[#D4A77A] bg-[#FBF4EA] p-3 text-xs text-[#5E5045] leading-relaxed">
          <Smartphone className="h-4 w-4 shrink-0 text-[#6B4423] mt-0.5" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words">
            באייפון ההתראות עובדות רק אחרי הוספה למסך הבית (שיתוף ← הוספה למסך הבית), וכשהאפליקציה פתוחה ברקע
          </span>
        </div>
      )}

      {!supported ? (
        <div className="rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-3 text-xs text-[#5E5045] leading-relaxed">
          הדפדפן הנוכחי אינו תומך בהתראות מקומיות (Notification API). ניתן להמשיך להשתמש באפליקציה כרגיל.
        </div>
      ) : (
        <>
          <ToggleSwitch
            checked={draft.enabled && permission === 'granted'}
            onChange={(checked) => void handleToggleMaster(checked)}
            label="הפעל תזכורות מקומיות"
            description="ללא שרת חיצוני — התזכורות פועלות רק כשהאפליקציה פתוחה או רצה ברקע."
          />

          {permissionNote && (
            <p
              role="alert"
              className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-2 text-xs text-[#8E2F21]"
            >
              {permissionNote}
            </p>
          )}

          {permission === 'denied' && !permissionNote && (
            <p className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-2 text-xs text-[#8E2F21]">
              ההרשאה להתראות נחסמה בדפדפן. כדי להפעיל, פתח את הגדרות האתר בדפדפן ואשר התראות.
            </p>
          )}

          <div className="space-y-3 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-2.5 sm:p-3">
            {/* 1. Daycare pickup */}
            <ToggleSwitch
              checked={draft.daycare_pickup_enabled}
              disabled={!draft.enabled}
              onChange={(checked) =>
                onChange({ ...draft, daycare_pickup_enabled: checked })
              }
              label="איסוף מהגן (10 דקות לפני)"
              description={
                enabledPickupDaysCount > 0
                  ? `מתזמן אוטומטית לפי שעת האיסוף היומית בלו"ז השבועי (${enabledPickupDaysCount} ימים פעילים).`
                  : 'אין כרגע ימי איסוף פעילים בלו"ז השבועי.'
              }
            />

            <div className="border-t border-[#E2D6C5]/80 pt-2.5 space-y-2">
              {/* 2. Motzash planning */}
              <ToggleSwitch
                checked={draft.motzash_planning_enabled}
                disabled={!draft.enabled}
                onChange={(checked) =>
                  onChange({ ...draft, motzash_planning_enabled: checked })
                }
                label="תכנון מוצ&quot;ש (במוצאי שבת)"
                description="תזכורת שבועית ביום שבת לפתוח את אשף התכנון."
              />
              {draft.motzash_planning_enabled && (
                <label className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 ps-1 min-w-0">
                  <span className="text-xs text-[#5E5045] min-w-0">שעת תזכורת בשבת:</span>
                  <input
                    type="time"
                    dir="ltr"
                    disabled={!draft.enabled}
                    value={draft.motzash_planning_time}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        motzash_planning_time: e.target.value,
                      })
                    }
                    className="w-full sm:w-28 min-w-0 max-w-full h-11 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2 text-xs text-[#2E241C] tabular-nums disabled:opacity-50"
                  />
                </label>
              )}
            </div>

            <div className="border-t border-[#E2D6C5]/80 pt-2.5">
              {/* 3. Night guard shutdown */}
              <ToggleSwitch
                checked={draft.night_guard_enabled}
                disabled={!draft.enabled}
                onChange={(checked) =>
                  onChange({ ...draft, night_guard_enabled: checked })
                }
                label="זמן כיבוי — שומר הלילה"
                description={
                  nightGuard.enabled
                    ? `מסונכרן עם הגדרות שומר הלילה (${nightGuard.warning_time} בימים הפעילים).`
                    : 'שומר הלילה כבוי כרגע בהגדרות.'
                }
              />
            </div>

            <div className="border-t border-[#E2D6C5]/80 pt-2.5 space-y-2">
              {/* 4. Optional focus-start reminder */}
              <ToggleSwitch
                checked={draft.focus_start_enabled}
                disabled={!draft.enabled}
                onChange={(checked) =>
                  onChange({ ...draft, focus_start_enabled: checked })
                }
                label="תזכורת תחילת פוקוס (אופציונלי)"
                description="תזכורת יומית לפתוח את משימת העוגן ולהתחיל."
              />
              {draft.focus_start_enabled && (
                <label className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 ps-1 min-w-0">
                  <span className="text-xs text-[#5E5045] min-w-0">שעת תחילת פוקוס:</span>
                  <input
                    type="time"
                    dir="ltr"
                    disabled={!draft.enabled}
                    value={draft.focus_start_time}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        focus_start_time: e.target.value,
                      })
                    }
                    className="w-full sm:w-28 min-w-0 max-w-full h-11 sm:h-9 rounded-lg border border-[#E2D6C5] bg-white px-2 text-xs text-[#2E241C] tabular-nums disabled:opacity-50"
                  />
                </label>
              )}
            </div>
          </div>

          <p className="flex items-start gap-1.5 text-xs text-[#8C7D70] leading-relaxed">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">
              התזכורות נשלחות מקומית מהמכשיר רק כשהאפליקציה פתוחה או רצה ברקע, ללא צורך בשרת.
            </span>
          </p>
        </>
      )}

      {/* Web Push (background / lock-screen focus timer notifications) */}
      <div className="mt-4 space-y-3 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#2E241C]">
            <BellRing
              className="h-4 w-4 shrink-0 text-[#6B4423]"
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">
              התראות פוש (גם כשהמסך נעול)
            </span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${pushStatusBadge.badgeClass}`}
          >
            {pushStatusBadge.text}
          </span>
        </div>

        <p className="text-xs text-[#5E5045] leading-relaxed">
          שולח התראה למכשיר בסיום טיימר הפוקוס גם כשהמסך נעול או כשהאפליקציה ברקע.
        </p>

        {iosNeedsHomeScreen && (
          <div className="flex items-start gap-2 rounded-xl border border-[#D4A77A] bg-[#FBF4EA] p-2.5 text-xs text-[#5E5045] leading-relaxed">
            <Smartphone
              className="h-4 w-4 shrink-0 text-[#6B4423] mt-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-1 break-words">
              <p className="font-medium text-[#2E241C]">
                כדי לקבל התראות באייפון יש להוסיף את האפליקציה למסך הבית
              </p>
              <p>
                בספארי לחץ על כפתור השיתוף ← &quot;הוסף למסך הבית&quot;, ולאחר מכן פתח את האפליקציה ממסך הבית והפעל כאן.
              </p>
            </div>
          </div>
        )}

        {!isPushConfigured && (
          <p className="rounded-lg border border-[#E2D6C5] bg-white px-2.5 py-2 text-xs text-[#5E5045]">
            שירות ההתראות עדיין לא הופעל
          </p>
        )}

        {pushStatus === 'blocked' && (
          <p className="rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-2 text-xs text-[#8E2F21]">
            התראות הפוש נחסמו בהגדרות הדפדפן או המכשיר. יש לאשר התראות בהגדרות האתר ולנסות שוב.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {pushStatus !== 'active' ? (
            <Button
              size="sm"
              variant="primary"
              disabled={
                !isPushConfigured ||
                iosNeedsHomeScreen ||
                !pushSupported ||
                pushStatus === 'blocked'
              }
              loading={pushLoading === 'subscribe'}
              onClick={() => void handleSubscribePush()}
            >
              הפעל התראות פוש
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={!isPushConfigured || pushLoading !== 'idle'}
                loading={pushLoading === 'test'}
                onClick={() => void handleSendTestPush()}
              >
                <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                שלח התראת בדיקה
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={pushLoading !== 'idle'}
                loading={pushLoading === 'unsubscribe'}
                onClick={() => void handleUnsubscribePush()}
              >
                כבה
              </Button>
            </>
          )}
        </div>

        {pushFeedback && (
          <p
            role={pushFeedback.kind === 'error' ? 'alert' : 'status'}
            className={
              pushFeedback.kind === 'error'
                ? 'rounded-lg border border-[#E5B8B0] bg-[#FDF2F0] px-2.5 py-2 text-xs text-[#8E2F21]'
                : 'rounded-lg border border-[#C6D8BC] bg-[#EEF4E8] px-2.5 py-2 text-xs text-[#3C5B35]'
            }
          >
            {pushFeedback.text}
          </p>
        )}
      </div>
    </div>
  );
}
