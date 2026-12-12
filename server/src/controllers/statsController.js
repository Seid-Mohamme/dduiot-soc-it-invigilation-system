const Exam = require('../models/Exam');
const Invigilator = require('../models/Invigilator');
const Assignment = require('../models/Assignment');
const { ensureInvigilatorLogin } = require('../utils/autoLogin');
const AttendanceRequest = require('../models/AttendanceRequest');
const MissedInvigilation = require('../models/MissedInvigilation');
const EventReport = require('../models/EventReport');
const { dayWatch } = require('../services/watchService');
const { dayStr } = require('../utils/dates');
const AssignmentPlan = require('../models/AssignmentPlan');
const DutyReport = require('../models/DutyReport');
const Department = require('../models/Department');
const { scope, deptOf } = require('../utils/scope');
const planSvc = require('../services/planService');
const { getConfig } = require('../services/configService');

/* GET /api/stats/summary */
exports.summary = async (req, res, next) => {
  try {
    const f = scope(req); const dept = deptOf(req);
    const allExams = await Exam.find(f).lean();
    const examDocs = allExams.filter((e) => e.status !== 'Cancelled');   // cancelled sessions need no staff
    const [invigilators, assignments, counts] = await Promise.all([
      Invigilator.countDocuments(f),
      Assignment.countDocuments(f),
      Assignment.find(f.dept ? { dept: f.dept } : {}).select('exam').lean(),
    ]);
    const map = new Map();
    counts.forEach((a) => map.set(String(a.exam), (map.get(String(a.exam)) || 0) + 1));
    const required = examDocs.reduce((s, e) => s + (e.requiredInvigilators || 1), 0);
    const filled = examDocs.reduce((s, e) =>
      s + Math.min(map.get(String(e._id)) || 0, e.requiredInvigilators || 1), 0);
    const fullyAssigned = examDocs.filter((e) =>
      (map.get(String(e._id)) || 0) >= (e.requiredInvigilators || 1)).length;

    /* per-batch overview: total exams + assignments per batch */
    const byBatch = {};
    examDocs.forEach((e) => {
      const b = e.batch || 'Unspecified';
      byBatch[b] = byBatch[b] || { batch: b, exams: 0, assignments: 0 };
      byBatch[b].exams += 1;
      byBatch[b].assignments += map.get(String(e._id)) || 0;
    });
    const byType = {};
    examDocs.forEach((e) => { byType[e.examType] = (byType[e.examType] || 0) + 1; });

    /* approval workflow progress + completion of finished sessions */
    const plans = await AssignmentPlan.find(f).lean();
    const planCounts = plans.reduce((m, p) => ({ ...m, [p.status]: (m[p.status] || 0) + 1 }), {});
    const today = dayStr(0);
    const past = examDocs.filter((e) => e.date <= today);
    const reports = await DutyReport.find(f).select('exam').lean();
    const reported = new Set(reports.map((r) => String(r.exam)));
    const completed = past.filter((e) => reported.has(String(e._id))).length;

    res.json({
      cancelled: allExams.length - examDocs.length,
      plans: planCounts, pendingApprovals: planCounts.Pending || 0, completion: { sessions: past.length, completed },
      pendingRequests: await AttendanceRequest.countDocuments({ ...f, status: 'Pending' }),
      openAbsences: await MissedInvigilation.countDocuments({ ...f, status: { $ne: 'Closed' } }),
      openEvents: await EventReport.countDocuments({ ...f, status: 'Open' }),
      attention: [...(await dayWatch(dayStr(0), dept)).map((w) => ({ when: 'Today', ...w })), ...(await dayWatch(dayStr(1), dept)).map((w) => ({ when: 'Tomorrow', ...w }))]
        .map((w) => ({ when: w.when, examId: w.exam._id, courseCode: w.exam.courseCode, time: w.exam.startTime + '-' + w.exam.endTime, problems: w.problems })),
      exams: examDocs.length, invigilators, assignments, required, filled, fullyAssigned,
      byBatch: Object.values(byBatch).sort((a, b) => a.batch.localeCompare(b.batch)),
      byType,
    });
  } catch (e) { next(e); }
};

/* POST /api/sample - one-click demo data */
/* sample exam dates = the next 5 working days after today (offset 0..4 from next Monday) */
const isoDay = (offset) => {
  const d = new Date(); d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7) + offset);
  return d.toISOString().slice(0, 10);
};
const SAMPLE_EXAMS = [
  ['CSE2013', 'Data Structures & Algorithms', 'Sec-A', '2nd Year 1st Semester', 'Final', 0, '08:00', '10:00', 'Room 201', 48, 2],
  ['ECE2101', 'Signals & Systems', 'Sec-A', '2nd Year 1st Semester', 'Final', 0, '10:30', '12:30', 'Room 202', 42, 1],
  ['MATH2011', 'Applied Mathematics I', 'Sec-B', '3rd Year 1st Semester', 'Mid', 1, '08:00', '09:30', 'Hall A', 55, 2],
  ['CSE3051', 'Database Systems', 'Sec-A', '3rd Year 1st Semester', 'Final', 2, '14:00', '16:00', 'Lab 1', 40, 2],
  ['ECE3204', 'Microprocessors', 'Sec-A', '4th Year 1st Semester', 'Final', 3, '08:00', '10:00', 'Room 201', 38, 1],
  ['CSE4075', 'Software Engineering', 'Sec-A', '4th Year 2nd Semester', 'Mid', 4, '10:30', '12:00', 'Hall B', 50, 2],
];
const SAMPLE_INVIGILATORS = [
  ['Alemu Bekele', 'DDU/STF/2101', 'CSE', 4],
  ['Hanna Tesfaye', 'DDU/STF/2102', 'ECE', 4],
  ['Kebede Worku', 'DDU/STF/2103', 'CSE', 3],
  ['Selam Tadesse', 'DDU/STF/2104', 'Math', 4],
  ['Dawit Alemu', 'DDU/STF/2105', 'ECE', 3],
  ['Meron Girma', 'DDU/STF/2106', 'CSE', 4],
  ['Yonas Haile', 'DDU/STF/2107', 'CIV', 3],
  ['Tigist Assefa', 'DDU/STF/2108', 'Math', 4],
];

