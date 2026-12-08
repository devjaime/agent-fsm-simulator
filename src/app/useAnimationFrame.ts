import { useEffect, useRef } from "react";

/**
 * Calls `cb(now, dt)` on every animation frame. dt is in seconds, clamped to 1s so a slow
 * or throttled tab keeps the chosen speed without jumping far ahead after being hidden.
 */
export function useAnimationFrame(cb: (now: number, dt: number) => void): void {
  const ref = useRef(cb);
  useEffect(() => {
    ref.current = cb;
  });
  useEffect(() => {
    let id = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(1, Math.max(0, (now - last) / 1000));
      last = now;
      ref.current(now, dt);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
}
