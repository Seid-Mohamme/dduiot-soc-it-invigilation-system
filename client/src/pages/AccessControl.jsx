import { useState, useEffect } from 'react';
import api from '../services/api.js';

const GROUPS = [
  ['Examinations & assignments', ['exam.view', 'exam.manage', 'assign.view', 'assign.manage', 'request.manage', 'staff.view']],
  ['Approval workflow', ['plan.view', 'plan.submit', 'plan.review', 'plan.publish']],
  ['Monitoring & incidents', ['monitor.view', 'monitor.manage', 'absence.review', 'incident.review', 'feedback.reply', 'notify.send', 'telegram.send']],
  ['Reports', ['report.view', 'history.view']],
  ['System administration', ['users.manage', 'roles.manage', 'access.manage', 'dept.manage', 'staff.manage', 'course.manage', 'room.manage', 'calendar.manage', 'config.manage', 'notif.config', 'data.io', 'backup.manage', 'audit.view', 'security.manage', 'system.reports']],
];

/* System Administrator: which role may do what */
export default function AccessControl({ notify }) {
  const [d, setD] = useState(null);
  const [m, setM] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/config/permissions').then((x) => { setD(x); setM(JSON.parse(JSON.stringify(x.matrix))); }).catch((e) => notify(e.message, 'err'));
  useEffect(() => { load(); }, []); // eslint-disable-line

  if (!d) return <div className="page-loading"><div className="spinner" /></div>;
  const locked = (r, c) => (d.locked[r] || []).includes(c);
  const dirty = JSON.stringify(m) !== JSON.stringify(d.matrix);
  const save = async () => {
    setBusy(true);
    try { await api('/api/config/permissions', { method: 'PUT', body: JSON.stringify({ matrix: m }) }); notify('Permissions saved - effective immediately'); load(); }
    catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  };
  const reset = () => { const x = JSON.parse(JSON.stringify(d.matrix)); for (const r of Object.keys(x)) for (const c of Object.keys(x[r])) x[r][c] = locked(r, c) || (d.defaults[r] || []).includes(c); setM(x); };

  return (
    <div>
      <div className="page-head"><div><div className="page-title">Access Control</div><div className="page-sub">Define the permissions of each role. The Department Head can additionally modify assignments only in departments where this is authorised.</div></div>
        <div className="row"><button className="btn" onClick={reset}>Reset to defaults</button><button className="btn primary" disabled={!dirty || busy} onClick={save}>Save permissions</button></div></div>
      <div className="card" style={{ padding: 0 }}>
        <table className="matrix">
          <thead><tr><th>Capability</th>{d.roles.map((r) => <th key={r.id}>{r.label}</th>)}</tr></thead>
          {GROUPS.map(([g, caps]) => (
            <tbody key={g}>
              <tr><td colSpan={d.roles.length + 1} style={{ background: 'var(--th-bg)', fontWeight: 800, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--th-ink)' }}>{g}</td></tr>
              {caps.map((c) => (
                <tr key={c}><td>{d.caps[c]}<div className="sub">{c}</div></td>
                  {d.roles.map((r) => (
                    <td key={r.id} className={locked(r.id, c) ? 'locked-cell' : ''}>
                      <input type="checkbox" checked={!!m[r.id][c]} disabled={locked(r.id, c)} title={locked(r.id, c) ? 'Locked - prevents lock-out' : ''}
                        onChange={(e) => setM({ ...m, [r.id]: { ...m[r.id], [c]: e.target.checked } })} />
                    </td>))}
                </tr>))}
            </tbody>))}
        </table>
      </div>
      <p className="hint">Greyed checkboxes are locked so the System Administrator can never lose access. Changes apply to everyone immediately (within about 30 seconds).</p>
    </div>
  );
}
