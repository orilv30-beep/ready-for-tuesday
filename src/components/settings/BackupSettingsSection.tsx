import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Download,
  HardDrive,
  Upload,
} from 'lucide-react';
import type { AppSnapshot } from '../../types';
import {
  parseAndValidateBackup,
  triggerBackupDownload,
  type BackupPayload,
  type BackupSummary,
} from '../../lib/backupService';
import { formatHebrewFullDate, formatTime24h } from '../../lib/dateUtils';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface BackupSettingsSectionProps {
  snapshot: AppSnapshot;
  onImportBackup: (payload: BackupPayload) => Promise<void>;
}

export function BackupSettingsSection({
  snapshot,
  onImportBackup,
}: BackupSettingsSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    payload: BackupPayload;
    summary: BackupSummary;
    filename: string;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  const handleExport = () => {
    setFeedback(null);
    try {
      const storage =
        typeof window !== 'undefined' ? window.localStorage : undefined;
      const filename = triggerBackupDownload(snapshot, storage);
      setFeedback({
        type: 'success',
        text: `קובץ הגיבוי הורד בהצלחה (${filename}).`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'לא ניתן היה ליצור את קובץ הגיבוי. נסה שוב.',
      });
    }
  };

  const handleOpenFilePicker = () => {
    setFeedback(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input so choosing the same file again triggers onChange
    event.target.value = '';
    if (!file) {
      return;
    }

    setFeedback(null);
    let rawText: string;
    try {
      rawText = await file.text();
    } catch {
      setFeedback({
        type: 'error',
        text: 'לא ניתן היה לקרוא את הקובץ שנבחר.',
      });
      return;
    }

    const result = parseAndValidateBackup(rawText);
    if (!result.ok) {
      setFeedback({
        type: 'error',
        text: result.error,
      });
      return;
    }

    setPendingImport({
      payload: result.payload,
      summary: result.summary,
      filename: file.name,
    });
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setImporting(true);
    try {
      await onImportBackup(pendingImport.payload);
      setPendingImport(null);
      setFeedback({
        type: 'success',
        text: 'הנתונים שוחזרו בהצלחה ונטענו למערכת.',
      });
    } catch (error) {
      setPendingImport(null);
      setFeedback({
        type: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'שגיאה בשחזור הנתונים מקובץ הגיבוי.',
      });
    } finally {
      setImporting(false);
    }
  };

  const exportedDateLabel = pendingImport
    ? `${formatHebrewFullDate(pendingImport.summary.exportedAt)}, ${formatTime24h(pendingImport.summary.exportedAt)}`
    : '';

  return (
    <div className="space-y-3 text-start">
      <div className="flex items-center gap-2 text-sm font-bold text-[#2E241C]">
        <HardDrive className="h-4 w-4 text-[#6B4423]" aria-hidden="true" />
        <span>גיבוי ושחזור</span>
      </div>

      <p className="text-xs text-[#5E5045] leading-relaxed">
        שמור עותק מלא של כל הנתונים המקומיים (משימות, ספרינט, בלוקים, תבניות, בנק משימות, לו&quot;ז שבועי והגדרות שומר לילה) לקובץ JSON, או שחזר מגיבוי קודם. אסימוני התחברות של Google אינם נשמרים בקובץ.
      </p>

      {feedback && (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-2.5 py-2 text-xs font-medium break-words ${
            feedback.type === 'error'
              ? 'border-[#E5B8B0] bg-[#FDF2F0] text-[#8E2F21]'
              : 'border-[#C5D4BC] bg-[#EEF4E8] text-[#3E5C37]'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={handleExport}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>ייצוא נתונים</span>
        </Button>

        <Button variant="outline" size="sm" onClick={handleOpenFilePicker}>
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          <span>ייבוא נתונים</span>
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="בחר קובץ גיבוי לייבוא"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
      </div>

      <Modal
        isOpen={pendingImport !== null}
        onClose={() => {
          if (!importing) {
            setPendingImport(null);
          }
        }}
        title="אישור ייבוא נתונים"
        subtitle={pendingImport?.filename}
        size="sm"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={importing}
              onClick={() => setPendingImport(null)}
            >
              ביטול
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={importing}
              onClick={() => void handleConfirmImport()}
            >
              שחזר והחלף נתונים
            </Button>
          </div>
        }
      >
        {pendingImport && (
          <div className="space-y-3 text-start">
            <div className="flex items-start gap-2 rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] p-3 text-xs font-semibold text-[#8E2F21]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words">זה יחליף את כל הנתונים הנוכחיים באפליקציה.</span>
            </div>

            <div className="rounded-xl border border-[#E2D6C5] bg-white p-3 space-y-1.5 text-xs text-[#5E5045]">
              <p className="font-bold text-[#2E241C]">סיכום קובץ הגיבוי:</p>
              <ul className="space-y-1">
                <li>
                  תאריך ייצוא:{' '}
                  <strong className="text-[#2E241C]">{exportedDateLabel}</strong>
                </li>
                <li>
                  ספרינט פעיל:{' '}
                  <strong className="text-[#2E241C]">
                    {pendingImport.summary.hasActiveSprint ? 'כן' : 'אין'}
                  </strong>
                </li>
                <li>
                  משימות:{' '}
                  <strong dir="ltr" className="tabular-nums text-[#2E241C]">
                    {pendingImport.summary.tasksCount}
                  </strong>
                  {pendingImport.summary.scheduledBlocksCount > 0 && (
                    <span>
                      {' '}
                      (מתוכן{' '}
                      <span dir="ltr" className="tabular-nums font-semibold">
                        {pendingImport.summary.scheduledBlocksCount}
                      </span>{' '}
                      משובצות ביומן)
                    </span>
                  )}
                </li>
                <li>
                  תבניות קבועות:{' '}
                  <strong dir="ltr" className="tabular-nums text-[#2E241C]">
                    {pendingImport.summary.templatesCount}
                  </strong>
                </li>
                <li>
                  פריטים במגרסת ההסחות:{' '}
                  <strong dir="ltr" className="tabular-nums text-[#2E241C]">
                    {pendingImport.summary.parkingLotCount}
                  </strong>
                </li>
                <li>
                  סשני פוקוס מתועדים:{' '}
                  <strong dir="ltr" className="tabular-nums text-[#2E241C]">
                    {pendingImport.summary.focusSessionsCount}
                  </strong>
                </li>
                <li>
                  תיעודי שומר לילה:{' '}
                  <strong dir="ltr" className="tabular-nums text-[#2E241C]">
                    {pendingImport.summary.nightLogsCount}
                  </strong>
                </li>
                {(pendingImport.summary.customBankItemsCount > 0 ||
                  pendingImport.summary.hiddenBankItemsCount > 0) && (
                  <li>
                    בנק משימות:{' '}
                    <strong dir="ltr" className="tabular-nums text-[#2E241C]">
                      {pendingImport.summary.customBankItemsCount}
                    </strong>{' '}
                    מותאמות •{' '}
                    <strong dir="ltr" className="tabular-nums text-[#2E241C]">
                      {pendingImport.summary.hiddenBankItemsCount}
                    </strong>{' '}
                    מוסתרות
                  </li>
                )}
                {pendingImport.summary.schoolPlansCount > 0 && (
                  <li>
                    תוכניות שהייה:{' '}
                    <strong dir="ltr" className="tabular-nums text-[#2E241C]">
                      {pendingImport.summary.schoolPlansCount}
                    </strong>
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