exports.loadSample = async (req, res, next) => {
  try {
    const dept = deptOf(req);
    if (!dept) return res.status(400).json({ message: 'Select a department for the sample data' });
    const [e, i] = await Promise.all([Exam.countDocuments({ dept }), Invigilator.countDocuments({ dept })]);
    if (e > 0 || i > 0) {
      return res.status(400).json({ message: 'Data already exists. Delete it first to load sample data.' });
    }
    const types = (await getConfig()).examTypes;
    const planFor = {};
    for (const t of ['Mid', 'Final']) planFor[t] = await planSvc.ensurePlan(dept, types.includes(t) ? t : types[0], '');
    await Exam.insertMany(SAMPLE_EXAMS.map((x) => ({
      dept, plan: planFor[x[4]]._id, courseCode: x[0], courseTitle: x[1], section: x[2], batch: x[3], examType: x[4],
      date: isoDay(x[5]), startTime: x[6], endTime: x[7], venue: x[8],
      studentsCount: x[9], requiredInvigilators: x[10],
    })));
    const tag = String(dept).slice(-4);
    const created = await Invigilator.insertMany(SAMPLE_INVIGILATORS.map((x) => ({
      dept, name: x[0], staffId: x[1] + '/' + tag, department: x[2], maxLoad: x[3], active: true,
    })));
    /* every invigilator gets a login (temporary password invig@123), like a normal add */
    for (const inv of created) await ensureInvigilatorLogin(inv);
    res.json({ ok: true, exams: SAMPLE_EXAMS.length, invigilators: SAMPLE_INVIGILATORS.length });
  } catch (e) { next(e); }
};

/* GET /api/reports/attendance?type=&from=&to=
   Attendance report of my department: for every duty - checked in? delayed? absent? request / excuse? duty report? */
exports.attendanceReport = async (req, res, next) => {
  try {
    const f = scope(req); const q = req.query || {};
    const [assigns, missed, reqs, reports] = await Promise.all([
      Assignment.find(f).populate(['exam', 'invigilator']).lean(),
      MissedInvigilation.find(f).lean(), AttendanceRequest.find(f).sort({ createdAt: 1 }).lean(), DutyReport.find(f).lean(),
    ]);
    const by = (list, key) => new Map(list.map((x) => [String(x[key]), x]));
    const missedBy = by(missed, 'assignment'); const reportBy = by(reports, 'assignment'); const reqBy = by(reqs, 'assignment');
    const today = dayStr(0);
    const rows = assigns.filter((a) => a.exam && a.invigilator && a.exam.status !== 'Cancelled'
      && (!q.type || a.exam.examType === q.type) && (!q.from || a.exam.date >= q.from) && (!q.to || a.exam.date <= q.to))
      .sort((a, b) => a.exam.date.localeCompare(b.exam.date) || a.exam.startTime.localeCompare(b.exam.startTime))
      .map((a) => {
        const m = missedBy.get(String(a._id)); const r = reportBy.get(String(a._id)); const rq = reqBy.get(String(a._id));
        let attendance;
        if (m) attendance = 'Absent';
        else if (a.checkInAt) attendance = a.delayMinutes > 0 ? `Present (late ${a.delayMinutes} min)` : 'Present';
        else if (a.exam.date > today) attendance = 'Upcoming';
        else attendance = a.exam.date === today ? 'Expected today' : 'No check-in';
        return {
          assignmentId: a._id, date: a.exam.date, start: a.exam.startTime, end: a.exam.endTime, course: a.exam.courseCode, batch: a.exam.batch, venue: a.exam.venue, examType: a.exam.examType,
          invigilator: a.invigilator.name, staffId: a.invigilator.staffId, role: a.role, dutyStatus: a.status, attendance,
          checkInAt: a.checkInAt, delayMinutes: a.delayMinutes || 0, runningConfirmedAt: a.runningConfirmedAt,
          absence: m ? `${m.status}${m.verdict ? ' - ' + m.verdict : ''}` : '', request: rq ? rq.status : '',
          studentsPresent: r ? r.studentsPresent : null, studentsAbsent: r ? r.studentsAbsent : null, dutyReport: r ? 'Submitted' : '',
        };
      });
    const count = (fn) => rows.filter(fn).length;
    res.json({ rows, summary: { duties: rows.length, present: count((x) => x.attendance.startsWith('Present')), late: count((x) => x.delayMinutes > 0), absent: count((x) => x.attendance === 'Absent'),
      noCheckIn: count((x) => x.attendance === 'No check-in'), upcoming: count((x) => x.attendance === 'Upcoming' || x.attendance === 'Expected today'), reports: count((x) => x.dutyReport) } });
  } catch (e) { next(e); }
};
