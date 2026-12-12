import { useState, useEffect, useMemo } from 'react';
import api, { withDept } from '../services/api.js';
import Modal from './Modal.jsx';
import Icon from './Icon.jsx';
import { parseFile, pick, H } from '../utils/helpers.js';

/* Generic list + add / edit / delete (+ Excel import) page used for departments, courses and rooms.
   columns: [{ key, label, render?(row) }]   fields: [{ key, label, type: text|number|select|checkbox|textarea, options?, full?, placeholder?, required? }] */
export default function CrudPage({ title, sub, url, columns, fields, canManage, byDepartment = false, needsDept = false, adminDept = '',
  importKeys = null, templateName = '', noun = 'record', defaults = {}, notify, onChanged, rowActions }) {
  const [rows, setRows] = useState(null);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [importing, setImporting] = useState(false);

  const load = () => api(byDepartment ? withDept(url) : url).then(setRows).catch((e) => notify(e.message, 'err'));
  useEffect(() => { load(); }, [adminDept]); // eslint-disable-line

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s || !rows) return rows || [];
    return rows.filter((r) => JSON.stringify(Object.values(r)).toLowerCase().includes(s));
  }, [rows, q]);

  const blocked = needsDept && !adminDept;
  const open = (row) => { setForm(row ? { ...row } : { ...defaults }); setModal(row || 'new'); };
  const set = (k, v) => setForm({ ...form, [k]: v });

  const save = async () => {
    for (const f of fields) if (f.required && !String(form[f.key] ?? '').trim()) { notify(f.label + ' is required', 'err'); return; }
    setSaving(true);
    try {
      const payload = {}; fields.forEach((f) => { payload[f.key] = f.type === 'number' ? Number(form[f.key] || 0) : form[f.key]; });
      if (modal === 'new') await api(byDepartment ? withDept(url) : url, { method: 'POST', body: JSON.stringify(payload) });
      else await api(`${url}/${modal._id}`, { method: 'PUT', body: JSON.stringify(payload) });
      notify(modal === 'new' ? noun + ' added' : noun + ' updated'); setModal(null); load(); if (onChanged) onChanged();
    } catch (e) { notify(e.message, 'err'); } finally { setSaving(false); }
  };
  const del = async (r) => {
    if (!window.confirm('Delete this ' + noun + '?')) return;
    try { await api(`${url}/${r._id}`, { method: 'DELETE' }); notify(noun + ' deleted'); load(); if (onChanged) onChanged(); } catch (e) { notify(e.message, 'err'); }
  };

  const onFile = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setImporting(true);
    try {
      const raw = await parseFile(file);
      const mapped = raw.map((r) => Object.fromEntries(Object.entries(importKeys).map(([k, keys]) => [k, pick(r, keys)]))).filter((r) => Object.values(r).some(Boolean));
      if (!mapped.length) throw new Error('No rows found - the first row must contain column headers');
      const res = await api(byDepartment ? withDept(url + '/import') : url + '/import', { method: 'POST', body: JSON.stringify({ rows: mapped }) });
      notify(`Imported ${res.imported} ${noun}(s)` + (res.errors.length ? ' - skipped: ' + res.errors.slice(0, 2).join(' | ') : ''), res.errors.length ? 'warn' : 'ok'); load();
    } catch (err) { notify(err.message, 'err'); }
    setImporting(false); e.target.value = '';
  };
  const template = async () => {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([Object.keys(importKeys)]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Template'); XLSX.writeFile(wb, templateName + '-template.xlsx');
  };

  return (
    <div>
      <div className="page-head">
        <div><div className="page-title">{title}</div><div className="page-sub">{sub}</div></div>
        {canManage && (
          <div className="row no-print">
            <button className="btn primary" disabled={blocked} onClick={() => open(null)}><Icon name="plus" /> Add {noun}</button>
            {importKeys && <label className="btn gold" style={{ cursor: blocked ? 'not-allowed' : 'pointer', opacity: blocked ? .5 : 1 }}>
              {importing ? 'Importing...' : 'Upload Excel / CSV'}<input type="file" hidden accept=".xlsx,.xls,.csv" disabled={blocked || importing} onChange={onFile} /></label>}
            {importKeys && <button className="btn" onClick={template}>Template</button>}
          </div>
        )}
      </div>
      {blocked && canManage && <div className="warn-line">Select a department (top right) before adding {noun}s.</div>}

      <div className="card" style={{ padding: 14 }}>
        <div className="toolbar"><div className="search grow"><Icon name="search" size={16} /><input type="text" placeholder="Search..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <span className="result-count">{shown.length} of {rows ? rows.length : 0}</span></div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        {rows === null ? <div className="page-loading"><div className="spinner" /></div> : shown.length === 0 ? (
          <div className="empty"><div className="empty-ico"><Icon name="search" size={26} /></div>No {noun}s found.</div>
        ) : (
          <table>
            <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}{(canManage || rowActions) && <th className="no-print">Actions</th>}</tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r._id} className={r.active === false ? 'row-off' : ''}>
                  {columns.map((c) => <td key={c.key}>{c.render ? c.render(r) : String(r[c.key] ?? '')}</td>)}
                  {(canManage || rowActions) && <td className="actions no-print">
                    {rowActions && rowActions(r, load)}
                    {canManage && <><button className="btn sm" onClick={() => open(r)}>Edit</button><button className="btn sm danger" onClick={() => del(r)}>Delete</button></>}
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modal && (
        <Modal title={(modal === 'new' ? 'Add ' : 'Edit ') + noun} onClose={() => setModal(null)}>
          <div className="fgrid">
            {fields.map((f) => (
              <div key={f.key} className={f.full || f.type === 'textarea' ? 'full' : ''}>
                {f.type === 'checkbox' ? (
                  <label className="check" style={{ marginTop: 22 }}><input type="checkbox" checked={!!form[f.key]} onChange={(e) => set(f.key, e.target.checked)} /> {f.label}</label>
                ) : (
                  <>
                    <label>{f.label}{f.required ? ' *' : ''}</label>
                    {f.type === 'select' ? <select value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)}><option value="">-</option>{f.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                      : f.type === 'textarea' ? <textarea rows="3" value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
                      : <input type={f.type === 'number' ? 'number' : 'text'} value={form[f.key] ?? ''} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />}
                    {f.hint && <div className="hint">{f.hint}</div>}
                  </>
                )}
              </div>
            ))}
          </div>
          <div className="mfoot"><button className="btn" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button></div>
        </Modal>
      )}
    </div>
  );
}
