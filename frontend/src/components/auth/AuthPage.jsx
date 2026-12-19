import api from '../../api/axios';
import { startAuthentication } from '@simplewebauthn/browser';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { Spinner } from '../ui';

const AuthPage = () => {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [submitting, setSubmitting] = useState(false);
  const { login, signup, completeLogin } = useAuth();
  const navigate = useNavigate();
  const [ticket, setTicket] = useState('');
  const [code, setCode] = useState('');
  const passkey = async () => {
    setSubmitting(true);
    try {
      const {data} = await api.post('/auth/passkey/login/options');
      const response = await startAuthentication({optionsJSON:data.options});
      const result = await api.post('/auth/passkey/login/verify',{ticket:data.ticket,response});
      completeLogin(result.data); navigate('/dashboard');
    } catch(err) { toast.error(err.response?.data?.message || err.message); }
    finally { setSubmitting(false); }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if(ticket){const {data}=await api.post('/auth/mfa/login',{ticket,code});completeLogin(data);navigate('/dashboard');return;}
      if (mode === 'login') {
        const data = await login(form.email, form.password);
        if(data.mfaRequired){setTicket(data.ticket);return;}
        toast.success('Welcome back!');
      } else {
        await signup(form.name, form.email, form.password);
        toast.success('Account created!');
      }
      navigate('/dashboard');
    } catch (err) {
      if(ticket){setTicket('');setCode('');}
      toast.error(err.response?.data?.message || 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-50 dark:bg-surface-950 p-4">

      <div className="relative w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-brand-600 rounded-2xl  mb-4">
            <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-3xl font-display font-bold text-surface-900 dark:text-white">Taskflow</h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">Team task management, simplified</p>
        </div>

        <div className="card p-8">
          {/* Tab switcher */}
          <div className="flex bg-surface-100 dark:bg-surface-700 rounded-xl p-1 mb-6">
            {['login', 'signup'].map((m) => (
              <button
                key={m}
                onClick={() => {setMode(m);setTicket('');}}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg capitalize  ${
                  mode === m
                    ? 'bg-white dark:bg-surface-600 text-surface-900 dark:text-white '
                    : 'text-surface-500 dark:text-surface-400 hover:text-surface-700'
                }`}
              >
                {m === 'login' ? 'Sign In' : 'Sign Up'}
              </button>
            ))}
          </div>

          {mode === 'login' && !ticket && <button disabled={submitting} className="btn-secondary w-full mb-4" onClick={passkey}>Sign in with passkey / phone QR</button>}
          <form onSubmit={handleSubmit} className="space-y-4">
            {ticket ? <div><label className="label">Authenticator or recovery code</label><input className="input" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value)} required/><button className="btn-primary w-full mt-2" disabled={submitting}>Verify</button><button type="button" className="btn-secondary w-full mt-2" onClick={()=>setTicket('')}>Back</button></div> : <>
            {mode === 'signup' && (
              <div>
                <label className="label">Full Name</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Jane Smith"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  minLength={2}
                />
              </div>
            )}
            <div>
              <label className="label">Email</label>
              <input
                type="email"
                className="input"
                placeholder="you@company.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="label">Password</label>
              <input
                type="password"
                className="input"
                placeholder={mode === 'signup' ? 'Min 6 chars, include a number' : '••••••••'}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
                minLength={6}
              />
            </div>
            <button type="submit" disabled={submitting} className="btn-primary w-full justify-center py-2.5 mt-2">
              {submitting ? <Spinner size="sm" /> : mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
            </>}
          </form>
        </div>
      </div>
    </div>
  );
};

export default AuthPage;
