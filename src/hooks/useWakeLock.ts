import { useEffect, useRef, useState } from 'react';

export interface WakeLockState {
  isSupported: boolean;
  isActive: boolean;
}

export function useWakeLock(enabled: boolean): WakeLockState {
  const isSupported =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Partial<Navigator>).wakeLock?.request === 'function';
  const [isActive, setIsActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!enabled || !isSupported || typeof document === 'undefined') {
      setIsActive(false);
      return;
    }

    let cancelled = false;

    const releaseCurrent = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore release errors on suspended pages
        }
      }
      if (!cancelled) {
        setIsActive(false);
      }
    };

    const requestLock = async () => {
      if (cancelled || document.visibilityState !== 'visible') {
        return;
      }
      if (sentinelRef.current && !sentinelRef.current.released) {
        return;
      }
      try {
        const wl = (navigator as Partial<Navigator>).wakeLock;
        if (typeof wl?.request !== 'function') return;
        const sentinel = await wl.request('screen');
        if (cancelled) {
          await sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        setIsActive(true);
        const handleRelease = () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
          if (!cancelled) {
            setIsActive(false);
          }
        };
        sentinel.addEventListener('release', handleRelease);
      } catch {
        if (!cancelled) {
          setIsActive(false);
        }
      }
    };

    void requestLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void requestLock();
      }
    };

    const handleFirstInteraction = () => {
      if (!sentinelRef.current || sentinelRef.current.released) {
        void requestLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointerdown', handleFirstInteraction);
      void releaseCurrent();
    };
  }, [enabled, isSupported]);

  return { isSupported, isActive };
}
