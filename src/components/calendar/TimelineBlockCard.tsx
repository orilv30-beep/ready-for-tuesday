import { CalendarCheck2, GraduationCap, Lock, Play, Sparkles, Trash2, X } from 'lucide-react';
import type { CalendarEvent } from '../../types';
import { HAT_META, SCHOOL_TASK_BLOCK_STYLE, TIER_META } from '../../lib/constants';
import { formatTime24h } from '../../lib/dateUtils';
import { CalendarSyncBadge } from '../ui/CalendarSyncBadge';
import { HatBadge } from '../ui/HatBadge';
import { SampleBadge } from '../ui/SampleBadge';

interface TimelineBlockCardProps {
  event: CalendarEvent;
  isSchoolTask?: boolean;
  schoolPlanSummary?: string;
  onOpenSchoolPlanner?: () => void;
  onStartFocus?: (taskId: string) => void;
  onUnschedule?: (taskId: string) => void;
  onDeleteManualEvent?: (eventId: string) => void;
}

function getEventDurationMinutes(startIso: string, endIso: string): number {
  const diff = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(5, Math.round(diff / 60000));
}

export function TimelineBlockCard({
  event,
  isSchoolTask = false,
  schoolPlanSummary,
  onOpenSchoolPlanner,
  onStartFocus,
  onUnschedule,
  onDeleteManualEvent,
}: TimelineBlockCardProps) {
  const startLabel = formatTime24h(event.start);
  const endLabel = formatTime24h(event.end);
  const durationMinutes = getEventDurationMinutes(event.start, event.end);

  if (isSchoolTask) {
    const isManual = event.calendar_id === 'manual';
    return (
      <div
        className={`rounded-xl border px-3.5 py-2.5 text-start transition-shadow hover:shadow-xs ${SCHOOL_TASK_BLOCK_STYLE.bgClass} ${SCHOOL_TASK_BLOCK_STYLE.borderClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onOpenSchoolPlanner}
            disabled={!onOpenSchoolPlanner}
            aria-label={`תכנן שהייה: ${event.title}`}
            className="min-h-11 min-w-0 flex-1 text-start cursor-pointer disabled:cursor-default focus:outline-none"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${SCHOOL_TASK_BLOCK_STYLE.badgeBgClass} ${SCHOOL_TASK_BLOCK_STYLE.textClass}`}
              >
                <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>שהייה – משימות בית ספר</span>
              </span>
              {event.is_sample && <SampleBadge />}
              <span dir="ltr" className={`text-xs font-medium tabular-nums ${SCHOOL_TASK_BLOCK_STYLE.mutedTextClass}`}>
                {startLabel}–{endLabel}
              </span>
            </div>

            <p className="mt-1 text-sm font-bold text-[#1A3F41] leading-snug line-clamp-2 break-words">
              {event.title}
            </p>

            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <span className={SCHOOL_TASK_BLOCK_STYLE.mutedTextClass}>
                <span dir="ltr" className="tabular-nums font-semibold">
                  {durationMinutes}
                </span>{' '}
                דק&apos;
              </span>
              {schoolPlanSummary && (
                <>
                  <span aria-hidden="true">•</span>
                  <span className="font-semibold text-[#1F5658]">
                    {schoolPlanSummary}
                  </span>
                </>
              )}
              {onOpenSchoolPlanner && (
                <span className="inline-flex items-center gap-1 rounded-md bg-white/80 px-2 py-0.5 text-xs font-semibold text-[#1F5658]">
                  <CalendarCheck2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>תכנן שהייה</span>
                </span>
              )}
            </div>
          </button>

          {isManual && onDeleteManualEvent && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteManualEvent(event.id);
              }}
              aria-label={`הסר חסימה ${event.title}`}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#1F5658] hover:bg-white/70 hover:text-[#B44332] transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (
    event.source === 'google_external' ||
    event.source === 'schedule_fixed' ||
    event.is_locked
  ) {
    const isManual = event.calendar_id === 'manual';
    const isSchedule = event.source === 'schedule_fixed';
    const sourceLabel = isSchedule
      ? 'לו"ז קבוע'
      : isManual
        ? 'חסימה ידנית'
        : 'אירוע מהיומן';
    return (
      <div className="rounded-xl border border-[#D4CEC4] bg-[#EAE7E1] px-3.5 py-2.5 text-[#5E5045] text-start">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2 py-0.5 text-xs font-medium text-[#6E6862]">
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{sourceLabel}</span>
              </span>
              {event.is_sample && <SampleBadge />}
              <span dir="ltr" className="text-xs font-medium text-[#6E6862] tabular-nums">
                {startLabel}–{endLabel}
              </span>
            </div>
            <p className="mt-1 text-sm font-semibold text-[#2E241C] leading-snug line-clamp-2 break-words">
              {event.title}
            </p>
          </div>

          {isManual && onDeleteManualEvent && (
            <button
              type="button"
              onClick={() => onDeleteManualEvent(event.id)}
              aria-label={`הסר חסימה ${event.title}`}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#6E6862] hover:bg-white/70 hover:text-[#B44332] transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const hat = event.hat ?? 'teaching';
  const isBuffer = event.tier === 'buffer_next_week';
  const hatMeta = HAT_META[hat];
  const colorStyle = isBuffer
    ? `${TIER_META.buffer_next_week.bgClass} ${TIER_META.buffer_next_week.borderClass}`
    : `${hatMeta.bgClass} ${hatMeta.borderClass}`;

  return (
    <div className={`rounded-xl border px-3.5 py-2.5 text-start transition-shadow hover:shadow-xs ${colorStyle}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <HatBadge hat={hat} size="sm" />
            {event.is_anchor && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#6B4423] px-2 py-0.5 text-xs font-semibold text-white">
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>משימת עוגן</span>
              </span>
            )}
            {isBuffer && <HatBadge tier="buffer_next_week" size="sm" showIcon={false} />}
            {event.is_sample && <SampleBadge />}
          </div>

          <p className="mt-1.5 text-sm font-bold text-[#2E241C] leading-snug break-words">{event.title}</p>

          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5E5045]">
            <span dir="ltr" className="tabular-nums font-medium">
              {startLabel}–{endLabel}
            </span>
            <span>•</span>
            <span>
              <span dir="ltr" className="tabular-nums font-semibold">
                {durationMinutes}
              </span>{' '}
              דק&apos;
            </span>
            <CalendarSyncBadge
              scheduledStart={event.start}
              scheduledEnd={event.end}
              googleEventId={event.google_event_id}
            />
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onStartFocus && event.task_id && (
            <button
              type="button"
              onClick={() => onStartFocus(event.task_id!)}
              aria-label={`התחל פוקוס על ${event.title}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg bg-[#6B4423] px-3 py-2 text-xs font-semibold text-white hover:bg-[#523319] transition-colors cursor-pointer"
            >
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              <span className="hidden sm:inline">פוקוס</span>
            </button>
          )}
          {onUnschedule && event.task_id && (
            <button
              type="button"
              onClick={() => onUnschedule(event.task_id!)}
              aria-label={`הסר את ${event.title} מציר הזמן`}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#5E5045] hover:bg-white/75 hover:text-[#B44332] transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
