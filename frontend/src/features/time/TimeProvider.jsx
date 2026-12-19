import { createContext, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { initialTimer, remainingAt, transition } from './timer.mjs';
const Context = createContext(null);
function read(key, duration) {
  try {
    const t = JSON.parse(localStorage.getItem(key));
    if (t && Number.isFinite(t.duration) && t.duration >= 0 && Number.isFinite(t.elapsed) && t.elapsed >= 0 && (t.startedAt === null || Number.isFinite(t.startedAt))) return t;
  } catch {}
  return initialTimer(duration);
}
export function TimeProvider({ children, accountId }) {
  const prefix = `taskflow.time.${accountId}.`;
  const [countdown, setCountdown] = useState(() => read(prefix + 'countdown', 1500000));
  const [stopwatch, setStopwatch] = useState(() => read(prefix + 'stopwatch', 0));
  useEffect(() => { try { localStorage.setItem(prefix + 'countdown', JSON.stringify(countdown)); } catch {} }, [prefix, countdown]);
  useEffect(() => { try { localStorage.setItem(prefix + 'stopwatch', JSON.stringify(stopwatch)); } catch {} }, [prefix, stopwatch]);
  useEffect(() => {
    if (countdown.startedAt === null) return;
    const check = () => {
      if (remainingAt(countdown, Date.now()) === 0) {
        setCountdown(t => transition(t, 'pause', Date.now(), true));
        toast.success('Countdown complete', { id: 'countdown-complete' });
      }
    };
    const id = setInterval(check, 250);
    check();
    return () => clearInterval(id);
  }, [countdown]);
  const command = (kind, action) => {
    const setter = kind === 'countdown' ? setCountdown : setStopwatch;
    setter(t => transition(t, action, Date.now(), kind === 'countdown'));
  };
  const setDuration = ms => { if (Number.isFinite(ms) && ms > 0 && ms <= 359999000) setCountdown(t => t.startedAt === null ? initialTimer(ms) : t); };
  return <Context.Provider value={{ countdown, stopwatch, command, setDuration }}>{children}</Context.Provider>;
}
export const useTimers = () => useContext(Context);
