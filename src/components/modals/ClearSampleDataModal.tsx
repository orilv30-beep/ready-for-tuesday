import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface ClearSampleDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function ClearSampleDataModal({
  isOpen,
  onClose,
  onConfirm,
}: ClearSampleDataModalProps) {
  const [clearing, setClearing] = useState(false);

  const handleConfirm = async () => {
    setClearing(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setClearing(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="ניקוי נתוני דוגמה"
      subtitle="מחיקת פריטי הדגמה בלבד בלי לפגוע בנתונים שלך"
      size="sm"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={clearing}>
            ביטול
          </Button>
          <Button
            variant="danger"
            loading={clearing}
            onClick={() => void handleConfirm()}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>נקה נתוני דוגמה</span>
          </Button>
        </div>
      }
    >
      <p className="text-sm text-[#5E5045] leading-relaxed text-start">
        הפעולה תסיר רק משימות, תבניות ופריטים שמסומנים כ&quot;דוגמה&quot;. המשימות האישיות, ההגדרות והלו&quot;ז השבועי שלך יישארו ללא שינוי.
      </p>
    </Modal>
  );
}
