/* Daily job (Vercel Cron / Netlify scheduled function -> /api/cron/daily, 04:00 UTC = 07:00 Ethiopia).
   For EVERY department:
   1. Tomorrow's exams that still need action -> URGENT notification + Telegram + email to that department's staff
   2. Exam brief for the department: today's and tomorrow's exams grouped by BATCH
   Globally:
   3. Reminders to invigilators (date, time, ROOM) as each person chose (published plans only)
   4. Housekeeping: delete evidence files that were uploaded but never attached.
   Protected by CRON_SECRET (sent automatically as "Authorization: Bearer ...").                */
const Attachment = require('../models/Attachment');
const Department = require('../models/Department');
const { dayWatch } = require('../services/watchService');
const { toDepartment, emailStaff, examLine } = require('../utils/notify');
const { buildBrief, briefText, briefHtml } = require('../services/briefService');
const { sendRemindersForDate } = require('../services/reminderService');
const { getConfig } = require('../services/configService');
const { pushLong } = require('./briefController');
const { dayStr, fmt12 } = require('../utils/dates');

exports.daily = async (req, res, next) => {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret) return res.status(503).json({ message: 'CRON_SECRET is not set' });
    if ((req.headers.authorization || '') !== 'Bearer ' + secret) return res.status(401).json({ message: 'Unauthorized' });

    const cfg = await getConfig();
    const tomorrow = dayStr(1);
    const out = { date: tomorrow, alerts: 0, reminders: 0, briefs: 0, cleaned: 0, departments: 0 };
    if (!cfg.notifications.events.reminders) { out.skipped = 'reminders are switched off in the notification settings'; return res.json({ ok: true, ...out }); }

    for (const dept of await Department.find({ active: true }).lean()) {
      out.departments++;
      for (const { exam, problems } of await dayWatch(tomorrow, dept._id)) {
        const n = await toDepartment({
          dept: dept._id, type: 'reminder', urgent: true, examId: exam._id, link: 'assignments', telegram: true, email: true,
          key: `watch-${tomorrow}-${exam._id}-${problems.join('|').length}`,
          title: `ACTION NEEDED BEFORE TOMORROW: ${exam.courseCode}`, body: `${examLine(exam)} - ${problems.join('; ')}.`,
        });
        if (n) out.alerts++;
      }
      for (const offset of [0, 1]) {
        const date = dayStr(offset);
        const b = await buildBrief(date, dept._id);
        if (!b.batches.length) continue;
        const t = b.totals;
        const n = await toDepartment({
          dept: dept._id, type: 'reminder', urgent: t.uncovered > 0, link: 'brief', key: `brief-${dept._id}-${date}-d${offset}`,
          title: `Exam brief - ${b.when}: ${t.exams} session(s) in ${t.batches} batch(es)`,
          body: b.batches.map((x) => `${x.batch}: ${x.exams.map((e) => `${e.courseCode} ${fmt12(e.startTime)} ${e.venue || ''}`.trim()).join(', ')}`).join('\n') +
            (t.uncovered > 0 ? `\n${t.uncovered} invigilator position(s) NOT covered.` : ''),
        });
        if (!n) continue;
        out.briefs++;
        if (cfg.notifications.telegram) await pushLong(`[${dept.code}] ` + briefText(b));
        await emailStaff({ subject: `Exam brief ${dept.code} - ${b.when} (${b.dateLabel})`, text: briefText(b), html: briefHtml(b), dept: dept._id });
      }
    }

    out.invigilators = { notified: 0, emailed: 0 };
    for (const offset of [0, 1, 2]) {
      const r = await sendRemindersForDate(dayStr(offset), { respectPrefs: true });
      out.invigilators.notified += r.notified; out.invigilators.emailed += r.emailed;
    }
    out.reminders = out.invigilators.notified;

    const old = await Attachment.deleteMany({ linked: false, createdAt: { $lt: new Date(Date.now() - 86400000) } });
    out.cleaned = old.deletedCount || 0;
    res.json({ ok: true, ...out });
  } catch (e) { next(e); }
};
