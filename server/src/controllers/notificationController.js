/* In-app notification center.
   Stored notifications + computed "to-do" items that are always up to date:
   pending requests, exams TODAY / TOMORROW that still need action, open absences/events. */
const Notification = require('../models/Notification');
const MissedInvigilation = require('../models/MissedInvigilation');
const AttendanceRequest = require('../models/AttendanceRequest');
const EventReport = require('../models/EventReport');
const Assignment = require('../models/Assignment');
const Invigilator = require('../models/Invigilator');
const { dayWatch } = require('../services/watchService');
const { dayStr, fmt12, longDate } = require('../utils/dates');
const { buildBrief } = require('../services/briefService');
const { lineOf } = require('../services/reminderService');

const isStaffRole = (r) => r === 'head' || r === 'coordinator';
const AssignmentPlan = require('../models/AssignmentPlan');

exports.list = async (req, res, next) => {
  try {
    const uid = String(req.user.id);
    const staff = isStaffRole(req.user.role);
    const head = req.user.role === 'head';
    const dept = req.user.dept || null;
    const mineDept = { $or: [{ dept }, { dept: null }] };                    // my department's alerts (+ system-wide ones)
    const f = dept ? { dept } : {};

    const or = [{ audience: 'user', targetUser: req.user.id }];
    if (staff) or.push({ audience: 'staff', ...mineDept });
    if (head) or.push({ audience: { $in: ['head', 'admin'] }, ...mineDept });
    if (!staff && req.user.invigilatorId) or.push({ audience: 'invigilator', targetInvigilator: null },
                        { audience: 'invigilator', targetInvigilator: req.user.invigilatorId });

    const rows = (await Notification.find({ $or: or }).sort({ createdAt: -1 }).limit(60).lean())
      .filter((n) => !n.readBy.some((r) => String(r) === uid));

    const items = rows.map((n) => ({
      id: n._id, type: n.type, title: n.title, body: n.body, link: n.link || '',
      urgent: n.urgent, at: n.createdAt, examId: n.examId, assignmentId: n.assignmentId,
    }));
    const todo = (id, o) => items.push({ id: 'todo-' + id, type: 'todo', at: new Date(), ...o });

    if (staff) {
      /* --- requests waiting for a decision (always urgent) --- */
      if (head) {
        const plans = await AssignmentPlan.find({ ...f, status: 'Pending' }).lean();
        if (plans.length) todo('plans', { urgent: true, link: 'approvals', title: `${plans.length} invigilation plan(s) waiting for your approval`,
          body: plans.map((p) => p.examType + (p.period ? ' - ' + p.period : '')).join(', ') + '. Open "Approvals" to approve or reject.' });
      }
      const pend = await AttendanceRequest.countDocuments({ ...f, status: 'Pending' });
      if (pend) todo('requests', { urgent: true, link: 'requests',
        title: `${pend} "cannot attend" request(s) waiting for your decision`,
        body: 'Find a free replacement or cancel the exam session - open "Requests".' });

      /* --- ONE DAY BEFORE: exams today and tomorrow that still need action --- */
      for (const [offset, label] of [[1, 'TOMORROW'], [0, 'TODAY']]) {
        const watch = await dayWatch(dayStr(offset), dept);
        watch.forEach(({ exam, problems }) => todo(`watch-${offset}-${exam._id}`, { urgent: true, link: 'assignments',
          title: `Action needed ${label}: ${exam.courseCode} (${exam.startTime}-${exam.endTime})`,
          body: problems.join(' · ') + `. ${exam.venue ? 'Venue: ' + exam.venue + '. ' : ''}Fix it in "Assignments" / "Requests".` }));
      }

      /* TODAY / TOMORROW exam lists by batch (always visible reminder) */
      for (const [offset, label] of [[0, 'Today'], [1, 'Tomorrow']]) {
        const b = await buildBrief(dayStr(offset), dept);
        if (!b.batches.length) continue;
        todo('brief-' + offset, { link: 'brief',
          title: `${label}'s exams: ${b.totals.exams} session(s) in ${b.totals.batches} batch(es)`,
          body: b.batches.map((x) => `${x.batch}: ${x.exams.length} exam(s)`).join(' · ') + '. Open "Daily Brief" for rooms, times and invigilators.' });
      }

      const open = head ? await MissedInvigilation.countDocuments({ ...f, status: { $ne: 'Closed' } }) : 0;
      if (open) todo('open-absences', { urgent: true, link: 'incidents',
        title: `${open} absence record(s) waiting for your measure`,
        body: 'Open "Absences & Feedback" to review the reasons and evidence and take the measure.' });

      if (head) {
        const ev = await EventReport.countDocuments({ ...f, status: 'Open' });
        if (ev) todo('open-events', { urgent: true, link: 'events',
          title: `${ev} exam event report(s) waiting for your response`,
          body: 'The Exam Coordinator informed you about events - open "Event Reports".' });
      }
    } else if (req.user.invigilatorId) {
      const pending = await MissedInvigilation.find({ invigilator: req.user.invigilatorId, excuseText: '' })
        .populate('exam', 'courseCode date startTime').lean();
      pending.forEach((m) => { if (m.exam) todo('explain-' + m._id, { urgent: true, link: 'absences', at: m.createdAt,
        title: `Explain your missed invigilation - ${m.exam.courseCode}`,
        body: `You were recorded absent for ${m.exam.courseCode} on ${m.exam.date}. Send your reason with evidence in "Absences & Requests".` }); });

      /* live reminders: date, time and ROOM (skipped when the stored cron reminder already exists) */
      const mine = (await Assignment.find({ invigilator: req.user.invigilatorId, status: { $ne: 'Declined' } }).populate('exam').lean())
        .filter((a) => a.exam && a.exam.status !== 'Cancelled');
      const me = await Invigilator.findById(req.user.invigilatorId).select('reminders').lean();
      const wanted = (me && me.reminders && me.reminders.daysBefore) || [1, 0];       // the person's own choice
      for (const [offset, label] of [[0, 'TODAY'], [1, 'TOMORROW']]) {
        if (!wanted.includes(offset)) continue;
        const date = dayStr(offset);
        const list = mine.filter((a) => a.exam.date === date).sort((a, b) => a.exam.startTime.localeCompare(b.exam.startTime));
        if (!list.length) continue;
        if (await Notification.exists({ key: new RegExp('^remind-' + date + '-' + req.user.invigilatorId + '-') })) continue;
        todo('remind-' + offset, { link: 'myexams', urgent: offset === 0,
          title: `Reminder - ${label} (${longDate(date)}): ${list.length === 1 ? list[0].exam.courseCode : list.length + ' exams'} at ${fmt12(list[0].exam.startTime)}`,
          body: list.map(lineOf).join('\n') + '\nCannot attend? Press "I cannot attend" in My Exams as early as possible.' });
      }
    }

    items.sort((a, b) => (b.urgent === true) - (a.urgent === true) || new Date(b.at) - new Date(a.at));
    res.json({ items, unread: items.length });
  } catch (e) { next(e); }
};

exports.markRead = async (req, res, next) => {
  try {
    const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).filter(Boolean);
    if (!ids.length) return res.json({ ok: true, marked: 0 });
    const r = await Notification.updateMany(
      { _id: { $in: ids.filter((x) => String(x).length === 24) } },
      { $addToSet: { readBy: req.user.id } });
    res.json({ ok: true, marked: r.modifiedCount || 0 });
  } catch (e) { next(e); }
};
