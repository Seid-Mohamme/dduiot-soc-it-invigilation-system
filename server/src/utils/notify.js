/* One place to raise notifications: stored in-app + Telegram + (optional) email.
   Everything is scoped to a DEPARTMENT: staff only get alerts of their own department. */
const Notification = require('../models/Notification');
const User = require('../models/User');
const { tgPush } = require('../controllers/telegramController');
const { emailEnabled, sendMail } = require('./mailer');
const { getConfig } = require('../services/configService');

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const rolesFor = (audience) => (audience === 'head' ? ['head'] : ['head', 'coordinator']);

/* e-mail the staff of ONE department (Head + coordinators, or Head only) */
async function emailStaff({ subject, text, html, dept = null, roles = ['head', 'coordinator'] }) {
  const cfg = await getConfig();
  if (!emailEnabled() || !cfg.notifications.email) return 0;
  const to = (await User.find({ role: { $in: roles }, active: true, ...(dept ? { dept } : {}) }).select('email').lean()).map((u) => u.email).filter(Boolean);
  if (!to.length) return 0;
  try { await sendMail({ to: to.join(','), subject, text, html }); return to.length; }
  catch (e) { console.error('[MAIL]', e.message); return 0; }
}

/* audience: 'staff' (head + coordinators of the department) | 'head' (the Department Head only) */
async function toDepartment({ dept = null, audience = 'staff', type, title, body = '', urgent = false, examId = null,
  assignmentId = null, link = '', key = '', telegram = false, email = false }) {
  if (key && await Notification.exists({ key })) return null;          // already sent (cron de-dup)
  const cfg = await getConfig();
  const n = await Notification.create({ dept, audience, type, title, body, urgent, examId, assignmentId, link, key });
  if (telegram && cfg.notifications.telegram) await tgPush(`${urgent ? '🚨' : 'ℹ️'} ${title}\n${body}`);
  if (email) {
    await emailStaff({ subject: (urgent ? '[URGENT] ' : '') + title, dept, roles: rolesFor(audience),
      text: `${title}\n\n${body}\n\nOpen the Invigilation System to take action.`,
      html: `<div style="font-family:Arial,sans-serif"><h3 style="color:${urgent ? '#c0392b' : '#0b3d91'}">${esc(title)}</h3><p>${esc(body)}</p><p style="color:#61708c;font-size:12px">Open the Invigilation System to take action.</p></div>` });
  }
  return n;
}

/* to ONE invigilator (all logins linked to them see it) */
const toInvigilator = (invigilatorId, { type = 'info', title, body = '', urgent = false, examId = null, link = '', key = '', dept = null }) =>
  Notification.create({ dept, audience: 'invigilator', targetInvigilator: invigilatorId, type, title, body, urgent, examId, link, key });

/* to ONE user account (e.g. the coordinator who filed a report) */
const toUser = (userId, { type = 'info', title, body = '', urgent = false, link = '', dept = null }) =>
  Notification.create({ dept, audience: 'user', targetUser: userId, type, title, body, urgent, link });

const examLine = (e) => `${e.courseCode} on ${e.date}, ${e.startTime}-${e.endTime}${e.venue ? ' at ' + e.venue : ''}`;

module.exports = { toDepartment, toInvigilator, toUser, examLine, emailStaff };
