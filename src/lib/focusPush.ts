import type { FocusSession } from '../types';
import { FOCUS_EXTENSION_MINUTES } from './constants';
import { cancelPush, schedulePush } from './pushClient';

export const FOCUS_DONE_PUSH_TITLE = 'זמן הפוקוס הסתיים!';
const MAX_PUSH_BODY_LENGTH = 200;

export function getFocusPushJobKey(sessionId: string): string {
  return `focus:${sessionId}`;
}

export function getFocusPushTag(sessionId: string): string {
  return `rft-focus-done-${sessionId}`;
}

/**
 * Pure calculation of when an active, unpaused focus session will reach 00:00.
 * Matches `useFocusTimer`: active elapsed = now - started_at - accumulated_paused_ms,
 * so the session ends at `started_at + total_planned_ms + accumulated_paused_ms`.
 * Returns `null` when paused, ended, invalid, or already past `nowMs`.
 */
export function getFocusSessionEndMs(
  session: FocusSession | null,
  nowMs: number = Date.now(),
): number | null {
  if (!session) {
    return null;
  }
  if (session.outcome !== null || session.ended_at || session.paused_at) {
    return null;
  }
  const startedMs = new Date(session.started_at).getTime();
  if (Number.isNaN(startedMs)) {
    return null;
  }

  const totalMinutes =
    Math.max(1, session.planned_minutes) +
    session.extensions_used * FOCUS_EXTENSION_MINUTES;
  const totalMs = totalMinutes * 60_000;
  const accumulatedPausedMs = Math.max(0, session.accumulated_paused_ms ?? 0);
  const endMs = startedMs + totalMs + accumulatedPausedMs;

  if (!Number.isFinite(endMs) || endMs <= nowMs) {
    return null;
  }
  return endMs;
}

export type FocusPushDecision =
  | {
      action: 'schedule';
      jobKey: string;
      fireAtMs: number;
      title: string;
      body: string;
      tag: string;
      url: string;
      cancelPreviousJobKey?: string;
    }
  | {
      action: 'cancel';
      jobKey: string;
    }
  | {
      action: 'noop';
    };

function truncateBody(taskTitle: string): string {
  const trimmed = taskTitle.trim();
  if (trimmed.length <= MAX_PUSH_BODY_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_PUSH_BODY_LENGTH - 1)}…`;
}

/**
 * Pure decision helper determining whether a focus session state transition
 * should schedule/reschedule a push notification, cancel an existing one, or do nothing.
 */
export function decideFocusPushAction(
  prevSession: FocusSession | null,
  nextSession: FocusSession | null,
  taskTitle: string,
  nowMs: number = Date.now(),
): FocusPushDecision {
  if (!nextSession) {
    if (prevSession) {
      return {
        action: 'cancel',
        jobKey: getFocusPushJobKey(prevSession.id),
      };
    }
    return { action: 'noop' };
  }

  const nextEndMs = getFocusSessionEndMs(nextSession, nowMs);
  const prevEndMs = getFocusSessionEndMs(prevSession, nowMs);

  if (nextEndMs === null) {
    const isNowPausedOrEnded = Boolean(
      nextSession.paused_at || nextSession.ended_at || nextSession.outcome !== null,
    );
    if (isNowPausedOrEnded && prevEndMs !== null) {
      return {
        action: 'cancel',
        jobKey: getFocusPushJobKey(nextSession.id),
      };
    }
    if (
      prevSession &&
      prevSession.id !== nextSession.id &&
      prevEndMs !== null
    ) {
      return {
        action: 'cancel',
        jobKey: getFocusPushJobKey(prevSession.id),
      };
    }
    return { action: 'noop' };
  }

  const scheduleChanged =
    !prevSession ||
    prevSession.id !== nextSession.id ||
    prevEndMs === null ||
    prevEndMs !== nextEndMs;

  if (!scheduleChanged) {
    return { action: 'noop' };
  }

  return {
    action: 'schedule',
    jobKey: getFocusPushJobKey(nextSession.id),
    fireAtMs: nextEndMs,
    title: FOCUS_DONE_PUSH_TITLE,
    body: truncateBody(taskTitle),
    tag: getFocusPushTag(nextSession.id),
    url: './',
    cancelPreviousJobKey:
      prevSession && prevSession.id !== nextSession.id
        ? getFocusPushJobKey(prevSession.id)
        : undefined,
  };
}

/**
 * Fire-and-forget bridge used by SprintContext focus session actions.
 * Never throws and never blocks focus state updates.
 */
export function syncFocusPushForTransition(
  prevSession: FocusSession | null,
  nextSession: FocusSession | null,
  taskTitle: string,
  nowMs: number = Date.now(),
): void {
  try {
    const decision = decideFocusPushAction(
      prevSession,
      nextSession,
      taskTitle,
      nowMs,
    );
    if (decision.action === 'noop') {
      return;
    }
    if (decision.action === 'cancel') {
      void cancelPush(decision.jobKey).catch(() => {});
      return;
    }
    if (decision.cancelPreviousJobKey) {
      void cancelPush(decision.cancelPreviousJobKey).catch(() => {});
    }
    void schedulePush({
      jobKey: decision.jobKey,
      fireAtMs: decision.fireAtMs,
      title: decision.title,
      body: decision.body,
      tag: decision.tag,
      url: decision.url,
    }).catch(() => {});
  } catch {
    // Non-blocking fire-and-forget push notification sync
  }
}
