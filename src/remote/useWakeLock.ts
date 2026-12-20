import { useEffect } from 'react';

// Keeps the screen on while `active`, so the phone doesn't lock mid-game and drop the
// connection. Best effort: browsers without the Wake Lock API just don't get it. The lock
// is released by the browser whenever the page is hidden, so it is taken again on return.
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !navigator.wakeLock?.request) return;
    let stopped = false;
    let sentinel: WakeLockSentinel | null = null;

    const acquire = async () => {
      if (sentinel && !sentinel.released) return;
      try {
        const s = await navigator.wakeLock.request('screen');
        if (stopped) {
          s.release().catch(() => {});
          return;
        }
        sentinel = s;
      } catch {
        // Denied (low battery, or not allowed here). Nothing to do about it.
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [active]);
}
