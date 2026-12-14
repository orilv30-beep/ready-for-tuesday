import { useState, type FormEvent } from 'react';
import { Lightbulb, Plus } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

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
    window.setTimeout(() => setJustSaved(false), 2400);
  };

  return (
    <Card variant="default" padding="md" className="space-y-2.5 text-start">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-bold text-[#2E241C]">
          <Lightbulb className="h-4 w-4 text-[#C49A6C]" aria-hidden="true" />
          <span>מגרסת מחשבות</span>
        </div>
        {capturedCount > 0 && (
          <span className="rounded-full bg-[#EFE6D5] px-2 py-0.5 text-xs font-medium text-[#7D6548]">
            <span dir="ltr" className="tabular-nums">
              {capturedCount}
            </span>{' '}
            נשמרו
          </span>
        )}
      </div>

      <p className="text-xs text-[#5E5045] leading-relaxed">
        עלתה מחשבה? סידור דחוף? הקלד כאן ונקה את הראש:
      </p>

      <form onSubmit={(event) => void handleSubmit(event)} className="flex items-center gap-2">
        <input
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder='למשל: "להתקשר למוסך", "לבדוק הודעה מעומר"...'
          className="min-w-0 max-w-full flex-1 rounded-xl border border-[#E2D6C5] bg-[#FAF6F0] px-3 py-2 text-xs sm:text-sm text-[#2E241C] placeholder:text-[#8C7D70] focus:border-[#6B4423] focus:outline-none"
        />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={!text.trim()}
          aria-label="זרוק למגרסת המחשבות"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>

      <p className="text-xs text-[#8C7D70]">
        {justSaved ? (
          <span className="font-medium text-[#4A6B42]">
            נשמר! הראש פנוי להמשיך במשימה הנוכחית.
          </span>
        ) : (
          'נשמר לבלוק הסידורים בצהריים • לא יפריע לך עכשיו'
        )}
      </p>
    </Card>
  );
}
