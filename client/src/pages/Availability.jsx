import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Icon from '../components/Icon.jsx';
import { fmtDate, todayStr } from '../utils/helpers.js';

/* Instructor / invigilator: tell the department the days you are NOT available.
   Auto-assign and replacement suggestions will skip you on those days. */
export default function Availability({ notify }) {
  const [list, setList] = useState(null);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState([1, 0]);
  const [mail, setMail] = useState(true);
  const [savedPrefs, setSavedPrefs] = useState(false);

  useEffect(() => { api('/api/invigilators/me').then((me) => { setList((me && me.unavailable) || []); if (me && me.reminders) { setDays(me.reminders.daysBefore || [1, 0]); setMail(me.reminders.email !== false); } }).catch((e) => notify(e.message, 'err')); }, []); // eslint-disable-line

  const add = async () => {
    if (!date) { notify('Choose a date', 'err'); return; }
    setBusy(true);
    try {
      const r = await api('/api/invigilators/me/unavailable', { method: 'POST', body: JSON.stringify({ date, reason }) });
      setList(r.unavailable); setDate(''); setReason('');
      if (r.alreadyAssigned.length) notify('Saved - but you are ALREADY assigned to ' + r.alreadyAssigned.join(', ') + ' that day. Use "I cannot attend" in My Exams.', 'warn');
      else notify('Saved - you will not be assigned on that day');
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  };
  const toggleDay = (d) => { setSavedPrefs(false); setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]); };
  const savePrefs = async () => {
    try { await api('/api/invigilators/me/reminders', { method: 'PUT', body: JSON.stringify({ daysBefore: days, email: mail }) }); setSavedPrefs(true); notify('Reminder settings saved'); }
    catch (e) { notify(e.message, 'err'); }
  };
  const remove = async (d) => {
    try { const r = await api('/api/invigilators/me/unavailable/' + d, { method: 'DELETE' }); setList(r.unavailable); }
    catch (e) { notify(e.message, 'err'); }
  };

  return (
    <div>
      <div className="page-head"><div>
        <div className="page-title">Availability &amp; Reminders</div>
        <div className="page-sub">Choose when you want exam reminders, and tell the department the days you cannot invigilate</div>
      </div></div>

      <div className="card">
        <h3>Exam reminders</h3>
        <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>Each reminder tells you the <b>date, time and room</b> of your exam. When do you want to be reminded?</p>
        <div className="stack" style={{ gap: 10 }}>
          {[[2, '2 days before the exam'], [1, '1 day before the exam (recommended)'], [0, 'On the morning of the exam']].map(([d, label]) => (
            <label className="check" key={d}><input type="checkbox" checked={days.includes(d)} onChange={() => toggleDay(d)} /> {label}</label>
          ))}
          <label className="check"><input type="checkbox" checked={mail} onChange={() => { setSavedPrefs(false); setMail(!mail); }} /> Also send the reminder to my email address</label>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={savePrefs}>Save reminder settings</button>
          {savedPrefs && <span className="badge accepted">Saved</span>}
        </div>
        <p className="hint">Reminders always appear in the bell at the top of the page. Email needs your email address to be filled in by the department.</p>
      </div>

      <div className="card">
        <h3>Add a day I am NOT available</h3>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div style={{ width: 190 }}><label>Date</label><input type="date" min={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div style={{ flex: '1 1 240px' }}><label>Reason (optional)</label><input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Conference, wedding, medical appointment" /></div>
          <button className="btn primary" disabled={busy} onClick={add}>Save day</button>
        </div>
        <p className="hint">Tell the department as early as possible. If you are already assigned to an exam that day, use <b>I cannot attend</b> in My Exams instead.</p>
      </div>

      <div className="card">
        <h3>My unavailable days</h3>
        {list === null ? <div className="page-loading" style={{ padding: 20 }}><div className="spinner" /></div> : list.length === 0 ? (
          <div className="empty" style={{ padding: 24 }}><div className="empty-ico"><Icon name="calendar" size={24} /></div>You are available on all days.</div>
        ) : list.map((u) => (
          <div className="unav-row" key={u.date}>
            <div><b>{fmtDate(u.date)}</b>{u.reason && <span className="sub"> · {u.reason}</span>}</div>
            <button className="btn sm danger" onClick={() => remove(u.date)}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  );
}
