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
  const [passkeyOrigin, setPasskeyOrigin] = useState('');
  const [recovery, setRecovery] = useState(false);

  const resetChallenge = () => {
    setTicket('');
    setCode('');
    setRecovery(false);
  };

  const passkey = async () => {
    setSubmitting(true);
    try {
      const {data} = await api.post('/auth/passkey/login/options');
      if (data.passkeyOrigin && data.passkeyOrigin !== window.location.origin) {
        setPasskeyOrigin(data.passkeyOrigin);
        return;
      }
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
      if (ticket) {
        const { data } = await api.post('/auth/mfa/login', { ticket, code: code.trim() });
        completeLogin(data);
        navigate('/dashboard');
        return;
      }
      if (mode === 'login') {
        const data = await login(form.email, form.password);
        if (data.mfaRequired) {
          setTicket(data.ticket);
          return;
        }
        toast.success('Welcome back!');
      } else {
        await signup(form.name, form.email, form.password);
        toast.success('Account created!');
      }
      navigate('/dashboard');
    } catch (err) {
      if (ticket) resetChallenge();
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
                disabled={submitting}
                onClick={() => {
                  setMode(m);
                  resetChallenge();
                }}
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

          {mode === 'login' && (
            <>
              {!ticket && (
                <div className="pb-5 mb-5 border-b border-surface-200 dark:border-surface-700">
                  {passkeyOrigin ? (
                    <a className="btn-secondary w-full" href={passkeyOrigin + '/login'}>
                      Use a passkey at {passkeyOrigin}
                    </a>
                  ) : (
                    <button type="button" disabled={submitting} className="btn-secondary w-full" onClick={passkey}>
                      Sign in with a Passkey
                    </button>
                  )}
                  <p className="text-sm text-center text-surface-500 mt-2">Use this device or scan a QR code with your phone.</p>
                </div>
              )}
              <h2 className="font-semibold text-surface-900 dark:text-white mb-2">Password + MFA</h2>
              {!ticket && (
                <p className="text-sm text-surface-500 mb-4">If MFA is enabled, you’ll enter a code after your password.</p>
              )}
            </>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            {ticket ? (
              <>
                <div>
                  <label htmlFor="factor" className="label">
                    {recovery ? 'Recovery code' : '6-digit authenticator code'}
                  </label>
                  <input
                    id="factor"
                    className="input"
                    autoComplete="one-time-code"
                    inputMode={recovery ? 'text' : 'numeric'}
                    pattern={recovery ? '[a-fA-F0-9]{32}' : '[0-9]{6}'}
                    title={recovery ? 'Enter a 32-character hexadecimal recovery code' : 'Enter six digits'}
                    value={code}
                    onChange={e => setCode(e.target.value.trim())}
                    required
                  />
                </div>
                <button type="submit" className="btn-primary w-full" disabled={submitting}>Verify</button>
                <button type="button" className="btn-secondary w-full" disabled={submitting}
                  onClick={() => {
                    setRecovery(!recovery);
                    setCode('');
                  }}>
                  {recovery ? 'Use an authenticator code' : 'Use a recovery code'}
                </button>
                <button type="button" className="btn-secondary w-full" disabled={submitting} onClick={resetChallenge}>
                  Back to sign in
                </button>
              </>
            ) : <>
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
