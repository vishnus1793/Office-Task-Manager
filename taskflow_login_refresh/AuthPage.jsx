import api from '../../api/axios';
import { startAuthentication } from '@simplewebauthn/browser';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { Spinner } from '../ui';
import './auth-refresh.css';

const AuthPage = () => {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [ticket, setTicket] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [passkeyOrigin, setPasskeyOrigin] = useState('');
  const { login, signup, completeLogin } = useAuth();
  const navigate = useNavigate();

  const resetChallenge = () => {
    setTicket('');
    setCode('');
    setRecovery(false);
  };

  const passkey = async () => {
    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/passkey/login/options');
      if (data.passkeyOrigin && data.passkeyOrigin !== window.location.origin) {
        setPasskeyOrigin(data.passkeyOrigin);
        return;
      }
      const response = await startAuthentication({ optionsJSON: data.options });
      const result = await api.post('/auth/passkey/login/verify', { ticket: data.ticket, response });
      completeLogin(result.data);
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Passkey sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      if (ticket) {
        const { data } = await api.post('/auth/mfa/login', { ticket, code: code.trim() });
        completeLogin(data);
        toast.success('Signed in successfully');
        navigate('/dashboard');
        return;
      }
      if (mode === 'login') {
        const result = await login(form.email, form.password);
        if (result.mfaRequired) {
          setTicket(result.ticket);
          setCode('');
          return;
        }
        toast.success('Welcome back!');
      } else {
        await signup(form.name, form.email, form.password);
        toast.success('Account created!');
      }
      navigate('/dashboard');
    } catch (err) {
      // A failed factor consumes the server-side ticket. Restart password login.
      if (ticket) resetChallenge();
      toast.error(err.response?.data?.message || 'Unable to sign in. Check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="tf-auth-page">
      <section className="tf-auth-shell" aria-label="Taskflow authentication">
        <aside className="tf-auth-aside" aria-hidden="true">
          <div className="tf-auth-aside-top"><span className="tf-auth-mark">✓</span><span className="tf-auth-aside-brand">taskflow<span className="tf-auth-brand-dot">.</span></span></div>
          <div className="tf-auth-aside-copy">
            <div className="tf-auth-eyebrow">YOUR WORKSPACE, IN FOCUS</div>
            <h2>Less noise.<br />More progress.</h2>
            <p>One clear place to organize projects, stay on top of tasks, and make each day count.</p>
            <div className="tf-auth-aside-decoration"><span /><span /><span /></div>
          </div>
          <div className="tf-auth-aside-footer">PLAN WITH CLARITY <span>·</span> WORK WITH PURPOSE</div>
        </aside>

        <div className="tf-auth-panel">
          <div className="tf-auth-mobile-brand"><span className="tf-auth-mark">✓</span><strong>taskflow.</strong></div>
          <div className="tf-auth-content">
            <div className="tf-auth-heading">
              <span className="tf-auth-overline">WELCOME TO TASKFLOW</span>
              <h1>{ticket ? 'One more step' : mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
              <p>{ticket ? 'Confirm your identity to finish signing in.' : mode === 'login' ? 'Sign in to pick up where you left off.' : 'Start organizing your work in minutes.'}</p>
            </div>

            {!ticket && <div className="tf-auth-tabs" role="group" aria-label="Account access">
              <button type="button" disabled={submitting} className={mode === 'login' ? 'active' : ''} aria-pressed={mode === 'login'} onClick={() => { setMode('login'); resetChallenge(); }}>Sign in</button>
              <button type="button" disabled={submitting} className={mode === 'signup' ? 'active' : ''} aria-pressed={mode === 'signup'} onClick={() => { setMode('signup'); resetChallenge(); }}>Create account</button>
            </div>}

            <form className="tf-auth-form" onSubmit={handleSubmit}>
              {ticket ? <>
                <label htmlFor="factor">{recovery ? 'Recovery code' : 'Authenticator code'}</label>
                <input id="factor" className="tf-auth-field" type="text" autoComplete="one-time-code" autoFocus
                  inputMode={recovery ? 'text' : 'numeric'}
                  pattern={recovery ? '[a-fA-F0-9]{32}' : '[0-9]{6}'}
                  title={recovery ? 'Enter your 32-character recovery code' : 'Enter your six-digit authenticator code'}
                  placeholder={recovery ? 'Enter recovery code' : '000000'} value={code}
                  onChange={(e) => setCode(e.target.value.trim())} required />
                <button type="submit" className="tf-auth-submit" disabled={submitting}>{submitting ? <Spinner size="sm" /> : 'Verify and continue'}</button>
                <button type="button" className="tf-auth-text-button" disabled={submitting} onClick={() => { setRecovery(!recovery); setCode(''); }}>
                  {recovery ? 'Use authenticator code instead' : 'Use a recovery code instead'}
                </button>
                <button type="button" className="tf-auth-text-button" disabled={submitting} onClick={resetChallenge}>Back to sign in</button>
              </> : <>
                {mode === 'signup' && <>
                  <label htmlFor="auth-name">Full name</label>
                  <input id="auth-name" className="tf-auth-field" type="text" autoComplete="name" placeholder="Your full name"
                    value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
                </>}
                <label htmlFor="auth-email">Email address</label>
                <input id="auth-email" className="tf-auth-field" type="email" autoComplete="email" placeholder="name@company.com"
                  value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                <div className="tf-auth-label-row"><label htmlFor="auth-password">Password</label></div>
                <div className="tf-auth-password-wrap">
                  <input id="auth-password" className="tf-auth-field" type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="Enter your password"
                    value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required minLength={mode === 'signup' ? 6 : undefined} />
                  <button type="button" className="tf-auth-show" aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((current) => !current)}>{showPassword ? 'Hide' : 'Show'}</button>
                </div>
                {mode === 'signup' && <p className="tf-auth-hint">Minimum six characters, including a number.</p>}
                <button type="submit" className="tf-auth-submit" disabled={submitting}>
                  {submitting ? <Spinner size="sm" /> : mode === 'login' ? 'Sign in' : 'Create account'}
                  {!submitting && <span aria-hidden="true">→</span>}
                </button>
              </>}
            </form>

            {!ticket && mode === 'login' && <div className="tf-auth-alternative">
              <div className="tf-auth-divider"><span>OR CONTINUE WITH</span></div>
              {passkeyOrigin ? <a className="tf-auth-passkey" href={passkeyOrigin + '/login'}>
                Use a passkey at {passkeyOrigin}
              </a> : <button type="button" disabled={submitting} className="tf-auth-passkey" onClick={passkey}>
                <span className="tf-auth-passkey-icon" aria-hidden="true">◇</span> Sign in with Passkey
              </button>}
              <p className="tf-auth-secondary-note">MFA is requested automatically if enabled on your account.</p>
            </div>}
          </div>
          <footer className="tf-auth-footer">SECURE ACCESS <span>·</span> TASKFLOW</footer>
        </div>
      </section>
    </main>
  );
};

export default AuthPage;
