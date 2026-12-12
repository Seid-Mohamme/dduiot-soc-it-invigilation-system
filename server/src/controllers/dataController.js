/* Data import/export, backup & recovery, audit logs / history, system usage reports */
const { transaction, sql } = require('../db/orm');
const Department = require('../models/Department');
const User = require('../models/User');
const Invigilator = require('../models/Invigilator');
const Exam = require('../models/Exam');
const Assignment = require('../models/Assignment');
const AssignmentPlan = require('../models/AssignmentPlan');
const Course = require('../models/Course');
const Room = require('../models/Room');
const AcademicPeriod = require('../models/AcademicPeriod');
const SystemConfig = require('../models/SystemConfig');
const MissedInvigilation = require('../models/MissedInvigilation');
const AttendanceRequest = require('../models/AttendanceRequest');
const EventReport = require('../models/EventReport');
const Feedback = require('../models/Feedback');
const DutyReport = require('../models/DutyReport');
const AuditLog = require('../models/AuditLog');
const Attachment = require('../models/Attachment');
const { scope } = require('../utils/scope');
const { resetCache } = require('../services/configService');
const { detectConflicts, workload } = require('../services/conflictService');
const { deptOf } = require('../utils/scope');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };

/* ---------------------------------- export ---------------------------------- */
exports.exportData = async (req, res, next) => {
  try {
    const what = req.params.what; const f = scope(req);
    let rows = [];
    if (what === 'staff') rows = (await Invigilator.find(f).populate('dept', 'name').lean()).map((v) => ({ Name: v.name, 'Staff ID': v.staffId, Department: v.dept && v.dept.name, 'Academic unit': v.department, Email: v.email, Phone: v.phone, 'Max load': v.maxLoad, Active: v.active ? 'Yes' : 'No' }));
    else if (what === 'courses') rows = (await Course.find(f).populate('dept', 'name').lean()).map((c) => ({ Code: c.code, Title: c.title, Department: c.dept && c.dept.name, 'Credit hours': c.creditHours, Instructor: c.instructorName, Enrollment: c.enrollment, Batch: c.batch }));
    else if (what === 'rooms') rows = (await Room.find(f).populate('dept', 'name').lean()).map((r) => ({ Room: r.name, Location: r.location, Capacity: r.capacity, Department: r.dept ? r.dept.name : '(shared)' }));
    else if (what === 'exams') rows = (await Exam.find(f).populate('dept', 'name').sort({ date: 1, startTime: 1 }).lean()).map((e) => ({ Department: e.dept && e.dept.name, Type: e.examType, Period: e.period, 'Course code': e.courseCode, 'Course title': e.courseTitle, Batch: e.batch, Section: e.section, Date: e.date, Start: e.startTime, End: e.endTime, Venue: e.venue, Students: e.studentsCount, 'Invigilators required': e.requiredInvigilators, Status: e.status }));
    else if (what === 'assignments') {
      const list = await Assignment.find(f).populate('exam').populate('invigilator', 'name staffId').lean();
      rows = list.filter((a) => a.exam && a.invigilator).sort((a, b) => a.exam.date.localeCompare(b.exam.date) || a.exam.startTime.localeCompare(b.exam.startTime))
        .map((a) => ({ Date: a.exam.date, Start: a.exam.startTime, End: a.exam.endTime, Course: a.exam.courseCode, Batch: a.exam.batch, Venue: a.exam.venue, Invigilator: a.invigilator.name, 'Staff ID': a.invigilator.staffId, Role: a.role, Status: a.status }));
    } else throw fail(400, 'Unknown export');
    res.json({ what, rows });
  } catch (e) { next(e); }
};

/* ---------------------------------- backup ---------------------------------- */
const COLLECTIONS = { departments: Department, users: User, staff: Invigilator, exams: Exam, assignments: Assignment, plans: AssignmentPlan, courses: Course, rooms: Room,
  periods: AcademicPeriod, config: SystemConfig, absences: MissedInvigilation, requests: AttendanceRequest, events: EventReport, feedback: Feedback, dutyReports: DutyReport };
const LIMIT = 3.8 * 1024 * 1024;

exports.backup = async (req, res, next) => {
  try {
    const data = { app: 'ddu-invigilation', version: 4, db: 'postgres', createdAt: new Date().toISOString(), collections: {} };
    for (const [k, M] of Object.entries(COLLECTIONS)) {
      let q = M.find({}).lean();
      if (k === 'users') q = M.find({}).select('-resetTokenHash -resetExpires -resetRequestedAt').lean();
      data.collections[k] = await q;
    }
    data.collections.audit = await AuditLog.find({}).sort({ at: -1 }).limit(500).lean();
    const json = JSON.stringify(data);
    if (Buffer.byteLength(json) > LIMIT) throw fail(413, 'The database is too large for a browser backup (over ~4 MB). Use the backup of your database provider (Neon / Supabase / pg_dump) instead.');
    res.set('Content-Disposition', 'attachment; filename="invigilation-backup.json"');
    res.json(data);
  } catch (e) { next(e); }
};

