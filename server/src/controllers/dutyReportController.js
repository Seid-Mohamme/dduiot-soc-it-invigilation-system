/* IN-12: examination supervision completion report (invigilator) + monitoring for staff */
const DutyReport = require('../models/DutyReport');
const Assignment = require('../models/Assignment');
const Notification = require('../models/Notification');
const { scope } = require('../utils/scope');
const { hoursUntil } = require('../utils/dates');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const num = (v) => Math.max(0, Math.round(Number(v) || 0));

/* POST /api/duty-reports */
exports.submit = async (req, res, next) => {
  try {
    const a = await Assignment.findById(req.body.assignmentId).populate(['exam', 'invigilator']);
    if (!a || !a.exam || !a.invigilator) throw fail(404, 'Assignment not found');
    if (String(req.user.invigilatorId || '') !== String(a.invigilator._id)) throw fail(403, 'This is not your assignment');
    if (a.exam.status === 'Cancelled') throw fail(400, 'This exam session was cancelled');
    if (hoursUntil(a.exam.date, a.exam.startTime) > 0) throw fail(400, 'You can submit the duty report after the exam has started');
    const data = { studentsPresent: num(req.body.studentsPresent), studentsAbsent: num(req.body.studentsAbsent), booklets: num(req.body.booklets),
      startedOnTime: req.body.startedOnTime !== false, incidents: String(req.body.incidents || '').trim().slice(0, 1000), remarks: String(req.body.remarks || '').trim().slice(0, 1000) };
    const r = await DutyReport.findOneAndUpdate({ assignment: a._id }, { ...data, assignment: a._id, exam: a.exam._id, invigilator: a.invigilator._id, dept: a.dept }, { upsert: true, new: true, setDefaultsOnInsert: true });
    await Notification.create({ dept: a.dept, audience: 'staff', type: 'info', link: 'examday', urgent: !!data.incidents,
      title: `Duty report: ${a.invigilator.name} - ${a.exam.courseCode}${data.incidents ? ' (INCIDENTS REPORTED)' : ''}`,
      body: `Present ${data.studentsPresent}, absent ${data.studentsAbsent}, booklets ${data.booklets}.${data.incidents ? ' Incidents: ' + data.incidents.slice(0, 200) : ''}`, examId: a.exam._id, assignmentId: a._id });
    res.status(201).json(r);
  } catch (e) { next(e); }
};

exports.mine = async (req, res, next) => {
  try { res.json(req.user.invigilatorId ? await DutyReport.find({ invigilator: req.user.invigilatorId }).lean() : []); } catch (e) { next(e); }
};

/* GET /api/duty-reports?date= - staff monitoring */
exports.list = async (req, res, next) => {
  try {
    const rows = await DutyReport.find(scope(req)).populate('exam', 'courseCode date startTime venue').populate('invigilator', 'name').sort({ createdAt: -1 }).limit(300).lean();
    res.json(req.query.date ? rows.filter((r) => r.exam && r.exam.date === req.query.date) : rows);
  } catch (e) { next(e); }
};
