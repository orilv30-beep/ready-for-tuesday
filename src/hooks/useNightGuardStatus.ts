import { useCallback, useEffect, useMemo, useState } from 'react';
import { resolveNightGuardStatus } from '../lib/nightGuardEngine';
import { useSprint } from '../store/SprintContext';

function readLocationHash(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  return window.location.hash || '';
}

function clearNightGuardHash(): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (window.location.hash.startsWith('#night-guard')) {
    const cleanUrl = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(null, '', cleanUrl);
  }
}

export function useNightGuardStatus() {
  const { settings, nightLogs } = useSprint();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [currentHash, setCurrentHash] = useState<string>(() => readLocationHash());
  const [manualOpen, setManualOpen] = useState(false);
  const [snoozedUntilMs, setSnoozedUntilMs] = useState<number | null>(null);

  useEffect(() => {
    const refreshNow = () => {
      setNowMs(Date.now());
    };

    const intervalId = window.setInterval(refreshNow, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshNow();
      }
    };
    const handleHashChange = () => {
      setCurrentHash(readLocationHash());
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('resume', refreshNow);
    window.addEventListener('focus', refreshNow);
    window.addEventListener('pageshow', refreshNow);
    window.addEventListener('hashchange', handleHashChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('resume', refreshNow);
      window.removeEventListener('focus', refreshNow);
      window.removeEventListener('pageshow', refreshNow);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const status = useMemo(
    () =>
      resolveNightGuardStatus(
        new Date(nowMs),
        settings.night_guard,
        settings.morning_peak_start,
      ),
    [nowMs, settings.night_guard, settings.morning_peak_start],
  );

  const todayLog = useMemo(
    () =>
      nightLogs.find((entry) => entry.night_date === status.night_date) ?? null,
    [nightLogs, status.night_date],
  );

  const isHashForced = currentHash.startsWith('#night-guard');
  const cameFromSafari =
    isHashForced && currentHash.includes('from=safari');
  const isOverlaySnoozed = snoozedUntilMs !== null && nowMs < snoozedUntilMs;

  const snoozeOverlay = useCallback((minutes = 15) => {
    setSnoozedUntilMs(Date.now() + minutes * 60_000);
    setManualOpen(false);
    clearNightGuardHash();
    setCurrentHash('');
  }, []);

  const openNightGuardManually = useCallback(() => {
    setManualOpen(true);
  }, []);

  const closeNightGuardView = useCallback(() => {
    setManualOpen(false);
    setSnoozedUntilMs(Date.now() + 15 * 60_000);
    clearNightGuardHash();
    setCurrentHash('');
  }, []);

  return {
    nowMs,
    status,
    todayLog,
    isHashForced,
    cameFromSafari,
    manualOpen,
    isOverlaySnoozed,
    snoozeOverlay,
    openNightGuardManually,
    closeNightGuardView,
  };
}
