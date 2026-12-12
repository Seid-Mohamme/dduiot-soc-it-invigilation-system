/* Daily brief: all exams of ONE day, grouped by BATCH, with room, time and invigilators.
   Used by the Daily Brief page, the Telegram / e-mail digest and the morning cron. */
const Exam = require('../models/Exam');
const Assignment = require('../models/Assignment');
const { fmt12, longDate, offsetOf, whenLabel } = require('../utils/dates');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function buildBrief(date, dept = null) {
  const exams = await Exam.find({ date, ...(dept ? { dept } : {}) }).sort({ startTime: 1, courseCode: 1 }).lean();
  const assigns = exams.length
    ? await Assignment.find({ exam: { $in: exams.map((e) => e._id) } }).populate('invigilator', 'name phone').lean() : [];

  const byBatch = new Map();
  let positions = 0, covered = 0, cancelled = 0;
  const people = new Set();
  for (const e of exams) {
    const mine = assigns.filter((a) => String(a.exam) === String(e._id) && a.invigilator);
    const live = mine.filter((a) => a.status !== 'Declined');
    const need = e.requiredInvigilators || 1;
    const isCancelled = e.status === 'Cancelled';
    if (isCancelled) cancelled++;
    else { positions += need; covered += Math.min(live.length, need); live.forEach((a) => people.add(String(a.invigilator._id))); }
    const row = {
      _id: e._id, courseCode: e.courseCode, courseTitle: e.courseTitle || '', section: e.section || '', examType: e.examType,
      startTime: e.startTime, endTime: e.endTime, venue: e.venue || '', students: e.studentsCount || 0,
      status: e.status || 'Scheduled', cancelReason: e.cancelReason || '', required: need, covered: live.length,
      invigilators: mine.map((a) => ({ name: a.invigilator.name, phone: a.invigilator.phone || '', role: a.role, status: a.status, checkedIn: !!a.checkInAt })),
    };
    const batch = e.batch || 'Batch not specified';
    if (!byBatch.has(batch)) byBatch.set(batch, []);
    byBatch.get(batch).push(row);
  }
  const batches = [...byBatch.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([batch, list]) => ({
      batch, exams: list,
      students: list.filter((x) => x.status !== 'Cancelled').reduce((s, x) => s + x.students, 0),
    }));
  const offset = offsetOf(date);
  return {
    date, dateLabel: longDate(date), offset, when: whenLabel(offset),
    totals: { exams: exams.length - cancelled, cancelled, batches: batches.length, positions, covered, uncovered: positions - covered, invigilators: people.size },
    batches,
  };
}

const range = (e) => `${fmt12(e.startTime)} - ${fmt12(e.endTime)}`;
const who = (e) => e.invigilators.filter((i) => i.status !== 'Declined')
  .map((i) => i.name + (i.role === 'Instructor' ? ' (in charge)' : '')).join(', ') || 'NOT ASSIGNED YET';

/* plain text (Telegram / e-mail text part) */
function briefText(b) {
  if (!b.batches.length) return `📋 EXAM BRIEF - ${b.when} (${b.dateLabel})\nNo exams scheduled.`;
  const t = b.totals;
  const out = [`📋 EXAM BRIEF - ${b.when} (${b.dateLabel})`,
    `${t.exams} session(s) · ${t.batches} batch(es) · invigilators ${t.covered}/${t.positions} covered` + (t.cancelled ? ` · ${t.cancelled} cancelled` : '')];
  if (t.uncovered > 0) out.push(`⚠️ ${t.uncovered} position(s) NOT covered - action needed`);
  for (const bt of b.batches) {
    out.push('', `🎓 ${bt.batch}`);
    for (const e of bt.exams) {
      if (e.status === 'Cancelled') { out.push(` ❌ ${range(e)} ${e.courseCode} - CANCELLED${e.cancelReason ? ' (' + e.cancelReason + ')' : ''}`); continue; }
      out.push(` • ${range(e)}  ${e.courseCode}${e.courseTitle ? ' ' + e.courseTitle : ''}`,
        `    📍 ${e.venue || 'room TBA'}${e.section ? ' · ' + e.section : ''}${e.students ? ' · ' + e.students + ' students' : ''}`,
        `    👤 ${who(e)}${e.covered < e.required ? '  ⚠️ ' + (e.required - e.covered) + ' missing' : ''}`);
    }
  }
  return out.join('\n');
}

/* HTML (e-mail) */
function briefHtml(b) {
  const t = b.totals;
  const head = `<div style="font-family:Arial,sans-serif;max-width:720px;margin:auto;color:#18233d">
    <div style="background:#0b3d91;color:#fff;padding:16px 20px;border-radius:12px 12px 0 0"><b>Exam brief - ${esc(b.when)}</b><br><span style="font-size:13px">${esc(b.dateLabel)}</span></div>
    <div style="border:1px solid #e1e8f3;border-top:0;padding:16px 20px;border-radius:0 0 12px 12px">`;
  if (!b.batches.length) return head + '<p>No exams scheduled.</p></div></div>';
  let h = head + `<p style="margin:0 0 12px"><b>${t.exams}</b> session(s) · <b>${t.batches}</b> batch(es) · invigilators <b>${t.covered}/${t.positions}</b> covered${t.cancelled ? ` · ${t.cancelled} cancelled` : ''}</p>`;
  if (t.uncovered > 0) h += `<p style="background:#fdecea;color:#c0392b;padding:8px 12px;border-radius:8px"><b>${t.uncovered} position(s) not covered</b> - action needed.</p>`;
  for (const bt of b.batches) {
    h += `<h3 style="margin:18px 0 6px;color:#072a66;border-bottom:2px solid #f4b41a;padding-bottom:4px">${esc(bt.batch)}</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:#f3f6fb;text-align:left"><th style="padding:6px">Time</th><th style="padding:6px">Course</th><th style="padding:6px">Room</th><th style="padding:6px">Invigilators</th></tr>`;
    for (const e of bt.exams) {
      const cx = e.status === 'Cancelled';
      h += `<tr style="border-bottom:1px solid #edf1f8${cx ? ';color:#999;text-decoration:line-through' : ''}"><td style="padding:6px;white-space:nowrap">${esc(range(e))}</td>
        <td style="padding:6px"><b>${esc(e.courseCode)}</b> ${esc(e.courseTitle)}${e.section ? ' · ' + esc(e.section) : ''}</td>
        <td style="padding:6px">${esc(e.venue || 'TBA')}</td>
        <td style="padding:6px">${cx ? 'CANCELLED' : esc(who(e))}${!cx && e.covered < e.required ? ` <b style="color:#c0392b">(${e.required - e.covered} missing)</b>` : ''}</td></tr>`;
    }
    h += '</table>';
  }
  return h + '</div></div>';
}

module.exports = { buildBrief, briefText, briefHtml };
