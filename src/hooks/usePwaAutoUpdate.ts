import { useCallback, useEffect, useRef } from 'react';

const UPDATE_CHECK_MIN_INTERVAL_MS = 5 * 60_000;
const RELOAD_COOLDOWN_MS = 30_000;
const RELOADED_AT_SESSION_KEY = 'rft_pwa_reloaded_at';

function canReloadSafely(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const raw = window.sessionStorage?.getItem(RELOADED_AT_SESSION_KEY);
    if (raw) {
      const lastMs = Number(raw);
      if (Number.isFinite(lastMs) && Date.now() - lastMs < RELOAD_COOLDOWN_MS) {
        return false;
      }
    }
    window.sessionStorage?.setItem(RELOADED_AT_SESSION_KEY, String(Date.now()));
  } catch {
    // If sessionStorage is unavailable, proceed with reload once
  }
  return true;
}

/**
 * Checks for updated Service Worker versions on wake/online and reloads safely
 * only when no focus timer is actively running.
 */
export function usePwaAutoUpdate(isFocusRunning: boolean): void {
  const isFocusRunningRef = useRef(isFocusRunning);
  const pendingReloadRef = useRef(false);
  const lastCheckMsRef = useRef(0);

  isFocusRunningRef.current = isFocusRunning;

  const performGuardedReload = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }
    if (!canReloadSafely()) {
      pendingReloadRef.current = false;
      return;
    }
    pendingReloadRef.current = false;
    window.location.reload();
  }, []);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof document === 'undefined' ||
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }

    const checkForUpdate = () => {
      const nowMs = Date.now();
      if (nowMs - lastCheckMsRef.current < UPDATE_CHECK_MIN_INTERVAL_MS) {
        return;
      }
      lastCheckMsRef.current = nowMs;
      void navigator.serviceWorker
        .getRegistration()
        .then((registration) => registration?.update())
        .catch(() => {});
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    };

    const handleControllerChange = () => {
      if (isFocusRunningRef.current) {
        pendingReloadRef.current = true;
        return;
      }
      performGuardedReload();
    };

    checkForUpdate();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', checkForUpdate);
    window.addEventListener('online', checkForUpdate);
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      handleControllerChange,
    );

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', checkForUpdate);
      window.removeEventListener('online', checkForUpdate);
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        handleControllerChange,
      );
    };
  }, [performGuardedReload]);

  useEffect(() => {
    if (!isFocusRunning && pendingReloadRef.current) {
      performGuardedReload();
    }
  }, [isFocusRunning, performGuardedReload]);
}
