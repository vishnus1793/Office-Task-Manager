import { useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { useFetch } from '../../hooks';

export default function SecurityPage() {
  const { data: status, error, refetch } = useFetch('/auth/security');
  const [action, setAction] = useState(null);
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState([]);
  const [busy, setBusy] = useState(false);
  const origin = status?.passkeyOrigin;
  const wrongOrigin = origin && origin !== window.location.origin;
  const close = () => {
    setAction(null);
    setSetup(null);
  };

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = form.get('password');
    const code = form.get('code')?.trim();
    setBusy(true);
    try {
      if (setup) {
        const { data } = await api.post('/auth/totp/confirm', { ticket: setup.ticket, code });
        setCodes(data.codes);
      } else if (action.type === 'setup') {
        const { data } = await api.post('/auth/totp/setup', { password });
        setSetup(data);
        return;
      } else if (action.type === 'remove') {
        await api.post('/auth/passkey/remove', { id: action.id, password, code });
        toast.success('Passkey removed');
      } else {
        const { data } = await api.post('/auth/passkey/register/options', { password, code });
        const response = await startRegistration({ optionsJSON: data.options });
        await api.post('/auth/passkey/register/verify', { ticket: data.ticket, response });
        toast.success('Passkey registered');
      }
      close();
      await refetch();
    } catch (err) {
      if (setup) close();
      event.target.reset();
      toast.error(err.response?.data?.message || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="security-panel space-y-4">
      <h1 className="text-2xl font-bold">Account security</h1>
      {error && <p role="alert">{error}</p>}
      {!status && !error && <p>Loading security settings…</p>}
      {status && <div className="card divide-y">
        <section>
          <div className="security-row">
            <div>
              <h2>Passkeys</h2>
              <p>{status.passkeys.length} registered</p>
            </div>
            {!wrongOrigin && <button className="btn-secondary" disabled={!!action}
              onClick={() => setAction({ type: 'add', label: 'Add passkey' })}>Add passkey</button>}
          </div>
          {wrongOrigin && <p>To add or use a passkey, sign in at <a href={origin + '/security'}>{origin}</a>.</p>}
          {status.passkeys.map((key, i) => (
            <div key={key.id} className="security-row">
              <span>Passkey {i + 1} · {key.id.slice(0, 8)}…</span>
              <button className="btn-secondary" disabled={!!action}
                onClick={() => setAction({ type: 'remove', id: key.id, label: 'Remove passkey ' + (i + 1) })}>
                Remove
              </button>
            </div>
          ))}
        </section>
        <section className="security-row">
          <div>
            <h2>Authenticator app</h2>
            <p>{status.totp ? `Enabled · ${status.recoveryCount} recovery codes left` : 'Two-factor authentication is off'}</p>
          </div>
          {!status.totp && <button className="btn-secondary" disabled={!!action}
            onClick={() => setAction({ type: 'setup', label: 'Set up authenticator' })}>Set up</button>}
        </section>
        {action && <form key={setup ? 'confirm' : action.type} className="space-y-4" onSubmit={submit}>
          <h2>{action.label}</h2>
          {setup ? <>
            <img src={setup.qr} width="180" alt="Scan with your authenticator app" />
            <p>Manual key <code>{setup.secret}</code></p>
          </> : <label className="label">Current password
            <input className="input" name="password" type="password" autoComplete="current-password" required />
          </label>}
          {(setup || status.totp) && <label className="label">
            {setup ? 'Six-digit authenticator code' : 'New authenticator code or unused recovery code'}
            <input className="input" name="code" autoComplete="one-time-code" required
              inputMode={setup ? 'numeric' : 'text'}
              pattern={setup ? '[0-9]{6}' : '[0-9]{6}|[a-fA-F0-9]{32}'} />
          </label>}
          <div className="flex gap-2">
            <button className="btn-primary" disabled={busy}>{setup ? 'Enable MFA' : action.label}</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={close}>Cancel</button>
          </div>
        </form>}
        {codes.length > 0 && <section className="space-y-4">
          <h2>Save these recovery codes now. They won’t be shown again.</h2>
          <pre>{codes.join('\n')}</pre>
          <button className="btn-secondary" onClick={() => setCodes([])}>I saved my codes</button>
        </section>}
      </div>}
    </div>
  );
}
