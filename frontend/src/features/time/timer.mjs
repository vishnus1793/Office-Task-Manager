export const initialTimer = (duration = 0) => ({ duration, elapsed: 0, startedAt: null });
export const elapsedAt = (timer, now) => timer.elapsed + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt));
export const remainingAt = (timer, now) => Math.max(0, timer.duration - elapsedAt(timer, now));
export function transition(timer, action, now, countdown = false) {
  switch (action) {
    case 'start': return timer.startedAt !== null || (countdown && remainingAt(timer, now) === 0) ? timer : { ...timer, startedAt: now };
    case 'pause': return { ...timer, elapsed: countdown ? Math.min(timer.duration, elapsedAt(timer, now)) : elapsedAt(timer, now), startedAt: null };
    case 'reset': return initialTimer(timer.duration);
    default: return timer;
  }
}
export function formatTime(ms, roundUp = false) {
  const s = Math.max(0, (roundUp ? Math.ceil : Math.floor)(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');
}
