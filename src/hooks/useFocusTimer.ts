import { useEffect, useState } from 'react';
import type { FocusSession } from '../types';
import { FOCUS_EXTENSION_MINUTES } from '../lib/constants';
import { canUseFocusExtension } from '../lib/gatekeeperEngine';

export interface FocusTimerState {
  remainingSeconds: number;
  totalSeconds: number;
  elapsedMinutes: number;
  progressRatio: number;
  isPaused: boolean;
  isHardStopReached: boolean;
  canExtend: boolean;
}

export function useFocusTimer(session: FocusSession | null): FocusTimerState {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const isPaused = Boolean(
    session && (session.paused_at || session.outcome === 'paused'),
  );
  const isRunning = Boolean(
    session && session.outcome === null && !isPaused,
  );

  useEffect(() => {
    const syncNow = () => {
      setNowMs(Date.now());
    };
    syncNow();
    if (!isRunning) {
      return;
    }
    const intervalId = window.setInterval(syncNow, 500);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('resume', syncNow);
    window.addEventListener('focus', syncNow);
    window.addEventListener('pageshow', syncNow);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('resume', syncNow);
      window.removeEventListener('focus', syncNow);
      window.removeEventListener('pageshow', syncNow);
    };
  }, [
    isRunning,
    session?.id,
    session?.paused_at,
    session?.planned_minutes,
    session?.extensions_used,
    session?.accumulated_paused_ms,
  ]);

  if (!session) {
    return {
      remainingSeconds: 0,
      totalSeconds: 0,
      elapsedMinutes: 0,
      progressRatio: 0,
      isPaused: false,
      isHardStopReached: false,
      canExtend: false,
    };
  }

  const totalMinutes =
    Math.max(1, session.planned_minutes) +
    session.extensions_used * FOCUS_EXTENSION_MINUTES;
  const totalSeconds = totalMinutes * 60;

  const startedMs = new Date(session.started_at).getTime();
  const accumulatedPausedMs = session.accumulated_paused_ms ?? 0;

  let referenceNowMs = nowMs;
  if (session.paused_at) {
    const pausedMs = new Date(session.paused_at).getTime();
    if (!Number.isNaN(pausedMs)) {
      referenceNowMs = pausedMs;
    }
  } else if (session.ended_at) {
    const endedMs = new Date(session.ended_at).getTime();
    if (!Number.isNaN(endedMs)) {
      referenceNowMs = endedMs;
    }
  }

  const activeElapsedMs = Number.isNaN(startedMs)
    ? 0
    : Math.max(0, referenceNowMs - startedMs - accumulatedPausedMs);
  const activeElapsedSeconds = Math.floor(activeElapsedMs / 1000);
  const remainingSeconds = Math.max(0, totalSeconds - activeElapsedSeconds);
  const elapsedMinutes = Math.floor(activeElapsedSeconds / 60);
  const progressRatio =
    totalSeconds > 0
      ? Math.min(1, Math.max(0, activeElapsedSeconds / totalSeconds))
      : 0;

  return {
    remainingSeconds,
    totalSeconds,
    elapsedMinutes,
    progressRatio,
    isPaused,
    isHardStopReached: session.outcome === null && remainingSeconds === 0,
    canExtend: canUseFocusExtension(session),
  };
}
