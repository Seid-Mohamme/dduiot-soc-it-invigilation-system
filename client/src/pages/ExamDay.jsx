import { useState, useEffect, useMemo } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import EventModal from '../components/EventModal.jsx';
import Icon from '../components/Icon.jsx';
import { fmtDate, fmtTime, todayStr } from '../utils/helpers.js';

const shiftDay = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const clock = (d) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/* Exam Coordinator's control room: who is in the room right now, who is missing,
   mark an absence (urgent alert to the department) or report an event to the Department Head. */
export default function ExamDay({ user, can, exams, assigns, run, notify, go }) {
  const [date, setDate] = useState(todayStr());
  const [mineOnly, setMineOnly] = useState(false);
  const [missed, setMissed] = useState([]);
  const [absent, setAbsent] = useState(null);       // assignment to mark absent
  const [note, setNote] = useState('');
  const [eventFor, setEventFor] = useState(null);   // exam id (or '' for general)
  const [eventOpen, setEventOpen] = useState(false);

  const loadMissed = () => api('/api/missed').then(setMissed).catch(() => {});
  useEffect(() => { loadMissed(); }, []);
  useEffect(() => { const t = setInterval(() => { run(() => Promise.resolve()); loadMissed(); }, 30000); return () => clearInterval(t); }, []); // eslint-disable-line

  const absentIds = useMemo(() => new Set(missed.map((m) => m.assignment)), [missed]);
  const dayExams = useMemo(() => exams
    .filter((e) => e.date === date && (!mineOnly || e.coordinator === user.id))
    .sort((a, b) => a.startTime.localeCompare(b.startTime)), [exams, date, mineOnly, user.id]);

  const perExam = (id) => assigns.filter((a) => a.exam && a.exam._id === id);

  /* day summary */
  const live = dayExams.filter((e) => e.status !== 'Cancelled');
  const all = live.flatMap((e) => perExam(e._id)).filter((a) => a.status !== 'Declined');
  const inRoom = all.filter((a) => a.checkInAt).length;
  const absentN = all.filter((a) => absentIds.has(a._id)).length;

  const markAbsent = async () => {
    try {
      await api('/api/missed', { method: 'POST', body: JSON.stringify({ assignmentId: absent._id, note: note.trim() }) });
      notify('Absence recorded - the department got an URGENT alert to replace'); setAbsent(null); setNote(''); loadMissed();
    } catch (e) { notify(e.message, 'err'); }
  };

  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const startedOrLate = (e) => date === todayStr() && nowMin >= Number(e.startTime.slice(0, 2)) * 60 + Number(e.startTime.slice(3));

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">Exam Day</div>
          <div className="page-sub">Coordinate the exams: see who is in the room, record absences and report events to the Department Head</div>
        </div>
        <div className="row no-print">
          <button className="btn danger" onClick={() => { setEventFor(''); setEventOpen(true); }}>Report an event</button>
          <button className="btn" onClick={() => go('events')}>My event reports</button>
        </div>
      </div>

      <div className="card no-print" style={{ padding: 14 }}>
        <div className="toolbar">
          <button className="btn sm" onClick={() => setDate(shiftDay(date, -1))}>← Previous</button>
          <button className={'btn sm' + (date === todayStr() ? ' primary' : '')} onClick={() => setDate(todayStr())}>Today</button>
          <button className="btn sm" onClick={() => setDate(shiftDay(date, 1))}>Next →</button>
          <button className="btn sm" onClick={() => setDate(shiftDay(todayStr(), 1))}>Tomorrow</button>
          <input type="date" style={{ width: 170 }} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <label className="check" style={{ marginLeft: 'auto' }}>
            <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Only exams I coordinate
          </label>
        </div>
      </div>

      <div className="grid4">
        <div className="stat"><span className="stat-ico"><Icon name="calendar" /></span><div className="n">{live.length}</div><div className="l">Exam sessions on {fmtDate(date)}</div></div>
        <div className="stat"><span className="stat-ico purple"><Icon name="users" /></span><div className="n">{all.length}</div><div className="l">Invigilators expected</div></div>
        <div className="stat"><span className="stat-ico green"><Icon name="check" /></span><div className="n">{inRoom}</div><div className="l">Checked in (in the room)</div></div>
        <div className="stat"><span className="stat-ico gold"><Icon name="alert" /></span><div className="n">{absentN}</div><div className="l">Recorded absent</div></div>
      </div>

      {dayExams.length === 0 ? (
        <div className="card"><div className="empty"><div className="empty-ico"><Icon name="calendar" size={26} /></div>No exams on {fmtDate(date)}.</div></div>
      ) : dayExams.map((e) => {
        const list = perExam(e._id);
        const cancelled = e.status === 'Cancelled';
        const need = e.requiredInvigilators || 1;
        const covered = list.filter((a) => a.status !== 'Declined').length;
        return (
          <div className="day-card" key={e._id} style={cancelled ? { opacity: .75 } : null}>
            <div className="day-head">
              <b style={{ color: 'var(--blue)', fontSize: 15 }}>{e.courseCode}</b>
              <span>{e.courseTitle}</span>
              <span className="sub">{fmtTime(e.startTime)} - {fmtTime(e.endTime)}{e.venue ? ' · ' + e.venue : ''}{e.batch ? ' · ' + e.batch : ''}{e.studentsCount ? ' · ' + e.studentsCount + ' students' : ''}</span>
              {cancelled
                ? <span className="badge declined">CANCELLED</span>
                : <span className={'badge ' + (covered >= need ? 'accepted' : 'assigned')}>{covered} / {need} invigilators</span>}
              {!cancelled && <button className="btn sm danger" style={{ marginLeft: 'auto' }} onClick={() => { setEventFor(e._id); setEventOpen(true); }}>Report event</button>}
            </div>
            <div className="day-body">
              {cancelled && <div className="warn-line" style={{ marginTop: 10 }}>This session was cancelled{e.cancelReason ? ': ' + e.cancelReason : ''}.</div>}
              {!cancelled && list.length === 0 && <div className="hint" style={{ padding: '10px 0' }}>No invigilator assigned yet.</div>}
              {!cancelled && list.map((a) => {
                const isAbsent = absentIds.has(a._id);
                const declined = a.status === 'Declined';
                return (
                  <div className="person-row" key={a._id}>
                    <span className="who">{a.invigilator.name} {a.role === 'Instructor' && <span className="badge instructor">In charge</span>}</span>
                    {isAbsent ? <span className="badge declined">Absent</span>
                      : declined ? <span className="badge assigned" title="Sent an 'I cannot attend' request">Cannot attend - see Requests</span>
                      : a.checkInAt ? <span className="badge accepted">In room since {clock(a.checkInAt)}</span>
                      : startedOrLate(e) ? <span className="badge declined">Not checked in yet</span>
                      : <span className="badge status">Expected</span>}
                    {a.runningConfirmedAt && <span className="badge accepted">Running safely ({clock(a.runningConfirmedAt)})</span>}
                    <span className="sub">{a.invigilator.phone || a.invigilator.email || ''}</span>
                    {can('monitor.manage') && !isAbsent && !declined && (
                      <button className="btn sm danger" style={{ marginLeft: 'auto' }} onClick={() => { setAbsent(a); setNote(''); }}>Mark absent</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {absent && (
        <Modal title={'Mark ' + absent.invigilator.name + ' as absent'} onClose={() => setAbsent(null)}>
          <p className="hint" style={{ marginBottom: 8 }}>{absent.exam.courseCode} · {fmtDate(absent.exam.date)} · {fmtTime(absent.exam.startTime)}. The Department Head and coordinators get an URGENT alert to replace the invigilator; the invigilator is asked to send a reason with evidence.</p>
          <label>Note (optional)</label>
          <textarea rows="3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Not in the room 30 minutes after the start; phone switched off" />
          <div className="mfoot">
            <button className="btn" onClick={() => setAbsent(null)}>Cancel</button>
            <button className="btn danger" onClick={markAbsent}>Record absence &amp; alert</button>
          </div>
        </Modal>
      )}
      {eventOpen && <EventModal exams={exams} examId={eventFor} notify={notify} onClose={() => setEventOpen(false)} onSent={() => setEventOpen(false)} />}
    </div>
  );
}
