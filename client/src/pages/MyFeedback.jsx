import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';
import { fmtDate } from '../utils/helpers.js';

/* Instructor / invigilator: feedback I sent + the department's replies */
export default function MyFeedback({ assigns, notify }) {
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ assignmentId: '', category: 'General', message: '' });
  const [busy, setBusy] = useState(false);

  const load = () => api('/api/feedback/mine').then(setRows).catch((e) => notify(e.message, 'err'));
  useEffect(() => { load(); }, []); // eslint-disable-line

  const send = async () => {
    if (!f.message.trim()) { notify('Please write your feedback', 'err'); return; }
    setBusy(true);
    try {
      await api('/api/feedback', { method: 'POST', body: JSON.stringify({ ...f, message: f.message.trim() }) });
      notify('Feedback sent to the department'); setOpen(false); setF({ assignmentId: '', category: 'General', message: '' }); load();
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  };

  return (
    <div>
      <div className="page-head">
        <div><div className="page-title">My Feedback</div>
          <div className="page-sub">Messages you sent to the department and their answers</div></div>
        <button className="btn primary" onClick={() => setOpen(true)}><Icon name="plus" /> New feedback</button>
      </div>

      {rows === null ? <div className="page-loading"><div className="spinner" /></div> : rows.length === 0 ? (
        <div className="card"><div className="empty"><div className="empty-ico"><Icon name="report" size={26} /></div>
          You have not sent feedback yet. Tell the department about a problem or an idea.</div></div>
      ) : rows.map((r) => (
        <div className="req-card" key={r._id} style={{ borderLeftColor: r.reply ? 'var(--green)' : 'var(--amber)' }}>
          <div className="req-head">
            <div className="sub">{new Date(r.createdAt).toLocaleString('en-GB')}{r.exam ? ' · ' + r.exam.courseCode + ' (' + fmtDate(r.exam.date) + ')' : ''}</div>
            <div className="row" style={{ gap: 6 }}><span className="badge status">{r.category}</span>
              <span className={'badge ' + (r.reply ? 'accepted' : 'assigned')}>{r.reply ? 'Answered' : 'Waiting for reply'}</span></div>
          </div>
          <div className="req-quote">{r.message}</div>
          {r.reply && <div className="req-quote" style={{ borderLeft: '4px solid var(--green)' }}><b>Department:</b> {r.reply}
            <div className="hint" style={{ marginTop: 4 }}>{r.repliedAt && new Date(r.repliedAt).toLocaleString('en-GB')}</div></div>}
        </div>
      ))}

      {open && (
        <Modal title="Send feedback to the department" onClose={() => setOpen(false)}>
          <div className="fgrid">
            <div><label>About which exam? (optional)</label>
              <select value={f.assignmentId} onChange={(e) => setF({ ...f, assignmentId: e.target.value })}>
                <option value="">- general -</option>
                {[...assigns].sort((a, b) => b.exam.date.localeCompare(a.exam.date)).map((a) => <option key={a._id} value={a._id}>{a.exam.courseCode} · {fmtDate(a.exam.date)}</option>)}
              </select></div>
            <div><label>Category</label>
              <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{['General', 'Issue', 'Suggestion', 'Other'].map((c) => <option key={c}>{c}</option>)}</select></div>
            <div className="full"><label>Message *</label>
              <textarea rows="4" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder="e.g. The room was locked when I arrived..." /></div>
          </div>
          <div className="mfoot"><button className="btn" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={send}>{busy ? 'Sending...' : 'Send feedback'}</button></div>
        </Modal>
      )}
    </div>
  );
}
