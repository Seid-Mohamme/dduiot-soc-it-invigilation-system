import { useState, useEffect, useMemo } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';
import { EvidenceList } from '../components/Evidence.jsx';
import { fmtDate, fmtTime } from '../utils/helpers.js';

const STATUS_LABEL = { Pending: 'Waiting for decision', Replaced: 'Replaced', ExamCancelled: 'Exam cancelled', Rejected: 'Rejected', Withdrawn: 'Withdrawn' };
const STATUS_CLASS = { Pending: 'assigned', Replaced: 'accepted', ExamCancelled: 'declined', Rejected: 'declined', Withdrawn: 'status' };

/* Department: "I cannot attend" requests.
   Replace with a FREE invigilator -> or cancel the exam session when nobody is free -> or reject. */
export default function Requests({ user, can, run, notify }) {
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState('Pending');
  const [dlg, setDlg] = useState(null);          // { kind: 'replace'|'cancel'|'reject', req, candidates? }
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const isAdmin = can('exam.manage');                 // may cancel an exam session
  const decide = can('request.manage');

  const load = () => api('/api/requests').then(setRows).catch((e) => notify(e.message, 'err'));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []); // eslint-disable-line

  const pending = useMemo(() => (rows || []).filter((r) => r.status === 'Pending'), [rows]);
  const shown = useMemo(() => (rows || []).filter((r) => tab === 'Pending' ? r.status === 'Pending' : tab === 'All' ? true : r.status !== 'Pending'), [rows, tab]);

  const hoursLeft = (r) => {
    const t = new Date(r.exam.date + 'T' + r.exam.startTime + ':00').getTime();
    return Math.round((t - Date.now()) / 3600000);
  };
  const leftText = (r) => { const h = hoursLeft(r); return h < 0 ? 'exam already started' : h < 48 ? `${h} hour(s) left` : `${Math.round(h / 24)} day(s) left`; };

  const open = async (kind, req) => {
    setNote(''); setDlg({ kind, req, candidates: null });
    if (kind === 'replace' || kind === 'cancel') {
      try { const r = await api('/api/requests/' + req._id + '/candidates'); setDlg({ kind, req, candidates: r.candidates }); }
      catch (e) { notify(e.message, 'err'); setDlg(null); }
    }
  };

  const act = async (path, body, okMsg) => {
    setBusy(true);
    try {
      await run(() => api('/api/requests/' + dlg.req._id + '/' + path, { method: 'POST', body: JSON.stringify(body) }), okMsg);
      setDlg(null); load();
    } finally { setBusy(false); }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">Attendance Requests</div>
          <div className="page-sub">Invigilators who cannot attend an exam - find a free replacement, or cancel the session when nobody is free</div>
        </div>
        <button className="btn" onClick={load}>Refresh</button>
      </div>

      <div className="tabs">
        {[['Pending', 'Waiting'], ['Decided', 'Decided'], ['All', 'All']].map(([id, label]) => (
          <button key={id} className={'tab' + (tab === id ? ' active' : '')} onClick={() => setTab(id)}>
            {label}{id === 'Pending' && pending.length > 0 && <span className="count">{pending.length}</span>}
          </button>
        ))}
      </div>

      {rows === null ? <div className="page-loading"><div className="spinner" /></div> : shown.length === 0 ? (
        <div className="card"><div className="empty"><div className="empty-ico"><Icon name="check" size={26} /></div>
          {tab === 'Pending' ? 'No request is waiting - everything is under control.' : 'Nothing here yet.'}</div></div>
      ) : shown.map((r) => (
        <div key={r._id} className={'req-card' + (r.status === 'Pending' ? (r.late ? ' late' : '') : r.status === 'Replaced' ? ' done' : ' rejected')}>
          <div className="req-head">
            <div>
              <h4>{r.invigilator.name} <span className="sub">· {r.invigilator.staffId}{r.invigilator.department ? ' · ' + r.invigilator.department : ''}</span></h4>
              <div style={{ marginTop: 4 }}>
                <b>{r.exam.courseCode}</b> {r.exam.courseTitle} · {fmtDate(r.exam.date)} · {fmtTime(r.exam.startTime)} - {fmtTime(r.exam.endTime)}{r.exam.venue ? ' · ' + r.exam.venue : ''}
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              {r.late && r.status === 'Pending' && <span className="badge declined">LATE - under 24h</span>}
              {r.status === 'Pending' && <span className="badge assigned">{leftText(r)}</span>}
              <span className="badge status">{r.category}</span>
              <span className={'badge ' + STATUS_CLASS[r.status]}>{STATUS_LABEL[r.status]}</span>
            </div>
          </div>
          <div className="req-quote">“{r.reason}”<div className="hint" style={{ marginTop: 4 }}>Sent {new Date(r.createdAt).toLocaleString('en-GB')}</div></div>
          <div><b style={{ fontSize: 12 }}>Evidence: </b><EvidenceList files={r.evidence} notify={notify} empty="none attached" /></div>

          {r.status === 'Pending' ? (
            decide ? <div className="req-actions">
              <button className="btn primary" onClick={() => open('replace', r)}>Find replacement</button>
              {isAdmin && <button className="btn danger" onClick={() => open('cancel', r)}>Cancel exam session</button>}
              <button className="btn" onClick={() => open('reject', r)}>Reject request</button>
            </div> : <div className="hint">Waiting for the Exam Coordinator's decision.</div>
          ) : (
            <div className="hint" style={{ marginTop: 10 }}>
              {r.status === 'Replaced' && <>Replaced by <b>{r.replacement?.name}</b>. </>}
              {r.status === 'ExamCancelled' && <>Exam session cancelled. </>}
              {r.decisionNote && <>Note: “{r.decisionNote}” </>}
              {r.decidedBy && <>· by {r.decidedBy.name}</>} {r.decidedAt && <>· {new Date(r.decidedAt).toLocaleString('en-GB')}</>}
            </div>
          )}
        </div>
      ))}

      {dlg && dlg.kind === 'replace' && (
        <Modal title={'Replace ' + dlg.req.invigilator.name + ' - ' + dlg.req.exam.courseCode} onClose={() => setDlg(null)}>
          <p className="hint" style={{ marginBottom: 10 }}>Only invigilators who are <b>free at {fmtTime(dlg.req.exam.startTime)} - {fmtTime(dlg.req.exam.endTime)}</b> on {fmtDate(dlg.req.exam.date)} (no clash, available that day) are listed, least busy first.</p>
          {dlg.candidates === null ? <div className="page-loading" style={{ padding: 20 }}><div className="spinner" /></div> :
            dlg.candidates.length === 0 ? (
              <div className="login-err">Nobody is free at that time - every other invigilator is assigned at the same time or unavailable.{isAdmin ? ' You can now cancel the exam session.' : ' Ask the Department Head to cancel the exam session.'}</div>
            ) : dlg.candidates.map((c) => (
              <div className="sug-item" key={c._id}>
                <div><b>{c.name}</b> <em>{c.department || c.staffId}</em>
                  <div className="sug-meta">{c.load} / {c.maxLoad} exam sessions so far</div></div>
                <button className="btn sm primary" disabled={busy}
                  onClick={() => act('replace', { invigilatorId: c._id }, c.name + ' now replaces ' + dlg.req.invigilator.name + ' - both were notified')}>Assign</button>
              </div>
            ))}
          <div className="mfoot"><button className="btn" onClick={() => setDlg(null)}>Close</button></div>
        </Modal>
      )}

      {dlg && dlg.kind === 'cancel' && (
        <Modal title={'Cancel exam session - ' + dlg.req.exam.courseCode} onClose={() => setDlg(null)}>
          {dlg.candidates === null ? <div className="page-loading" style={{ padding: 20 }}><div className="spinner" /></div> : (
            <>
              {dlg.candidates.length > 0
                ? <div className="warn-line"><b>{dlg.candidates.length} free invigilator(s) are available</b> ({dlg.candidates.slice(0, 3).map((c) => c.name).join(', ')}{dlg.candidates.length > 3 ? '...' : ''}). Consider "Find replacement" instead of cancelling.</div>
                : <div className="warn-line">Nobody is free at that time - cancelling is the only option. All invigilators of this session will be notified.</div>}
              <label>Reason (shown to the invigilators)</label>
              <textarea rows="3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. No free invigilator at this time; the exam is rescheduled to ..." />
              <div className="mfoot">
                <button className="btn" onClick={() => setDlg(null)}>Back</button>
                <button className="btn danger" disabled={busy}
                  onClick={() => act('cancel-exam', { note }, 'Exam session cancelled - invigilators notified')}>Cancel the exam session</button>
              </div>
            </>
          )}
        </Modal>
      )}

      {dlg && dlg.kind === 'reject' && (
        <Modal title={'Reject request - ' + dlg.req.invigilator.name} onClose={() => setDlg(null)}>
          <p className="hint" style={{ marginBottom: 8 }}>The invigilator stays assigned and is told why.</p>
          <label>Reason *</label>
          <textarea rows="3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. No valid reason / evidence provided; you must attend." />
          <div className="mfoot">
            <button className="btn" onClick={() => setDlg(null)}>Back</button>
            <button className="btn primary" disabled={busy || !note.trim()} onClick={() => act('reject', { note }, 'Request rejected - the invigilator was notified')}>Reject request</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
