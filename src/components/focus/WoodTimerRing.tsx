import { Check, ExternalLink, Pause, Play } from 'lucide-react';
import { formatCountdown } from '../../lib/dateUtils';
import { Button } from '../ui/Button';

export interface WoodTimerRingProps {
  remainingSeconds: number;
  totalSeconds: number;
  isPaused: boolean;
  osFocusShortcutUrl?: string;
  onComplete: () => void;
  onPause: () => void;
  onResume: () => void;
}

function isSafeShortcutUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:')) {
    return null;
  }
  return trimmed;
}

export function WoodTimerRing({
  remainingSeconds,
  totalSeconds,
  isPaused,
  osFocusShortcutUrl,
  onComplete,
  onPause,
  onResume,
}: WoodTimerRingProps) {
  const safeTotal = Math.max(1, totalSeconds);
  const ratio = Math.max(0, Math.min(1, remainingSeconds / safeTotal));
  const size = 216;
  const strokeWidth = 8;
  const center = size / 2;
  const radius = (size - strokeWidth) / 2 - 4;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);
  const totalMinutesRounded = Math.max(1, Math.round(safeTotal / 60));
  const shortcutHref = isSafeShortcutUrl(osFocusShortcutUrl);

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        className={[
          'relative flex h-56 w-56 sm:h-68 sm:w-68 items-center justify-center rounded-full p-3.5 sm:p-4 bg-wood-ring border border-[#A77746]/55',
          !isPaused ? 'animate-focus-breathe' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="relative flex h-full w-full flex-col items-center justify-center rounded-full bg-gradient-to-b from-[#FFFDF9] to-[#F5ECDE] border border-[#D4B68F]/70 shadow-[inset_0_3px_12px_rgba(58,34,14,0.14)]">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="absolute inset-1.5 h-[calc(100%-12px)] w-[calc(100%-12px)] pointer-events-none"
            aria-hidden="true"
          >
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke="#E8DEC8"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={isPaused ? '#C49A6C' : '#6B4423'}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${center} ${center})`}
              className="transition-[stroke-dashoffset] duration-500 ease-linear"
            />
          </svg>

          <div className="relative z-10 flex flex-col items-center text-center">
            <span
              dir="ltr"
              className="text-4xl sm:text-5xl font-bold tracking-tight text-[#2E241C] tabular-nums"
            >
              {formatCountdown(remainingSeconds)}
            </span>
            <span className="mt-1 text-xs sm:text-sm font-medium text-[#5E5045]">
              {isPaused ? 'מושהה כעת' : 'דקות נותרות'}
            </span>
            <span className="mt-2 h-0.5 w-16 rounded-full bg-[#6B4423]/30" aria-hidden="true" />
            <span className="mt-1.5 text-xs text-[#8C7D70]">
              מתוך{' '}
              <span dir="ltr" className="tabular-nums font-medium">
                {totalMinutesRounded}
              </span>{' '}
              דקות
            </span>
          </div>
        </div>
      </div>

      <div className="grid w-full max-w-xs grid-cols-2 gap-3">
        <Button variant="primary" size="lg" onClick={onComplete}>
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>סיימתי!</span>
        </Button>

        <Button
          variant="caramel"
          size="lg"
          onClick={isPaused ? onResume : onPause}
        >
          {isPaused ? (
            <>
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>המשך</span>
            </>
          ) : (
            <>
              <Pause className="h-4 w-4" aria-hidden="true" />
              <span>השהה</span>
            </>
          )}
        </Button>
      </div>

      {shortcutHref && (
        <a
          href={shortcutHref}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-[#E2D6C5] bg-white px-4 py-2 text-xs font-medium text-[#6B4423] hover:bg-[#F4EFE6] transition-colors"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span>הפעל מצב Focus במכשיר</span>
        </a>
      )}
    </div>
  );
}
