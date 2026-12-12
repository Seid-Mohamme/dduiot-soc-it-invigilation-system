import { useState, useEffect, useMemo } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import EventModal from '../components/EventModal.jsx';
import Icon from '../components/Icon.jsx';
import { EvidenceList } from '../components/Evidence.jsx';
import { fmtDate, fmtTime } from '../utils/helpers.js';

const STAT_CLASS = { Open: 'assigned', Acknowledged: 'status', Resolved: 'accepted' };

/* Exam events: the Exam Coordinator informs the Department Head; the head decides / acts. */
export default function EventReports({ user, can, exams, notify }) {
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState('Open');
  const [newOpen, setNewOpen] = useState(false);
  const [resp, setResp] = useState(null);
  const [respText, setRespText] = useState('');
  const [respStatus, setRespStatus] = useState('Acknowledged');
  const isAdmin = can('incident.review');          // Department Head: respond / resolve

  const load = () => api('/api/events').then(setRows).catch((e) => notify(e.message, 'err'));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []); // eslint-disable-line

  const shown = useMemo(() => (rows || []).filter((r) => filter === 'All' ? true : filter === 'Open' ? r.status !== 'Resolved' : r.status === 'Resolved'), [rows, filter]);
  const openCount = (rows || []).filter((r) => r.status === 'Open').length;

  const send = async () => {
    if (!respText.trim()) { notify('Write the decision / action taken', 'err'); return; }
    try {
      await api('/api/events/' + resp._id + '/respond', { method: 'PUT', body: JSON.stringify({ status: respStatus, response: respText.trim() }) });
      notify('Response saved - the coordinator was notified'); setResp(null); load();
    } catch (e) { notify(e.message, 'err'); }
  };
  const del = async (r) => {
    if (!window.confirm('Delete this report?')) return;
    try { await api('/api/events/' + r._id, { method: 'DELETE' }); load(); } catch (e) { notify(e.message, 'err'); }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">Incident Reports</div>
          <div className="page-sub">{isAdmin ? 'Incidents reported by coordinators and invigilators - read them and record your decision' : user.role === 'invigilator' ? 'Report cheating, misconduct or disruptions in the exams you invigilate' : 'Monitor incidents of your exams and report new ones to the Department Head'}</div>
        </div>
        <button className="btn primary" onClick={() => setNewOpen(true)}><Icon name="plus" /> New event report</button>
      </div>

      <div className="tabs">
        {[['Open', 'Needs attention'], ['Resolved', 'Resolved'], ['All', 'All']].map(([id, label]) => (
          <button key={id} className={'tab' + (filter === id ? ' active' : '')} onClick={() => setFilter(id)}>
            {label}{id === 'Open' && openCount > 0 && <span className="count">{openCount}</span>}
          </button>
        ))}
      </div>

      {rows === null ? <div className="page-loading"><div className="spinner" /></div> : shown.length === 0 ? (
        <div className="card"><div className="empty"><div className="empty-ico"><Icon name="report" size={26} /></div>
          No event reports here.</div></div>
      ) : shown.map((r) => (
        <div className="req-card" key={r._id} style={r.severity === 'Critical' ? { borderLeftColor: 'var(--red)' } : null}>
          <div className="req-head">
            <div>
              <h4>{r.type} {r.exam && <span className="sub">· {r.exam.courseCode}</span>}</h4>
              <div className="sub" style={{ marginTop: 3 }}>
                {r.exam ? `${fmtDate(r.exam.date)} · ${fmtTime(r.exam.startTime)}${r.exam.venue ? ' · ' + r.exam.venue : ''} · ` : ''}
                reported by <b>{r.reportedBy?.name || '?'}</b> · {new Date(r.createdAt).toLocaleString('en-GB')}
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className={'sev ' + r.severity}>{r.severity}</span>
              <span className={'badge ' + STAT_CLASS[r.status]}>{r.status}</span>
            </div>
          </div>
          <div className="req-quote">{r.description}</div>
          <div><b style={{ fontSize: 12 }}>Evidence: </b><EvidenceList files={r.evidence} notify={notify} empty="none attached" /></div>
          {r.response && (
            <div className="req-quote" style={{ borderLeft: '4px solid var(--green)' }}>
              <b>Department Head{r.respondedBy ? ' (' + r.respondedBy.name + ')' : ''}:</b> {r.response}
              <div className="hint" style={{ marginTop: 4 }}>{r.respondedAt && new Date(r.respondedAt).toLocaleString('en-GB')}</div>
            </div>
          )}
          {isAdmin && (
            <div className="req-actions">
              {r.status !== 'Resolved' && <button className="btn primary" onClick={() => { setResp(r); setRespText(r.response || ''); setRespStatus('Acknowledged'); }}>Respond / take action</button>}
              <button className="btn danger" onClick={() => del(r)}>Delete</button>
            </div>
          )}
        </div>
      ))}

      {newOpen && <EventModal exams={exams} notify={notify} onClose={() => setNewOpen(false)} onSent={() => { setNewOpen(false); setFilter('Open'); load(); }} />}

      {resp && (
        <Modal title={'Respond - ' + resp.type} onClose={() => setResp(null)}>
          <p className="hint" style={{ marginBottom: 8 }}>“{resp.description.slice(0, 220)}”</p>
          <label>Decision / action taken *</label>
          <textarea rows="4" value={respText} onChange={(e) => setRespText(e.target.value)} placeholder="e.g. Disciplinary committee informed; extra invigilator sent; exam resumed at 9:30..." />
          <label style={{ marginTop: 10 }}>Mark as</label>
          <select value={respStatus} onChange={(e) => setRespStatus(e.target.value)}>
            <option value="Acknowledged">Acknowledged (still being handled)</option>
            <option value="Resolved">Resolved (closed)</option>
          </select>
          <div className="mfoot">
            <button className="btn" onClick={() => setResp(null)}>Cancel</button>
            <button className="btn primary" onClick={send}>Save &amp; notify coordinator</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