/* POST /api/backup/restore { confirm: 'RESTORE', data } - replaces ALL data */
exports.restore = async (req, res, next) => {
  try {
    if (req.body.confirm !== 'RESTORE') throw fail(400, 'Type RESTORE to confirm');
    const d = req.body.data;
    if (!d || d.app !== 'ddu-invigilation' || !d.collections) throw fail(400, 'This is not a valid backup file');
    const admins = (d.collections.users || []).filter((u) => u.role === 'admin' && u.active !== false);
    if (!admins.length) throw fail(400, 'The backup has no active System Administrator - restoring it would lock everybody out');
    if (d.db !== 'postgres') throw fail(400, 'This backup was made by an older (MongoDB) version and cannot be restored here');
    const counts = {};
    /* all-or-nothing: one transaction, foreign keys checked at the end */
    await transaction(async () => {
      await sql('SET CONSTRAINTS ALL DEFERRED');
      const tables = Object.values(COLLECTIONS).map((M) => `"${M.table}"`).join(', ');
      await sql(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
      for (const [k, M] of Object.entries(COLLECTIONS)) {
        const rows = d.collections[k]; if (!Array.isArray(rows)) continue;
        for (const r of rows) {
          const doc = new M(r);
          if (r._id !== undefined) doc._explicitId = r._id;
          await doc.save();
        }
        counts[k] = rows.length;
      }
      for (const M of Object.values(COLLECTIONS)) await M.resyncSequence();
    });
    resetCache();
    res.json({ ok: true, restored: counts, note: 'Everyone must login again. Use an administrator account from the backup.' });
  } catch (e) { next(e); }
};

/* ------------------------------ audit & history ------------------------------ */
exports.audit = async (req, res, next) => {
  try {
    const q = req.query; const f = {};
    if (q.department) f.dept = q.department;
    if (q.entity) f.entity = q.entity;
    if (q.user) f.userName = new RegExp(String(q.user).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (q.text) f.$or = [{ action: new RegExp(String(q.text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }, { summary: new RegExp(String(q.text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }];
    if (q.from || q.to) f.at = { ...(q.from ? { $gte: new Date(q.from) } : {}), ...(q.to ? { $lte: new Date(q.to + 'T23:59:59Z') } : {}) };
    const limit = Math.min(500, Number(q.limit) || 200);
    const rows = await AuditLog.find(f).populate('dept', 'name code').sort({ at: -1 }).limit(limit).lean();
    res.json({ rows, total: await AuditLog.countDocuments(f) });
  } catch (e) { next(e); }
};

/* assignment history of MY department: assignments, replacements, plan decisions, cancellations */
exports.history = async (req, res, next) => {
  try {
    const f = { ...scope(req), entity: { $in: ['assignment', 'plan', 'request', 'exam'] } };
    res.json(await AuditLog.find(f).sort({ at: -1 }).limit(300).lean());
  } catch (e) { next(e); }
};

/* ------------------------------- system reports ------------------------------- */
exports.systemReport = async (req, res, next) => {
  try {
    const day = 86400000; const now = Date.now();
    const counts = {};
    for (const [k, M] of Object.entries(COLLECTIONS)) counts[k] = await M.estimatedDocumentCount();
    const users = await User.find({}).select('role lastLoginAt active dept').lean();
    const depts = await Department.find({}).lean();
    const perDept = [];
    for (const d of depts) {
      perDept.push({ id: d._id, name: d.name, code: d.code, active: d.active, users: users.filter((u) => String(u.dept) === String(d._id)).length,
        staff: await Invigilator.countDocuments({ dept: d._id }), exams: await Exam.countDocuments({ dept: d._id }), assignments: await Assignment.countDocuments({ dept: d._id }),
        plans: (await AssignmentPlan.find({ dept: d._id }).select('status').lean()).reduce((m, p) => ({ ...m, [p.status]: (m[p.status] || 0) + 1 }), {}) });
    }
    const since = new Date(now - 14 * day);
    const recent = await AuditLog.find({ at: { $gte: new Date(now - 30 * day) } }).select('at userName').lean();
    const dayCount = {}; const userCount = {};
    recent.forEach((r) => {
      if (new Date(r.at) >= since) { const k = new Date(r.at).toISOString().slice(0, 10); dayCount[k] = (dayCount[k] || 0) + 1; }
      const u = r.userName || ''; userCount[u] = (userCount[u] || 0) + 1;
    });
    const perDay = Object.keys(dayCount).sort().map((k) => ({ _id: k, n: dayCount[k] }));
    const topUsers = Object.entries(userCount).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => ({ _id: k, n }));
    const fr = (await sql('SELECT count(*)::int AS n, COALESCE(sum(size),0)::float8 AS bytes FROM attachments')).rows[0];
    const files = [{ n: fr.n, bytes: fr.bytes }];
    res.json({
      counts, perDept,
      users: { total: users.length, active: users.filter((u) => u.active).length, byRole: users.reduce((m, u) => ({ ...m, [u.role]: (m[u.role] || 0) + 1 }), {}),
        loggedIn7d: users.filter((u) => u.lastLoginAt && now - new Date(u.lastLoginAt) < 7 * day).length, loggedIn30d: users.filter((u) => u.lastLoginAt && now - new Date(u.lastLoginAt) < 30 * day).length },
      activityPerDay: perDay.map((x) => ({ date: x._id, actions: x.n })), topUsers: topUsers.map((x) => ({ name: x._id || '-', actions: x.n })),
      storage: { evidenceFiles: files[0] ? files[0].n : 0, evidenceMB: files[0] ? Math.round(files[0].bytes / 10485.76) / 100 : 0 },
      generatedAt: new Date(),
    });
  } catch (e) { next(e); }
};

/* workload per staff member + scheduling conflicts of the working department */
exports.workload = async (req, res, next) => {
  try { const d = deptOf(req); res.json({ ...(await workload(d)), conflicts: await detectConflicts(d) }); } catch (e) { next(e); }
};
