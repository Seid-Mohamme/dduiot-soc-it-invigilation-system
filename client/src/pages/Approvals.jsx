import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';
import { fmtDate, fmtTime } from '../utils/helpers.js';

const HINT = {
  Draft: 'Being prepared by the Exam Coordinator',
  Pending: 'Submitted - waiting for the Department Head. Locked for editing.',
  Approved: 'Approved - the coordinator can publish it. Locked for editing.',
  Rejected: 'Sent back with comments - the coordinator is correcting it',
  Published: 'Published - invigilators can see and confirm their duties',
};

/* Invigilation plans: status tracking + review.  Coordinator: submit / publish / re-open.  Department Head: approve / reject / request modification. */
export default function Approvals({ can, notify, user, config }) {
  const [plans, setPlans] = useState(null);
  const [open, setOpen] = useState(null);        // detail of one plan
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api('/api/plans').then(setPlans).catch((e) => notify(e.message, 'err'));
  useEffect(() => { load(); }, []); // eslint-disable-line
  const view = async (id) => { setComment(''); try { setOpen(await api('/api/plans/' + id)); } catch (e) { notify(e.message, 'err'); } };

  const act = async (action, ok) => {
    setBusy(true);
    try {
      const r = await api(`/api/plans/${open._id}/${action}`, { method: 'POST', body: JSON.stringify({ comment }) });
      notify(ok + (r.notified ? ` - ${r.notified} invigilator(s) notified` : '')); await load(); setOpen(await api('/api/plans/' + open._id)); setComment('');
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  };

  const st = open && open.status;
  const direct = config && config.assignment && config.assignment.requireApproval === false;
  const sm = open && open.summary;

  return (
    <div>
      <div className="page-head"><div><div className="page-title">{can('plan.review') ? 'Approvals' : 'Plans & Approval'}</div>
        <div className="page-sub">{can('plan.review') ? 'Review the coordinator\'s invigilation plans - approve, reject or request modification' : 'Submit invigilation plans for approval and publish them once approved'}</div></div>
        <button className="btn" onClick={load}>Refresh</button></div>

      {plans === null ? <div className="page-loading"><div className="spinner" /></div> : plans.length === 0 ? (
        <div className="card"><div className="empty"><div className="empty-ico"><Icon name="check" size={26} /></div>No invigilation plans yet. Plans are created automatically when exams are added.</div></div>
      ) : plans.map((p) => (
        <div className="req-card" key={p._id} style={{ borderLeftColor: p.status === 'Published' ? 'var(--green)' : p.status === 'Pending' ? 'var(--amber)' : p.status === 'Rejected' ? 'var(--red)' : p.status === 'Approved' ? 'var(--blue)' : 'var(--line)' }}>
          <div className="req-head">
            <div><h4>{p.examType} examination {p.period && <span className="sub">· {p.period}</span>}</h4>
              <div className="sub" style={{ marginTop: 3 }}>{p.summary.exams} exam(s) · {p.summary.covered}/{p.summary.positions} positions covered · {p.summary.assignments} assignment(s){p.summary.conflicts ? ' · ' + p.summary.conflicts + ' conflict(s)' : ''}</div></div>
            <div className="row" style={{ gap: 6 }}><span className={'plan-badge ' + p.status}>{p.status}</span></div>
          </div>
          <div className="bar blue" style={{ marginTop: 10 }}><i style={{ width: (p.summary.positions ? (p.summary.covered / p.summary.positions) * 100 : 0) + '%' }} /></div>
          <div className="hint">{HINT[p.status]}{p.decisionComment && (p.status === 'Rejected' || p.status === 'Approved') ? ` — “${p.decisionComment}”` : ''}</div>
          <div className="req-actions"><button className="btn primary" onClick={() => view(p._id)}>{p.status === 'Pending' && can('plan.review') ? 'Review plan' : 'Open details'}</button></div>
        </div>
      ))}

      {open && (
        <Modal title={`${open.examType} plan${open.period ? ' - ' + open.period : ''}`} onClose={() => setOpen(null)} wide>
          <div className="row" style={{ marginBottom: 10 }}><span className={'plan-badge ' + st}>{st}</span><span className="hint" style={{ margin: 0 }}>{HINT[st]}</span></div>
          {open.decisionComment && <div className="req-quote" style={{ borderLeft: '4px solid ' + (st === 'Approved' ? 'var(--green)' : 'var(--red)') }}><b>{open.decisionKind === 'ModificationRequested' ? 'Modification requested' : st === 'Approved' ? 'Approved' : 'Decision'}:</b> {open.decisionComment}</div>}

          <div className="kpi-row">
            <div className="kpi"><b>{sm.exams}</b>Exams</div>
            <div className="kpi"><b>{sm.covered} / {sm.positions}</b>Positions covered</div>
            <div className="kpi" style={sm.conflicts ? { borderColor: 'var(--red)' } : null}><b>{sm.conflicts}</b>Scheduling conflicts</div>
            <div className="kpi"><b>{sm.workload.stats.average}</b>Avg duties / staff</div>
            <div className="kpi"><b>{sm.workload.stats.spread}</b>Spread (max − min)</div>
            <div className="kpi"><b>{sm.workload.stats.fair ? '✓ Fair' : '⚠ Uneven'}</b>Workload fairness</div>
          </div>
          {sm.uncovered > 0 && <div className="warn-line"><b>{sm.uncovered} position(s) have no invigilator yet.</b></div>}
          {sm.conflicts > 0 && <div className="login-err" style={{ marginBottom: 10 }}>Conflicts: {sm.conflictList.map((c) => `${c.invigilator} (${c.first} / ${c.second})`).join('; ')}</div>}

          <h3 style={{ fontSize: 14, margin: '10px 0 6px' }}>Workload by staff</h3>
          <div style={{ maxHeight: 190, overflow: 'auto', marginBottom: 12 }}>
            {sm.workload.staff.map((w) => (
              <div className="meter" key={w._id}><div className="meter-top"><b>{w.name}</b><span>{w.duties} / {w.maxLoad} duties · {w.hours} h · {w.days} day(s)</span></div>
                <div className={'bar ' + (w.duties > w.maxLoad ? 'red' : w.duties === 0 ? '' : 'blue')}><i style={{ width: Math.min(100, (w.duties / w.maxLoad) * 100) + '%' }} /></div></div>))}
          </div>

          <h3 style={{ fontSize: 14, margin: '6px 0' }}>Examinations in this plan</h3>
          <div style={{ maxHeight: 190, overflow: 'auto', marginBottom: 12 }}>
            <table style={{ minWidth: 560, fontSize: 12.5 }}><thead><tr><th>Date</th><th>Time</th><th>Course</th><th>Batch</th><th>Room</th><th>Need</th></tr></thead>
              <tbody>{open.exams.map((e) => <tr key={e._id} className={e.status === 'Cancelled' ? 'row-off' : ''}><td>{fmtDate(e.date)}</td><td>{fmtTime(e.startTime)}-{fmtTime(e.endTime)}</td><td><b>{e.courseCode}</b></td><td>{e.batch}</td><td>{e.venue}</td><td>{e.requiredInvigilators}</td></tr>)}</tbody></table>
          </div>

          <h3 style={{ fontSize: 14, margin: '6px 0' }}>Approval history</h3>
          <div className="timeline">{(open.history || []).length === 0 ? <span className="hint">No actions yet.</span> : [...open.history].reverse().map((h, i) => (
            <div className="tl" key={i}><b>{h.action}</b> <span className="sub">· {h.by} ({h.role}) · {new Date(h.at).toLocaleString('en-GB')}</span>{h.comment && <div className="hint" style={{ marginTop: 2 }}>“{h.comment}”</div>}</div>))}</div>

          {(can('plan.review') && st === 'Pending') && (<><label style={{ marginTop: 8 }}>Comment {`(required to reject / request changes)`}</label><textarea rows="3" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="e.g. Two invigilators are overloaded - rebalance duties of ..." /></>)}
          <div className="mfoot" style={{ flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => setOpen(null)}>Close</button>
            {can('plan.submit') && ['Draft', 'Rejected'].includes(st) && <button className="btn primary" disabled={busy} onClick={() => act('submit', 'Plan submitted to the Department Head')}>Submit for approval</button>}
            {can('plan.submit') && ['Approved', 'Rejected'].includes(st) && <button className="btn" disabled={busy} onClick={() => act('reopen', 'Plan re-opened as a draft')}>Re-open for editing</button>}
            {can('plan.publish') && (st === 'Approved' || (direct && ['Draft', 'Rejected'].includes(st))) && <button className="btn gold" disabled={busy} onClick={() => { if (window.confirm('Publish this plan? Every assigned invigilator will be notified of the date, time and room.')) act('publish', 'Plan published'); }}>Publish to invigilators</button>}
            {can('plan.review') && st === 'Pending' && <>
              <button className="btn danger" disabled={busy || comment.trim().length < 3} onClick={() => act('reject', 'Plan rejected - the coordinator was notified')}>Reject</button>
              <button className="btn" disabled={busy || comment.trim().length < 3} onClick={() => act('request-changes', 'Modification requested')}>Request modification</button>
              <button className="btn primary" disabled={busy} onClick={() => act('approve', 'Plan approved - the coordinator can publish it')}>Approve</button></>}
          </div>
        </Modal>
      )}
    </div>
  );
}
