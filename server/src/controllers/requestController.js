/* "I cannot attend" workflow
   1. Invigilator sends a request (reason + optional evidence)    -> URGENT alert to the department
   2. Department finds a FREE replacement  -> request = Replaced   (both people notified)
      or, when nobody is free, cancels the exam session (Dept. Head) -> request = ExamCancelled
      or rejects the request                                      -> request = Rejected              */
const AttendanceRequest = require('../models/AttendanceRequest');
const Assignment = require('../models/Assignment');
const Exam = require('../models/Exam');
const Invigilator = require('../models/Invigilator');
const { updateAssignment, candidatesFor } = require('../services/assignmentService');
const { cancelExam } = require('../services/cancelService');
const { toDepartment, toInvigilator, examLine } = require('../utils/notify');
const { linkEvidence, EVIDENCE_FIELDS } = require('../utils/evidence');
const { hoursUntil } = require('../utils/dates');
const { scope, assertSameDept } = require('../utils/scope');
const { can } = require('../services/configService');
const { getConfig } = require('../services/configService');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const CATS = ['Illness', 'Family emergency', 'Official duty', 'Travel / transport', 'Other'];

const populateAll = (q) => q
  .populate({ path: 'exam', select: 'courseCode courseTitle date startTime endTime venue batch status requiredInvigilators' })
  .populate('invigilator', 'name staffId department phone email')
  .populate('replacement', 'name staffId')
  .populate('decidedBy', 'name')
  .populate('evidence', EVIDENCE_FIELDS);

/* POST /api/requests  { assignmentId, category, reason, evidence: [ids] } - the invigilator */
exports.create = async (req, res, next) => {
  try {
    if (!req.user.invigilatorId) throw fail(403, 'Only invigilators can send this request');
    const a = await Assignment.findById(req.body.assignmentId).populate(['exam', 'invigilator']);
    if (!a || !a.exam || !a.invigilator) throw fail(404, 'Assignment not found');
    if (String(a.invigilator._id) !== String(req.user.invigilatorId)) throw fail(403, 'This is not your assignment');
    if (a.exam.status === 'Cancelled') throw fail(400, 'This exam session is already cancelled');
    const hrs = hoursUntil(a.exam.date, a.exam.startTime);
    if (hrs < 0) throw fail(400, 'This exam has already started - use "Absences & Requests" to explain an absence instead');
    const reason = String(req.body.reason || '').trim();
    if (reason.length < 5) throw fail(400, 'Please explain your problem (at least a few words)');
    if (await AttendanceRequest.exists({ assignment: a._id, status: 'Pending' })) {
      throw fail(400, 'You already have a pending request for this exam');
    }

    const category = CATS.includes(req.body.category) ? req.body.category : 'Other';
    const evidence = await linkEvidence(req.body.evidence, req.user.id, a.invigilator._id);
    const late = hrs < 24;                                  // department needs >= 1 day to react
    const r = await AttendanceRequest.create({
      dept: a.dept || a.exam.dept, assignment: a._id, exam: a.exam._id, invigilator: a.invigilator._id,
      category, reason, evidence, late,
    });
    a.status = 'Declined'; await a.save();                   // visible on the Assignments page immediately

    await toDepartment({
      dept: a.dept || a.exam.dept, type: 'request', urgent: true, examId: a.exam._id, assignmentId: a._id, link: 'requests',
      telegram: true, email: true,
      title: `${late ? 'LATE ' : ''}CANNOT ATTEND: ${a.invigilator.name} - ${a.exam.courseCode}`,
      body: `${a.invigilator.name} cannot attend ${examLine(a.exam)} (${category}). "${reason.slice(0, 200)}"` +
        `${evidence.length ? ' [' + evidence.length + ' evidence file(s) attached]' : ''}. ` +
        `${late ? 'Sent less than 24 hours before the exam - ACT NOW. ' : ''}Open "Requests" to find a replacement or cancel the session.`,
    });
    res.status(201).json(await populateAll(AttendanceRequest.findById(r._id)));
  } catch (e) { next(e); }
};

/* GET /api/requests - staff (optionally ?status=Pending) */
exports.list = async (req, res, next) => {
  try {
    const f = { ...scope(req), ...(req.query.status ? { status: req.query.status } : {}) };
    const rows = await populateAll(AttendanceRequest.find(f).sort({ createdAt: -1 }).limit(300)).lean();
    res.json(rows.filter((r) => r.exam && r.invigilator));
  } catch (e) { next(e); }
};

/* GET /api/requests/mine - the invigilator's own requests */
exports.mine = async (req, res, next) => {
  try {
    if (!req.user.invigilatorId) return res.json([]);
    const rows = await populateAll(AttendanceRequest.find({ invigilator: req.user.invigilatorId }).sort({ createdAt: -1 })).lean();
    res.json(rows.filter((r) => r.exam));
  } catch (e) { next(e); }
};

