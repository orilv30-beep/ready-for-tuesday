import { useState, type FormEvent } from 'react';
import { Check, Lightbulb, Plus } from 'lucide-react';
import { Button } from '../ui/Button';

export interface FocusParkingLotProps {
  taskId: string;
  capturedCount: number;
  onCapture: (text: string, taskId: string) => Promise<void> | void;
}

export function FocusParkingLot({
  taskId,
  capturedCount,
  onCapture,
}: FocusParkingLotProps) {
  const [text, setText] = useState('');
  const [justSaved, setJustSaved] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    setText('');
    await onCapture(trimmed, taskId);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2000);
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      aria-label="הערה לאחר כך"
      className="flex items-center gap-2 rounded-2xl border border-[#DECBB4] bg-[#FFFDF9]/95 px-2.5 py-2 shadow-2xs focus-within:border-[#6B4423]"
    >
      <Lightbulb className="h-4 w-4 text-[#C49A6C] shrink-0" aria-hidden="true" />
      <input
        type="text"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={
          justSaved ? 'נשמר להמשך היום!' : 'עלתה מחשבה? רשום לאחר כך...'
        }
        aria-label="רשום מחשבה לאחר כך"
        className="min-w-0 max-w-full flex-1 bg-transparent px-1 py-1 text-xs sm:text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:outline-none"
      />
      {capturedCount > 0 && !justSaved && (
        <span
          dir="ltr"
          className="rounded-full bg-[#EFE6D5] px-2 py-0.5 text-xs font-semibold text-[#7D6548] tabular-nums shrink-0"
          title="פריטים שנשמרו בסשן זה"
        >
          {capturedCount}
        </span>
      )}
      {justSaved ? (
        <span className="flex h-11 w-11 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF4E8] text-[#4A6B42]">
          <Check className="h-4 w-4" aria-hidden="true" />
        </span>
      ) : (
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={!text.trim()}
          aria-label="שמור מחשבה לאחר כך"
          className="shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
    </form>
  );
}
