export default function Toast({ toast, onClose }) {
  if (!toast) return null;
  return (
    <div className={'toast ' + (toast.kind || '')} role="status" onClick={onClose}>
      <span className="toast-ico">{toast.kind === 'err' ? '!' : toast.kind === 'warn' ? '!' : '✓'}</span>
      <span>{toast.msg}</span>
    </div>
  );
}
