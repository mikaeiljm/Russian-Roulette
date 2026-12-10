import { useState, type FormEvent } from 'react';
import { AuthServiceError } from './authService';
import { useAuth } from './AuthProvider';
import { navigate } from '../app/navigation';

export type AuthMode = 'register' | 'login';

export function AuthDialog({ mode, close }: { mode: AuthMode; close: () => void }) {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '');
    const password = String(form.get('password') || '');
    try {
      if (mode === 'register') {
        await auth.register({
          username: String(form.get('username') || ''),
          email,
          password,
          passwordConfirm: String(form.get('passwordConfirm') || ''),
        });
      } else {
        await auth.login(email, password);
      }
      close();
      navigate('/rooms');
    } catch (requestError) {
      setError(requestError instanceof AuthServiceError ? requestError.message : 'The request could not be completed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !busy && close()}>
    <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <button className="dialog-close" type="button" onClick={close} disabled={busy} aria-label="Close">×</button>
      <p className="eyebrow">LAST CHAMBER ACCOUNT</p>
      <h2 id="dialog-title">{mode === 'register' ? 'Create account' : 'Welcome back'}</h2>
      <p className="dialog-copy">{mode === 'register' ? 'Create an account to enter the room lobby.' : 'Log in to continue to the room lobby.'}</p>
      <form onSubmit={submit}>
        {mode === 'register' && <label>Username<input name="username" autoComplete="username" minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" title="Use letters, numbers, and underscores only." required /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <label>Password<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 8 : undefined} required /></label>
        {mode === 'register' && <label>Confirm password<input name="passwordConfirm" type="password" autoComplete="new-password" minLength={8} required /></label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary form-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Login'}</button>
      </form>
      <p className="dialog-note">Passwords are sent directly to PocketBase over HTTPS in production and are never stored by this app.</p>
    </section>
  </div>;
}
