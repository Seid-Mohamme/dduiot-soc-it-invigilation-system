/* API client - all backend communication goes through here.
   Adds the JWT token to every request and handles session expiry. */
const TOKEN_KEY = 'ddu_invig_token';

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => {
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ }
};

/* App.jsx registers a handler: when an API call returns 401 on a logged-in
   session the user is sent back to the login screen. */
let unauthorizedHandler = null;
export const onUnauthorized = (fn) => { unauthorizedHandler = fn; };

/* System Administrator: which department the Staff / Courses / Rooms / Data pages work on ('' = all) */
let adminDept = '';
export const setAdminDept = (id) => { adminDept = id || ''; };
export const getAdminDept = () => adminDept;
export const withDept = (url) => (adminDept ? url + (url.includes('?') ? '&' : '?') + 'department=' + adminDept : url);

const api = async (url, opts = {}) => {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = 'Bearer ' + token;

  let res;
  try { res = await fetch(url, { ...opts, headers }); }
  catch { throw new Error('Cannot reach the server - check your internet connection and try again'); }

  const data = await res.json().catch(() => ({}));

  /* a 401 from the login / setup forms just means "wrong credentials" - not an expired session */
  const isAuthForm = url.startsWith('/api/auth/login') || url.startsWith('/api/auth/setup');
  if (res.status === 401 && !isAuthForm) {
    setToken(null);
    if (unauthorizedHandler) unauthorizedHandler();
  }
  if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
};

export default api;

/* ---------- evidence files ---------- */
const MAX_BYTES = 2.5 * 1024 * 1024;

/* photos are shrunk in the browser (max 1600 px, JPEG) so phone pictures fit easily */
async function shrinkImage(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
  return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
}

const toBase64 = (file) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = () => rej(new Error('Could not read the file'));
  r.readAsDataURL(file);
});

/* uploads one file -> { _id, filename, mimeType, size } */
export async function uploadEvidence(file) {
  const f = await shrinkImage(file);
  if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(f.type)) {
    throw new Error('Only photos (JPG, PNG, WEBP) and PDF files are allowed');
  }
  if (f.size > MAX_BYTES) throw new Error(f.name + ' is too large (max 2.5 MB) - send a smaller file');
  return api('/api/evidence', { method: 'POST', body: JSON.stringify({ filename: f.name, mimeType: f.type, data: await toBase64(f) }) });
}

/* open a stored file in a new tab (the request needs the login token, so a plain link would not work) */
export async function openEvidence(id) {
  const win = window.open('', '_blank');
  try {
    const res = await fetch('/api/evidence/' + id, { headers: { Authorization: 'Bearer ' + getToken() } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Cannot open the file');
    const url = URL.createObjectURL(await res.blob());
    if (win) win.location.href = url; else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (e) { if (win) win.close(); throw e; }
}
