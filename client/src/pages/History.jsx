import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';

/* Assignment history (CO-16 / DH-14): changes, replacements, plan decisions, cancellations */
export default function History({ notify }) {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [ent, setEnt] = useState('');
  useEffect(() => { api('/api/history').then(setRows).catch((e) => notify(e.message, 'err')); }, []); // eslint-disable-line
  const shown = (rows || []).filter((r) => (!ent || r.entity === ent) && (!q || (r.action + ' ' + r.summary + ' ' + r.userName).toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <div className="page-head"><div><div className="page-title">Assignment History</div><div className="page-sub">Who created, changed, replaced, approved or published what - and when</div></div></div>
      <div className="card" style={{ padding: 14 }}><div className="toolbar">
        <div className="search grow"><Icon name="search" size={16} /><input type="text" placeholder="Search..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select style={{ width: 190 }} value={ent} onChange={(e) => setEnt(e.target.value)}><option value="">All records</option><option value="assignment">Assignments</option><option value="plan">Plans (approval)</option><option value="request">Replacements / requests</option><option value="exam">Exams</option></select>
        <span className="result-count">{shown.length} entries</span></div></div>
      <div className="card" style={{ padding: 0 }}>
        {rows === null ? <div className="page-loading"><div className="spinner" /></div> : shown.length === 0 ? <div className="empty">No history yet.</div> : (
          <table><thead><tr><th>When</th><th>By</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>{shown.map((r) => <tr key={r._id}><td style={{ whiteSpace: 'nowrap' }}>{new Date(r.at).toLocaleString('en-GB')}</td><td><b>{r.userName}</b><div className="sub">{r.role}</div></td><td><b>{r.action}</b></td><td>{r.summary}</td></tr>)}</tbody></table>)}
      </div>
    </div>
  );
}
