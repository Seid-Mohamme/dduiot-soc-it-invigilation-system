const Exam = require('../models/Exam');
const Assignment = require('../models/Assignment');
const AcademicPeriod = require('../models/AcademicPeriod');
const { normDate, normTime, toMin } = require('../utils/timeUtils');
const { normBatch } = require('../utils/batches');
const { cancelExam, reinstateExam } = require('../services/cancelService');
const { getConfig } = require('../services/configService');
const planSvc = require('../services/planService');
const { scope, deptOf, assertSameDept } = require('../utils/scope');
const { toInvigilator, examLine } = require('../utils/notify');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };

/* Normalize + validate user-provided exam fields (manual add / edit):
   date -> YYYY-MM-DD, times -> HH:MM, end time strictly after start time, exam type from the configured list. */
async function sanitizeExam(body) {
  const out = { ...body };
  delete out.status; delete out.cancelReason; delete out.cancelledAt; delete out.plan; delete out.dept;   // set by the system only
  if (out.coordinator === '') out.coordinator = null;
  if (out.courseCode !== undefined) out.courseCode = String(out.courseCode).trim().toUpperCase();
  if (out.date !== undefined) { const d = normDate(out.date); if (!d) throw fail(400, 'Invalid date - use YYYY-MM-DD'); out.date = d; }
  if (out.startTime !== undefined) { const t = normTime(out.startTime); if (!t) throw fail(400, 'Invalid start time - use HH:MM (24h)'); out.startTime = t; }
  if (out.endTime !== undefined) { const t = normTime(out.endTime); if (!t) throw fail(400, 'Invalid end time - use HH:MM (24h)'); out.endTime = t; }
  if (out.startTime && out.endTime && toMin(out.endTime) <= toMin(out.startTime)) throw fail(400, 'End time must be after the start time');
  if (out.studentsCount !== undefined) out.studentsCount = Math.max(0, Number(out.studentsCount) || 0);
  if (out.requiredInvigilators !== undefined) out.requiredInvigilators = Math.max(1, Number(out.requiredInvigilators) || 1);
  if (out.examType !== undefined) {
    const types = (await getConfig()).examTypes;
    if (!types.includes(out.examType)) throw fail(400, `Exam type must be one of: ${types.join(', ')}`);
  }
  return out;
}

const activePeriodName = async () => { const p = await AcademicPeriod.findOne({ active: true }).lean(); return p ? p.name : ''; };

exports.cancel = async (req, res, next) => {
  try { assertSameDept(req, await Exam.findById(req.params.id), 'exam'); res.json(await cancelExam(req.params.id, req.body.reason, req.user.name)); } catch (e) { next(e); }
};
exports.reinstate = async (req, res, next) => {
  try { assertSameDept(req, await Exam.findById(req.params.id), 'exam'); res.json(await reinstateExam(req.params.id)); } catch (e) { next(e); }
};

exports.list = async (req, res, next) => {
  try {
    const f = { ...scope(req) };
    if (req.query.examType) f.examType = req.query.examType;
    if (req.query.period) f.period = req.query.period;
    res.json(await Exam.find(f).populate('plan', 'status').sort({ date: 1, startTime: 1, courseCode: 1 }).lean());
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const dept = deptOf(req); if (!dept) throw fail(400, 'Select the department of the exam');
    const data = await sanitizeExam(req.body);
    data.dept = dept;
    if (!data.examType) data.examType = 'Final';
    if (data.period === undefined || data.period === '') data.period = await activePeriodName();
    const plan = await planSvc.ensurePlan(dept, data.examType, data.period);
    await planSvc.assertEditable(plan._id, { isExam: false });
    data.plan = plan._id;
    res.status(201).json(await Exam.create(data));
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const before = await Exam.findById(req.params.id);
    if (!before) return res.status(404).json({ message: 'Exam not found' });
    assertSameDept(req, before, 'exam');
    const plan = await planSvc.assertEditable(before._id);
    const data = await sanitizeExam(req.body);
    if ((data.examType && data.examType !== before.examType) || (data.period !== undefined && data.period !== before.period)) {
      const np = await planSvc.ensurePlan(before.dept, data.examType || before.examType, data.period !== undefined ? data.period : before.period);
      await planSvc.assertEditable(np._id, { isExam: false });
      data.plan = np._id;
    }
    const exam = await Exam.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
    /* a PUBLISHED schedule changed -> tell the assigned invigilators (date / time / room) */
    if (plan && plan.status === 'Published' && (before.date !== exam.date || before.startTime !== exam.startTime || before.endTime !== exam.endTime || before.venue !== exam.venue)) {
      const asg = await Assignment.find({ exam: exam._id, status: { $ne: 'Declined' } }).lean();
      for (const a of asg) {
        await toInvigilator(a.invigilator, { type: 'info', urgent: true, link: 'myexams', examId: exam._id, dept: exam.dept,
          title: `Schedule CHANGED: ${exam.courseCode}`, body: `New schedule: ${examLine(exam)}. Previously ${before.date} ${before.startTime}-${before.endTime}${before.venue ? ' at ' + before.venue : ''}.` });
      }
    }
    res.json(exam);
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    const exam = await Exam.findById(req.params.id);
    if (!exam) return res.json({ ok: true });
    assertSameDept(req, exam, 'exam');
    await planSvc.assertEditable(exam._id);
    await Assignment.deleteMany({ exam: exam._id });
    await Exam.findByIdAndDelete(exam._id);
    res.json({ ok: true });
  } catch (e) { next(e); }
};

