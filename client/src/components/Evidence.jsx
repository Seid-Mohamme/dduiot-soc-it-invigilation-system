import { useRef, useState } from 'react';
import { uploadEvidence, openEvidence } from '../services/api.js';

const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const icon = (mime) => (mime === 'application/pdf' ? '📄' : '🖼️');

/* Choose / drop files -> uploaded immediately; `value` is the list of uploaded files [{_id, filename, ...}] */
export function EvidenceUploader({ value, onChange, notify, max = 3, label = 'Evidence (photo or PDF)' }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const pick = async (files) => {
    const list = [...files].slice(0, max - value.length);
    if (!list.length) { notify('You can attach up to ' + max + ' files', 'warn'); return; }
    setBusy(true);
    const done = [];
    for (const f of list) {
      try { done.push(await uploadEvidence(f)); } catch (e) { notify(e.message, 'err'); }
    }
    onChange([...value, ...done]);
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  return (
    <div className="evidence-box">
      <label>{label}</label>
      <div className="evidence-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files); }}>
        <button type="button" className="btn sm" disabled={busy || value.length >= max} onClick={() => input.current.click()}>
          {busy ? 'Uploading...' : '📎 Attach file / take photo'}
        </button>
        <span className="hint" style={{ margin: 0 }}>Medical letter, official letter, photo ... (max {max} files, 2.5 MB each)</span>
        <input ref={input} type="file" hidden multiple accept="image/*,application/pdf" onChange={(e) => pick(e.target.files)} />
      </div>
      {value.length > 0 && (
        <div className="evidence-list">
          {value.map((f) => (
            <span className="ev-chip" key={f._id}>
              <button type="button" className="ev-open" onClick={() => openEvidence(f._id).catch((e) => notify(e.message, 'err'))}>
                {icon(f.mimeType)} {f.filename} <em>{kb(f.size)}</em>
              </button>
              <button type="button" className="ev-x" title="Remove" onClick={() => onChange(value.filter((x) => x._id !== f._id))}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* read-only list of attached files (click = open) */
export function EvidenceList({ files, notify, empty = 'No evidence attached' }) {
  if (!files || files.length === 0) return <span className="hint" style={{ margin: 0 }}>{empty}</span>;
  return (
    <div className="evidence-list">
      {files.map((f) => (
        <span className="ev-chip" key={f._id}>
          <button type="button" className="ev-open" onClick={() => openEvidence(f._id).catch((e) => notify(e.message, 'err'))}>
            {icon(f.mimeType)} {f.filename} <em>{kb(f.size)}</em>
          </button>
        </span>
      ))}
    </div>
  );
}
