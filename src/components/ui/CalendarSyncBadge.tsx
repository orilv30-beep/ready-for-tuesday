import { CloudCheck, CloudOff } from 'lucide-react';

export interface CalendarSyncBadgeProps {
  scheduledStart: string | null | undefined;
  scheduledEnd: string | null | undefined;
  googleEventId: string | null | undefined;
  className?: string;
}

export function CalendarSyncBadge({
  scheduledStart,
  scheduledEnd,
  googleEventId,
  className = '',
}: CalendarSyncBadgeProps) {
  if (!scheduledStart || !scheduledEnd) {
    return null;
  }

  if (googleEventId) {
    return (
      <span
        role="img"
        aria-label="מסונכרן ליומן"
        title="מסונכרן ליומן"
        className={[
          'inline-flex shrink-0 items-center justify-center rounded-full bg-[#EEF4E8] p-1 text-[#4A6B42]',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <CloudCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </span>
    );
  }

  return (
    <span
      title="מקומי בלבד – טרם סונכרן ליומן"
      aria-label="מקומי בלבד"
      className={[
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#DECBB4] bg-[#FBF4EA] px-2 py-0.5 text-[11px] font-medium text-[#8C6239]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <CloudOff className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>מקומי בלבד</span>
    </span>
  );
}
