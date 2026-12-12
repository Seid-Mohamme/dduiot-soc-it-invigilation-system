const Invigilator = require('../models/Invigilator');
const Assignment = require('../models/Assignment');
const User = require('../models/User');
const MissedInvigilation = require('../models/MissedInvigilation');
const Feedback = require('../models/Feedback');
const { scope, deptOf, assertSameDept } = require('../utils/scope');
const { ensureInvigilatorLogin, DEFAULT_PASSWORD } = require('../utils/autoLogin');

/* GET /api/invigilators - includes `hasLogin` so staff of every role can see who can sign in */
exports.list = async (req, res, next) => {
  try {
    const [rows, logins] = await Promise.all([
      Invigilator.find(scope(req)).populate('dept', 'name code').sort({ name: 1 }).lean(),
      User.find({ role: 'invigilator' }).select('invigilator email').lean(),
    ]);
    const byInv = new Map(logins.filter((u) => u.invigilator).map((u) => [String(u.invigilator), u.email]));
    res.json(rows.map((v) => ({ ...v, hasLogin: byInv.has(String(v._id)), loginEmail: byInv.get(String(v._id)) || '' })));
  } catch (e) { next(e); }
};

/* ---- availability: the invigilator tells the department which days they are NOT free ---- */
const { normDate } = require('../utils/timeUtils');
const { dayStr } = require('../utils/dates');

exports.me = async (req, res, next) => {
  try {
    if (!req.user.invigilatorId) return res.json(null);
    res.json(await Invigilator.findById(req.user.invigilatorId).lean());
  } catch (e) { next(e); }
};

/* PUT /api/invigilators/me/reminders { daysBefore: [2,1,0], email: true } */
exports.setReminders = async (req, res, next) => {
  try {
    if (!req.user.invigilatorId) return res.status(403).json({ message: 'Only invigilators can set reminders' });
    const days = [...new Set((Array.isArray(req.body.daysBefore) ? req.body.daysBefore : []).map(Number).filter((d) => [0, 1, 2].includes(d)))].sort((a, b) => b - a);
    const inv = await Invigilator.findByIdAndUpdate(req.user.invigilatorId,
      { reminders: { daysBefore: days, email: req.body.email !== false } }, { new: true });
    res.json(inv.reminders);
  } catch (e) { next(e); }
};

exports.addUnavailable = async (req, res, next) => {
  try {
    if (!req.user.invigilatorId) return res.status(403).json({ message: 'Only invigilators can set availability' });
    const date = normDate(req.body.date);
    if (!date) return res.status(400).json({ message: 'Choose a valid date' });
    if (date < dayStr(0)) return res.status(400).json({ message: 'That date is in the past' });
    const inv = await Invigilator.findById(req.user.invigilatorId);
    if (!inv) return res.status(404).json({ message: 'Invigilator not found' });
    inv.unavailable = (inv.unavailable || []).filter((u) => u.date !== date);
    inv.unavailable.push({ date, reason: String(req.body.reason || '').trim().slice(0, 120) });
    inv.unavailable.sort((a, b) => a.date.localeCompare(b.date));
    await inv.save();
    /* warn when an exam is ALREADY assigned that day -> they must use "I cannot attend" */
    const mine = await Assignment.find({ invigilator: inv._id }).populate('exam', 'date courseCode status').lean();
    const already = mine.filter((a) => a.exam && a.exam.date === date && a.exam.status !== 'Cancelled').map((a) => a.exam.courseCode);
    res.json({ unavailable: inv.unavailable, alreadyAssigned: already });
  } catch (e) { next(e); }
};

exports.removeUnavailable = async (req, res, next) => {
  try {
    if (!req.user.invigilatorId) return res.status(403).json({ message: 'Only invigilators can set availability' });
    const inv = await Invigilator.findById(req.user.invigilatorId);
    inv.unavailable = (inv.unavailable || []).filter((u) => u.date !== req.params.date);
    await inv.save();
    res.json({ unavailable: inv.unavailable });
  } catch (e) { next(e); }
};

/* only these fields may be written from the client */
const pickFields = (b) => {
  const out = {};
  if (b.name !== undefined) out.name = String(b.name).trim();
  if (b.staffId !== undefined) out.staffId = String(b.staffId).trim();
  if (b.department !== undefined) out.department = String(b.department).trim();
  if (b.email !== undefined) out.email = String(b.email).trim();
  if (b.phone !== undefined) out.phone = String(b.phone).trim();
  if (b.maxLoad !== undefined) out.maxLoad = Math.max(1, Number(b.maxLoad) || 4);
  if (b.active !== undefined) out.active = !!b.active;
  return out;
};

/* POST /api/invigilators - add one invigilator.
   A LOGIN ACCOUNT IS CREATED AUTOMATICALLY (default password: invig@123). */
