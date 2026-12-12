import { useState } from 'react';
import api, { withDept } from '../services/api.js';
import UploadModal from '../components/UploadModal.jsx';
import Modal from '../components/Modal.jsx';

const EXPORTS = [['staff', 'Staff records'], ['courses', 'Courses'], ['rooms', 'Rooms'], ['exams', 'Examination schedule'], ['assignments', 'Invigilator assignments']];

/* System Administrator: import / export of staff, courses, rooms and exams + backup & recovery */
export default function DataTools({ can, notify, departments, adminDept, go }) {
  const [upload, setUpload] = useState('');
  const [busy, setBusy] = useState('');
  const [restoreData, setRestoreData] = useState(null);
  const [confirmText, setConfirmText] = useState('');
  const deptName = (departments.find((d) => d._id === adminDept) || {}).name;

  const exportData = async (what) => {
    setBusy(what);
    try {
      const r = await api(withDept('/api/data/export/' + what));
      if (!r.rows.length) { notify('Nothing to export', 'warn'); return; }
      const XLSX = await import('xlsx'); const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.rows), what); XLSX.writeFile(wb, `${what}${deptName ? '-' + deptName.replace(/\W+/g, '_') : ''}.xlsx`);
      notify(`Exported ${r.rows.length} row(s)`);
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(''); }
  };

  const backup = async () => {
    setBusy('backup');
    try {
      const d = await api('/api/backup');
      const url = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = `invigilation-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(url);
      notify('Backup downloaded - keep it somewhere safe');
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(''); }
  };
  const pickBackup = (e) => {
    const f = e.target.files[0]; if (!f) return;
    const fr = new FileReader();
    fr.onload = () => { try { const d = JSON.parse(fr.result); if (d.app !== 'ddu-invigilation') throw new Error('not a backup'); setRestoreData(d); setConfirmText(''); } catch { notify('This is not a valid backup file', 'err'); } };
    fr.readAsText(f); e.target.value = '';
  };
  const restore = async () => {
    setBusy('restore');
    try { const r = await api('/api/backup/restore', { method: 'POST', body: JSON.stringify({ confirm: confirmText, data: restoreData }) }); notify('Database restored. Please login again.'); setRestoreData(null); setTimeout(() => { localStorage.removeItem('ddu_invig_token'); window.location.reload(); }, 1500); return r; }
    catch (e) { notify(e.message, 'err'); } finally { setBusy(''); }
  };

  return (
    <div>
      <div className="page-head"><div><div className="page-title">Import / Export &amp; Backup</div><div className="page-sub">Move data in and out of the system in Excel, and protect it with backups{deptName ? ' · working on: ' + deptName : ' · all departments'}</div></div></div>

      {can('data.io') && (
        <>
          <div className="card"><h3>Import from Excel / CSV</h3>
            {!adminDept && <div className="warn-line">Choose a department (top right) before importing staff or exams.</div>}
            <div className="row">
              <button className="btn gold" disabled={!adminDept} onClick={() => setUpload('invigilator')}>Import staff</button>
              <button className="btn gold" disabled={!adminDept} onClick={() => setUpload('exam')}>Import examination schedule</button>
              <button className="btn" onClick={() => go('courses')}>Import courses →</button>
              <button className="btn" onClick={() => go('rooms')}>Import rooms →</button>
            </div>
            <p className="hint">Imported exams are placed in the department's invigilation plan (Draft) for their exam type and the active academic period. Templates can be downloaded in each import dialog.</p>
          </div>
          <div className="card"><h3>Export to Excel</h3>
            <div className="row">{EXPORTS.map(([k, l]) => <button key={k} className="btn" disabled={!!busy} onClick={() => exportData(k)}>{busy === k ? 'Exporting...' : '⬇ ' + l}</button>)}</div>
          </div>
        </>
      )}

      {can('backup.manage') && (
        <div className="card"><h3>Backup &amp; recovery</h3>
          <div className="row"><button className="btn primary" disabled={!!busy} onClick={backup}>{busy === 'backup' ? 'Preparing...' : '⬇ Download full backup (JSON)'}</button>
            <label className="btn danger" style={{ cursor: 'pointer' }}>Restore from a backup file…<input type="file" hidden accept=".json,application/json" onChange={pickBackup} /></label></div>
          <p className="hint">The backup contains all departments, users (password hashes), staff, exams, plans, assignments, absences, reports and settings - but not evidence files. Browser backups work up to about 4 MB; for larger databases use your database provider's backup (Neon / Supabase / pg_dump). <b>Keep backup files private.</b></p>
        </div>
      )}

      {upload && <UploadModal kind={upload} onClose={() => setUpload('')} onDone={(res) => { setUpload(''); notify(`Imported ${res.imported} row(s)` + (res.errors.length ? ' - skipped: ' + res.errors.slice(0, 3).join(' | ') : ''), res.errors.length ? 'warn' : 'ok'); }} />}
      {restoreData && (
        <Modal title="Restore the database?" onClose={() => setRestoreData(null)}>
          <div className="login-err">This REPLACES all current data with the backup from {new Date(restoreData.createdAt).toLocaleString('en-GB')}. Everything created after that moment is lost, and everyone must login again.</div>
          <p className="hint" style={{ marginTop: 10 }}>Backup contains: {Object.entries(restoreData.collections).map(([k, v]) => `${v.length} ${k}`).join(', ')}.</p>
          <label>Type RESTORE to confirm</label><input type="text" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          <div className="mfoot"><button className="btn" onClick={() => setRestoreData(null)}>Cancel</button><button className="btn danger" disabled={confirmText !== 'RESTORE' || busy === 'restore'} onClick={restore}>Restore now</button></div>
        </Modal>
      )}
    </div>
  );
}
