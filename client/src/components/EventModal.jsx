import { useState } from 'react';
import Modal from './Modal.jsx';
import { EvidenceUploader } from './Evidence.jsx';
import api from '../services/api.js';
import { fmtDate, fmtTime } from '../utils/helpers.js';

export const EVENT_TYPES = ['Late start', 'Cheating / malpractice', 'Disruption', 'Shortage of materials', 'Invigilator problem',
  'Venue / facility problem', 'Medical emergency', 'Power / technical problem', 'Other'];
export const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];

/* Exam Coordinator -> Department Head: report something that happened during an exam */
export default function EventModal({ exams, examId = '', notify, onClose, onSent }) {
  const [f, setF] = useState({ examId, type: 'Other', severity: 'Medium', description: '' });
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const send = async () => {
    if (f.description.trim().length < 5) { notify('Please describe what happened', 'err'); return; }
    setBusy(true);
    try {
      await api('/api/events', { method: 'POST', body: JSON.stringify({ ...f, evidence: files.map((x) => x._id) }) });
      notify('Report sent to the Department Head' + (f.severity === 'High' || f.severity === 'Critical' ? ' - URGENT alert raised' : ''));
      onSent();
    } catch (e) { notify(e.message, 'err'); setBusy(false); }
  };

  const sorted = [...exams].sort((a, b) => b.date.localeCompare(a.date) || a.startTime.localeCompare(b.startTime));
  return (
    <Modal title="Report an exam event to the Department Head" onClose={onClose} wide>
      <div className="fgrid">
        <div className="full"><label>Exam (optional)</label>
          <select value={f.examId} onChange={set('examId')}>
            <option value="">- general / not about one exam -</option>
            {sorted.map((e) => <option key={e._id} value={e._id}>{e.courseCode} · {fmtDate(e.date)} · {fmtTime(e.startTime)}{e.venue ? ' · ' + e.venue : ''}</option>)}
          </select></div>
        <div><label>What happened? *</label>
          <select value={f.type} onChange={set('type')}>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label>How serious?</label>
          <select value={f.severity} onChange={set('severity')}>{SEVERITIES.map((t) => <option key={t}>{t}</option>)}</select>
          <div className="hint">High / Critical raise an URGENT alert (app + Telegram + email).</div></div>
        <div className="full"><label>Description *</label>
          <textarea rows="4" value={f.description} onChange={set('description')}
            placeholder="Describe what happened, who was involved, where, and what you already did..." /></div>
        <div className="full"><EvidenceUploader value={files} onChange={setFiles} notify={notify} label="Evidence (photo / document)" /></div>
      </div>
      <div className="mfoot">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={busy} onClick={send}>{busy ? 'Sending...' : 'Send to Department Head'}</button>
      </div>
    </Modal>
  );
}
