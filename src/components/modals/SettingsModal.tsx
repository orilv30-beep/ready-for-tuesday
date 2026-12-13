import { useEffect, useState } from 'react';
import { Calendar, Database, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { ERRANDS_CAP_MAX, ERRANDS_CAP_MIN } from '../../lib/constants';
import { formatRelativeSyncTimeHebrew } from '../../lib/dateUtils';
import { useSprint } from '../../store/SprintContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const {
    settings,
    calendarSync,
    storageMode,
    updateSettings,
    connectGoogleCalendar,
    disconnectGoogleCalendar,
    syncGoogleCalendar,
    loadExampleSprint,
    resetAllData,
  } = useSprint();

  const [morningStart, setMorningStart] = useState(settings.morning_peak_start);
  const [morningEnd, setMorningEnd] = useState(settings.morning_peak_end);
  const [afternoonEnd, setAfternoonEnd] = useState(settings.afternoon_end);
  const [errandsCap, setErrandsCap] = useState(settings.daily_home_errands_cap_minutes);
  const [shortcutUrl, setShortcutUrl] = useState(settings.os_focus_shortcut_url ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMorningStart(settings.morning_peak_start);
    setMorningEnd(settings.morning_peak_end);
    setAfternoonEnd(settings.afternoon_end);
    setErrandsCap(settings.daily_home_errands_cap_minutes);
    setShortcutUrl(settings.os_focus_shortcut_url ?? '');
    setFormError(null);
    setConfirmReset(false);
  }, [isOpen, settings]);

  const handleSave = async () => {
    if (morningStart >= morningEnd) {
      setFormError('שעת סיום שיא הבוקר חייבת להיות מאוחרת משעת ההתחלה.');
      return;
    }
    if (morningEnd > afternoonEnd) {
      setFormError('שעת סיום יום העבודה חייבת להיות מאוחרת או שווה לסיום חלון הבוקר.');
      return;
    }
    const clampedCap = Math.max(ERRANDS_CAP_MIN, Math.min(ERRANDS_CAP_MAX, errandsCap));
    setSaving(true);
    try {
      await updateSettings({
        morning_peak_start: morningStart,
        morning_peak_end: morningEnd,
        afternoon_end: afternoonEnd,
        daily_home_errands_cap_minutes: clampedCap,
        os_focus_shortcut_url: shortcutUrl.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="הגדרות מערכת ויומן"
      subtitle="חלונות אנרגיה, תקרת סידורים, סנכרון Google Calendar וניהול נתונים"
      size="md"
      footer={
        <div className="flex justify-end gap-2">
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

        <section className="space-y-3 rounded-xl border border-[#E2D6C5] bg-white p-3.5">
          <h3 className="text-sm font-bold text-[#2E241C]">חלונות אנרגיה ותקרת סידורים</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5E5045]">תחילת בוקר</span>
              <input
                type="time"
                dir="ltr"
                value={morningStart}
                onChange={(e) => setMorningStart(e.target.value)}
                className="w-full rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2 py-1.5 text-sm text-[#2E241C] tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5E5045]">סיום בוקר</span>
              <input
                type="time"
                dir="ltr"
                value={morningEnd}
                onChange={(e) => setMorningEnd(e.target.value)}
                className="w-full rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2 py-1.5 text-sm text-[#2E241C] tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#5E5045]">סיום יום</span>
              <input
                type="time"
                dir="ltr"
                value={afternoonEnd}
                onChange={(e) => setAfternoonEnd(e.target.value)}
                className="w-full rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-2 py-1.5 text-sm text-[#2E241C] tabular-nums"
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

          <label className="block space-y-1 pt-1">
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
              className="w-full rounded-lg border border-[#E2D6C5] bg-[#FAF6F0] px-3 py-1.5 text-xs sm:text-sm text-[#2E241C] placeholder:text-[#8C7D70]"
            />
          </label>
        </section>

        <section className="space-y-2.5 rounded-xl border border-[#E2D6C5] bg-white p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#2E241C]">
              <Calendar className="h-4 w-4 text-[#6B4423]" aria-hidden="true" />
              <span>חיבור Google Calendar</span>
            </div>
            <span className="rounded-full bg-[#F4EFE6] px-2.5 py-0.5 text-[11px] font-medium text-[#5E5045]">
              {calendarSync.status === 'synced'
                ? 'מחובר ומסונכרן'
                : calendarSync.status === 'syncing'
                  ? 'מסנכרן...'
                  : calendarSync.status === 'error'
                    ? 'שגיאה'
                    : 'לא מחובר'}
            </span>
          </div>

          <p className="text-xs text-[#8C7D70]">
            מצב סנכרון: {formatRelativeSyncTimeHebrew(calendarSync.last_synced_at)}
          </p>
          {calendarSync.error_message && (
            <p className="text-xs text-[#B44332]">{calendarSync.error_message}</p>
          )}

          <div className="flex flex-wrap gap-2">
            {calendarSync.status === 'synced' ? (
              <>
                <Button variant="outline" size="sm" onClick={() => void syncGoogleCalendar()}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>סנכרן עכשיו</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => disconnectGoogleCalendar()}>
                  נתק יומן
                </Button>
              </>
            ) : (
              <Button variant="outline" size="sm" onClick={() => void connectGoogleCalendar()}>
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>חבר Google Calendar</span>
              </Button>
            )}
          </div>
        </section>

        <section className="space-y-2.5 rounded-xl border border-[#E2D6C5] bg-white p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#2E241C]">
              <Database className="h-4 w-4 text-[#6B4423]" aria-hidden="true" />
              <span>ניהול נתונים ואחסון</span>
            </div>
            <span className="text-[11px] text-[#8C7D70]">
              {storageMode === 'supabase' ? 'ענן (Supabase)' : 'אחסון מקומי בדפדפן'}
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

            {!confirmReset ? (
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
                <Trash2 className="h-3.5 w-3.5 text-[#B44332]" aria-hidden="true" />
                <span className="text-[#B44332]">איפוס כל הנתונים</span>
              </Button>
            ) : (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    void resetAllData();
                    setConfirmReset(false);
                    onClose();
                  }}
                >
                  אשר מחיקה מלאה
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                  בטל
                </Button>
              </div>
            )}
          </div>
        </section>
      </div>
    </Modal>
  );
}
