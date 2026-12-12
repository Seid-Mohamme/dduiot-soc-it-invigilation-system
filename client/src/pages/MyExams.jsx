import { useMemo, useState, useEffect } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import { EvidenceUploader } from '../components/Evidence.jsx';
import EventModal from '../components/EventModal.jsx';
import { fmtDate, fmtTime } from '../utils/helpers.js';

/* Invigilator view: my assigned exams - course, batch, room, date and time.
   Plus: TODAY reminders, "I am in the exam room" + "exam running safely"
   confirmations, absence explanations and feedback to the department. */
export default function MyExams({ user, assigns, reload, notify, go }) {
  const [missed, setMissed] = useState([]);          // my absence records
  const [fbFor, setFbFor] = useState(null);          // assignment for the feedback modal
  const [fbText, setFbText] = useState('');
  const [fbCat, setFbCat] = useState('General');
  const [requests, setRequests] = useState([]);    // my "cannot attend" requests
  const [reqFor, setReqFor] = useState(null);       // assignment for the request modal
  const [reqCat, setReqCat] = useState('Illness');
  const [reqText, setReqText] = useState('');
  const [reqFiles, setReqFiles] = useState([]);
  const [delayFor, setDelayFor] = useState(null);     // IN-10: "I will be late"
  const [delayMin, setDelayMin] = useState(15);
  const [delayNote, setDelayNote] = useState('');
  const [incFor, setIncFor] = useState(null);         // IN-11: report an incident
  const [dutyFor, setDutyFor] = useState(null);       // IN-12: duty report
  const [duty, setDuty] = useState({ studentsPresent: '', studentsAbsent: '', booklets: '', startedOnTime: true, incidents: '', remarks: '' });
  const [reports, setReports] = useState([]);
  const [sending, setSending] = useState(false);

  const loadMissed = () => {
    api('/api/missed/mine').then(setMissed).catch(() => {});
    api('/api/requests/mine').then(setRequests).catch(() => {});
    api('/api/duty-reports/mine').then(setReports).catch(() => {});
  };
  useEffect(() => { loadMissed(); }, []);

  const today = new Date().toLocaleDateString('sv'); // YYYY-MM-DD in local time
  const sorted = useMemo(() => {
    return [...assigns].sort((a, b) =>
      a.exam.date === b.exam.date
        ? (toMin(a.exam.startTime) - toMin(b.exam.startTime))
        : (a.exam.date < b.exam.date ? -1 : 1));
  }, [assigns]);

  const byDate = useMemo(() => {
    const m = new Map();
    sorted.forEach((a) => {
      if (!m.has(a.exam.date)) m.set(a.exam.date, []);
      m.get(a.exam.date).push(a);
    });
    return [...m.entries()];
  }, [sorted]);

  /* live countdown to my next exam (updates every 30 s) */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const at = (a, t) => new Date(a.exam.date + 'T' + t + ':00').getTime();
  const nextExam = sorted.find((a) => a.exam.status !== 'Cancelled' && a.status !== 'Declined' && at(a, a.exam.endTime) > now);
  const countdown = (a) => {
    const ms = at(a, a.exam.startTime) - now;
    if (ms <= 0) return 'in progress now';
    const m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    return 'starts in ' + (d ? d + ' day' + (d > 1 ? 's ' : ' ') : '') + (h || d ? h + ' h ' : '') + (d ? '' : mm + ' min');
  };

  const todayList = sorted.filter((a) => a.exam.date === today && a.exam.status !== 'Cancelled' && a.status !== 'Declined');
  const instructorCount = assigns.filter((a) => a.role === 'Instructor').length;
  const unexplained = missed.filter((m) => !m.excuseText);

  /* ---------- invigilator actions ---------- */
  const checkIn = async (a) => {
    try {
      await api('/api/assignments/' + a._id + '/checkin', { method: 'PATCH' });
      notify('Check-in sent to the department: "I am in the exam room"');
      reload();
    } catch (e) { notify(e.message, 'err'); }
  };
  const confirmSafe = async (a) => {
    try {
      await api('/api/assignments/' + a._id + '/confirm-safe', { method: 'PATCH' });
      notify('Confirmed: "The exam is continuing safely" - the department is notified');
      reload();
    } catch (e) { notify(e.message, 'err'); }
  };
  const sendFeedback = async () => {
    if (!fbText.trim()) { notify('Please write your feedback', 'err'); return; }
    setSending(true);
    try {
      await api('/api/feedback', { method: 'POST', body: JSON.stringify({
        assignmentId: fbFor._id, category: fbCat, message: fbText.trim() }) });
      notify('Feedback sent to the department - thank you');
      setFbFor(null); setFbText('');
    } catch (e) { notify(e.message, 'err'); }
    finally { setSending(false); }
  };
  const pendingReq = (a) => requests.find((r) => r.assignment === a._id && r.status === 'Pending');
  const hoursLeft = (a) => (new Date(a.exam.date + 'T' + a.exam.startTime + ':00').getTime() - Date.now()) / 3600000;
  const canRequest = (a) => a.exam.status !== 'Cancelled' && hoursLeft(a) > 0 && !pendingReq(a);

  const confirmDuty = async (a) => {
    try { await api('/api/assignments/' + a._id + '/confirm', { method: 'PATCH' }); notify('Duty confirmed - the coordinator was informed'); reload(); }
    catch (e) { notify(e.message, 'err'); }
  };
  const sendDelay = async () => {
    setSending(true);
    try { await api('/api/assignments/' + delayFor._id + '/delay', { method: 'POST', body: JSON.stringify({ minutes: delayMin, note: delayNote }) });
      notify('The coordinator was alerted that you will be late'); setDelayFor(null); setDelayNote(''); reload(); }
    catch (e) { notify(e.message, 'err'); } finally { setSending(false); }
  };
  const sendDuty = async () => {
    setSending(true);
    try { await api('/api/duty-reports', { method: 'POST', body: JSON.stringify({ assignmentId: dutyFor._id, ...duty }) });
      notify('Duty report submitted - thank you'); setDutyFor(null); loadMissed(); }
    catch (e) { notify(e.message, 'err'); } finally { setSending(false); }
  };
  const reportedSet = new Set(reports.map((r) => r.assignment));

  const sendRequest = async () => {
    if (reqText.trim().length < 5) { notify('Please explain your problem', 'err'); return; }
    setSending(true);
    try {
      await api('/api/requests', { method: 'POST', body: JSON.stringify({
        assignmentId: reqFor._id, category: reqCat, reason: reqText.trim(), evidence: reqFiles.map((f) => f._id) }) });
      notify('Request sent - the department was alerted and will find a replacement');
      setReqFor(null); setReqText(''); setReqFiles([]);
      loadMissed(); reload();
    } catch (e) { notify(e.message, 'err'); }
    finally { setSending(false); }
  };

  /* add all my exams to Google / Outlook / phone calendar (.ics file) */
  const exportCalendar = () => {
    const stamp = (d, t) => d.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
    const esc = (v) => String(v || '').replace(/[,;\\]/g, ' ');
    const ev = sorted.filter((a) => a.exam.status !== 'Cancelled' && a.status !== 'Declined').map((a) => [
      'BEGIN:VEVENT', 'UID:' + a._id + '@ddu-invigilation', 'DTSTAMP:' + stamp(today, '00:00'),
      'DTSTART:' + stamp(a.exam.date, a.exam.startTime), 'DTEND:' + stamp(a.exam.date, a.exam.endTime),
      'SUMMARY:Invigilation - ' + esc(a.exam.courseCode), 'LOCATION:' + esc(a.exam.venue),
      'DESCRIPTION:' + esc(a.exam.courseTitle) + ' ' + esc(a.exam.batch) + (a.role === 'Instructor' ? ' (Instructor-in-charge)' : ''),
      'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Invigilation tomorrow', 'END:VALARM', 'END:VEVENT'].join('\r\n'));
    const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DDU-IT Invigilation//EN', ...ev, 'END:VCALENDAR'].join('\r\n');
    const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
    const link = document.createElement('a'); link.href = url; link.download = 'my-invigilation.ics'; link.click();
    URL.revokeObjectURL(url);
    notify('Calendar file downloaded - open it to add your exams (with a 1-day reminder)');
  };

  const clock = (d) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  return (
    <div>
      <div className="page-title">My Invigilation Schedule</div>
      <div className="page-sub">
        {user.invigilatorName ? 'Invigilator: ' + user.invigilatorName + ' - ' : ''}
        {assigns.length} exam session(s) assigned to you
      </div>

      {/* ---- TODAY reminders ---- */}
      {todayList.length > 0 && (
        <div className="today-banner no-print">
          <b>⏰ TODAY - {todayList.length} exam session(s) for you:</b>
          {todayList.map((a) => (
            <div key={a._id} style={{ marginTop: 6 }}>
              📌 <b>{a.exam.courseCode}</b> ({a.exam.courseTitle}) · {fmtTime(a.exam.startTime)} - {fmtTime(a.exam.endTime)}
              {' '}· {a.exam.venue || 'TBA'}{a.exam.batch ? ' · ' + a.exam.batch : ''}
              {a.checkInAt ? <span className="badge accepted" style={{ marginLeft: 8 }}>In room since {clock(a.checkInAt)}</span>
                : <button className="btn sm primary" style={{ marginLeft: 8 }} onClick={() => checkIn(a)}>I am in the exam room</button>}
            </div>
          ))}
        </div>
      )}

      {/* ---- next exam: date, time, room + countdown ---- */}
      {nextExam && (
        <div className="next-exam no-print">
          <div>
            <div className="next-label">Your next exam · {countdown(nextExam)}</div>
            <div className="next-title">{nextExam.exam.courseCode} <span>{nextExam.exam.courseTitle}</span></div>
            <div className="next-meta">
              <span>📅 {fmtDate(nextExam.exam.date)}</span>
              <span>🕒 {fmtTime(nextExam.exam.startTime)} - {fmtTime(nextExam.exam.endTime)}</span>
              <span>📍 {nextExam.exam.venue || 'Room to be announced'}</span>
              {nextExam.exam.batch && <span>🎓 {nextExam.exam.batch}</span>}
            </div>
          </div>
          <button className="btn gold" onClick={() => go('availability')}>🔔 Reminder settings</button>
        </div>
      )}

      {/* ---- absence needing my explanation ---- */}
      {unexplained.length > 0 && (
        <div className="absence-banner no-print">
          <b>You were recorded absent {unexplained.length} time(s) and have not sent your reason yet.</b>
          <div style={{ marginTop: 6 }}>
            <button className="btn sm danger" onClick={() => go('absences')}>Send my reason with evidence</button>
          </div>
        </div>
      )}

      {assigns.length === 0 ? (
        <div className="card">
          <div className="empty">
            No exams assigned to you yet.<br />
            The admin publishes assignments after scheduling - check again later.
          </div>
        </div>
      ) : (
        <>
          <div className="grid4 no-print">
            <div className="stat"><div className="n">{assigns.length}</div><div className="l">Total exams assigned</div></div>
            <div className="stat"><div className="n">{instructorCount}</div><div className="l">As Instructor-in-charge</div></div>
            <div className="stat"><div className="n">{byDate.length}</div><div className="l">Exam days</div></div>
            <div className="stat">
              <div className="n">{new Set(sorted.map((a) => a.exam.venue).filter(Boolean)).size}</div>
              <div className="l">Different rooms</div>
            </div>
          </div>

          <div className="card no-print">
            <div className="row">
              <button className="btn gold" onClick={() => window.print()}>Print my schedule</button>
              <button className="btn" onClick={exportCalendar}>📅 Add to my calendar</button>
              <button className="btn" onClick={() => { reload(); loadMissed(); }}>Refresh</button>
              <span className="hint">Problem? Press <b>I cannot attend</b> at least 1 day before the exam so the department can find a replacement.</span>
            </div>
          </div>

          {byDate.map(([date, list]) => (
            <div key={date}>
              <div className="date-head">
                {fmtDate(date)}{date === today ? '  ·  TODAY' : ''}
              </div>
              {list.map((a) => (
                <div className="exam-block my-exam" key={a._id} style={date === today ? { borderLeft: '4px solid var(--gold)' } : null}>
                  <div className="exam-line">
                    <span className="code">{a.exam.courseCode}</span>
                    <span>{a.exam.courseTitle}</span>
                    <span className={'badge ' + a.exam.examType.toLowerCase()}>{a.exam.examType}</span>
                    {a.role === 'Instructor' && <span className="badge instructor">Instructor-in-charge</span>}
                    {a.exam.status === 'Cancelled' && <span className="badge declined" title={a.exam.cancelReason}>EXAM CANCELLED</span>}
                    {pendingReq(a) && <span className="badge assigned">Request sent - waiting for the department</span>}
                    <span className="badge status">{a.status}</span>
                    {a.checkInAt && <span className="badge accepted">✅ In room since {clock(a.checkInAt)}</span>}
                    {a.runningConfirmedAt && <span className="badge accepted">🛡️ Running safely ({clock(a.runningConfirmedAt)})</span>}
                  </div>
                  <div className="my-exam-details">
                    <div><i>Time</i><b>{fmtTime(a.exam.startTime)} - {fmtTime(a.exam.endTime)}</b></div>
                    <div><i>Room / Venue</i><b>{a.exam.venue || 'TBA'}</b></div>
                    <div><i>Batch</i><b>{a.exam.batch || '-'}</b></div>
                    {a.exam.section && <div><i>Section</i><b>{a.exam.section}</b></div>}
                    <div><i>Students</i><b>{a.exam.studentsCount || '-'}</b></div>
                  </div>
                  <div className="row no-print" style={{ marginTop: 10 }}>
                    {a.exam.status !== 'Cancelled' && !a.checkInAt && (
                      <button className="btn sm primary" onClick={() => checkIn(a)}>✅ I am in the exam room</button>
                    )}
                    {a.exam.status !== 'Cancelled' && a.status === 'Assigned' && (
                      <button className="btn sm" onClick={() => confirmDuty(a)}>✔ Confirm duty</button>
                    )}
                    {a.exam.status !== 'Cancelled' && a.exam.date === today && !a.checkInAt && hoursLeft(a) > 0 && (
                      <button className="btn sm" onClick={() => { setDelayFor(a); setDelayMin(15); setDelayNote(''); }}>⏱ I will be late</button>
                    )}
                    {a.exam.status !== 'Cancelled' && hoursLeft(a) <= 0 && (
                      <button className="btn sm" onClick={() => { setDutyFor(a); setDuty({ studentsPresent: '', studentsAbsent: '', booklets: '', startedOnTime: true, incidents: '', remarks: '' }); }}>
                        📝 {reportedSet.has(a._id) ? 'Update duty report' : 'Duty report'}</button>
                    )}
                    {a.exam.status !== 'Cancelled' && (
                      <button className="btn sm danger" onClick={() => setIncFor(a.exam._id)}>🚨 Report incident</button>
                    )}
                    {canRequest(a) && (
                      <button className="btn sm danger" onClick={() => { setReqFor(a); setReqCat('Illness'); setReqText(''); setReqFiles([]); }}>🚫 I cannot attend</button>
                    )}
                    {a.checkInAt && !a.runningConfirmedAt && (
                      <button className="btn sm gold" onClick={() => confirmSafe(a)}>🛡️ Exam is running safely</button>
                    )}
                    <button className="btn sm" onClick={() => { setFbFor(a); setFbCat('General'); setFbText(''); }}>💬 Give feedback</button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </>
      )}

      {fbFor && (
        <Modal title={'Feedback - ' + fbFor.exam.courseCode} onClose={() => setFbFor(null)}>
          <p className="hint" style={{ marginBottom: 10 }}>
            {fbFor.exam.courseTitle} | {fmtDate(fbFor.exam.date)} | {fmtTime(fbFor.exam.startTime)} - {fmtTime(fbFor.exam.endTime)} | {fbFor.exam.venue || 'TBA'}
          </p>
          <div className="full">
            <label>Category</label>
            <select value={fbCat} onChange={(e) => setFbCat(e.target.value)}>
              <option>General</option>
              <option>Issue</option>
              <option>Suggestion</option>
              <option>Other</option>
            </select>
          </div>
          <div className="full" style={{ marginTop: 10 }}>
            <label>Your message to the department *</label>
            <textarea rows="4" style={{ width: '100%', padding: 9, border: '1px solid var(--line)', borderRadius: 8, fontFamily: 'inherit' }}
              value={fbText} onChange={(e) => setFbText(e.target.value)}
              placeholder="e.g. Everything went well. / The room was locked when I arrived. / Suggest adding one more invigilator for large batches..." />
          </div>
          <div className="mfoot">
            <button className="btn" onClick={() => setFbFor(null)}>Cancel</button>
            <button className="btn primary" disabled={sending} onClick={sendFeedback}>{sending ? 'Sending...' : 'Send feedback'}</button>
          </div>
        </Modal>
      )}

      {incFor && <EventModal exams={sorted.map((a) => a.exam)} examId={incFor} notify={notify} onClose={() => setIncFor(null)} onSent={() => setIncFor(null)} />}

      {delayFor && (
        <Modal title={'I will be late - ' + delayFor.exam.courseCode} onClose={() => setDelayFor(null)}>
          <p className="hint" style={{ marginBottom: 8 }}>{fmtTime(delayFor.exam.startTime)} · {delayFor.exam.venue || 'room TBA'}. The Exam Coordinator is alerted immediately so a replacement can be prepared if needed.</p>
          <div className="fgrid"><div><label>How many minutes late?</label><input type="number" min="1" max="600" value={delayMin} onChange={(e) => setDelayMin(Number(e.target.value))} /></div>
            <div className="full"><label>Reason (optional)</label><input type="text" value={delayNote} onChange={(e) => setDelayNote(e.target.value)} placeholder="e.g. Transport problem" /></div></div>
          <div className="mfoot"><button className="btn" onClick={() => setDelayFor(null)}>Cancel</button><button className="btn danger" disabled={sending} onClick={sendDelay}>Notify the coordinator</button></div>
        </Modal>)}

      {dutyFor && (
        <Modal title={'Duty report - ' + dutyFor.exam.courseCode} onClose={() => setDutyFor(null)} wide>
          <p className="hint" style={{ marginBottom: 8 }}>Examination supervision completion report for {dutyFor.exam.courseCode} · {fmtDate(dutyFor.exam.date)}.</p>
          <div className="fgrid">
            <div><label>Students present</label><input type="number" min="0" value={duty.studentsPresent} onChange={(e) => setDuty({ ...duty, studentsPresent: e.target.value })} /></div>
            <div><label>Students absent</label><input type="number" min="0" value={duty.studentsAbsent} onChange={(e) => setDuty({ ...duty, studentsAbsent: e.target.value })} /></div>
            <div><label>Answer booklets collected</label><input type="number" min="0" value={duty.booklets} onChange={(e) => setDuty({ ...duty, booklets: e.target.value })} /></div>
            <div style={{ alignSelf: 'end' }}><label className="check"><input type="checkbox" checked={duty.startedOnTime} onChange={(e) => setDuty({ ...duty, startedOnTime: e.target.checked })} /> The exam started on time</label></div>
            <div className="full"><label>Incidents (leave empty if none)</label><textarea rows="2" value={duty.incidents} onChange={(e) => setDuty({ ...duty, incidents: e.target.value })} /></div>
            <div className="full"><label>Remarks</label><textarea rows="2" value={duty.remarks} onChange={(e) => setDuty({ ...duty, remarks: e.target.value })} /></div>
          </div>
          <div className="mfoot"><button className="btn" onClick={() => setDutyFor(null)}>Cancel</button><button className="btn primary" disabled={sending} onClick={sendDuty}>Submit report</button></div>
        </Modal>)}

      {reqFor && (
        <Modal title={'I cannot attend - ' + reqFor.exam.courseCode} onClose={() => setReqFor(null)} wide>
          <p className="hint" style={{ marginBottom: 10 }}>
            {reqFor.exam.courseTitle} | {fmtDate(reqFor.exam.date)} | {fmtTime(reqFor.exam.startTime)} - {fmtTime(reqFor.exam.endTime)} | {reqFor.exam.venue || 'TBA'}
          </p>
          {hoursLeft(reqFor) < 24 && (
            <div className="warn-line"><b>Less than 24 hours left.</b> Your request will be marked LATE and sent as URGENT. Please also phone the coordinator.</div>
          )}
          <div className="fgrid">
            <div><label>What is the problem?</label>
              <select value={reqCat} onChange={(e) => setReqCat(e.target.value)}>
                {['Illness', 'Family emergency', 'Official duty', 'Travel / transport', 'Other'].map((c) => <option key={c}>{c}</option>)}
              </select></div>
            <div className="full"><label>Explain *</label>
              <textarea rows="4" value={reqText} onChange={(e) => setReqText(e.target.value)}
                placeholder="e.g. I have a high fever and my doctor advised bed rest for 3 days..." /></div>
            <div className="full"><EvidenceUploader value={reqFiles} onChange={setReqFiles} notify={notify} label="Evidence (medical letter, official letter, photo) - recommended" /></div>
          </div>
          <p className="hint">The department will find another invigilator for you. If nobody is free at that time, the exam session may be cancelled.</p>
          <div className="mfoot">
            <button className="btn" onClick={() => setReqFor(null)}>Cancel</button>
            <button className="btn danger" disabled={sending} onClick={sendRequest}>{sending ? 'Sending...' : 'Send request to the department'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
