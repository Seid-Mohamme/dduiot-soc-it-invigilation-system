import { useState, useEffect, useCallback } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';
import { fmtTime, todayStr } from '../utils/helpers.js';

const shiftDay = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const clock = (d) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/* Department: the exams of TODAY / TOMORROW (or any day) grouped by BATCH, with room, time and invigilators.
   Send it to the Telegram group / department mailboxes, and remind the invigilators with one click. */
export default function DailyBrief({ notify, go }) {
  const [date, setDate] = useState(todayStr());
  const [brief, setBrief] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(() => api('/api/brief?date=' + date).then(setBrief).catch((e) => notify(e.message, 'err')), [date]); // eslint-disable-line
  useEffect(() => { setBrief(null); load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const send = async (what) => {
    setBusy(what);
    try {
      if (what === 'remind') {
        if (!window.confirm('Send a reminder (date, time, room) to every invigilator who has an exam on ' + brief.dateLabel + '?')) { setBusy(''); return; }
        const r = await api('/api/brief/remind', { method: 'POST', body: JSON.stringify({ date }) });
        notify(r.notified > 0 ? `Reminder sent to ${r.notified} invigilator(s)${r.emailed ? ' (' + r.emailed + ' by email)' : ''}` + (r.already ? ` - ${r.already} had already been reminded` : '')
          : r.already ? 'All invigilators were already reminded for this day' : 'Nobody to remind - no invigilator is assigned that day', r.notified ? 'ok' : 'warn');
      } else {
        const r = await api('/api/brief/send', { method: 'POST', body: JSON.stringify({ date, telegram: what === 'telegram', email: what === 'email' }) });
        if (what === 'telegram') notify(r.telegram ? 'Brief sent to the Telegram group' : 'Telegram is not set up or the message failed - open Reports & Share to connect it', r.telegram ? 'ok' : 'warn');
        else notify(r.emailed ? `Brief emailed to ${r.emailed} department member(s)` : 'No email was sent - check the SMTP settings', r.emailed ? 'ok' : 'warn');
      }
    } catch (e) { notify(e.message, 'err'); }
    setBusy('');
  };

  const t = brief && brief.totals;
  const isToday = date === todayStr();

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-title">Daily Brief</div>
          <div className="page-sub">Exams of the day grouped by batch - rooms, times and invigilators</div>
        </div>
        <div className="row no-print">
          <button className="btn" onClick={() => window.print()}>Print</button>
        </div>
      </div>

      <div className="card no-print" style={{ padding: 14 }}>
        <div className="toolbar">
          <button className="btn sm" onClick={() => setDate(shiftDay(date, -1))}>← Previous</button>
          <button className={'btn sm' + (isToday ? ' primary' : '')} onClick={() => setDate(todayStr())}>Today</button>
          <button className={'btn sm' + (date === shiftDay(todayStr(), 1) ? ' primary' : '')} onClick={() => setDate(shiftDay(todayStr(), 1))}>Tomorrow</button>
          <button className="btn sm" onClick={() => setDate(shiftDay(date, 1))}>Next →</button>
          <input type="date" style={{ width: 170 }} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
      </div>

      {!brief ? <div className="page-loading"><div className="spinner" /></div> : (
        <>
          <div className="print-title">Exam brief - {brief.dateLabel}</div>
          <div className="grid4">
            <div className="stat"><span className="stat-ico"><Icon name="calendar" /></span><div className="n">{t.exams}</div><div className="l">Exam sessions · {brief.dateLabel}</div></div>
            <div className="stat"><span className="stat-ico purple"><Icon name="building" /></span><div className="n">{t.batches}</div><div className="l">Batches</div></div>
            <div className="stat"><span className="stat-ico green"><Icon name="users" /></span><div className="n">{t.covered} / {t.positions}</div><div className="l">Invigilator positions covered</div>
              <div className={'bar ' + (t.uncovered ? '' : 'green')}><i style={{ width: (t.positions ? (t.covered / t.positions) * 100 : 0) + '%' }} /></div></div>
            <div className="stat"><span className="stat-ico gold"><Icon name="alert" /></span><div className="n">{t.uncovered}</div><div className="l">Positions NOT covered{t.cancelled ? ` · ${t.cancelled} cancelled` : ''}</div></div>
          </div>

          {t.uncovered > 0 && (
            <div className="absence-banner no-print"><b>{t.uncovered} invigilator position(s) are not covered on this day.</b>
              <div style={{ marginTop: 6 }}><button className="btn sm danger" onClick={() => go('assignments')}>Fix in Assignments</button></div></div>
          )}

          {brief.batches.length > 0 && (
            <div className="card no-print">
              <h3>Send this brief</h3>
              <div className="row">
                <button className="btn telegram" disabled={!!busy} onClick={() => send('telegram')}>{busy === 'telegram' ? 'Sending...' : 'Send to Telegram group'}</button>
                <button className="btn primary" disabled={!!busy} onClick={() => send('email')}>{busy === 'email' ? 'Sending...' : 'Email to department'}</button>
                <button className="btn gold" disabled={!!busy} onClick={() => send('remind')}>{busy === 'remind' ? 'Sending...' : 'Remind the invigilators now'}</button>
              </div>
              <p className="hint">“Remind the invigilators” sends each person their date, time and room (in the app, and by email when they have one). The same brief and reminders go out automatically every morning when the daily job is switched on.</p>
            </div>
          )}

          {brief.batches.length === 0 ? (
            <div className="card"><div className="empty"><div className="empty-ico"><Icon name="calendar" size={26} /></div>No exams scheduled on {brief.dateLabel}.</div></div>
          ) : brief.batches.map((b) => (
            <div className="day-card" key={b.batch}>
              <div className="day-head">
                <Icon name="building" /> <b style={{ fontSize: 15, color: 'var(--heading)' }}>{b.batch}</b>
                <span className="sub">{b.exams.length} exam(s){b.students ? ' · ' + b.students + ' students' : ''}</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ minWidth: 700 }}>
                  <thead><tr><th>Time</th><th>Course</th><th>Room</th><th>Invigilators</th><th>Coverage</th></tr></thead>
                  <tbody>
                    {b.exams.map((e) => {
                      const cx = e.status === 'Cancelled';
                      return (
                        <tr key={e._id} className={cx ? 'row-off' : ''}>
                          <td style={{ whiteSpace: 'nowrap' }}><b>{fmtTime(e.startTime)}</b> - {fmtTime(e.endTime)}</td>
                          <td><b style={{ color: 'var(--blue)' }}>{e.courseCode}</b> <span className={'badge ' + e.examType.toLowerCase()}>{e.examType}</span>
                            <br /><span className="sub">{e.courseTitle}{e.section ? ' · ' + e.section : ''}{e.students ? ' · ' + e.students + ' students' : ''}</span></td>
                          <td><b>{e.venue || 'TBA'}</b></td>
                          <td>{cx ? <span className="badge declined" title={e.cancelReason}>CANCELLED</span> : e.invigilators.length === 0 ? <span className="badge declined">None assigned</span> :
                            e.invigilators.map((i, k) => (
                              <div key={k} style={{ marginBottom: 3 }}>
                                <b>{i.name}</b> {i.role === 'Instructor' && <span className="badge instructor">In charge</span>}{' '}
                                {i.status === 'Declined' && <span className="badge assigned">Cannot attend</span>}
                                {isToday && i.checkedIn && <span className="badge accepted">✓ in room</span>}
                                {i.phone && <span className="sub"> · {i.phone}</span>}
                              </div>
                            ))}</td>
                          <td>{cx ? '-' : <span className={'badge ' + (e.covered >= e.required ? 'accepted' : 'declined')}>{e.covered} / {e.required}</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
