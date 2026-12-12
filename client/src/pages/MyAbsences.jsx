import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';
import { EvidenceUploader, EvidenceList } from '../components/Evidence.jsx';
import { fmtDate, fmtTime } from '../utils/helpers.js';

const STATUS_LABEL = { Pending: 'Waiting for the department', Replaced: 'Approved - replaced', ExamCancelled: 'Exam session cancelled', Rejected: 'Not approved', Withdrawn: 'Withdrawn' };
const STATUS_CLASS = { Pending: 'assigned', Replaced: 'accepted', ExamCancelled: 'status', Rejected: 'declined', Withdrawn: 'status' };

/* Instructor / invigilator: my absences (explain WITH EVIDENCE) and my "cannot attend" requests */
export default function MyAbsences({ notify, reload }) {
  const [missed, setMissed] = useState(null);
  const [requests, setRequests] = useState(null);
  const [excuse, setExcuse] = useState(null);
  const [cat, setCat] = useState('Illness');
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = () => Promise.all([api('/api/missed/mine'), api('/api/requests/mine')])
    .then(([m, r]) => { setMissed(m); setRequests(r); }).catch((e) => notify(e.message, 'err'));
  useEffect(() => { load(); }, []); // eslint-disable-line

  const submit = async () => {
    if (!text.trim()) { notify('Please write why you missed it', 'err'); return; }
    setBusy(true);
    try {
      await api('/api/missed/' + excuse._id + '/excuse', { method: 'POST',
        body: JSON.stringify({ text: text.trim(), category: cat, evidence: files.map((f) => f._id) }) });
      notify('Reason and evidence sent to the department');
      setExcuse(null); setText(''); setFiles([]); load();
    } catch (e) { notify(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const withdraw = async (r) => {
    if (!window.confirm('Withdraw this request? You will have to attend the exam.')) return;
    try { await api('/api/requests/' + r._id + '/withdraw', { method: 'POST' }); notify('Request withdrawn'); load(); reload(); }
    catch (e) { notify(e.message, 'err'); }
  };

  if (missed === null) return <div className="page-loading"><div className="spinner" /></div>;

  return (
    <div>
      <div className="page-head"><div>
        <div className="page-title">Absences &amp; Requests</div>
        <div className="page-sub">Explain an absence with evidence, and follow your “I cannot attend” requests</div>
      </div></div>

      <div className="card" style={missed.some((m) => !m.excuseText) ? { borderLeft: '4px solid var(--red)' } : null}>
        <h3>Recorded absences</h3>
        {missed.length === 0 ? <div className="empty" style={{ padding: 24 }}><div className="empty-ico"><Icon name="check" size={24} /></div>No absence recorded - well done!</div> :
          missed.map((m) => (
            <div className="req-card" key={m._id} style={{ borderLeftColor: m.excuseText ? (m.status === 'Closed' ? 'var(--green)' : 'var(--amber)') : 'var(--red)' }}>
              <div className="req-head">
                <div><h4>{m.exam.courseCode} <span className="sub">{m.exam.courseTitle}</span></h4>
                  <div className="sub">{fmtDate(m.exam.date)} · {fmtTime(m.exam.startTime)} - {fmtTime(m.exam.endTime)}{m.exam.venue ? ' · ' + m.exam.venue : ''}</div></div>
                <div className="row" style={{ gap: 6 }}>
                  {m.verdict && <span className={'badge ' + (m.verdict === 'Excused' ? 'accepted' : 'declined')}>{m.verdict}</span>}
                  <span className={'badge ' + (m.status === 'Closed' ? 'accepted' : m.excuseText ? 'status' : 'declined')}>
                    {m.status === 'Closed' ? 'Closed' : m.excuseText ? 'Waiting for measure' : 'Reason needed'}</span>
                </div>
              </div>
              {m.note && <div className="hint" style={{ marginTop: 8 }}>Coordinator note: {m.note}</div>}
              {m.excuseText ? (
                <>
                  <div className="req-quote">Your reason{m.excuseCategory ? ' (' + m.excuseCategory + ')' : ''}: “{m.excuseText}”</div>
                  <div><b style={{ fontSize: 12 }}>Your evidence: </b><EvidenceList files={m.evidence} notify={notify} empty="none attached" /></div>
                  {m.actionTaken && <div className="req-quote" style={{ borderLeft: '4px solid var(--green)', marginTop: 10 }}><b>Department Head’s decision:</b> {m.actionTaken}</div>}
                  {m.status !== 'Closed' && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => { setExcuse(m); setText(m.excuseText); setCat(m.excuseCategory || 'Illness'); setFiles([]); }}>Add more evidence / update</button>}
                </>
              ) : (
                <div className="req-actions"><button className="btn primary" onClick={() => { setExcuse(m); setText(''); setCat('Illness'); setFiles([]); }}>Send my reason with evidence</button></div>
              )}
            </div>
          ))}
      </div>

      <div className="card">
        <h3>My “I cannot attend” requests</h3>
        {requests.length === 0 ? <p className="hint">None. Press “I cannot attend” on an exam in <b>My Exams</b> if you have a problem.</p> :
          requests.map((r) => (
            <div className="req-card" key={r._id} style={{ borderLeftColor: r.status === 'Replaced' ? 'var(--green)' : r.status === 'Pending' ? 'var(--amber)' : 'var(--muted)' }}>
              <div className="req-head">
                <div><h4>{r.exam.courseCode} <span className="sub">{r.exam.courseTitle}</span></h4>
                  <div className="sub">{fmtDate(r.exam.date)} · {fmtTime(r.exam.startTime)} · {r.category}</div></div>
                <span className={'badge ' + STATUS_CLASS[r.status]}>{STATUS_LABEL[r.status]}</span>
              </div>
              <div className="req-quote">“{r.reason}”</div>
              <EvidenceList files={r.evidence} notify={notify} empty="No evidence attached" />
              {r.status === 'Replaced' && r.replacement && <div className="hint" style={{ marginTop: 8 }}>✅ <b>{r.replacement.name}</b> will invigilate instead of you.</div>}
              {r.status === 'ExamCancelled' && <div className="hint" style={{ marginTop: 8 }}>The exam session was cancelled{r.decisionNote ? ': ' + r.decisionNote : ''}.</div>}
              {r.status === 'Rejected' && <div className="hint" style={{ marginTop: 8, color: 'var(--red)' }}>Not approved: “{r.decisionNote}” - you must still attend.</div>}
              {r.status === 'Pending' && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => withdraw(r)}>Withdraw request</button>}
            </div>
          ))}
      </div>

      {excuse && (
        <Modal title={'Why did you miss ' + excuse.exam.courseCode + '?'} onClose={() => setExcuse(null)} wide>
          <p className="hint" style={{ marginBottom: 10 }}>Your explanation and evidence go to the Exam Coordinator and the Department Head, who decide the measure.</p>
          <div className="fgrid">
            <div><label>Reason type</label>
              <select value={cat} onChange={(e) => setCat(e.target.value)}>{['Illness', 'Family emergency', 'Official duty', 'Travel / transport', 'Other'].map((c) => <option key={c}>{c}</option>)}</select></div>
            <div className="full"><label>Explain *</label>
              <textarea rows="4" value={text} onChange={(e) => setText(e.target.value)} placeholder="Describe what happened..." /></div>
            <div className="full"><EvidenceUploader value={files} onChange={setFiles} notify={notify} label="Evidence (medical certificate, official letter, photo)" /></div>
          </div>
          <div className="mfoot">
            <button className="btn" onClick={() => setExcuse(null)}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={submit}>{busy ? 'Sending...' : 'Send to the department'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
