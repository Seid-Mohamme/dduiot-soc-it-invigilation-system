/* Incident / event reports.
   - Exam Coordinator or Invigilator files a report (cheating, misconduct, disruption, late start ...)
   - the Department Head reviews it, writes the decision and closes it
   - coordinators monitor all reports of their department; invigilators see only their own */
const EventReport = require('../models/EventReport');
const Exam = require('../models/Exam');
const Assignment = require('../models/Assignment');
const { toDepartment, toUser, examLine } = require('../utils/notify');
const { linkEvidence, EVIDENCE_FIELDS } = require('../utils/evidence');
const { scope, assertSameDept } = require('../utils/scope');
const { can } = require('../services/configService');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const TYPES = EventReport.schema.path('type').enumValues;
const SEVERITIES = EventReport.schema.path('severity').enumValues;

const populateAll = (q) => q
  .populate({ path: 'exam', select: 'courseCode courseTitle date startTime endTime venue batch' })
  .populate('reportedBy', 'name role email')
  .populate('respondedBy', 'name')
  .populate('evidence', EVIDENCE_FIELDS);

/* POST /api/events  { examId?, type, severity, description, evidence } */
exports.create = async (req, res, next) => {
  try {
    if (req.user.role === 'admin') throw fail(403, 'The System Administrator does not file examination incidents');
    const description = String(req.body.description || '').trim();
    if (description.length < 5) throw fail(400, 'Please describe what happened');
    const type = TYPES.includes(req.body.type) ? req.body.type : 'Other';
    const severity = SEVERITIES.includes(req.body.severity) ? req.body.severity : 'Medium';
    let exam = null;
    if (req.body.examId) { exam = await Exam.findById(req.body.examId); if (!exam) throw fail(404, 'Exam not found'); assertSameDept(req, exam, 'exam'); }
    if (req.user.role === 'invigilator') {
      if (!exam) throw fail(400, 'Choose the exam the incident happened in');
      if (!(await Assignment.exists({ exam: exam._id, invigilator: req.user.invigilatorId }))) throw fail(403, 'You can only report incidents of exams you invigilate');
    }
    const dept = (exam && exam.dept) || req.user.dept || null;
    const evidence = await linkEvidence(req.body.evidence, req.user.id);

    const ev = await EventReport.create({ dept, exam: exam && exam._id, type, severity, description, evidence, reportedBy: req.user.id });
    const hot = severity === 'High' || severity === 'Critical';
    await toDepartment({
      dept, audience: req.user.role === 'coordinator' ? 'head' : 'staff', type: 'event', urgent: hot, examId: exam && exam._id, link: 'events',
      telegram: hot, email: hot,
      title: `${severity.toUpperCase()} INCIDENT: ${type}${exam ? ' - ' + exam.courseCode : ''}`,
      body: `${req.user.name || 'A staff member'} reports${exam ? ' for ' + examLine(exam) : ''}: "${description.slice(0, 300)}". Open "Incident Reports" to review and take action.`,
    });
    res.status(201).json(await populateAll(EventReport.findById(ev._id)));
  } catch (e) { next(e); }
};

/* GET /api/events */
exports.list = async (req, res, next) => {
  try {
    const monitor = (await can(req.user, 'monitor.view')) || (await can(req.user, 'incident.review'));
    const f = monitor ? scope(req) : { reportedBy: req.user.id };
    res.json(await populateAll(EventReport.find(f).sort({ createdAt: -1 }).limit(300)).lean());
  } catch (e) { next(e); }
};

/* PUT /api/events/:id/respond  { status: Acknowledged|Resolved, response } - Department Head */
exports.respond = async (req, res, next) => {
  try {
    const ev = await EventReport.findById(req.params.id).populate(['exam', 'reportedBy']);
    if (!ev) throw fail(404, 'Event report not found');
    assertSameDept(req, ev, 'report');
    const status = ['Acknowledged', 'Resolved'].includes(req.body.status) ? req.body.status : 'Acknowledged';
    const response = String(req.body.response || '').trim();
    if (!response) throw fail(400, 'Write the decision / action taken');
    ev.status = status; ev.response = response; ev.respondedBy = req.user.id; ev.respondedAt = new Date();
    await ev.save();
    if (ev.reportedBy) {
      await toUser(ev.reportedBy._id, {
        dept: ev.dept, type: 'reply', link: 'events', urgent: status === 'Acknowledged' && ev.severity === 'Critical',
        title: `Department Head ${status === 'Resolved' ? 'resolved' : 'acknowledged'} your report: ${ev.type}`,
        body: `"${response.slice(0, 300)}"`,
      });
    }
    res.json(await populateAll(EventReport.findById(ev._id)));
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try { assertSameDept(req, await EventReport.findById(req.params.id), 'report'); await EventReport.findByIdAndDelete(req.params.id); res.json({ ok: true }); } catch (e) { next(e); }
};