exports.removeAll = async (req, res, next) => {
  try {
    const dept = deptOf(req);
    if (!dept && req.user.role !== 'admin') throw fail(403, 'No department');
    const locked = await planSvc.lockedPlanIds(dept);
    if (locked.length) throw fail(409, 'Some plans are waiting for approval or approved - re-open them before deleting all exams');
    const f = scope(req);
    const ids = (await Exam.find(f).select('_id').lean()).map((e) => e._id);
    await Assignment.deleteMany({ exam: { $in: ids } });
    await Exam.deleteMany(f);
    res.json({ ok: true });
  } catch (e) { next(e); }
};

/* Bulk import (rows already column-mapped by the frontend) */
exports.importExams = async (req, res, next) => {
  try {
    const dept = deptOf(req); if (!dept) throw fail(400, 'Select the department first');
    const rows = Array.isArray(req.body) ? req.body : req.body.rows || [];
    const types = (await getConfig()).examTypes;
    const defaultPeriod = await activePeriodName();
    const docs = []; const errors = []; const planCache = new Map();
    for (const [i, r] of rows.entries()) {
      const code = String(r.courseCode || '').trim();
      const date = normDate(r.date); const start = normTime(r.startTime); const end = normTime(r.endTime);
      if (!code || !date || !start || !end) { errors.push(`Row ${i + 1}: needs course code, date, start time and end time`); continue; }
      if (toMin(end) <= toMin(start)) { errors.push(`Row ${i + 1}: end time must be after the start time`); continue; }
      const raw = String(r.examType || '').trim();
      const examType = types.find((t) => t.toLowerCase() === raw.toLowerCase()) || (/mid/i.test(raw) ? 'Mid' : /supp/i.test(raw) ? 'Supplementary' : /final/i.test(raw) || !raw ? 'Final' : 'Other');
      const period = String(r.period || '').trim() || defaultPeriod;
      const key = examType + '|' + period;
      if (!planCache.has(key)) {
        const plan = await planSvc.ensurePlan(dept, examType, period);
        let ok = true; try { await planSvc.assertEditable(plan._id, { isExam: false }); } catch { ok = false; }
        planCache.set(key, ok ? plan._id : null);
      }
      if (!planCache.get(key)) { errors.push(`Row ${i + 1}: the ${examType} plan is locked (pending / approved)`); continue; }
      docs.push({
        dept, plan: planCache.get(key), period, examType, courseCode: code.toUpperCase(), courseTitle: String(r.courseTitle || '').trim(),
        section: String(r.section || '').trim(), batch: normBatch(r.batch), date, startTime: start, endTime: end,
        venue: String(r.venue || '').trim(), studentsCount: Number(r.studentsCount) || 0, requiredInvigilators: Math.max(1, Number(r.requiredInvigilators) || 1),
      });
    }
    if (docs.length) await Exam.insertMany(docs);
    res.json({ imported: docs.length, errors });
  } catch (e) { next(e); }
};
