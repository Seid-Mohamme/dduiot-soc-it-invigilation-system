/* System Administrator: departments, courses, rooms, academic calendar */
const Department = require('../models/Department');
const Course = require('../models/Course');
const Room = require('../models/Room');
const AcademicPeriod = require('../models/AcademicPeriod');
const User = require('../models/User');
const Invigilator = require('../models/Invigilator');
const Exam = require('../models/Exam');
const { scope, deptOf, assertSameDept } = require('../utils/scope');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const dupMsg = (e, what) => (e.code === 11000 ? fail(400, `${what} already exists`) : e);
const pick = (b, keys) => keys.reduce((o, k) => (b[k] !== undefined ? { ...o, [k]: b[k] } : o), {});

/* ------------------------------- departments ------------------------------- */
exports.listDepartments = async (req, res, next) => {
  try {
    const list = await Department.find({}).sort({ school: 1, name: 1 }).lean();
    if (req.user.role !== 'admin') return res.json(list.filter((d) => String(d._id) === String(req.user.dept)));
    const out = [];
    for (const d of list) out.push({ ...d,
      users: await User.countDocuments({ dept: d._id }), staff: await Invigilator.countDocuments({ dept: d._id }), exams: await Exam.countDocuments({ dept: d._id }) });
    res.json(out);
  } catch (e) { next(e); }
};
exports.createDepartment = async (req, res, next) => {
  try {
    const b = req.body; const name = String(b.name || '').trim();
    if (!name) throw fail(400, 'Department name is required');
    const code = String(b.code || name.split(/\s+/).map((w) => w[0]).join('')).toUpperCase().slice(0, 10);
    res.status(201).json(await Department.create({ ...pick(b, ['school', 'description']), name, code, allowHeadModify: !!b.allowHeadModify }));
  } catch (e) { next(dupMsg(e, 'A department with this name or code')); }
};
exports.updateDepartment = async (req, res, next) => {
  try {
    const d = await Department.findByIdAndUpdate(req.params.id, pick(req.body, ['name', 'code', 'school', 'description', 'active', 'allowHeadModify']), { new: true, runValidators: true });
    if (!d) throw fail(404, 'Department not found');
    res.json(d);
  } catch (e) { next(dupMsg(e, 'A department with this name or code')); }
};
exports.deleteDepartment = async (req, res, next) => {
  try {
    const id = req.params.id;
    const used = (await User.countDocuments({ dept: id })) + (await Invigilator.countDocuments({ dept: id })) + (await Exam.countDocuments({ dept: id }));
    if (used) throw fail(400, 'This department has users, staff or exams. Deactivate it instead of deleting.');
    await Department.findByIdAndDelete(id); res.json({ ok: true });
  } catch (e) { next(e); }
};

/* --------------------------------- courses --------------------------------- */
exports.listCourses = async (req, res, next) => {
  try { res.json(await Course.find(scope(req)).populate('dept', 'name code').sort({ code: 1 }).lean()); } catch (e) { next(e); }
};
exports.createCourse = async (req, res, next) => {
  try {
    const dept = deptOf(req); if (!dept) throw fail(400, 'Select the department of the course');
    const b = req.body;
    if (!String(b.code || '').trim() || !String(b.title || '').trim()) throw fail(400, 'Course code and title are required');
    res.status(201).json(await Course.create({ ...pick(b, ['creditHours', 'enrollment', 'batch', 'instructor', 'instructorName', 'active']), code: String(b.code).trim(), title: String(b.title).trim(), dept }));
  } catch (e) { next(dupMsg(e, 'A course with this code in this department')); }
};
exports.updateCourse = async (req, res, next) => {
  try {
    const c = await Course.findById(req.params.id); if (!c) throw fail(404, 'Course not found');
    Object.assign(c, pick(req.body, ['code', 'title', 'creditHours', 'enrollment', 'batch', 'instructor', 'instructorName', 'active']));
    if (req.body.instructor === '') c.instructor = null;
    await c.save(); res.json(c);
  } catch (e) { next(dupMsg(e, 'A course with this code in this department')); }
};
exports.deleteCourse = async (req, res, next) => { try { await Course.findByIdAndDelete(req.params.id); res.json({ ok: true }); } catch (e) { next(e); } };
exports.importCourses = async (req, res, next) => {
  try {
    const dept = deptOf(req); if (!dept) throw fail(400, 'Select the department first');
    const rows = Array.isArray(req.body) ? req.body : req.body.rows || [];
    let imported = 0; const errors = [];
    for (const [i, r] of rows.entries()) {
      const code = String(r.code || r.courseCode || '').trim().toUpperCase(); const title = String(r.title || r.courseTitle || '').trim();
      if (!code || !title) { errors.push(`Row ${i + 1}: needs course code and title`); continue; }
      await Course.updateOne({ dept, code }, { $set: { title, creditHours: Number(r.creditHours) || 3, enrollment: Number(r.enrollment) || 0, batch: String(r.batch || ''), instructorName: String(r.instructor || r.instructorName || '') }, $setOnInsert: { dept, code } }, { upsert: true });
      imported++;
    }
    res.json({ imported, errors });
  } catch (e) { next(e); }
};

