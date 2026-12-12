/* Reminders to INVIGILATORS: which exam(s), the DATE, the TIME and the ROOM.
   Each person chooses when they want them (2 days before / 1 day before / the morning of the exam)
   and whether they also want an e-mail.  Called by the daily cron and by "Remind invigilators now". */
const Assignment = require('../models/Assignment');
const Invigilator = require('../models/Invigilator');
const Notification = require('../models/Notification');
const { toInvigilator } = require('../utils/notify');
const { emailEnabled, sendMail } = require('../utils/mailer');
const { dayStr, fmt12, longDate, offsetOf, whenLabel } = require('../utils/dates');

const DEFAULT_DAYS = [1, 0];
const validMail = (e) => /^\S+@\S+\.\S+$/.test(e || '');

const lineOf = (a) => {
  const e = a.exam;
  return `${e.courseCode}${e.courseTitle ? ' ' + e.courseTitle : ''} · ${fmt12(e.startTime)} - ${fmt12(e.endTime)} · Room: ${e.venue || 'to be announced'}` +
    `${e.batch ? ' · ' + e.batch : ''}${e.section ? ' · ' + e.section : ''}${a.role === 'Instructor' ? ' · you are in charge' : ''}`;
};

/* date: 'YYYY-MM-DD'.  respectPrefs=false -> everybody assigned (manual "remind now").
   Returns { notified, emailed, already, skipped } */
async function sendRemindersForDate(date, { respectPrefs = true, onlyInvigilatorId = null, dept = null } = {}) {
  const offset = offsetOf(date);
  const out = { date, notified: 0, emailed: 0, already: 0, skipped: 0 };
  const filter = { ...(onlyInvigilatorId ? { invigilator: onlyInvigilatorId } : {}), ...(dept ? { dept } : {}) };
  /* only duties of PUBLISHED plans are reminded about */
  const assigns = (await Assignment.find({ status: { $ne: 'Declined' }, ...filter }).populate({ path: 'exam', populate: { path: 'plan', select: 'status' } }).lean())
    .filter((a) => a.exam && a.exam.date === date && a.exam.status !== 'Cancelled' && (!a.exam.plan || a.exam.plan.status === 'Published'));
  if (!assigns.length) return out;

  const byInv = new Map();
  assigns.forEach((a) => { const k = String(a.invigilator); if (!byInv.has(k)) byInv.set(k, []); byInv.get(k).push(a); });

  for (const [invId, list] of byInv) {
    const inv = await Invigilator.findById(invId).select('name email active reminders').lean();
    if (!inv || inv.active === false) { out.skipped++; continue; }
    const days = (inv.reminders && inv.reminders.daysBefore) || DEFAULT_DAYS;
    if (respectPrefs && !days.includes(offset)) { out.skipped++; continue; }

    const key = `remind-${date}-${invId}-${respectPrefs ? 'd' + offset : 'now'}`;
    if (await Notification.exists({ key })) { out.already++; continue; }

    list.sort((a, b) => a.exam.startTime.localeCompare(b.exam.startTime));
    const lines = list.map(lineOf);
    const title = `Reminder - ${whenLabel(offset)} (${longDate(date)}): ${list.length === 1 ? list[0].exam.courseCode : list.length + ' exams'} at ${fmt12(list[0].exam.startTime)}`;
    const body = lines.join('\n') + `\nCannot attend? Press "I cannot attend" in My Exams as early as possible.`;
    await toInvigilator(invId, { type: 'reminder', examId: list[0].exam._id, link: 'myexams', key, urgent: offset === 0, title, body });
    out.notified++;

    const wantsMail = !inv.reminders || inv.reminders.email !== false;
    if (wantsMail && emailEnabled() && validMail(inv.email)) {
      try {
        await sendMail({ to: inv.email, subject: `Invigilation reminder - ${whenLabel(offset)}: ${longDate(date)}`,
          text: `Hello ${inv.name},\n\nThis is your invigilation reminder for ${whenLabel(offset)} (${longDate(date)}):\n\n${lines.map((l) => ' - ' + l).join('\n')}\n\nCannot attend? Open the Invigilation System and press "I cannot attend" in My Exams as early as possible.` });
        out.emailed++;
      } catch (e) { console.error('[MAIL]', e.message); }
    }
  }
  return out;
}

module.exports = { sendRemindersForDate, lineOf, DEFAULT_DAYS };