exports.create = async (req, res, next) => {
  try {
    const data = pickFields(req.body);
    if (!data.name) return res.status(400).json({ message: 'Name is required' });
    /* Staff ID is required by the database - generate one when left blank */
    if (!data.staffId) data.staffId = 'INV-' + Date.now().toString(36).toUpperCase();
    const dept = deptOf(req); if (!dept) return res.status(400).json({ message: 'Select the department of this staff member' });
    const inv = await Invigilator.create({ ...data, dept });
    const login = await ensureInvigilatorLogin(inv);
    res.status(201).json({
      ...inv.toObject(),
      loginCreated: login.created,
      loginEmail: login.email,
      loginReason: login.reason,
      defaultPassword: login.created ? DEFAULT_PASSWORD : undefined,
    });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const data = pickFields(req.body);
    if (data.name === '') return res.status(400).json({ message: 'Name cannot be empty' });
    if (data.staffId === '') delete data.staffId;
    const before = await Invigilator.findById(req.params.id);
    if (!before) return res.status(404).json({ message: 'Invigilator not found' });
    assertSameDept(req, before, 'staff member');
    if (req.user.role === 'admin' && req.body.dept) { data.dept = req.body.dept; await User.updateMany({ invigilator: before._id }, { dept: req.body.dept }); }
    const inv = await Invigilator.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
    /* keep the linked login's display name in sync */
    if (data.name) await User.updateMany({ invigilator: inv._id }, { name: data.name });
    res.json(inv);
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    const invId = req.params.id;
    assertSameDept(req, await Invigilator.findById(invId), 'staff member');
    /* remove every related record first so nothing is left orphaned:
       assignments, absence records, feedback, the auto-created login(s) */
    const assignments = await Assignment.find({ invigilator: invId }).select('_id').lean();
    await MissedInvigilation.deleteMany({ assignment: { $in: assignments.map((a) => a._id) } });
    await Assignment.deleteMany({ invigilator: invId });
    await Feedback.deleteMany({ invigilator: invId });
    await User.deleteMany({ invigilator: invId });
    await Invigilator.findByIdAndDelete(invId);
    res.json({ ok: true });
  } catch (e) { next(e); }
};

exports.removeAll = async (req, res, next) => {
  try {
    const f = scope(req);
    const ids = (await Invigilator.find(f).select('_id').lean()).map((v) => v._id);
    await MissedInvigilation.deleteMany({ invigilator: { $in: ids } });
    await Feedback.deleteMany({ invigilator: { $in: ids } });
    await Assignment.deleteMany({ invigilator: { $in: ids } });
    await User.deleteMany({ role: 'invigilator', invigilator: { $in: ids } });   // auto-created invigilator logins
    await Invigilator.deleteMany(f);
    res.json({ ok: true });
  } catch (e) { next(e); }
};

/* Bulk import (rows already column-mapped by the frontend).
   Every imported invigilator gets a login account automatically. */
exports.importInvigilators = async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body) ? req.body : req.body.rows || [];
    const dept = deptOf(req); if (!dept) return res.status(400).json({ message: 'Select the department first' });
    const errors = [];
    let imported = 0;
    let loginsCreated = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = String(r.name || '').trim();
      if (!name) { errors.push(`Row ${i + 1}: missing name`); continue; }
      const staffId = String(r.staffId || '').trim() || `INV-${Date.now()}-${i}`;
      try {
        const inv = await Invigilator.create({
          dept, name,
          staffId,
          department: String(r.department || '').trim(),
          email: String(r.email || '').trim(),
          phone: String(r.phone || '').trim(),
          maxLoad: Math.max(1, Number(r.maxLoad) || 4),
        });
        imported++;
        const login = await ensureInvigilatorLogin(inv);
        if (login.created) loginsCreated++;
      } catch (e) {
        errors.push(`Row ${i + 1}: ${e.code === 11000 ? `duplicate Staff ID "${staffId}"` : e.message}`);
      }
    }
    res.json({ imported, loginsCreated, errors, defaultPassword: DEFAULT_PASSWORD });
  } catch (e) { next(e); }
};

/* POST /api/invigilators/sync-logins - create a login for every staff member of my department that has none yet
   (e.g. people added before this feature existed). Safe to run again: it never touches existing accounts. */
exports.syncLogins = async (req, res, next) => {
  try {
    const f = { ...scope(req), active: true };
    const staff = await Invigilator.find(f);
    const have = new Set((await User.find({ role: 'invigilator', invigilator: { $ne: null } }).select('invigilator').lean()).map((u) => String(u.invigilator)));
    let created = 0; const skipped = [];
    for (const inv of staff) {
      if (have.has(String(inv._id))) continue;
      const r = await ensureInvigilatorLogin(inv);
      if (r.created) created++; else skipped.push(`${inv.name}: ${r.reason}`);
    }
    res.json({ created, skipped, defaultPassword: DEFAULT_PASSWORD });
  } catch (e) { next(e); }
};
