import { useEffect, useState } from 'react';
import { useTimers } from './TimeProvider';
import { elapsedAt, remainingAt, formatTime } from './timer.mjs';
import './time.css';
function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(id); }, []);
  return now;
}
function Controls({ kind, timer, complete }) {
  const { command } = useTimers();
  const running = timer.startedAt !== null;
  return <div className="time-controls">
    <button className="btn-primary" disabled={running || complete} onClick={() => command(kind, 'start')}>{timer.elapsed > 0 ? 'Resume' : 'Start'}</button>
    <button className="btn-secondary" disabled={!running} onClick={() => command(kind, 'pause')}>Pause</button>
    <button className="btn-secondary" onClick={() => command(kind, 'reset')}>Reset</button>
  </div>;
}
function Clock({ now }) {
  const [hour12, setHour12] = useState(false);
  return <section className="card time-clock"><h2>Local time</h2><div className="time-digits">{new Date(now).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12 })}</div><p>{new Date(now).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p><p>{Intl.DateTimeFormat().resolvedOptions().timeZone}</p><button className="btn-secondary" onClick={() => setHour12(v => !v)}>{hour12 ? 'Use 24-hour format' : 'Use 12-hour format'}</button></section>;
}
function Countdown({ now }) {
  const { countdown, setDuration } = useTimers();
  const [minutes, setMinutes] = useState(() => String(Math.floor(countdown.duration / 60000)));
  const [seconds, setSeconds] = useState(() => String(Math.floor(countdown.duration / 1000) % 60));
  const remaining = remainingAt(countdown, now);
  const running = countdown.startedAt !== null;
  return <section className="card time-panel"><h2>Countdown</h2><div className="time-digits">{formatTime(remaining, true)}</div><p role="status">{remaining === 0 ? 'Complete' : running ? 'Running' : countdown.elapsed ? 'Paused' : 'Ready'}</p><Controls kind="countdown" timer={countdown} complete={remaining === 0}/><form className="time-settings" onSubmit={e => { e.preventDefault(); setDuration((Number(minutes)*60+Number(seconds))*1000); }}><label>Minutes<input className="input" type="number" min="0" max="5999" step="1" required disabled={running} value={minutes} onChange={e=>setMinutes(e.target.value)}/></label><label>Seconds<input className="input" type="number" min="0" max="59" step="1" required disabled={running} value={seconds} onChange={e=>setSeconds(e.target.value)}/></label><button className="btn-secondary" disabled={running || Number(minutes)+Number(seconds) === 0}>Set</button></form><div className="time-controls">{[5,15,25,60].map(m => <button key={m} className="btn-secondary" disabled={running} onClick={() => { setMinutes(String(m)); setSeconds('0'); setDuration(m*60000); }}>{m} min</button>)}</div></section>;
}
function Stopwatch({ now }) {
  const { stopwatch } = useTimers();
  return <section className="card time-panel"><h2>Stopwatch</h2><div className="time-digits">{formatTime(elapsedAt(stopwatch, now))}</div><p>{stopwatch.startedAt !== null ? 'Running' : stopwatch.elapsed ? 'Paused' : 'Ready'}</p><Controls kind="stopwatch" timer={stopwatch}/></section>;
}
export default function TimePage() {
  const now = useClock();
  return <div className="time-page"><header><h1>Time &amp; Timer</h1><p>Keep track of time and focus on your work.</p></header><Clock now={now}/><div className="time-grid"><Countdown now={now}/><Stopwatch now={now}/></div><p className="time-note">Timers continue across pages and are saved on this browser for your account.</p></div>;
}
