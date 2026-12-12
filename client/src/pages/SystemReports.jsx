import { useState, useEffect } from 'react';
import api from '../services/api.js';

/* System Administrator: system usage and administrative reports */
export default function SystemReports({ notify }) {
  const [d, setD] = useState(null);
  useEffect(() => { api('/api/system/report').then(setD).catch((e) => notify(e.message, 'err')); }, []); // eslint-disable-line
  if (!d) return <div className="page-loading"><div className="spinner" /></div>;
  const max = Math.max(1, ...d.activityPerDay.map((x) => x.actions));

  const exportXlsx = async () => {
    const XLSX = await import('xlsx'); const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.perDept.map((x) => ({ Department: x.name, Code: x.code, Users: x.users, Staff: x.staff, Exams: x.exams, Assignments: x.assignments, ...Object.fromEntries(Object.entries(x.plans).map(([k, v]) => ['Plans ' + k, v])) }))), 'Departments');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.activityPerDay), 'Activity');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.topUsers), 'Top users');
    XLSX.writeFile(wb, 'system-usage-report.xlsx');
  };

  return (
    <div>
      <div className="page-head"><div><div className="page-title">System Reports</div><div className="page-sub">Usage and administrative overview · generated {new Date(d.generatedAt).toLocaleString('en-GB')}</div></div>
        <button className="btn" onClick={exportXlsx}>Export Excel</button></div>
      <div className="kpi-row">
        <div className="kpi"><b>{d.users.total}</b>User accounts ({d.users.active} active)</div>
        <div className="kpi"><b>{d.users.loggedIn7d}</b>Signed in (7 days)</div>
        <div className="kpi"><b>{d.users.loggedIn30d}</b>Signed in (30 days)</div>
        <div className="kpi"><b>{d.counts.exams}</b>Exams</div><div className="kpi"><b>{d.counts.assignments}</b>Assignments</div>
        <div className="kpi"><b>{d.storage.evidenceFiles}</b>Evidence files ({d.storage.evidenceMB} MB)</div>
      </div>
      <div className="grid2">
        <div className="card"><h3>Activity - last 14 days</h3>
          {d.activityPerDay.length === 0 ? <p className="hint">No activity yet.</p> : (
            <div className="bar-chart" style={{ marginBottom: 22 }}>{d.activityPerDay.map((x) => <div key={x.date} title={x.actions + ' actions'} style={{ height: (x.actions / max) * 100 + '%' }}><span>{x.date.slice(5)}</span></div>)}</div>)}
        </div>
        <div className="card"><h3>Most active users (30 days)</h3>
          {d.topUsers.length === 0 ? <p className="hint">No activity yet.</p> : d.topUsers.map((u) => <div className="meter" key={u.name}><div className="meter-top"><b>{u.name}</b><span>{u.actions} actions</span></div><div className="bar blue"><i style={{ width: (u.actions / d.topUsers[0].actions) * 100 + '%' }} /></div></div>)}
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}><div className="table-title">Departments</div>
        <table><thead><tr><th>Department</th><th>Users</th><th>Staff</th><th>Exams</th><th>Assignments</th><th>Plans</th></tr></thead>
          <tbody>{d.perDept.map((x) => <tr key={x.id}><td><b>{x.name}</b> <span className="sub">{x.code}</span></td><td>{x.users}</td><td>{x.staff}</td><td>{x.exams}</td><td>{x.assignments}</td>
            <td>{Object.entries(x.plans).map(([k, v]) => <span key={k} className={'plan-badge ' + k} style={{ marginRight: 4 }}>{k} {v}</span>)}</td></tr>)}</tbody></table></div>
      <div className="card"><h3>Users by role</h3><div className="row">{Object.entries(d.users.byRole).map(([r, n]) => <span key={r} className="badge status">{r}: {n}</span>)}</div></div>
    </div>
  );
}
