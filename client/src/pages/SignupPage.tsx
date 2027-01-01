import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { useAuth } from '../hooks/useAuth';
import { ApiError } from '../lib/api';

const CURRENCIES = ['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR'];

function strengthOf(password: string): { score: number; label: string; color: string } {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  const labels = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];
  const colors = ['#d6336c', '#e85d04', '#faa307', '#2fbf9b', '#12805c'];
  return { score, label: labels[score], color: colors[score] };
}

export default function SignupPage() {
  const { user, signup } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [currency, setCurrency] = useState('PKR');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState('');
  const [busy, setBusy] = useState(false);
  const strength = strengthOf(password);

  if (user) return <Navigate to="/app" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Please enter your name.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Please enter a valid email address.';
    if (password.length < 8) next.password = 'Password must be at least 8 characters.';
    setErrors(next);
    setAlert('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await signup(name.trim(), email.trim(), password, currency);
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
      <p className="auth-eyebrow">GET STARTED FREE</p>
      <h2 className="auth-title">Create your account</h2>
      <p className="auth-note">Start understanding your money in under a minute.</p>
      {alert && <div className="form-alert error">{alert}</div>}
      <form onSubmit={onSubmit} noValidate>
        <div className={`field${errors.name ? ' has-error' : ''}`}>
          <label htmlFor="name">Full name</label>
          <input id="name" autoComplete="name" placeholder="Your name"
            value={name} onChange={(e) => setName(e.target.value)} />
          {errors.name && <div className="field-error">{errors.name}</div>}
        </div>
        <div className={`field${errors.email ? ' has-error' : ''}`}>
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} />
          {errors.email && <div className="field-error">{errors.email}</div>}
        </div>
        <div className={`field${errors.password ? ' has-error' : ''}`}>
          <label htmlFor="password">Password</label>
          <div className="password-wrap">
            <input id="password" type={show ? 'text' : 'password'} autoComplete="new-password"
              placeholder="At least 8 characters" value={password}
              onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="eye-btn" onClick={() => setShow(!show)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
          {password && (
            <>
              <div className="strength">
                {[0, 1, 2, 3].map((i) => (
                  <i key={i} style={{ background: i < strength.score ? strength.color : undefined }} />
                ))}
              </div>
              <div className="strength-label">Password strength: {strength.label}</div>
            </>
          )}
          {errors.password && <div className="field-error">{errors.password}</div>}
        </div>
        <div className="field">
          <label htmlFor="currency">Currency</label>
          <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <button className="auth-submit" type="submit" disabled={busy}>
          {busy ? 'Creating account…' : 'Create Account'}
        </button>
      </form>
      <p className="auth-switch">
        Already have an account? <Link className="auth-link" to="/login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
