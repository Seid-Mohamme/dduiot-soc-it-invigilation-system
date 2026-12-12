/* Daily brief (exams of a day grouped by batch) + "send now" actions */
const { buildBrief, briefText, briefHtml } = require('../services/briefService');
const { sendRemindersForDate } = require('../services/reminderService');
const { emailStaff } = require('../utils/notify');
const { tgPush } = require('./telegramController');
const { normDate } = require('../utils/timeUtils');
const { dayStr, offsetOf } = require('../utils/dates');
const { emailEnabled } = require('../utils/mailer');
const { deptOf } = require('../utils/scope');
const { getConfig } = require('../services/configService');

/* Telegram accepts ~4000 characters per message: split long briefs at line breaks */
async function pushLong(text) {
  const parts = []; let cur = '';
  for (const line of String(text).split('\n')) {
    if ((cur + '\n' + line).length > 3700) { parts.push(cur); cur = line; } else cur += (cur ? '\n' : '') + line;
  }
  if (cur) parts.push(cur);
  let ok = true;
  for (const p of parts) ok = (await tgPush(p)) && ok;
  return ok;
}
exports.pushLong = pushLong;

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const pickDate = (v) => {
  if (!v) return dayStr(0);
  const d = normDate(v);
  if (!d) throw fail(400, 'Choose a valid date');
  return d;
};

/* GET /api/brief?date=YYYY-MM-DD  (default today) */
exports.get = async (req, res, next) => {
  try { res.json(await buildBrief(pickDate(req.query.date), deptOf(req))); } catch (e) { next(e); }
};

/* POST /api/brief/send { date, telegram, email } - push the digest to the group / department mailboxes now */
exports.send = async (req, res, next) => {
  try {
    const b = await buildBrief(pickDate(req.body.date), deptOf(req));
    if (!b.batches.length) throw fail(400, 'There are no exams on ' + b.dateLabel);
    const out = { telegram: false, emailed: 0 };
    if (req.body.telegram) out.telegram = (await getConfig()).notifications.telegram ? await pushLong(briefText(b)) : false;
    if (req.body.email) {
      if (!emailEnabled()) throw fail(400, 'Email is not set up on this server (SMTP variables) - see the README');
      out.emailed = await emailStaff({ subject: `Exam brief - ${b.when} (${b.dateLabel})`, text: briefText(b), html: briefHtml(b), dept: deptOf(req) });
    }
    res.json({ ok: true, ...out });
  } catch (e) { next(e); }
};

/* POST /api/brief/remind { date } - remind EVERY invigilator of that day now (date, time, room) */
exports.remind = async (req, res, next) => {
  try {
    const date = pickDate(req.body.date);
    const off = offsetOf(date);
    if (off < 0 || off > 14) throw fail(400, 'Reminders can only be sent for today or the next 14 days');
    res.json(await sendRemindersForDate(date, { respectPrefs: false, dept: deptOf(req) }));
  } catch (e) { next(e); }
};
