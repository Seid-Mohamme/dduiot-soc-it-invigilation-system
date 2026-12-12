import { useState } from 'react';
import Modal from './Modal.jsx';
import api from '../services/api.js';

/* Change my own password. `forced` = first login with a default / reset password:
   the dialog cannot be closed until a personal password is set. */
export default function ChangePasswordModal({ forced, onClose, onDone }) {
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < 6) { setErr('The new password must be at least 6 characters'); return; }
    if (pw !== pw2) { setErr('The two new passwords do not match'); return; }
    setBusy(true); setErr('');
    try {
      await api('/api/auth/password', { method: 'PUT', body: JSON.stringify({ currentPassword: cur, newPassword: pw }) });
      onDone();
    } catch (e2) { setErr(e2.message); setBusy(false); }
  };

  return (
    <Modal title={forced ? 'Choose your own password' : 'Change password'} onClose={onClose} locked={forced}>
      <form onSubmit={submit}>
        {forced && (
          <div className="warn-line">
            You are using a temporary password. For your security please choose a personal one before continuing.
          </div>
        )}
        <div className="stack">
          <div><label>{forced ? 'Temporary password (current)' : 'Current password'}</label>
            <input type="password" value={cur} autoFocus autoComplete="current-password" onChange={(e) => setCur(e.target.value)} /></div>
          <div><label>New password</label>
            <input type="password" value={pw} autoComplete="new-password" onChange={(e) => setPw(e.target.value)} placeholder="at least 6 characters" /></div>
          <div><label>Repeat new password</label>
            <input type="password" value={pw2} autoComplete="new-password" onChange={(e) => setPw2(e.target.value)} /></div>
        </div>
        {err && <div className="login-err" style={{ marginTop: 12 }}>{err}</div>}
        <div className="mfoot">
          {!forced && <button type="button" className="btn" onClick={onClose}>Cancel</button>}
          <button className="btn primary" disabled={busy}>{busy ? 'Saving...' : 'Save password'}</button>
        </div>
      </form>
    </Modal>
  );
}
