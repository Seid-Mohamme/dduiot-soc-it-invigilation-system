import { useState, useEffect, useMemo } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';
import { initials } from '../utils/helpers.js';

const ROLES = [
  ['admin', 'System Administrator', 'Configuration, accounts, security, backup - not academic approvals'],
  ['head', 'Department Head', 'Reviews and approves invigilation plans, oversees the department'],
  ['coordinator', 'Exam Coordinator', 'Plans exams, assigns invigilators, publishes, monitors'],
  ['invigilator', 'Invigilator', 'Sees own duties, confirms, reports'],
];
const roleLabel = (r) => (ROLES.find((x) => x[0] === r) || [])[1] || r;
const BLANK = { name: '', email: '', password: '', role: 'coordinator', dept: '', invigilatorId: '' };

/* System Administrator: accounts and roles */
export default function Users({ notify, user, departments }) {
  const [users, setUsers] = useState(null);
  const [staff, setStaff] = useState([]);
  const [q, setQ] = useState('');
  const [roleF, setRoleF] = useState('');
  const [deptF, setDeptF] = useState('');
  const [f, setF] = useState(null);       // { ...form, id? }
  const [pw, setPw] = useState(null);
  const [pwText, setPwText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => { api('/api/auth/users').then(setUsers).catch((e) => notify(e.message, 'err')); api('/api/invigilators').then(setStaff).catch(() => {}); };
  useEffect(() => { load(); }, []); // eslint-disable-line

  const shown = useMemo(() => (users || []).filter((u) => (!roleF || u.role === roleF) && (!deptF || (u.dept && u.dept.id === deptF))
    && (!q || (u.name + ' ' + u.email).toLowerCase().includes(q.toLowerCase()))), [users, q, roleF, deptF]);

  const save = async () => {
    setBusy(true);
    try {
      const body = { name: f.name, email: f.email, role: f.role, dept: f.role === 'admin' ? null : f.dept, invigilatorId: f.role === 'invigilator' ? f.invigilatorId : undefined };
      if (f.id) await api('/api/auth/users/' + f.id, { method: 'PUT', body: JSON.stringify({ ...body, active: f.active }) });
      else await api('/api/auth/users', { method: 'POST', body: JSON.stringify({ ...body, password: f.password }) });
      notify(f.id ? 'Account updated' : 'Account created - the user must choose a new password at first login'); setF(null); load();
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  };
  const toggle = async (u) => { try { await api('/api/auth/users/' + u.id, { method: 'PUT', body: JSON.stringify({ active: !u.active }) }); load(); } catch (e) { notify(e.message, 'err'); } };
  const del = async (u) => { if (window.confirm('Delete the account ' + u.email + '?')) { try { await api('/api/auth/users/' + u.id, { method: 'DELETE' }); load(); } catch (e) { notify(e.message, 'err'); } } };
  const resetPw = async () => { try { await api('/api/auth/users/' + pw.id + '/password', { method: 'PUT', body: JSON.stringify({ password: pwText }) }); notify('Temporary password set'); setPw(null); setPwText(''); } catch (e) { notify(e.message, 'err'); } };

  const staffOfDept = staff.filter((s) => !f || !f.dept || (s.dept && (s.dept._id || s.dept) === f.dept));

  return (
    <div>
      <div className="page-head"><div><div className="page-title">Users &amp; Roles</div><div className="page-sub">Create accounts, assign roles and departments, deactivate or reset passwords</div></div>
        <button className="btn primary" onClick={() => setF({ ...BLANK })}><Icon name="plus" /> Create account</button></div>

      <div className="card" style={{ padding: 14 }}><div className="toolbar">
        <div className="search grow"><Icon name="search" size={16} /><input type="text" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select style={{ width: 190 }} value={roleF} onChange={(e) => setRoleF(e.target.value)}><option value="">All roles</option>{ROLES.map((r) => <option key={r[0]} value={r[0]}>{r[1]}</option>)}</select>
        <select style={{ width: 210 }} value={deptF} onChange={(e) => setDeptF(e.target.value)}><option value="">All departments</option>{departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select>
        <span className="result-count">{shown.length} of {users ? users.length : 0}</span></div></div>

      <div className="card" style={{ padding: 0 }}>
        {users === null ? <div className="page-loading"><div className="spinner" /></div> : (
          <table><thead><tr><th>User</th><th>Role</th><th>Department</th><th>Status</th><th>Last login</th><th className="no-print">Actions</th></tr></thead>
            <tbody>{shown.map((u) => (
              <tr key={u.id} className={u.active ? '' : 'row-off'}>
                <td><div className="name-cell"><span className="avatar sm">{initials(u.name)}</span><div><b>{u.name}</b><div className="sub">{u.email}</div></div></div></td>
                <td><span className={'badge role-' + (u.role === 'head' ? 'coordinator' : u.role)}>{roleLabel(u.role)}</span></td>
                <td>{u.dept ? u.dept.name : <span className="sub">-</span>}</td>
                <td>{u.active ? <span className="badge on">Active</span> : <span className="badge off">Disabled</span>}</td>
                <td className="sub">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-GB') : 'never'}</td>
                <td className="actions no-print">
                  <button className="btn sm" onClick={() => setF({ id: u.id, name: u.name, email: u.email, role: u.role, dept: u.dept ? u.dept.id : '', invigilatorId: u.invigilatorId || '', active: u.active })}>Edit</button>
                  <button className="btn sm" onClick={() => { setPw(u); setPwText(''); }}>Reset password</button>
                  {u.id !== user.id && <button className="btn sm" onClick={() => toggle(u)}>{u.active ? 'Disable' : 'Enable'}</button>}
                  {u.id !== user.id && <button className="btn sm danger" onClick={() => del(u)}>Delete</button>}
                </td></tr>))}</tbody></table>)}
      </div>

      {f && (
        <Modal title={f.id ? 'Edit account' : 'Create account'} onClose={() => setF(null)} wide>
          <div className="fgrid">
            <div className="full"><label>Role</label>
              <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value, invigilatorId: '' })} disabled={f.id === user.id}>{ROLES.map((r) => <option key={r[0]} value={r[0]}>{r[1]}</option>)}</select>
              <div className="hint">{(ROLES.find((r) => r[0] === f.role) || [])[2]}</div></div>
            {f.role !== 'admin' && (
              <div className="full"><label>Department {f.role === 'invigilator' ? '(filters the staff list)' : '*'}</label>
                <select value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value, invigilatorId: '' })}><option value="">- select -</option>{departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select></div>)}
            {f.role === 'invigilator' && (
              <div className="full"><label>Staff member *</label>
                <select value={f.invigilatorId} onChange={(e) => setF({ ...f, invigilatorId: e.target.value })}><option value="">- select -</option>{staffOfDept.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.staffId})</option>)}</select></div>)}
            {f.role !== 'invigilator' && <div><label>Full name *</label><input type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>}
            <div><label>Email *</label><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
            {!f.id && <div><label>Temporary password *</label><input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="min length from the security policy" /></div>}
            {f.id && f.id !== user.id && <div style={{ alignSelf: 'end' }}><label className="check"><input type="checkbox" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Account active</label></div>}
          </div>
          <div className="mfoot"><button className="btn" onClick={() => setF(null)}>Cancel</button><button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save'}</button></div>
        </Modal>)}
      {pw && (
        <Modal title={'Reset password - ' + pw.email} onClose={() => setPw(null)}>
          <p className="hint" style={{ marginBottom: 8 }}>The user must choose a personal password at the next login.</p>
          <label>New temporary password</label><input type="text" value={pwText} onChange={(e) => setPwText(e.target.value)} />
          <div className="mfoot"><button className="btn" onClick={() => setPw(null)}>Cancel</button><button className="btn primary" disabled={!pwText} onClick={resetPw}>Set password</button></div>
        </Modal>)}
    </div>
  );
}
