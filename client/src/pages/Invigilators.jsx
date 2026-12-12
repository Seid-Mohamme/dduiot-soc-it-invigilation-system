import { useState, useMemo, useEffect } from 'react';
import api, { withDept } from '../services/api.js';
import Modal from '../components/Modal.jsx';
import UploadModal from '../components/UploadModal.jsx';
import Icon from '../components/Icon.jsx';
import { dlTemplate, initials } from '../utils/helpers.js';

const EMPTY = { name: '', staffId: '', department: '', email: '', phone: '', maxLoad: 4, active: true };

export default function Invigilators({ invs, assigns, run, notify, busy, user, can, departments = [], adminDept = '' }) {
  const manage = can('staff.manage');
  const [modal, setModal] = useState(null);      // 'new' | invigilator being edited
  const [upload, setUpload] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);

  /* --- login accounts list: the accounts API is admin-only --- */
  const isAdmin = can('users.manage');
  const [users, setUsers] = useState([]);
  const [lf, setLf] = useState({ invigilatorId: '', email: '', password: '' });
  const [creating, setCreating] = useState(false);

  const loadUsers = () => { if (isAdmin) api('/api/auth/users').then(setUsers).catch(() => {}); };
  useEffect(() => { loadUsers(); }, []); // eslint-disable-line

  const createLogin = async () => {
    if (!lf.invigilatorId) { notify('Select the invigilator first', 'err'); return; }
    if (!lf.email.trim() || lf.password.length < 4) { notify('Email and a password (4+ characters) are required', 'err'); return; }
    setCreating(true);
    try {
      await api('/api/auth/users', { method: 'POST', body: JSON.stringify({
        invigilatorId: lf.invigilatorId, email: lf.email.trim(), password: lf.password, role: 'invigilator' }) });
      notify('Login created - the invigilator can now sign in');
      setLf({ invigilatorId: '', email: '', password: '' });
      loadUsers(); run(() => Promise.resolve());
    } catch (e) { notify(e.message, 'err'); }
    finally { setCreating(false); }
  };

  const resetPw = async (u) => {
    const pw = window.prompt('New TEMPORARY password for ' + u.email + ' (min 4 characters).\nThe user must change it at the next login:');
    if (!pw) return;
    try { await api('/api/auth/users/' + u.id + '/password', { method: 'PUT', body: JSON.stringify({ password: pw }) }); notify('Password reset'); }
    catch (e) { notify(e.message, 'err'); }
  };

  const delUser = async (u) => {
    if (!window.confirm('Delete the login ' + u.email + '?')) return;
    try { await api('/api/auth/users/' + u.id, { method: 'DELETE' }); notify('Login deleted'); loadUsers(); run(() => Promise.resolve()); }
    catch (e) { notify(e.message, 'err'); }
  };

  const load = useMemo(() => {
    const m = {};
    assigns.forEach((a) => { if (a.invigilator) m[a.invigilator._id] = (m[a.invigilator._id] || 0) + 1; });
    return m;
  }, [assigns]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return invs;
    return invs.filter((v) => [v.name, v.staffId, v.department, v.email, v.phone]
      .some((x) => String(x || '').toLowerCase().includes(s)));
  }, [invs, q]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setL = (k) => (e) => setLf({ ...lf, [k]: e.target.value });

  const openNew = () => { if (user.role === 'admin' && !adminDept) { notify('Select a department (top right) first', 'warn'); return; } setF(EMPTY); setModal('new'); };
  const openEdit = (v) => {
    setF({ name: v.name, staffId: v.staffId || '', department: v.department || '', email: v.email || '',
      phone: v.phone || '', maxLoad: v.maxLoad || 4, active: v.active !== false });
    setModal(v);
  };

  const save = async () => {
    if (!f.name.trim()) { notify('Name is required', 'err'); return; }
    setSaving(true);
    const isNew = modal === 'new';
    const r = await run(
      () => isNew
        ? api('/api/invigilators', { method: 'POST', body: JSON.stringify(f) })
        : api('/api/invigilators/' + modal._id, { method: 'PUT', body: JSON.stringify(f) }),
      isNew
        ? (res) => 'Invigilator added - login created automatically (' + (res.loginEmail || 'see User Accounts')
            + ', temporary password ' + (res.defaultPassword || 'invig@123') + ')'
        : 'Invigilator updated');
    setSaving(false);
    if (r) { setModal(null); loadUsers(); }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">{manage ? 'Staff Records' : 'Staff'}</div>
          <div className="page-sub">{manage ? 'Register academic staff available for invigilation - add manually or upload the list from Excel/CSV' : 'Academic staff of the department (read-only)'}</div>
        </div>
        {manage && <div className="row no-print">
          <button className="btn primary" onClick={openNew}><Icon name="plus" /> Add invigilator</button>
          <button className="btn gold" onClick={() => setUpload(true)}>Upload Excel / CSV</button>
          <button className="btn" onClick={() => dlTemplate('invigilator')}>Template</button>
          <button className="btn" disabled={busy} title="Creates a login for every staff member who does not have one yet"
            onClick={() => api(withDept('/api/invigilators/sync-logins'), { method: 'POST', body: '{}' }).then((r) => { notify(r.created ? r.created + ' login(s) created (temporary password ' + r.defaultPassword + ')' : 'Every staff member already has a login', 'ok'); loadUsers(); }).catch((e) => notify(e.message, 'warn'))}>
            Create missing logins
          </button>
          <button className="btn danger" disabled={busy || invs.length === 0}
            onClick={() => { if (window.confirm('Delete ALL invigilators (and their assignments and logins)?')) run(() => api('/api/invigilators', { method: 'DELETE' }), 'All invigilators deleted').then(loadUsers); }}>
            Delete all
          </button>
        </div>}
      </div>

      {invs.length > 0 && (
        <div className="card no-print" style={{ padding: 14 }}>
          <div className="toolbar">
            <div className="search grow">
              <Icon name="search" size={16} />
              <input type="text" placeholder="Search name, staff ID, department..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <span className="result-count">Showing {shown.length} of {invs.length}</span>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 0 }}>
        {invs.length === 0 ? (
          <div className="empty"><div className="empty-ico"><Icon name="users" size={26} /></div>
            No invigilators yet - add one or upload the staff list.</div>
        ) : shown.length === 0 ? (
          <div className="empty"><div className="empty-ico"><Icon name="search" size={26} /></div>No invigilator matches "{q}".</div>
        ) : (
          <table>
            <thead><tr>
              <th>Name</th><th>Staff ID</th><th>Academic unit</th>{user.role === 'admin' && <th>Department</th>}<th>Contact</th>
              <th>Load</th><th>Status</th><th>Login</th>{manage && <th className="no-print">Actions</th>}
            </tr></thead>
            <tbody>
              {shown.map((v) => (
                <tr key={v._id} className={v.active === false ? 'row-off' : ''}>
                  <td><div className="name-cell"><span className="avatar sm">{initials(v.name)}</span><b>{v.name}</b></div></td>
                  <td>{v.staffId}</td>
                  <td>{v.department}</td>
                  {user.role === 'admin' && <td>{v.dept ? v.dept.code : '-'}</td>}
                  <td><div>{v.email}</div><div className="sub">{v.phone}</div></td>
                  <td>
                    <b style={{ color: (load[v._id] || 0) >= v.maxLoad ? 'var(--red)' : 'var(--green)' }}>{load[v._id] || 0}</b>
                    {' / '}{v.maxLoad}
                  </td>
                  <td>{v.active === false ? <span className="badge off">Inactive</span> : <span className="badge on">Active</span>}</td>
                  <td>{v.hasLogin
                    ? <span className="badge accepted" title={v.loginEmail}>Created</span>
                    : <span className="badge assigned">No login</span>}</td>
                  {manage && <td className="actions no-print">
                    <button className="btn sm" onClick={() => openEdit(v)}>Edit</button>
                    <button className="btn sm danger" onClick={() => {
                      if (window.confirm('Remove ' + v.name + ' and all of their assignments?'))
                        run(() => api('/api/invigilators/' + v._id, { method: 'DELETE' }), 'Invigilator removed').then(loadUsers);
                    }}>Delete</button>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {isAdmin && (
        <div className="card">
          <h3>Invigilator logins</h3>
          <p className="hint" style={{ marginBottom: 12, marginTop: 0 }}>
            Every invigilator you add or upload gets a login AUTOMATICALLY with the temporary password <b>invig@123</b> -
            they are asked to choose their own password at the first sign-in. With a login each invigilator sees only
            their own exams, rooms and batches.
          </p>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div style={{ width: 230 }}>
              <label>Invigilator</label>
              <select value={lf.invigilatorId} onChange={setL('invigilatorId')}>
                <option value="">- select (without a login) -</option>
                {invs.filter((v) => !v.hasLogin).map((v) => <option key={v._id} value={v._id}>{v.name} ({v.staffId})</option>)}
              </select>
            </div>
            <div style={{ width: 220 }}><label>Email</label>
              <input type="email" value={lf.email} onChange={setL('email')} placeholder="name@ddu.edu.et" /></div>
            <div style={{ width: 170 }}><label>Temporary password</label>
              <input type="text" value={lf.password} onChange={setL('password')} placeholder="min 4 characters" /></div>
            <button className="btn primary" disabled={creating || invs.length === 0} onClick={createLogin}>
              {creating ? 'Creating...' : '+ Create login'}
            </button>
          </div>

          {users.filter((u) => u.role === 'invigilator').length > 0 && (
            <table style={{ marginTop: 16 }}>
              <thead><tr><th>Name</th><th>Email</th><th>Linked invigilator</th><th className="no-print">Actions</th></tr></thead>
              <tbody>
                {users.filter((u) => u.role === 'invigilator').map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.name}</b></td><td>{u.email}</td><td>{u.invigilatorName || '-'}</td>
                    <td className="actions no-print">
                      <button className="btn sm" onClick={() => resetPw(u)}>Reset password</button>
                      <button className="btn sm danger" onClick={() => delUser(u)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {modal && (
        <Modal title={modal === 'new' ? 'Add invigilator' : 'Edit invigilator'} onClose={() => setModal(null)}>
          <div className="fgrid">
            <div className="full"><label>Full name *</label><input type="text" value={f.name} onChange={set('name')} placeholder="Alemu Bekele" autoFocus /></div>
            <div><label>Staff ID</label><input type="text" value={f.staffId} onChange={set('staffId')} placeholder="DDU/STF/2101 (auto if empty)" /></div>
            <div><label>Academic unit</label><input type="text" value={f.department} onChange={set('department')} placeholder="CSE" /></div>
            <div><label>Email</label><input type="email" value={f.email} onChange={set('email')} /></div>
            <div><label>Phone</label><input type="text" value={f.phone} onChange={set('phone')} /></div>
            <div><label>Max exam sessions</label><input type="number" min="1" value={f.maxLoad} onChange={set('maxLoad')} /></div>
            {modal !== 'new' && (
              <div style={{ alignSelf: 'end' }}>
                <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
                  Active (available for assignment)</label>
              </div>
            )}
          </div>
          <div className="mfoot">
            <button className="btn" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving...' : modal === 'new' ? 'Save' : 'Save changes'}</button>
          </div>
        </Modal>
      )}
      {upload && <UploadModal kind="invigilator" onClose={() => setUpload(false)}
        onDone={(res) => { setUpload(false); notify('Imported ' + res.imported + ' invigilator(s) - ' + (res.loginsCreated || 0)
          + ' login(s) auto-created (temporary password ' + (res.defaultPassword || 'invig@123') + ')'
          + (res.errors.length ? ' - skipped: ' + res.errors.slice(0, 3).join(' | ') : ''), res.errors.length ? 'warn' : 'ok'); run(() => Promise.resolve()); loadUsers(); }} />}
    </div>
  );
}
