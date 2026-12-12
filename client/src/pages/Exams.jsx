import { useState, useMemo } from 'react';
import api from '../services/api.js';
import UploadModal from '../components/UploadModal.jsx';
import ExamModal from '../components/ExamModal.jsx';
import Icon from '../components/Icon.jsx';
import { fmtDate, fmtTime, dlTemplate, BATCHES } from '../utils/helpers.js';

export default function Exams({ exams, assigns, run, notify, busy, user, can, config }) {
  const isAdmin = can('exam.manage');            // may create / edit / cancel
  const types = (config && config.examTypes) || ['Mid', 'Final'];
  const [modal, setModal] = useState(null);   // 'new' | exam object
  const [upload, setUpload] = useState(false);
  const [q, setQ] = useState('');
  const [batch, setBatch] = useState('');
  const [type, setType] = useState('');
  const [cover, setCover] = useState('');      // '' | 'short' | 'full'

  const perExam = useMemo(() => {
    const m = {};
    assigns.forEach((a) => { if (a.exam) m[a.exam._id] = (m[a.exam._id] || 0) + 1; });
    return m;
  }, [assigns]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return exams.filter((e) => {
      if (batch && e.batch !== batch) return false;
      if (type && e.examType !== type) return false;
      const have = perExam[e._id] || 0;
      if (e.status === 'Cancelled' && cover) return false;
      if (cover === 'short' && have >= e.requiredInvigilators) return false;
      if (cover === 'full' && have < e.requiredInvigilators) return false;
      if (!s) return true;
      return [e.courseCode, e.courseTitle, e.venue, e.section, e.batch, e.date]
        .some((v) => String(v || '').toLowerCase().includes(s));
    });
  }, [exams, perExam, q, batch, type, cover]);

  const filtered = q || batch || type || cover;

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">Exam Schedule</div>
          <div className="page-sub">Mid and final exam sessions - add manually or upload from Excel/CSV</div>
        </div>
        {isAdmin && <div className="row no-print">
          <button className="btn primary" onClick={() => setModal('new')}><Icon name="plus" /> Add exam</button>
          <button className="btn gold" onClick={() => setUpload(true)}>Upload Excel / CSV</button>
          <button className="btn" onClick={() => dlTemplate('exam')}>Template</button>
          <button className="btn danger" disabled={busy || exams.length === 0}
            onClick={() => { if (window.confirm('Delete ALL exams (and their assignments)?')) run(() => api('/api/exams', { method: 'DELETE' }), 'All exams deleted'); }}>
            Delete all
          </button>
        </div>}
      </div>

      {exams.length > 0 && (
        <div className="card no-print" style={{ padding: 14 }}>
          <div className="toolbar">
            <div className="search grow">
              <Icon name="search" size={16} />
              <input type="text" placeholder="Search course, room, section, date..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select style={{ width: 200 }} value={batch} onChange={(e) => setBatch(e.target.value)}>
              <option value="">All batches</option>
              {BATCHES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select style={{ width: 140 }} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All exam types</option>{types.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select style={{ width: 170 }} value={cover} onChange={(e) => setCover(e.target.value)}>
              <option value="">All coverage</option><option value="short">Needs invigilators</option><option value="full">Fully covered</option>
            </select>
            {filtered && <button className="btn sm ghost" onClick={() => { setQ(''); setBatch(''); setType(''); setCover(''); }}>Clear</button>}
            <span className="result-count">Showing {shown.length} of {exams.length}</span>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 0 }}>
        {exams.length === 0 ? (
          <div className="empty"><div className="empty-ico"><Icon name="calendar" size={26} /></div>
            No exams yet - add one or upload the exam schedule file.</div>
        ) : shown.length === 0 ? (
          <div className="empty"><div className="empty-ico"><Icon name="search" size={26} /></div>No exams match your filters.</div>
        ) : (
          <table>
            <thead><tr>
              <th>Date</th><th>Time</th><th>Course</th><th>Batch</th><th>Section</th><th>Type</th>
              <th>Venue</th><th>Students</th><th>Invigilators</th><th className="no-print">Actions</th>
            </tr></thead>
            <tbody>
              {shown.map((e) => {
                const have = perExam[e._id] || 0;
                return (
                  <tr key={e._id} className={e.status === 'Cancelled' ? 'row-off' : ''}>
                    <td><b>{fmtDate(e.date)}</b>{e.status === 'Cancelled' && <><br /><span className="badge declined" title={e.cancelReason}>CANCELLED</span></>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtTime(e.startTime)} - {fmtTime(e.endTime)}</td>
                    <td><b>{e.courseCode}</b><br /><span className="sub">{e.courseTitle}</span></td>
                    <td style={{ fontSize: 12.5 }}>{e.batch || '-'}</td>
                    <td>{e.section}</td>
                    <td><span className={'badge ' + e.examType.toLowerCase()}>{e.examType}</span>{e.plan && e.plan.status && <div style={{ marginTop: 4 }}><span className={'plan-badge ' + e.plan.status}>{e.plan.status}</span></div>}</td>
                    <td>{e.venue}</td>
                    <td>{e.studentsCount}</td>
                    <td><span className={'badge ' + (have >= e.requiredInvigilators ? 'accepted' : 'assigned')}>{have} / {e.requiredInvigilators}</span></td>
                    <td className="actions no-print">
                      {isAdmin && <button className="btn sm" onClick={() => setModal(e)}>Edit</button>}
                      {isAdmin && e.status !== 'Cancelled' && (
                        <button className="btn sm" onClick={() => {
                          const why = window.prompt('Cancel the exam session ' + e.courseCode + '?\nAll its invigilators will be notified.\n\nReason:', '');
                          if (why !== null) run(() => api('/api/exams/' + e._id + '/cancel', { method: 'POST', body: JSON.stringify({ reason: why }) }), 'Exam session cancelled - invigilators notified');
                        }}>Cancel</button>
                      )}
                      {isAdmin && e.status === 'Cancelled' && (
                        <button className="btn sm gold" onClick={() => run(() => api('/api/exams/' + e._id + '/reinstate', { method: 'POST' }), 'Exam reinstated')}>Reinstate</button>
                      )}
                      {isAdmin && <button className="btn sm danger" onClick={() => {
                        if (window.confirm('Delete ' + e.courseCode + ' on ' + e.date + '?'))
                          run(() => api('/api/exams/' + e._id, { method: 'DELETE' }), 'Exam deleted');
                      }}>Delete</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {modal && (
        <ExamModal
          exam={modal === 'new' ? null : modal} config={config}
          onClose={() => setModal(null)}
          onSave={(f) => run(
            () => modal === 'new'
              ? api('/api/exams', { method: 'POST', body: JSON.stringify(f) })
              : api('/api/exams/' + modal._id, { method: 'PUT', body: JSON.stringify(f) }),
            modal === 'new' ? 'Exam added' : 'Exam updated'
          ).then((r) => { if (r) setModal(null); })}
        />
      )}
      {upload && <UploadModal kind="exam" onClose={() => setUpload(false)}
        onDone={(res) => { setUpload(false); notify('Imported ' + res.imported + ' exam(s)'
          + (res.errors.length ? ' - skipped: ' + res.errors.slice(0, 3).join(' | ') : ''), res.errors.length ? 'warn' : 'ok'); run(() => Promise.resolve()); }} />}
    </div>
  );
}
