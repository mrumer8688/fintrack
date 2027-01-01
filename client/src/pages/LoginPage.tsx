import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { useAuth } from '../hooks/useAuth';
import { ApiError } from '../lib/api';
import Icon from '../components/icons';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/app" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Please enter a valid email address.';
    if (!password) next.password = 'Please enter your password.';
    setErrors(next);
    setAlert('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await login(email.trim(), password);
      navigate('/app');
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.fields) setErrors(apiErr.fields);
      setAlert(apiErr.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <p className="auth-eyebrow">WELCOME BACK</p>
      <h2 className="auth-title">Login to <em className="title-em">FinTrack</em></h2>
      <p className="auth-note">Your money, clear and simple. Pick up right where you left off.</p>
      {alert && <div className="form-alert error">{alert}</div>}
      <form onSubmit={onSubmit} noValidate>
        <div className={`field${errors.email ? ' has-error' : ''}`}>
          <label htmlFor="email">Email address</label>
          <div className="input-icon-wrap"><span className="input-icon" aria-hidden="true"><Icon name="mail" size={17} /></span><input id="email" type="email" autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          {errors.email && <div className="field-error">{errors.email}</div>}
        </div>
        <div className={`field${errors.password ? ' has-error' : ''}`}>
          <label htmlFor="password">Password</label>
          <div className="password-wrap input-icon-wrap">
            <span className="input-icon" aria-hidden="true"><Icon name="lock" size={17} /></span>
            <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password"
              placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="eye-btn" onClick={() => setShow(!show)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
          {errors.password && <div className="field-error">{errors.password}</div>}
        </div>
        <div className="auth-row">
          <label><input type="checkbox" defaultChecked /> Remember me</label>
          <Link className="auth-link" to="/forgot-password">Forgot password?</Link>
        </div>
        <button className="auth-submit" type="submit" disabled={busy}>
          {busy ? 'Logging in…' : 'Login →'}
        </button>
      </form>
      <p className="auth-switch">
        New to FinTrack? <Link className="auth-link" to="/signup">Create an account</Link>
      </p>
    </AuthLayout>
  );
}
