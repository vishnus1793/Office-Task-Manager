import { useEffect, useState } from 'react';
import { remainingText } from './time.mjs';

export default function ReminderCountdown({ at }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <p className="text-xs text-brand-600 dark:text-brand-400 mt-1" aria-label="Time until reminder">
    ⏰ {remainingText(at, now)}
  </p>;
}
