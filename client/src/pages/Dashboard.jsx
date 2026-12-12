import { useMemo } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';
import { fmtTime, todayStr } from '../utils/helpers.js';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

export default function Dashboard({ user, can, stats, exams = [], invs = [], assigns = [], run, go, busy }) {
  const today = todayStr();

  /* assignments per exam / per invigilator (computed from data already loaded) */
  const perExam = useMemo(() => {
    const m = {};
    assigns.forEach((a) => { if (a.exam) m[a.exam._id] = (m[a.exam._id] || 0) + 1; });
    return m;
  }, [assigns]);
  const load = useMemo(() => {
    const m = {};
    assigns.forEach((a) => { if (a.invigilator) m[a.invigilator._id] = (m[a.invigilator._id] || 0) + 1; });
    return m;
  }, [assigns]);

  const upcoming = useMemo(() => exams
    .filter((e) => e.date >= today && e.status !== 'Cancelled')
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
    .slice(0, 6), [exams, today]);

  const workload = useMemo(() => invs
    .filter((v) => v.active)
    .map((v) => ({ v, n: load[v._id] || 0 }))
    .sort((a, b) => b.n / (b.v.maxLoad || 4) - a.n / (a.v.maxLoad || 4) || b.n - a.n)
    .slice(0, 8), [invs, load]);

  if (!stats) return <div className="page-loading"><div className="spinner" /></div>;

  const pct = stats.required ? Math.round((stats.filled / stats.required) * 100) : 0;
  const isEmpty = stats.exams === 0 && stats.invigilators === 0;
  const todayCount = exams.filter((e) => e.date === today).length;
  const short = stats.required - stats.filled;

  const autoAssign = () => run(() => api('/api/assignments/auto', { method: 'POST' }),
    (r) => 'Auto-assigned ' + r.assigned + ' invigilator(s) - loads balanced, batches rotated across days'
      + (r.unfulfilled.length ? ' - WARNING: ' + r.unfulfilled.length + ' exam(s) still short of staff' : ''));

  return (
    <div>
      <div className="welcome">
        <div>
          <h2>{greeting()}, {user.name} 👋</h2>
          <p>
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {todayCount > 0 ? ` · ${todayCount} exam session(s) today` : ' · no exams today'}
          </p>
        </div>
        {!isEmpty && can('assign.manage') && (
          <button className="btn gold" disabled={busy || stats.exams === 0 || stats.invigilators === 0} onClick={autoAssign}>
            <Icon name="sparkle" /> Auto-assign invigilators
          </button>
        )}
      </div>

      <div className="grid4">
        <div className="stat"><span className="stat-ico"><Icon name="calendar" /></span>
          <div className="n">{stats.exams}</div><div className="l">Total exams</div></div>
        <div className="stat"><span className="stat-ico purple"><Icon name="users" /></span>
          <div className="n">{stats.invigilators}</div><div className="l">Invigilators</div></div>
        <div className="stat"><span className="stat-ico gold"><Icon name="clipboard" /></span>
          <div className="n">{stats.filled} / {stats.required}</div><div className="l">Positions filled ({pct}%)</div>
          <div className="bar"><i style={{ width: pct + '%' }} /></div></div>
        <div className="stat"><span className="stat-ico green"><Icon name="check" /></span>
          <div className="n">{stats.fullyAssigned} / {stats.exams}</div><div className="l">Exams fully covered{stats.cancelled ? ` (${stats.cancelled} cancelled)` : ''}</div>
          <div className="bar green"><i style={{ width: (stats.exams ? (stats.fullyAssigned / stats.exams) * 100 : 0) + '%' }} /></div></div>
      </div>

      {/* ---- invigilation plan workflow ---- */}
      <div className="card" style={stats.pendingApprovals > 0 && can('plan.review') ? { borderLeft: '4px solid var(--amber)' } : null}>
        <div className="card-head"><h3>Invigilation plans</h3><button className="btn sm" onClick={() => go('approvals')}>{can('plan.review') ? 'Review' : 'Open'}</button></div>
        {Object.keys(stats.plans || {}).length === 0 ? <p className="hint" style={{ margin: 0 }}>No plan yet - plans are created automatically when you add exams.</p> : (
          <div className="row">{['Draft', 'Pending', 'Approved', 'Rejected', 'Published'].filter((k) => stats.plans[k]).map((k) => <span key={k} className={'plan-badge ' + k} style={{ fontSize: 12.5, padding: '5px 12px' }}>{k}: {stats.plans[k]}</span>)}</div>)}
        {stats.pendingApprovals > 0 && can('plan.review') && <p className="hint">⏳ <b>{stats.pendingApprovals} plan(s) are waiting for your decision.</b></p>}
        {stats.completion && stats.completion.sessions > 0 && <p className="hint">Examination sessions completed (duty reports received): <b>{stats.completion.completed} / {stats.completion.sessions}</b></p>}
      </div>

      {((stats.attention || []).length > 0 || stats.pendingRequests > 0 || stats.openAbsences > 0 || (can('incident.review') && stats.openEvents > 0)) && (
        <div className="card" style={{ borderLeft: '4px solid var(--red)' }}>
          <h3>Needs your attention</h3>
          {stats.pendingRequests > 0 && (
            <div className="attn-row"><span className="attn-when">Request</span>
              <div className="list-main"><b>{stats.pendingRequests} “cannot attend” request(s) waiting for a decision</b><span>Find a free replacement, or cancel the exam session when nobody is free</span></div>
              <button className="btn sm primary" onClick={() => go('requests')}>Open</button></div>
          )}
          {(stats.attention || []).map((w) => (
            <div className="attn-row" key={w.when + w.examId}><span className="attn-when">{w.when}</span>
              <div className="list-main"><b>{w.courseCode} · {w.time}</b><span>{w.problems.join(' · ')}</span></div>
              <button className="btn sm" onClick={() => go('assignments')}>Fix</button></div>
          ))}
          {can('incident.review') && stats.openEvents > 0 && (
            <div className="attn-row"><span className="attn-when">Event</span>
              <div className="list-main"><b>{stats.openEvents} event report(s) from the coordinators</b><span>Read them and record your decision</span></div>
              <button className="btn sm primary" onClick={() => go('events')}>Open</button></div>
          )}
          {stats.openAbsences > 0 && (
            <div className="attn-row"><span className="attn-when">Absence</span>
              <div className="list-main"><b>{stats.openAbsences} absence record(s) not closed</b><span>Review reasons and evidence, then take the measure</span></div>
              <button className="btn sm" onClick={() => go('incidents')}>Open</button></div>
          )}
        </div>
      )}

      {isEmpty && (
        <div className="card">
          <h3>Get started</h3>
          <ol className="steps">
            <li><b>Option A (try it):</b> click "Load sample data" below, then "Auto-assign invigilators".</li>
            <li><b>Option B (your data):</b> open "Exam Schedule" and "Invigilators" - add manually or upload an Excel/CSV file (a template can be downloaded there).</li>
            <li>Click "Auto-assign invigilators" - the system distributes invigilators fairly with no time clashes.</li>
            <li>Fine-tune in "Assignments": add, remove, change status or fix a wrong assignment with "Change".</li>
            <li>Open "Reports &amp; Share" to download everything as one Excel file or send it to your Telegram group.</li>
          </ol>
          <div className="row" style={{ marginTop: 12 }}>
            {can('exam.manage') && <button className="btn gold" disabled={busy}
              onClick={() => run(() => api('/api/sample', { method: 'POST' }), 'Sample data loaded - now click Auto-assign')}>
              Load sample data
            </button>}
            <button className="btn" onClick={() => go('exams')}>Add my own exams</button>
          </div>
        </div>
      )}

      {!isEmpty && short > 0 && (
        <div className="warn-line" style={{ marginBottom: 16 }}>
          <b>Attention:</b> {short} invigilator position(s) are not yet covered. Run Auto-assign again, add more
          invigilators, or lower "Required Invigilators" on some exams.
        </div>
      )}

      {!isEmpty && (
        <div className="grid2">
          <div className="card">
            <div className="card-head"><h3>Upcoming exams</h3>
              <button className="btn sm" onClick={() => go('assignments')}>Assignments</button></div>
            {upcoming.length === 0 ? <div className="hint">No upcoming exams.</div> : upcoming.map((e) => {
              const have = perExam[e._id] || 0;
              const need = e.requiredInvigilators || 1;
              const d = new Date(e.date + 'T00:00:00');
              return (
                <div className="list-row" key={e._id}>
                  <div className={'date-tile' + (e.date === today ? ' today' : '')}>
                    <b>{d.getDate()}</b><span>{d.toLocaleDateString('en-GB', { month: 'short' })}</span>
                  </div>
                  <div className="list-main">
                    <b>{e.courseCode} <span className={'badge ' + e.examType.toLowerCase()} style={{ marginLeft: 4 }}>{e.examType}</span></b>
                    <span>{fmtTime(e.startTime)} - {fmtTime(e.endTime)}{e.venue ? ' · ' + e.venue : ''}</span>
                  </div>
                  <span className={'badge ' + (have >= need ? 'accepted' : 'assigned')}>{have} / {need}</span>
                </div>
              );
            })}
          </div>

          <div className="card">
            <div className="card-head"><h3>Invigilator workload</h3>
              <button className="btn sm" onClick={() => go('invigilators')}>All</button></div>
            {workload.length === 0 ? <div className="hint">No invigilators yet.</div> : workload.map(({ v, n }) => {
              const max = v.maxLoad || 4;
              const ratio = Math.min(100, (n / max) * 100);
              return (
                <div className="meter" key={v._id}>
                  <div className="meter-top"><b>{v.name}</b><span>{n} / {max}</span></div>
                  <div className={'bar ' + (n >= max ? 'red' : n === 0 ? '' : 'blue')}><i style={{ width: ratio + '%' }} /></div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {stats.byBatch && stats.byBatch.length > 0 && (
        <div className="card">
          <h3>Exams per batch</h3>
          <div className="grid4" style={{ marginBottom: 0 }}>
            {stats.byBatch.map((b) => (
              <div key={b.batch} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{b.batch}</div>
                <div className="hint" style={{ marginTop: 2 }}>{b.exams} exam(s) · {b.assignments} assignment(s)</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isEmpty && (
        <div className="card no-print">
          <h3>Quick actions</h3>
          <div className="row">
            <button className="btn primary" onClick={() => go('exams')}>Exam schedule</button>
            <button className="btn" onClick={() => go('assignments')}>View assignments</button>
            <button className="btn" onClick={() => go('reports')}>Reports &amp; share</button>
            {can('assign.manage') && <button className="btn danger" disabled={busy || stats.assignments === 0}
              onClick={() => { if (window.confirm('Remove ALL assignments?')) run(() => api('/api/assignments', { method: 'DELETE' }), 'All assignments cleared'); }}>
              Clear all assignments
            </button>}
          </div>
        </div>
      )}
    </div>
  );
}
