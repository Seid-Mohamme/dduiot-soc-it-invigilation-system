import { useState, useEffect } from 'react';
import api from '../services/api.js';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';
import { fmtDate } from '../utils/helpers.js';

const blank = { academicYear: '', semester: 'Semester I', name: '', startDate: '', endDate: '', examPeriods: [], active: false };

/* System Administrator: academic years, semesters and examination periods */
export default function Calendar({ can, notify, config }) {
  const [rows, setRows] = useState(null);
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  const types = (config && config.examTypes) || ['Mid', 'Final'];
  const manage = can('calendar.manage');

  const load = () => api('/api/calendar').then(setRows).catch((e) => notify(e.message, 'err'));
  useEffect(() => { load(); }, []); // eslint-disable-line

  const save = async () => {
    if (!f.academicYear.trim()) { notify('Academic year is required', 'err'); return; }
    setSaving(true);
    try {
      await api(f._id ? '/api/calendar/' + f._id : '/api/calendar', { method: f._id ? 'PUT' : 'POST', body: JSON.stringify(f) });
      notify('Academic period saved'); setF(null); load();
    } catch (e) { notify(e.message, 'err'); } finally { setSaving(false); }
  };
  const setActive = async (p) => { try { await api('/api/calendar/' + p._id, { method: 'PUT', body: JSON.stringify({ ...p, active: !p.active }) }); load(); } catch (e) { notify(e.message, 'err'); } };
  const del = async (p) => { if (window.confirm('Delete ' + p.name + '?')) { try { await api('/api/calendar/' + p._id, { method: 'DELETE' }); load(); } catch (e) { notify(e.message, 'err'); } } };
  const setEP = (i, k, v) => setF({ ...f, examPeriods: f.examPeriods.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });

  return (
    <div>
      <div className="page-head">
        <div><div className="page-title">Academic Calendar</div><div className="page-sub">Academic years, semesters and examination periods. The ACTIVE period is used for new exams.</div></div>
        {manage && <button className="btn primary" onClick={() => setF({ ...blank })}><Icon name="plus" /> Add academic period</button>}
      </div>
      {rows === null ? <div className="page-loading"><div className="spinner" /></div> : rows.length === 0 ? (
        <div className="card"><div className="empty"><div className="empty-ico"><Icon name="calendar" size={26} /></div>No academic period yet.</div></div>
      ) : rows.map((p) => (
        <div className="req-card" key={p._id} style={{ borderLeftColor: p.active ? 'var(--green)' : 'var(--line)' }}>
          <div className="req-head">
            <div><h4>{p.name} {p.active && <span className="badge accepted">ACTIVE</span>}</h4>
              <div className="sub">{p.startDate ? fmtDate(p.startDate) : '?'} - {p.endDate ? fmtDate(p.endDate) : '?'}</div></div>
            {manage && <div className="row" style={{ gap: 6 }}>
              <button className="btn sm" onClick={() => setActive(p)}>{p.active ? 'Deactivate' : 'Make active'}</button>
              <button className="btn sm" onClick={() => setF({ ...p })}>Edit</button><button className="btn sm danger" onClick={() => del(p)}>Delete</button></div>}
          </div>
          <div style={{ marginTop: 8 }}>{(p.examPeriods || []).length === 0 ? <span className="hint">No examination periods defined</span> :
            p.examPeriods.map((e, i) => <span className="badge status" key={i} style={{ marginRight: 8 }}>{e.type}: {e.startDate || '?'} → {e.endDate || '?'}</span>)}</div>
        </div>
      ))}
      {f && (
        <Modal title={f._id ? 'Edit academic period' : 'Add academic period'} onClose={() => setF(null)} wide>
          <div className="fgrid">
            <div><label>Academic year *</label><input type="text" value={f.academicYear} onChange={(e) => setF({ ...f, academicYear: e.target.value })} placeholder="2018 E.C" /></div>
            <div><label>Semester</label><input type="text" value={f.semester} onChange={(e) => setF({ ...f, semester: e.target.value })} /></div>
            <div><label>Starts</label><input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></div>
            <div><label>Ends</label><input type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></div>
            <div className="full"><label className="check"><input type="checkbox" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Make this the ACTIVE period</label></div>
            <div className="full"><label>Examination periods</label>
              {f.examPeriods.map((e, i) => (
                <div className="row" key={i} style={{ marginBottom: 6 }}>
                  <select style={{ width: 160 }} value={e.type} onChange={(x) => setEP(i, 'type', x.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select>
                  <input type="date" style={{ width: 160 }} value={e.startDate || ''} onChange={(x) => setEP(i, 'startDate', x.target.value)} />
                  <input type="date" style={{ width: 160 }} value={e.endDate || ''} onChange={(x) => setEP(i, 'endDate', x.target.value)} />
                  <button className="btn sm danger" onClick={() => setF({ ...f, examPeriods: f.examPeriods.filter((_, j) => j !== i) })}>×</button>
                </div>
              ))}
              <button className="btn sm" onClick={() => setF({ ...f, examPeriods: [...f.examPeriods, { type: types[0], startDate: '', endDate: '' }] })}>+ Add examination period</button>
            </div>
          </div>
          <div className="mfoot"><button className="btn" onClick={() => setF(null)}>Cancel</button><button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button></div>
        </Modal>
      )}
    </div>
  );
}
