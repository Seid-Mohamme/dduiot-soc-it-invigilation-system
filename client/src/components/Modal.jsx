import { useEffect } from 'react';

/* Accessible modal: closes with Esc or a click on the dark backdrop.
   `locked` = cannot be dismissed (used for the forced password change). */
export default function Modal({ title, onClose, children, locked = false, wide = false }) {
  useEffect(() => {
    if (locked) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [locked, onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => { if (!locked && e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}