/* ---------------------------------- rooms ---------------------------------- */
exports.listRooms = async (req, res, next) => {
  try {
    const d = deptOf(req);
    const f = d ? { $or: [{ dept: d }, { dept: null }] } : {};      // my department's rooms + shared rooms
    res.json(await Room.find(f).populate('dept', 'name code').sort({ name: 1 }).lean());
  } catch (e) { next(e); }
};
exports.createRoom = async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim(); if (!name) throw fail(400, 'Room name is required');
    res.status(201).json(await Room.create({ name, dept: deptOf(req) || null, location: String(req.body.location || ''), capacity: Math.max(0, Number(req.body.capacity) || 0) }));
  } catch (e) { next(dupMsg(e, 'A room with this name')); }
};
exports.updateRoom = async (req, res, next) => {
  try {
    const r = await Room.findById(req.params.id); if (!r) throw fail(404, 'Room not found');
    Object.assign(r, pick(req.body, ['name', 'location', 'capacity', 'active']));
    if (req.body.dept !== undefined) r.dept = req.body.dept || null;
    await r.save(); res.json(r);
  } catch (e) { next(dupMsg(e, 'A room with this name')); }
};
exports.deleteRoom = async (req, res, next) => { try { await Room.findByIdAndDelete(req.params.id); res.json({ ok: true }); } catch (e) { next(e); } };
exports.importRooms = async (req, res, next) => {
  try {
    const dept = deptOf(req) || null;
    const rows = Array.isArray(req.body) ? req.body : req.body.rows || [];
    let imported = 0; const errors = [];
    for (const [i, r] of rows.entries()) {
      const name = String(r.name || r.room || '').trim();
      if (!name) { errors.push(`Row ${i + 1}: room name is missing`); continue; }
      await Room.updateOne({ dept, name }, { $set: { location: String(r.location || ''), capacity: Number(r.capacity) || 0 }, $setOnInsert: { dept, name } }, { upsert: true });
      imported++;
    }
    res.json({ imported, errors });
  } catch (e) { next(e); }
};

/* ----------------------------- academic calendar ----------------------------- */
exports.listPeriods = async (req, res, next) => { try { res.json(await AcademicPeriod.find({}).sort({ academicYear: -1, semester: 1 }).lean()); } catch (e) { next(e); } };
const periodBody = (b) => ({ ...pick(b, ['name', 'academicYear', 'semester', 'startDate', 'endDate']),
  examPeriods: (Array.isArray(b.examPeriods) ? b.examPeriods : []).filter((x) => x && x.type).map((x) => ({ type: String(x.type), startDate: x.startDate || '', endDate: x.endDate || '' })) });
exports.createPeriod = async (req, res, next) => {
  try {
    const b = periodBody(req.body);
    if (!b.academicYear) throw fail(400, 'Academic year is required');
    if (!b.name) b.name = `${b.academicYear}${b.semester ? ' - ' + b.semester : ''}`;
    const p = await AcademicPeriod.create(b);
    if (req.body.active) await exports._setActive(p._id);
    res.status(201).json(await AcademicPeriod.findById(p._id));
  } catch (e) { next(dupMsg(e, 'A period with this name')); }
};
exports.updatePeriod = async (req, res, next) => {
  try {
    const p = await AcademicPeriod.findById(req.params.id); if (!p) throw fail(404, 'Period not found');
    Object.assign(p, periodBody(req.body)); await p.save();
    if (req.body.active !== undefined) { if (req.body.active) await exports._setActive(p._id); else { p.active = false; await p.save(); } }
    res.json(await AcademicPeriod.findById(p._id));
  } catch (e) { next(dupMsg(e, 'A period with this name')); }
};
exports._setActive = async (id) => { await AcademicPeriod.updateMany({ _id: { $ne: id } }, { active: false }); await AcademicPeriod.updateOne({ _id: id }, { active: true }); };
exports.deletePeriod = async (req, res, next) => { try { await AcademicPeriod.findByIdAndDelete(req.params.id); res.json({ ok: true }); } catch (e) { next(e); } };
