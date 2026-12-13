import { useEffect, useRef } from 'react';

interface UseVisibilityGuardOptions {
  enabled: boolean;
  onLeave?: () => void;
  onReturn?: () => void;
}

export function useVisibilityGuard({
  enabled,
  onLeave,
  onReturn,
}: UseVisibilityGuardOptions): void {
  const onLeaveRef = useRef(onLeave);
  const onReturnRef = useRef(onReturn);
  const wasHiddenRef = useRef(false);

  onLeaveRef.current = onLeave;
  onReturnRef.current = onReturn;

  useEffect(() => {
    if (!enabled || typeof document === 'undefined') {
      wasHiddenRef.current = false;
      return;
    }

    const handleVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        wasHiddenRef.current = true;
        onLeaveRef.current?.();
      } else if (
        document.visibilityState === 'visible' &&
        wasHiddenRef.current
      ) {
        wasHiddenRef.current = false;
        onReturnRef.current?.();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled]);
}
