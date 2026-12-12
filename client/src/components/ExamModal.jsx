import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Modal from './Modal.jsx';
import { BATCHES, toMin } from '../utils/helpers.js';

/* Add / edit an exam session */
export default function ExamModal({ exam, onClose, onSave, config }) {
  const [rooms, setRooms] = useState([]);
  useEffect(() => { api('/api/rooms').then(setRooms).catch(() => {}); }, []);
  const types = (config && config.examTypes) || ['Mid', 'Final'];
  const [f, setF] = useState(exam ? {
    courseCode: exam.courseCode, courseTitle: exam.courseTitle || '', section: exam.section || '',
    batch: exam.batch || '',
    examType: exam.examType, date: exam.date, startTime: exam.startTime, endTime: exam.endTime,
    venue: exam.venue || '', studentsCount: exam.studentsCount || 0,
    requiredInvigilators: exam.requiredInvigilators || 1, coordinator: exam.coordinator || '',
  } : {
    courseCode: '', courseTitle: '', section: '', batch: '', examType: 'Final', date: '',
    startTime: '08:00', endTime: '10:00', venue: '', studentsCount: '', requiredInvigilators: 1, coordinator: '',
  });
  const [staff, setStaff] = useState([]);
  useEffect(() => { api('/api/auth/staff').then(setStaff).catch(() => {}); }, []);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    if (!f.courseCode.trim() || !f.date) { setErr('Course code and date are required'); return; }
    if (!f.startTime || !f.endTime || toMin(f.endTime) <= toMin(f.startTime)) { setErr('The end time must be after the start time'); return; }
    setErr('');
    onSave(f);
  };
  return (
    <Modal title={exam ? 'Edit exam' : 'Add exam'} onClose={onClose}>
      <div className="fgrid">
        <div><label>Course code *</label><input type="text" value={f.courseCode} onChange={set('courseCode')} placeholder="CSE2013" autoFocus /></div>
        <div><label>Course title</label><input type="text" value={f.courseTitle} onChange={set('courseTitle')} placeholder="Data Structures" /></div>
        <div><label>Section / Group</label><input type="text" value={f.section} onChange={set('section')} placeholder="Sec-A" /></div>
        <div><label>Batch</label>
          <select value={f.batch} onChange={set('batch')}>
            <option value="">- select batch -</option>
            {BATCHES.map((b) => <option key={b} value={b}>{b}</option>)}
          </select></div>
        <div><label>Exam type</label>
          <select value={f.examType} onChange={set('examType')}>
            {types.map((t) => <option key={t}>{t}</option>)}
          </select></div>
        <div><label>Date *</label><input type="date" value={f.date} onChange={set('date')} /></div>
        <div><label>Venue / Room</label><input type="text" list="room-list" value={f.venue} onChange={set('venue')} placeholder="Room 201" /><datalist id="room-list">{rooms.filter((r) => r.active !== false).map((r) => <option key={r._id} value={r.name}>{r.capacity ? r.capacity + ' seats' : ''}</option>)}</datalist></div>
        <div><label>Start time</label><input type="time" value={f.startTime} onChange={set('startTime')} /></div>
        <div><label>End time</label><input type="time" value={f.endTime} onChange={set('endTime')} /></div>
        <div><label>Number of students</label><input type="number" min="0" value={f.studentsCount} onChange={set('studentsCount')} /></div>
        <div><label>Invigilators required</label><input type="number" min="1" max="10" value={f.requiredInvigilators} onChange={set('requiredInvigilators')} /></div>
        <div><label>Exam coordinator (optional)</label>
          <select value={f.coordinator} onChange={set('coordinator')}>
            <option value="">- none -</option>
            {staff.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role === 'head' ? 'Dept. Head' : 'Coordinator'})</option>)}
          </select></div>
      </div>
      {err && <div className="login-err" style={{ marginTop: 14 }}>{err}</div>}
      <div className="mfoot">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={save}>{exam ? 'Save changes' : 'Add exam'}</button>
      </div>
    </Modal>
  );
}
