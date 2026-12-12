import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';

/* System Administrator home: system health at a glance + first-time setup checklist */
export default function AdminDashboard({ user, notify, go, can }) {
  const [d, setD] = useState(null);
  const [cal, setCal] = useState([]);
  useEffect(() => { api('/api/system/report').then(setD).catch((e) => notify(e.message, 'err')); api('/api/calendar').then(setCal).catch(() => {}); }, []); // eslint-disable-line
  if (!d) return <div className="page-loading"><div className="spinner" /></div>;
  const c = d.counts;
  const steps = [
    ['Create the departments', c.departments > 0, 'departments', 'Schools and departments of the institute'],
    ['Create Department Head and Exam Coordinator accounts', d.users.byRole.head > 0 && d.users.byRole.coordinator > 0, 'users', 'One Head and at least one Coordinator per department'],
    ['Register the academic staff (invigilators)', c.staff > 0, 'staff', 'Type them in or upload an Excel file - logins are created automatically'],
    ['Add courses and examination rooms', c.courses > 0 && c.rooms > 0, 'courses', 'Course codes, credit hours, room capacities'],
    ['Set the academic calendar', cal.length > 0, 'calendar', 'Academic year, semester and examination periods'],
  ];
  const done = steps.filter((s) => s[1]).length;

  return (
    <div>
      <div className="welcome"><div><h2>System Administration</h2><p>{user.name} · manage departments, accounts, security and system settings</p></div></div>
      <div className="grid4">
        <div className="stat"><span className="stat-ico"><Icon name="building" /></span><div className="n">{c.departments}</div><div className="l">Departments</div></div>
        <div className="stat"><span className="stat-ico purple"><Icon name="key" /></span><div className="n">{d.users.total}</div><div className="l">User accounts ({d.users.active} active)</div></div>
        <div className="stat"><span className="stat-ico green"><Icon name="users" /></span><div className="n">{c.staff}</div><div className="l">Staff records</div></div>
        <div className="stat"><span className="stat-ico gold"><Icon name="calendar" /></span><div className="n">{c.exams}</div><div className="l">Exams in the system</div></div>
      </div>
      {done < steps.length && (
        <div className="card" style={{ borderLeft: '4px solid var(--gold)' }}>
          <h3>Setup checklist ({done}/{steps.length})</h3>
          <div className="bar blue" style={{ marginBottom: 12 }}><i style={{ width: (done / steps.length) * 100 + '%' }} /></div>
          {steps.map(([t, ok, tab, hint]) => (
            <div className="attn-row" key={t}><span className={'badge ' + (ok ? 'accepted' : 'assigned')}>{ok ? '✓ Done' : 'To do'}</span>
              <div className="list-main"><b>{t}</b><span>{hint}</span></div>{!ok && <button className="btn sm primary" onClick={() => go(tab)}>Open</button>}</div>))}
        </div>
      )}
      <div className="grid2">
        <div className="card"><h3>Departments</h3>
          {d.perDept.length === 0 ? <p className="hint">No department yet.</p> : d.perDept.map((x) => (
            <div className="list-row" key={x.id}><div className="list-main"><b>{x.name} <span className="sub">{x.code}</span></b><span>{x.users} users · {x.staff} staff · {x.exams} exams</span></div>
              {Object.entries(x.plans).map(([k, v]) => <span key={k} className={'plan-badge ' + k}>{k} {v}</span>)}</div>))}
        </div>
        <div className="card"><h3>Quick actions</h3>
          <div className="stack">
            {can('users.manage') && <button className="btn primary" onClick={() => go('users')}>Create a user account</button>}
            {can('access.manage') && <button className="btn" onClick={() => go('access')}>Review role permissions</button>}
            {can('audit.view') && <button className="btn" onClick={() => go('audit')}>Open the audit log</button>}
            {can('backup.manage') && <button className="btn gold" onClick={() => go('data')}>Backup the database</button>}
          </div>
          <p className="hint">Academic approvals (assignments, plans) are handled by the Exam Coordinator and the Department Head - the administrator manages the system itself.</p>
        </div>
      </div>
    </div>
  );
}