/* GET /api/requests/:id/candidates - free invigilators for that exam */
exports.candidates = async (req, res, next) => {
  try {
    const r = await AttendanceRequest.findById(req.params.id).populate('exam');
    if (!r || !r.exam) throw fail(404, 'Request not found');
    assertSameDept(req, r, 'request');
    const list = await candidatesFor(r.exam, [r.invigilator]);
    res.json({ candidates: list, hoursLeft: Math.round(hoursUntil(r.exam.date, r.exam.startTime)) });
  } catch (e) { next(e); }
};

/* shared guard: only an OPEN request can be decided */
async function openRequest(id) {
  const r = await AttendanceRequest.findById(id).populate(['exam', 'invigilator']);
  if (!r || !r.exam || !r.invigilator) throw fail(404, 'Request not found');
  if (r.status !== 'Pending') throw fail(400, 'This request was already decided (' + r.status + ')');
  return r;
}
const decide = async (r, status, req, note, extra = {}) => {
  r.status = status; r.decisionNote = String(note || '').trim();
  r.decidedBy = req.user.id; r.decidedAt = new Date(); Object.assign(r, extra);
  await r.save();
};

/* POST /api/requests/:id/replace  { invigilatorId } */
exports.replace = async (req, res, next) => {
  try {
    const r = await openRequest(req.params.id);
    assertSameDept(req, r, 'request');
    const newInv = await Invigilator.findById(req.body.invigilatorId);
    if (!newInv) throw fail(404, 'Replacement invigilator not found');
    /* updateAssignment re-validates: active, no clash, not unavailable, not already on the exam */
    await updateAssignment(r.assignment, { invigilatorId: newInv._id });
    await decide(r, 'Replaced', req, req.body.note, { replacement: newInv._id });

    await toInvigilator(r.invigilator._id, {
      dept: r.dept, type: 'decision', examId: r.exam._id, link: 'absences',
      title: `Request approved: ${r.exam.courseCode}`,
      body: `Your request was approved. ${newInv.name} will invigilate ${examLine(r.exam)} instead of you.`,
    });
    await toInvigilator(newInv._id, {
      dept: r.dept, type: 'assign', urgent: true, examId: r.exam._id, link: 'myexams',
      title: `New invigilation: ${r.exam.courseCode}`,
      body: `You were assigned to replace a colleague on ${examLine(r.exam)}. Please check "My Exams".`,
    });
    res.json(await populateAll(AttendanceRequest.findById(r._id)));
  } catch (e) { next(e); }
};

/* POST /api/requests/:id/cancel-exam  { note }  - Department Head only: nobody is free */
exports.cancelExamSession = async (req, res, next) => {
  try {
    if (!(await can(req.user, 'exam.manage'))) throw fail(403, 'Only the Exam Coordinator can cancel an exam session');
    const r = await openRequest(req.params.id);
    assertSameDept(req, r, 'request');
    const note = String(req.body.note || '').trim() || `No replacement invigilator was available for ${r.invigilator.name}`;
    await cancelExam(r.exam._id, note, req.user.name);       // also closes this request as ExamCancelled
    r.status = 'ExamCancelled'; r.decisionNote = note; r.decidedBy = req.user.id; r.decidedAt = new Date();
    await r.save();
    res.json(await populateAll(AttendanceRequest.findById(r._id)));
  } catch (e) { next(e); }
};

/* POST /api/requests/:id/reject  { note } */
exports.reject = async (req, res, next) => {
  try {
    const r = await openRequest(req.params.id);
    assertSameDept(req, r, 'request');
    const note = String(req.body.note || '').trim();
    if (!note) throw fail(400, 'Please write why the request is rejected');
    await decide(r, 'Rejected', req, note);
    await Assignment.findByIdAndUpdate(r.assignment, { status: 'Assigned' });
    await toInvigilator(r.invigilator._id, {
      type: 'decision', urgent: true, examId: r.exam._id, link: 'absences',
      title: `Request not approved: ${r.exam.courseCode}`,
      body: `The department could not approve your request: "${note}". You are still assigned to ${examLine(r.exam)}.`,
    });
    res.json(await populateAll(AttendanceRequest.findById(r._id)));
  } catch (e) { next(e); }
};

/* POST /api/requests/:id/withdraw - the invigilator changes their mind */
exports.withdraw = async (req, res, next) => {
  try {
    const r = await openRequest(req.params.id);
    if (String(r.invigilator._id) !== String(req.user.invigilatorId || '')) throw fail(403, 'This is not your request');
    r.status = 'Withdrawn'; r.decidedAt = new Date(); await r.save();
    await Assignment.findByIdAndUpdate(r.assignment, { status: 'Assigned' });
    await toDepartment({
      dept: r.dept, type: 'info', examId: r.exam._id, link: 'requests',
      title: `Request withdrawn: ${r.invigilator.name} - ${r.exam.courseCode}`,
      body: `${r.invigilator.name} can attend ${examLine(r.exam)} after all - no replacement needed.`,
    });
    res.json(await populateAll(AttendanceRequest.findById(r._id)));
  } catch (e) { next(e); }
};
