/* "Today" / "tomorrow" in the DEPARTMENT's time zone (Vercel servers run in UTC,
   so new Date() would be wrong for Ethiopia late in the evening).  APP_TZ can override. */
const TZ = process.env.APP_TZ || 'Africa/Addis_Ababa';

function dayStr(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
/* current clock time in the department's zone as minutes since midnight */
function nowMinutes() {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  return Number(p.find((x) => x.type === 'hour').value) * 60 + Number(p.find((x) => x.type === 'minute').value);
}
/* hours from now until an exam starts (negative = already started) */
function hoursUntil(date, startTime) {
  const [h, m] = String(startTime).split(':').map(Number);
  const [Y, M, D] = date.split('-').map(Number);
  const today = dayStr(0).split('-').map(Number);
  const days = Math.round((Date.UTC(Y, M - 1, D) - Date.UTC(today[0], today[1] - 1, today[2])) / 86400000);
  return days * 24 + (h * 60 + m - nowMinutes()) / 60;
}
/* 24h "08:00" -> "8:00 AM" (same style as the web app) */
function fmt12(t) {
  const [h, m] = String(t || '00:00').split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
/* "2026-11-30" -> "Mon, 30 Nov 2026" */
function longDate(date) {
  const [Y, M, D] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(Date.UTC(Y, M - 1, D)));
}
/* how many days from today (department time zone): 0 = today, 1 = tomorrow */
function offsetOf(date) {
  const a = date.split('-').map(Number); const t = dayStr(0).split('-').map(Number);
  return Math.round((Date.UTC(a[0], a[1] - 1, a[2]) - Date.UTC(t[0], t[1] - 1, t[2])) / 86400000);
}
const whenLabel = (offset) => (offset === 0 ? 'TODAY' : offset === 1 ? 'TOMORROW' : offset === -1 ? 'yesterday' : `in ${offset} days`);

module.exports = { TZ, dayStr, nowMinutes, hoursUntil, fmt12, longDate, offsetOf, whenLabel };
