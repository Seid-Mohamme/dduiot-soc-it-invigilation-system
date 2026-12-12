import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';

const ENTITIES = ['', 'exam', 'assignment', 'plan', 'request', 'staff', 'user', 'department', 'course', 'room', 'calendar', 'config', 'backup', 'absence', 'incident', 'duty'];

/* System Administrator: who did what, when */
export default function AuditLogs({ notify, departments }) {
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [f, setF] = useState({ text: '', user: '', entity: '', department: '', from: '', to: '' });
  const load = () => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api('/api/audit?' + qs).then((r) => { setRows(r.rows); setTotal(r.total); }).catch((e) => notify(e.message, 'err'));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div>
      <div className="page-head"><div><div className="page-title">Audit Logs</div><div className="page-sub">Every creation, change, approval and publication - who did it and when</div></div></div>
      <div className="card" style={{ padding: 14 }}>
        <div className="toolbar">
          <input type="text" style={{ width: 190 }} placeholder="Search action / details" value={f.text} onChange={set('text')} onKeyDown={(e) => e.key === 'Enter' && load()} />
          <input type="text" style={{ width: 150 }} placeholder="User name" value={f.user} onChange={set('user')} onKeyDown={(e) => e.key === 'Enter' && load()} />
          <select style={{ width: 150 }} value={f.entity} onChange={set('entity')}>{ENTITIES.map((x) => <option key={x} value={x}>{x || 'All records'}</option>)}</select>
          <select style={{ width: 190 }} value={f.department} onChange={set('department')}><option value="">All departments</option>{departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select>
          <input type="date" style={{ width: 150 }} value={f.from} onChange={set('from')} /><input type="date" style={{ width: 150 }} value={f.to} onChange={set('to')} />
          <button className="btn primary" onClick={load}><Icon name="search" size={15} /> Filter</button>
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {rows === null ? <div className="page-loading"><div className="spinner" /></div> : rows.length === 0 ? <div className="empty">No log entries match.</div> : (
          <table><thead><tr><th>When</th><th>User</th><th>Role</th><th>Department</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r._id}><td style={{ whiteSpace: 'nowrap' }}>{new Date(r.at).toLocaleString('en-GB')}</td><td><b>{r.userName || '-'}</b></td>
                <td><span className={'badge role-' + (r.role === 'head' ? 'coordinator' : r.role)}>{r.role}</span></td><td>{r.dept ? r.dept.code : '-'}</td>
                <td><b>{r.action}</b><div className="sub">{r.entity}</div></td><td>{r.summary}</td></tr>))}</tbody></table>)}
      </div>
      {rows && <p className="hint">Showing {rows.length} of {total} entries (newest first).</p>}
    </div>
  );
}
