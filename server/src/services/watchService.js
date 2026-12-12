/* "Day watch": which exams on a given day still NEED ACTION from the department?
   Used for the live urgent alerts (today + tomorrow) and the daily cron e-mail. */
const Exam = require('../models/Exam');
const Assignment = require('../models/Assignment');
const AttendanceRequest = require('../models/AttendanceRequest');

async function dayWatch(date, dept = null) {
  const exams = await Exam.find({ date, ...(dept ? { dept } : {}), status: { $ne: 'Cancelled' } }).sort({ startTime: 1 }).lean();
  if (!exams.length) return [];
  const ids = exams.map((e) => e._id);
  const [assigns, pending] = await Promise.all([
    Assignment.find({ exam: { $in: ids } }).lean(),
    AttendanceRequest.find({ exam: { $in: ids }, status: 'Pending' }).lean(),
  ]);
  const out = [];
  for (const e of exams) {
    const mine = assigns.filter((a) => String(a.exam) === String(e._id));
    const covered = mine.filter((a) => a.status !== 'Declined').length;
    const need = e.requiredInvigilators || 1;
    const problems = [];
    if (covered < need) problems.push(`${need - covered} of ${need} invigilator position(s) NOT covered`);
    const pend = pending.filter((r) => String(r.exam) === String(e._id)).length;
    if (pend) problems.push(`${pend} "cannot attend" request(s) waiting for a decision`);
    if (problems.length) out.push({ exam: e, problems });
  }
  return out;
}

module.exports = { dayWatch };
