const Assignment = require('../models/Assignment');
const Exam = require('../models/Exam');
const Notification = require('../models/Notification');
const { assignInvigilator, autoAssign, updateAssignment } = require('../services/assignmentService');
const planSvc = require('../services/planService');
const { scope, deptOf, assertSameDept } = require('../utils/scope');
const { hoursUntil } = require('../utils/dates');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };

exports.list = async (req, res, next) => {
  try {
    const rows = await Assignment.find(scope(req)).populate('exam').populate('invigilator').lean();
    res.json(rows.filter((r) => r.exam && r.invigilator));
  } catch (e) { next(e); }
};

/* GET /api/assignments/mine - the logged-in invigilator's own duties.
   Only PUBLISHED plans are visible (before publication the invigilator sees nothing). */
exports.mine = async (req, res, next) => {
  try {
    if (!req.user.invigilatorId) return res.json([]);
    const rows = await Assignment.find({ invigilator: req.user.invigilatorId })
      .populate({ path: 'exam', populate: { path: 'plan', select: 'status' } }).populate('invigilator').lean();
    res.json(rows.filter((r) => r.exam && r.invigilator && (!r.exam.plan || r.exam.plan.status === 'Published')));
  } catch (e) { next(e); }
};

const guard = async (req, id) => {
  const a = await Assignment.findById(id);
  if (!a) throw fail(404, 'Assignment not found');
  assertSameDept(req, a, 'assignment');
  return a;
};

exports.create = async (req, res, next) => {
  try {
    assertSameDept(req, await Exam.findById(req.body.examId), 'exam');
    const created = await assignInvigilator(req.body.examId, req.body.invigilatorId);
    await created.populate(['exam', 'invigilator']);
    res.status(201).json(created);
  } catch (e) { next(e); }
};

exports.auto = async (req, res, next) => {
  try {
    const dept = deptOf(req); if (!dept) throw fail(400, 'No department');
    res.json(await autoAssign(dept));
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    await guard(req, req.params.id);
    res.json(await updateAssignment(req.params.id, { invigilatorId: req.body.invigilatorId, role: req.body.role }));
  } catch (e) { next(e); }
};

exports.setStatus = async (req, res, next) => {
  try {
    if (!['Assigned', 'Accepted', 'Declined'].includes(req.body.status)) return res.status(400).json({ message: 'Status must be Assigned, Accepted or Declined' });
    const a = await guard(req, req.params.id);
    await planSvc.assertEditable(a.exam);
    a.status = req.body.status; await a.save();
    res.json(await a.populate(['exam', 'invigilator']));
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    const a = await guard(req, req.params.id);
    await planSvc.assertEditable(a.exam);
    await a.deleteOne();
    res.json({ ok: true });
  } catch (e) { next(e); }
};

exports.removeAll = async (req, res, next) => {
  try {
    const dept = deptOf(req);
    const locked = await planSvc.lockedPlanIds(dept);
    if (locked.length) throw fail(409, 'Some plans are waiting for approval or approved - re-open them first');
    await Assignment.deleteMany(scope(req));
    res.json({ ok: true });
  } catch (e) { next(e); }
};

/* ---- invigilator actions ---- */
async function mineOnly(req) {
  const a = await Assignment.findById(req.params.id).populate(['exam', 'invigilator']);
  if (!a || !a.exam || !a.invigilator) throw fail(404, 'Assignment not found');
  if (String(req.user.invigilatorId || '') !== String(a.invigilator._id)) throw fail(403, 'Only the assigned invigilator can do this');
  return a;
}
const where = (e) => `${e.courseCode} (${e.date}, ${e.startTime}-${e.endTime}${e.venue ? ', ' + e.venue : ''})`;

/* PATCH /api/assignments/:id/confirm - IN-05: "I received and accept this duty" */
exports.confirm = async (req, res, next) => {
  try {
    const a = await mineOnly(req);
    if (a.exam.status === 'Cancelled') throw fail(400, 'This exam session is cancelled');
    a.status = 'Accepted'; await a.save();
    await Notification.create({ dept: a.dept, audience: 'staff', type: 'info', link: 'assignments',
      title: `${a.invigilator.name} confirmed the duty - ${a.exam.courseCode}`, body: `Accepted ${where(a.exam)}.`, examId: a.exam._id, assignmentId: a._id });
    res.json(a);
  } catch (e) { next(e); }
};

/* PATCH /api/assignments/:id/checkin - "I am in the exam room" (IN-09) */
exports.checkIn = async (req, res, next) => {
  try {
    const a = await mineOnly(req);
    a.checkInAt = new Date(); await a.save();
    await Notification.create({ dept: a.dept, audience: 'staff', type: 'checkin',
      title: `${a.invigilator.name} is in the exam room - ${a.exam.courseCode}`, body: `"I am in the exam room." Check-in for ${where(a.exam)}.`, examId: a.exam._id, assignmentId: a._id });
    res.json(a);
  } catch (e) { next(e); }
};

/* PATCH /api/assignments/:id/confirm-safe - "the exam is running safely" */
exports.confirmSafe = async (req, res, next) => {
  try {
    const a = await mineOnly(req);
    a.runningConfirmedAt = new Date(); await a.save();
    await Notification.create({ dept: a.dept, audience: 'staff', type: 'safe',
      title: `${a.exam.courseCode} is running safely - confirmed by ${a.invigilator.name}`, body: `"The exam is continuing safely." ${where(a.exam)}.`, examId: a.exam._id, assignmentId: a._id });
    res.json(a);
  } catch (e) { next(e); }
};

/* POST /api/assignments/:id/delay { minutes, note } - IN-10: "I will be late" on the exam day */
exports.delay = async (req, res, next) => {
  try {
    const a = await mineOnly(req);
    const minutes = Math.max(1, Math.min(600, Number(req.body.minutes) || 0));
    if (!req.body.minutes) throw fail(400, 'Tell how many minutes you will be late');
    if (hoursUntil(a.exam.date, a.exam.startTime) > 12) throw fail(400, 'Use "I cannot attend" for problems more than a day before; delay reports are for the exam day');
    a.delayMinutes = minutes; a.delayNote = String(req.body.note || '').trim().slice(0, 200); await a.save();
    await Notification.create({ dept: a.dept, audience: 'staff', type: 'absence', urgent: true, link: 'examday',
      title: `DELAY: ${a.invigilator.name} will be ${minutes} min late - ${a.exam.courseCode}`,
      body: `${a.invigilator.name} reports a delay of about ${minutes} minutes for ${where(a.exam)}.${a.delayNote ? ' Reason: ' + a.delayNote : ''} Prepare a replacement if needed.`,
      examId: a.exam._id, assignmentId: a._id });
    res.json(a);
  } catch (e) { next(e); }
};
