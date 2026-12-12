import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useNavigate, AppLink } from '../components/AppShell.jsx';
import { formatApiError } from '../services/api.js';
import { Button, Field, Notice, SelectInput, TextInput } from '../components/ui.jsx';

function AuthFrame({ register = false, children }) {
  return <main className="auth-screen"><section className="auth-promo"><AppLink to="/login" className="brand-lockup"><span className="brand-mark">A</span><span><strong>AegisFit</strong><small>PERSONAL FITNESS</small></span></AppLink><div className="auth-message"><p className="eyebrow">A more considered way to train</p><h1>Build a routine that fits your life.</h1><p>Plan activity, track what you record, and keep project-defined restrictions in view.</p><div className="auth-orbit" aria-hidden="true"><span>TRAIN</span><i>+</i><span>RECOVER</span><i>+</i><span>REPEAT</span></div></div><span className="auth-promo-footer">AegisFit AI <span>·</span> B.Tech Major Project</span></section><section className="auth-form-wrap"><div className="auth-form-card"><div className="auth-mobile-brand"><span className="brand-mark">A</span><strong>AegisFit</strong></div>{children}<p className="auth-not-medical">Fitness planning information is not medical advice.</p></div></section></main>;
}

export function LoginPage() {
  const { login } = useAuth(); const { navigate } = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' }); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const update = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }));
  async function submit(event) { event.preventDefault(); setBusy(true); setError(''); try { await login(form); navigate('/dashboard', { replace: true }); } catch (issue) { setError(formatApiError(issue)); } finally { setBusy(false); } }
  return <AuthFrame><p className="eyebrow">Welcome back</p><h2>Sign in to your space</h2><p className="auth-lead">Pick up where you left off with your fitness plan.</p><Notice tone="error">{error}</Notice><form className="form-stack" onSubmit={submit}>
    <Field label="Email address"><TextInput type="email" autoComplete="email" value={form.email} onChange={update('email')} required maxLength={254} /></Field>
    <Field label="Password"><TextInput type="password" autoComplete="current-password" value={form.password} onChange={update('password')} required maxLength={72} /></Field>
    <Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <span aria-hidden="true">→</span></Button>
  </form><p className="auth-switch">New to AegisFit? <AppLink to="/register">Create an account</AppLink></p></AuthFrame>;
}

export function RegisterPage() {
  const { register } = useAuth(); const { navigate } = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', age: '', gender: '', height: '', weight: '', dietPreference: '', goal: '', lifestyle: '', isAdult: '' }); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const update = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }));
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const body = { name: form.name, email: form.email, password: form.password };
    if (form.isAdult !== '') body.isAdult = form.isAdult === 'true';
    for (const key of ['age', 'height', 'weight']) if (form[key] !== '') body[key] = Number(form[key]);
    for (const key of ['gender', 'goal', 'lifestyle', 'dietPreference']) if (form[key]) body[key] = form[key];
    try { await register(body); navigate('/dashboard', { replace: true }); } catch (issue) { setError(formatApiError(issue)); } finally { setBusy(false); }
  }
  return <AuthFrame register><p className="eyebrow">Get started</p><h2>Create your account</h2><p className="auth-lead">A few details help personalize your workspace. You can add them later.</p><Notice tone="error">{error}</Notice><form className="form-stack" onSubmit={submit}>
    <Field label="Full name"><TextInput autoComplete="name" value={form.name} onChange={update('name')} required maxLength={100} /></Field>
    <Field label="Email address"><TextInput type="email" autoComplete="email" value={form.email} onChange={update('email')} required maxLength={254} /></Field>
    <Field label="Password" hint="At least 12 characters."><TextInput type="password" autoComplete="new-password" value={form.password} onChange={update('password')} required minLength={12} maxLength={72} /></Field>
    <div className="form-grid"><Field label="Age"><TextInput type="number" min="1" max="120" value={form.age} onChange={update('age')} /></Field><Field label="Gender"><TextInput value={form.gender} onChange={update('gender')} maxLength={40} placeholder="Optional" /></Field><Field label="Height (cm)"><TextInput type="number" min="1" max="260" step="0.1" value={form.height} onChange={update('height')} /></Field><Field label="Weight (kg)"><TextInput type="number" min="1" max="500" step="0.1" value={form.weight} onChange={update('weight')} /></Field></div>
    <Field label="Diet preference"><SelectInput value={form.dietPreference} onChange={update('dietPreference')}><option value="">Choose later</option><option value="vegetarian">Vegetarian</option><option value="non-vegetarian">Non-vegetarian</option><option value="vegan">Vegan</option><option value="other">Other</option></SelectInput></Field>
    <Field label="Are you 18 years old or older?"><SelectInput value={form.isAdult} onChange={update('isAdult')} required><option value="">Select one</option><option value="true">Yes, I am 18 or older.</option><option value="false">No, I am under 18.</option></SelectInput><span className="field-hint">This is self-declared and does not verify your identity or change access to AegisFit features.</span></Field>
    <Button type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'} <span aria-hidden="true">→</span></Button>
  </form><p className="auth-switch">Already have an account? <AppLink to="/login">Sign in</AppLink></p></AuthFrame>;
}
