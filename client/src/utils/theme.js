/* Light / dark theme. Saved in localStorage; first visit follows the device setting. */
const KEY = 'ddu_invig_theme';

export const getTheme = () => {
  try { const t = localStorage.getItem(KEY); if (t === 'dark' || t === 'light') return t; } catch { /* private mode */ }
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const applyTheme = (t) => {
  document.documentElement.setAttribute('data-theme', t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#0b1222' : '#0b3d91');
};

export const saveTheme = (t) => { try { localStorage.setItem(KEY, t); } catch { /* ignore */ } applyTheme(t); };

/* always print on a white page, even in dark mode */
if (typeof window !== 'undefined') {
  let before = null;
  window.addEventListener('beforeprint', () => { before = document.documentElement.getAttribute('data-theme'); document.documentElement.setAttribute('data-theme', 'light'); });
  window.addEventListener('afterprint', () => { if (before) document.documentElement.setAttribute('data-theme', before); });
}
