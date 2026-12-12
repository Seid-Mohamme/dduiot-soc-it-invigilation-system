import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';
import { exportPdf } from '../utils/pdf.js';

/* Workload distribution (CO-09 / DH-04) and scheduling-conflict detection (CO-08 / DH-05) */
export default function Workload({ notify }) {
  const [d, setD] = useState(null);
  useEffect(() => { api('/api/workload').then(setD).catch((e) => notify(e.message, 'err')); }, []); // eslint-disable-line
  if (!d) return <div className="page-loading"><div className="spinner" /></div>;
  const s = d.stats;

  const xlsx = async () => {
    const XLSX = await import('xlsx'); const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.staff.map((w) => ({ Name: w.name, 'Staff ID': w.staffId, Unit: w.unit, Duties: w.duties, Hours: w.hours, Days: w.days, 'Max load': w.maxLoad }))), 'Workload');
    XLSX.writeFile(wb, 'invigilation-workload.xlsx');
  };
  const pdf = () => exportPdf({ title: 'Invigilation workload', subtitle: `${s.total} duties · average ${s.average} per staff`, columns: ['Name', 'Staff ID', 'Duties', 'Max', 'Hours', 'Days'],
    rows: d.staff.map((w) => [w.name, w.staffId, w.duties, w.maxLoad, w.hours, w.days]), filename: 'workload.pdf', landscape: false });

  return (
    <div>
      <div className="page-head"><div><div className="page-title">Workload &amp; Conflicts</div><div className="page-sub">Fair distribution of invigilation duties and overlapping assignments</div></div>
        <div className="row no-print"><button className="btn" onClick={xlsx}>Excel</button><button className="btn" onClick={pdf}>PDF</button></div></div>
      <div className="kpi-row">
        <div className="kpi"><b>{s.total}</b>Total duties</div><div className="kpi"><b>{s.average}</b>Average per staff</div>
        <div className="kpi"><b>{s.min} – {s.max}</b>Min – max</div><div className="kpi"><b>{s.stdev}</b>Std. deviation</div>
        <div className="kpi" style={{ borderColor: s.fair ? 'var(--green)' : 'var(--amber)' }}><b>{s.fair ? '✓ Fair' : '⚠ Uneven'}</b>Distribution</div>
        <div className="kpi"><b>{s.overloaded}</b>Over their limit</div><div className="kpi"><b>{s.idle}</b>No duty yet</div>
      </div>
      <div className="card" style={d.conflicts.length ? { borderLeft: '4px solid var(--red)' } : { borderLeft: '4px solid var(--green)' }}>
        <h3>Scheduling conflicts</h3>
        {d.conflicts.length === 0 ? <p className="hint" style={{ margin: 0 }}>✅ No staff member is assigned to two overlapping examinations.</p> :
          d.conflicts.map((c, i) => <div className="attn-row" key={i}><span className="attn-when">Clash</span><div className="list-main"><b>{c.invigilator}</b><span>{c.date}: {c.first} overlaps {c.second}</span></div></div>)}
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table><thead><tr><th>Staff</th><th>Unit</th><th>Duties</th><th style={{ width: '30%' }}>Load</th><th>Hours</th><th>Days</th></tr></thead>
          <tbody>{d.staff.map((w) => (
            <tr key={w._id}><td><b>{w.name}</b><div className="sub">{w.staffId}</div></td><td>{w.unit}</td>
              <td><b style={{ color: w.duties > w.maxLoad ? 'var(--red)' : 'inherit' }}>{w.duties}</b> / {w.maxLoad}</td>
              <td><div className={'bar ' + (w.duties > w.maxLoad ? 'red' : 'blue')} style={{ marginTop: 0 }}><i style={{ width: Math.min(100, (w.duties / w.maxLoad) * 100) + '%' }} /></div></td><td>{w.hours}</td><td>{w.days}</td></tr>))}</tbody></table>
      </div>
    </div>
  );
}
