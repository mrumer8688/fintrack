import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { api, ApiError } from '../lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [alert, setAlert] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    setAlert('');
    setBusy(true);
    try {
      const { message } = await api<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setAlert(message);
      setSent(true);
    } catch (err) {
      setAlert((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <p className="auth-eyebrow">FORGOT PASSWORD</p>
      <h2 className="auth-title">{sent ? 'Check your inbox' : 'Reset your password'}</h2>
      <p className="auth-note">
        {sent
          ? 'We have sent a password reset link to your email. It stays valid for one hour.'
          : 'Enter your account email and we will send you a password reset link.'}
      </p>
      {alert && <div className={`form-alert ${sent ? 'success' : 'error'}`}>{alert}</div>}
      {!sent && (
        <form onSubmit={onSubmit} noValidate>
          <div className={`field${error ? ' has-error' : ''}`}>
            <label htmlFor="email">Email address</label>
            <input id="email" type="email" autoComplete="email" placeholder="you@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} />
            {error && <div className="field-error">{error}</div>}
          </div>
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send Reset Link'}
          </button>
        </form>
      )}
      <p className="auth-switch">
        Remembered it? <Link className="auth-link" to="/login">Back to log in</Link>
      </p>
    </AuthLayout>
  );
}
