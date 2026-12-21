import { useEffect } from 'react';

/** Horloge vivante (1 s) pour le décompte d'essai et les minuteurs de baies. */
export function useLiveClock(setNowMs: (nowMs: number) => void): void {
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
}
