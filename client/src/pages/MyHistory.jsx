import { useState, useEffect, useMemo } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';
import { fmtDate, fmtTime, todayStr, toMin } from '../utils/helpers.js';

/* Invigilator: previous duties, personal workload and replacement information (IN-08 / IN-13 / IN-14) */
export default function MyHistory({ assigns, notify }) {
  const [reqs, setReqs] = useState([]);
  const [reports, setReports] = useState([]);
  useEffect(() => { api('/api/requests/mine').then(setReqs).catch(() => {}); api('/api/duty-reports/mine').then(setReports).catch(() => {}); }, []);
  const today = todayStr();
  const live = assigns.filter((a) => a.exam.status !== 'Cancelled');
  const past = live.filter((a) => a.exam.date < today).sort((a, b) => b.exam.date.localeCompare(a.exam.date));
  const upcoming = live.filter((a) => a.exam.date >= today);
  const hours = Math.round(live.reduce((s, a) => s + (toMin(a.exam.endTime) - toMin(a.exam.startTime)), 0) / 6) / 10;
  const reported = useMemo(() => new Set(reports.map((r) => r.assignment)), [reports]);
  const changes = reqs.filter((r) => ['Replaced', 'ExamCancelled'].includes(r.status));

  return (
    <div>
      <div className="page-head"><div><div className="page-title">Duty History &amp; Workload</div><div className="page-sub">Your previous invigilation duties, total workload and changes to your duties</div></div></div>
      <div className="grid4">
        <div className="stat"><span className="stat-ico"><Icon name="clipboard" /></span><div className="n">{live.length}</div><div className="l">Total duties assigned</div></div>
        <div className="stat"><span className="stat-ico green"><Icon name="check" /></span><div className="n">{past.length}</div><div className="l">Completed</div></div>
        <div className="stat"><span className="stat-ico gold"><Icon name="calendar" /></span><div className="n">{upcoming.length}</div><div className="l">Upcoming</div></div>
        <div className="stat"><span className="stat-ico purple"><Icon name="clock" /></span><div className="n">{hours} h</div><div className="l">Total invigilation hours</div></div>
      </div>
      {changes.length > 0 && (
        <div className="card"><h3>Replacements &amp; changes to my duties</h3>
          {changes.map((r) => <div className="attn-row" key={r._id}><span className={'badge ' + (r.status === 'Replaced' ? 'accepted' : 'declined')}>{r.status === 'Replaced' ? 'Replaced' : 'Cancelled'}</span>
            <div className="list-main"><b>{r.exam.courseCode} · {fmtDate(r.exam.date)}</b><span>{r.status === 'Replaced' ? `Your duty was taken over by ${r.replacement ? r.replacement.name : 'a colleague'}.` : 'The exam session was cancelled.'}</span></div></div>)}
        </div>)}
      <div className="card" style={{ padding: 0 }}><div className="table-title">Previous duties</div>
        {past.length === 0 ? <div className="empty">No completed duties yet.</div> : (
          <table><thead><tr><th>Date</th><th>Time</th><th>Course</th><th>Room</th><th>Role</th><th>Attendance</th><th>Duty report</th></tr></thead>
            <tbody>{past.map((a) => <tr key={a._id}><td>{fmtDate(a.exam.date)}</td><td>{fmtTime(a.exam.startTime)}-{fmtTime(a.exam.endTime)}</td><td><b>{a.exam.courseCode}</b><div className="sub">{a.exam.batch}</div></td><td>{a.exam.venue}</td>
              <td>{a.role === 'Instructor' ? <span className="badge instructor">In charge</span> : 'Member'}</td>
              <td>{a.checkInAt ? <span className="badge accepted">✓ checked in</span> : <span className="badge status">-</span>}</td>
              <td>{reported.has(a._id) ? <span className="badge accepted">Submitted</span> : <span className="badge assigned">Not submitted</span>}</td></tr>)}</tbody></table>)}
      </div>
    </div>
  );
}
