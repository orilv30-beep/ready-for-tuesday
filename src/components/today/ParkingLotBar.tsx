import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../ui/Button';

export interface ParkingLotBarProps {
  onAddItem: (text: string) => Promise<void> | void;
}

export function ParkingLotBar({ onAddItem }: ParkingLotBarProps) {
  const [text, setText] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    setText('');
    await onAddItem(trimmed);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  return (
    <section aria-label="הערה לאחר כך" className="space-y-1.5 text-start">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="today-parking-lot-input" className="text-xs font-bold text-[#5E5045]">
          הוסף הערה לאחר כך:
        </label>
        {savedNotice && (
          <span className="text-xs font-medium text-[#4A6B42]">
            נשמר!
          </span>
        )}
      </div>

      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="flex items-center gap-2 rounded-xl border border-[#E2D6C5] bg-white p-1.5 shadow-2xs focus-within:border-[#6B4423]"
      >
        <input
          id="today-parking-lot-input"
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="צצה מחשבה או סידור? רשום כאן..."
          className="min-w-0 max-w-full flex-1 bg-transparent px-2 py-1 text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:outline-none"
        />
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={!text.trim()}
          aria-label="שמור הערה לאחר כך"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">הוסף</span>
        </Button>
      </form>
    </section>
  );
}
