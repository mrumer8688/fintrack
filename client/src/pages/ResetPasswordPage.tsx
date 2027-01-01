import { FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { api, ApiError } from '../lib/api';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (password.length < 8) next.password = 'Password must be at least 8 characters.';
    if (confirm !== password) next.confirm = 'Passwords do not match.';
    setErrors(next);
    setAlert('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const { message } = await api<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setAlert(message);
      setDone(true);
    } catch (err) {
      setAlert((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <p className="auth-eyebrow">RESET PASSWORD</p>
      <h2 className="auth-title">{done ? 'Password updated' : 'Choose a new password'}</h2>
      <p className="auth-note">
        {done
          ? 'Your password has been changed. Log in with your new password.'
          : 'Pick a strong password you have not used before.'}
      </p>
      {alert && <div className={`form-alert ${done ? 'success' : 'error'}`}>{alert}</div>}
      {!token && !done && (
        <div className="form-alert error">
          This reset link is incomplete. Please request a new one from the forgot password page.
        </div>
      )}
      {!done && token && (
        <form onSubmit={onSubmit} noValidate>
          <div className={`field${errors.password ? ' has-error' : ''}`}>
            <label htmlFor="password">New password</label>
            <div className="password-wrap">
              <input id="password" type={show ? 'text' : 'password'} autoComplete="new-password"
                placeholder="At least 8 characters" value={password}
                onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="eye-btn" onClick={() => setShow(!show)}>
                {show ? 'Hide' : 'Show'}
              </button>
            </div>
            {errors.password && <div className="field-error">{errors.password}</div>}
          </div>
          <div className={`field${errors.confirm ? ' has-error' : ''}`}>
            <label htmlFor="confirm">Confirm new password</label>
            <input id="confirm" type={show ? 'text' : 'password'} autoComplete="new-password"
              placeholder="Type it again" value={confirm}
              onChange={(e) => setConfirm(e.target.value)} />
            {errors.confirm && <div className="field-error">{errors.confirm}</div>}
          </div>
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? 'Updating…' : 'Update Password'}
          </button>
        </form>
      )}
      <p className="auth-switch">
        <Link className="auth-link" to="/login">Back to log in</Link>
      </p>
    </AuthLayout>
  );
}
