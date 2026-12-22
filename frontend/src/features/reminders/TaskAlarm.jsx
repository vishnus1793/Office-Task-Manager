import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../api/axios';

const storageKey = id => `taskflow-reminders-fired:${id}`;
const soundKey = id => `taskflow-alarm-enabled:${id}`;

export default function TaskAlarm({ user }) {
  const [enabled, setEnabled] = useState(false); // Audio needs a fresh user gesture after each page load.
  const [active, setActive] = useState(null);
  const [error, setError] = useState('');
  const audio = useRef(null);
  const activeRef = useRef(null);
  const pending = useRef([]);
  const seen = useRef(new Set());
  const polling = useRef(false);

  useEffect(() => {
    seen.current = new Set();
    if (user) {
      try { seen.current = new Set(JSON.parse(localStorage.getItem(storageKey(user.id)) || '[]')); } catch { /* Ignore stale data */ }
    }
  }, [user]);

  const enable = async () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) throw new Error('Audio not supported by this browser');
      if (!audio.current) audio.current = new Ctx();
      await audio.current.resume();
      setEnabled(true);
      localStorage.setItem(soundKey(user.id), 'yes');
      setError('');
      if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch (err) { setError(err.message || 'Could not enable alarm'); }
  };

  const beep = useCallback(() => {
    const ctx = audio.current;
    if (!ctx || ctx.state !== 'running') return;
    try {
      const start = ctx.currentTime;
      [0, 0.25, 0.5].forEach((offset) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = 880;
        gain.gain.setValueAtTime(0.001, start + offset);
        gain.gain.exponentialRampToValueAtTime(0.18, start + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.19);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start(start + offset);
        oscillator.stop(start + offset + 0.20);
      });
    } catch { /* Keep the visual alarm visible if the device rejects sound */ }
  }, []);

  const dismiss = () => { const next = pending.current.shift() || null; activeRef.current = next ? next.id : null; setActive(next); };
  useEffect(() => {
    if (!active) return undefined;
    beep();
    const timer = setInterval(beep, 3500);
    return () => clearInterval(timer);
  }, [active, beep]);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    const check = async () => {
      if (polling.current) return;
      polling.current = true;
      try {
        const [project, personal] = await Promise.all([
          api.get('/tasks', { params: { limit: 1000 } }),
          api.get('/normal'),
        ]);
        if (cancelled) return;
        const tasks = [...(project.data.tasks || []).filter(task => task.assignedTo === user.id || (!task.assignedTo && task.createdBy === user.id)), ...(personal.data.tasks || [])];
        const now = Date.now();
        for (const task of tasks) {
          if (!task.reminderAt || task.status === 'done') continue;
          const at = Date.parse(task.reminderAt);
          if (!Number.isFinite(at) || at > now || now - at > 24 * 3600 * 1000) continue;
          const key = `${task.id}:${at}`;
          if (seen.current.has(key)) continue;
          seen.current.add(key);
          const recent = [...seen.current].slice(-500);
          seen.current = new Set(recent);
          localStorage.setItem(storageKey(user.id), JSON.stringify(recent));
          if (!activeRef.current) { activeRef.current = task.id; setActive(task); } else { pending.current.push(task); }
          if ('Notification' in window && Notification.permission === 'granted') {
            try { new Notification('Taskflow reminder', { body: task.title, tag: key }); } catch { /* Unsupported notification */ }
          }
        }
      } catch { /* Poll again when connectivity recovers */ }
      finally { polling.current = false; }
    };
    check();
    const timer = setInterval(check, 15000);
    const onVisible = () => { if (!document.hidden) check(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', check);
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', check); };
  }, [user]);

  if (!user) return null;
  return <>
    {!enabled && <div role="status" style={{position:'fixed',right:16,bottom:16,zIndex:60,maxWidth:330,padding:16,borderRadius:14,background:'#312e81',color:'white',boxShadow:'0 12px 36px #0004'}}>
      <p style={{marginBottom:8}}>🔔 Enable Taskflow alarm sound. Your browser requires a click before it can play audio.</p>
      <button type="button" onClick={enable} style={{background:'white',color:'#312e81',padding:'8px 12px',borderRadius:8,fontWeight:700}}>Enable alarm sound</button>
      {error && <p role="alert">{error}</p>}
    </div>}
    {active && <div role="alertdialog" aria-modal="true" aria-label="Task reminder" style={{position:'fixed',inset:0,zIndex:100,display:'grid',placeItems:'center',background:'#0009',padding:20}}>
      <div style={{maxWidth:420,width:'100%',background:'var(--color-bg)',color:'var(--color-text)',padding:28,borderRadius:20,boxShadow:'0 15px 45px #0006'}}>
        <h2 style={{fontSize:24,fontWeight:800}}>⏰ Task reminder</h2>
        <p style={{margin:'16px 0',fontSize:18}}>{active.title}</p>
        <p style={{marginBottom:20}}>Your scheduled task reminder is due.</p>
        {!enabled && <button type="button" className="btn-secondary" onClick={enable}>Enable sound</button>}
        <button type="button" className="btn-primary" onClick={dismiss}>Stop alarm</button>
      </div>
    </div>}
  </>;
}
