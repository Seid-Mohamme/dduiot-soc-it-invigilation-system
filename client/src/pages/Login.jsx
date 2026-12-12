import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

/* Demo credentials are shown in development builds only (npm run dev + seed).
   On a production build set VITE_SHOW_DEMO_HINT=1 to bring them back. */
const showDemoHint = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_HINT === '1';

const FEATURES = [
  ['calendar', 'Examination Scheduling', 'Manage midterm and final examination timetables.'],
  ['users', 'Invigilator Management', 'Assign instructors fairly based on availability and workload.'],
  ['shield', 'Clash Detection', 'Identify scheduling conflicts and overlapping assignments.'],
  ['clipboard', 'Attendance Monitoring', 'Record invigilator attendance and manage absences.'],
  ['bell', 'Notifications & Alerts', 'Notify assigned invigilators about examination duties and changes.'],
  ['chart', 'Reports & Analytics', 'Generate examination, workload, and attendance reports.'],
];

function PasswordInput({ value, onChange, placeholder, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input type={show ? 'text' : 'password'} value={value} onChange={onChange}
        placeholder={placeholder} autoComplete={autoComplete} />
      <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
        <Icon name={show ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}

/* Login screen. On a brand-new deployment (no admin yet) it switches to a one-time
   "Create the first admin" form - no shell access needed on Vercel. */
export default function Login({ onLogin }) {
  const [setup, setSetup] = useState(null);        // null = checking, else { needsSetup, requiresKey }
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [deptName, setDeptName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  /* ?reset=<token> in the URL = the person clicked the link in the reset email */
  const resetToken = useState(() => new URLSearchParams(window.location.search).get('reset') || '')[0];
  const [mode, setMode] = useState(resetToken ? 'reset' : 'login');   // login | forgot | reset

  useEffect(() => {
    api('/api/auth/setup-status').then(setSetup).catch((e) => { setSetup({ needsSetup: false }); setErr(e.message); });
  }, []);

  const needsSetup = setup && setup.needsSetup;
  const goMode = (m) => { setMode(m); setErr(''); setInfo(''); };

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setInfo('');

    if (mode === 'forgot') {
      if (!email.trim()) { setErr('Enter your account email'); return; }
      setBusy(true);
      try { const r = await api('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email: email.trim() }) }); setInfo(r.message); }
      catch (e2) { setErr(e2.message); }
      finally { setBusy(false); }
      return;
    }
    if (mode === 'reset') {
      if (password.length < 6) { setErr('Choose a password of at least 6 characters'); return; }
      if (password !== password2) { setErr('The two passwords do not match'); return; }
      setBusy(true);
      try {
        const res = await api('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token: resetToken, password }) });
        window.history.replaceState({}, '', window.location.pathname);   // remove the token from the address bar
        onLogin(res);
      } catch (e2) { setErr(e2.message); setBusy(false); }
      return;
    }

    if (needsSetup) {
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErr('Enter a valid email address'); return; }
      if (password.length < 8) { setErr('Choose a password of at least 8 characters'); return; }
      if (password !== password2) { setErr('The two passwords do not match'); return; }
    } else if (!email.trim() || !password) { setErr('Enter your email and password'); return; }

    setBusy(true);
    try {
      const res = needsSetup
        ? await api('/api/auth/setup', { method: 'POST', body: JSON.stringify({ name: name.trim(), email: email.trim(), password, setupKey, deptName: deptName.trim() }) })
        : await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: email.trim(), password }) });
      onLogin(res);
    } catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <ThemeToggle className="login-theme" />
      <section className="login-hero">
        <div className="hero-brand">
          <img src="/logo.jpg" alt="Dire Dawa University logo" />
          <div><b>Dire Dawa University</b><span>Institute of Technology</span></div>
        </div>
        <div className="hero-copy">
          <h2>Smart Exam Management, Fair Invigilation.</h2>
          <p className="hero-tag">Organized. Transparent. Efficient.</p>
          <p>A centralized platform for managing examination schedules, assigning invigilators, monitoring attendance, and generating comprehensive examination reports.</p>
        </div>
        <div className="hero-features">
          <h4>Key System Features</h4>
          <ul className="hero-points">
            {FEATURES.map(([ic, t, d]) => (
              <li key={t}><span className="dot"><Icon name={ic} size={18} /></span><span><b>{t}</b><small>{d}</small></span></li>
            ))}
          </ul>
        </div>
        <div className="hero-end">
          <h4>One Platform. Complete Examination Coordination.</h4>
          <div className="hero-foot">Information Technology Department | DDU-IOT</div>
        </div>
      </section>

      <section className="login-side">
        <form className="login-card" onSubmit={submit} noValidate>
          <div className="login-mobile-brand">
            <img src="/logo.jpg" alt="" />
            <div><b>Dire Dawa University</b><b style={{ fontWeight: 600, color: 'var(--muted)' }}>Invigilation System</b></div>
          </div>

          {setup === null ? (
            <div className="page-loading" style={{ padding: '40px 0' }}><div className="spinner" /></div>
          ) : needsSetup ? (
            <>
              <h3>Create the System Administrator</h3>
              <p className="lead">Welcome! This is a fresh installation. Create the System Administrator account - then add departments, Department Heads, Exam Coordinators and staff. This screen disappears once it is done.</p>
              <label>Full name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="System Administrator" autoComplete="name" />
              <label>Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@ddu.edu.et" autoComplete="email" />
              <label>Password (min 8 characters)</label>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              <label>Repeat password</label>
              <PasswordInput value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
              <label>First department (optional)</label>
              <input type="text" value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Information Technology" />
              {setup.requiresKey && (
                <>
                  <label>Setup key</label>
                  <input type="password" value={setupKey} onChange={(e) => setSetupKey(e.target.value)} placeholder="the SETUP_KEY set in Vercel" />
                </>
              )}
            </>
          ) : mode === 'forgot' ? (
            <>
              <h3>Forgot your password?</h3>
              <p className="lead">Enter your account email and we will send you a link to choose a new password.</p>
              <label>Email</label>
              <input type="email" value={email} autoFocus onChange={(e) => setEmail(e.target.value)} placeholder="you@ddu.edu.et" autoComplete="username" />
            </>
          ) : mode === 'reset' ? (
            <>
              <h3>Choose a new password</h3>
              <p className="lead">Enter a new password for your account (at least 6 characters).</p>
              <label>New password</label>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              <label>Repeat new password</label>
              <PasswordInput value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
            </>
          ) : (
            <>
              <h3>Welcome back</h3>
              <p className="lead">Sign in with your department account.</p>
              <label>Email</label>
              <input type="email" value={email} autoFocus onChange={(e) => setEmail(e.target.value)} placeholder="you@ddu.edu.et" autoComplete="username" />
              <label>Password</label>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" />
            </>
          )}

          {err && <div className="login-err">{err}</div>}
          {info && <div className="login-ok">{info}</div>}

          {setup !== null && (
            <button className="btn primary login-btn" disabled={busy}>
              {busy ? 'Please wait...' : needsSetup ? 'Create administrator & continue' : mode === 'forgot' ? 'Send reset link' : mode === 'reset' ? 'Save new password' : 'Sign in'}
            </button>
          )}

          {!needsSetup && mode === 'login' && showDemoHint && (
            <div className="login-hint">
              Use the accounts created by the System Administrator.
            </div>
          )}
          {!needsSetup && mode === 'login' && (
            setup && setup.emailEnabled
              ? <p className="hint" style={{ textAlign: 'center' }}><button type="button" className="link-btn" onClick={() => goMode('forgot')}>Forgot your password?</button></p>
              : <p className="hint" style={{ textAlign: 'center' }}>Forgot your password? Ask the Department Head to reset it.</p>
          )}
          {!needsSetup && mode !== 'login' && (
            <p className="hint" style={{ textAlign: 'center' }}><button type="button" className="link-btn" onClick={() => { if (mode === 'reset') window.history.replaceState({}, '', window.location.pathname); goMode('login'); }}>← Back to sign in</button></p>
          )}
        </form>
      </section>
    </div>
  );
}
