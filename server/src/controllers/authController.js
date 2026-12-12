/* Login / user accounts management */
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Invigilator = require('../models/Invigilator');
const Department = require('../models/Department');
const { signToken } = require('../middleware/auth');
const { getConfig, capsOf } = require('../services/configService');
const { ROLES } = require('../config/permissions');

const crypto = require('crypto');
const { emailEnabled, sendMail, resetEmail } = require('../utils/mailer');
const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex');
const RESET_MINUTES = 60;

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };

/* what the web app needs to know about a logged-in user (incl. department and capabilities) */
async function userPayload(u) {
  const d = u.dept && u.dept.name ? u.dept : (u.dept ? await Department.findById(u.dept).lean() : null);
  const base = {
    /* an invigilator's name lives in the staff record - the login shows the same name */
    id: u._id, name: (u.invigilator && u.invigilator.name) || u.name, email: u.email, role: u.role, active: u.active,
    mustChangePassword: !!u.mustChangePassword,
    invigilatorId: u.invigilator && u.invigilator._id ? u.invigilator._id : u.invigilator,
    invigilatorName: u.invigilator && u.invigilator.name ? u.invigilator.name : undefined,
    dept: d ? { id: d._id, name: d.name, code: d.code, school: d.school, allowHeadModify: !!d.allowHeadModify } : null,
  };
  base.caps = await capsOf({ id: u._id, role: u.role, dept: d ? d._id : null });
  return base;
}
const publicUser = userPayload;

/* password policy from the System Administrator's security settings */
async function checkPassword(pw) {
  const min = (await getConfig()).security.minPasswordLength || 8;
  if (String(pw).length < min) throw fail(400, `Password must be at least ${min} characters`);
}

/* POST /api/auth/login */
exports.login = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

    const user = await User.findOne({ email }).populate('invigilator');
    if (!user || !user.active) return res.status(401).json({ message: 'Invalid email or password' });

    if (user.lockUntil && user.lockUntil > new Date()) {
      const mins = Math.ceil((user.lockUntil - new Date()) / 60000);
      return res.status(429).json({ message: `Too many wrong attempts. Try again in ${mins} minute(s).` });
    }

    const cfg = await getConfig();
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      user.failedLogins = (user.failedLogins || 0) + 1;
      if (user.failedLogins >= (cfg.security.lockAfterFails || 5)) {
        user.lockUntil = new Date(Date.now() + (cfg.security.lockMinutes || 15) * 60000);
        user.failedLogins = 0;
      }
      await user.save();
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    user.failedLogins = 0; user.lockUntil = null; user.lastLoginAt = new Date();
    await user.save();
    res.json({ token: signToken(user, cfg.security.sessionDays), user: await publicUser(user) });
  } catch (e) { next(e); }
};

/* GET /api/auth/me - restore session on page reload */
exports.me = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).populate('invigilator');
    if (!user || !user.active) return res.status(401).json({ message: 'Account disabled' });
    res.json(await publicUser(user));
  } catch (e) { next(e); }
};

/* GET /api/auth/setup-status - public: does the system still need its first admin? */
exports.setupStatus = async (req, res, next) => {
  try {
    const admins = await User.countDocuments({ role: 'admin' });
    res.json({ needsSetup: admins === 0, requiresKey: !!process.env.SETUP_KEY, emailEnabled: emailEnabled() });
  } catch (e) { next(e); }
};

/* POST /api/auth/setup - public, works ONLY while no System Administrator exists.
   Creates the System Administrator account (and, optionally, the first department) - no shell needed on
   Vercel / Netlify. Protected by SETUP_KEY when that variable is set. */
exports.setup = async (req, res, next) => {
  try {
    if (await User.countDocuments({ role: 'admin' }) > 0) throw fail(403, 'Setup is already done - please login');
    if (process.env.SETUP_KEY && String(req.body.setupKey || '') !== process.env.SETUP_KEY) {
      throw fail(403, 'Wrong setup key (the SETUP_KEY you set in your hosting dashboard)');
    }
    const name = String(req.body.name || '').trim() || 'System Administrator';
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw fail(400, 'Enter a valid email address');
    if (password.length < 8) throw fail(400, 'Password must be at least 8 characters');

    const deptName = String(req.body.deptName || '').trim();
    if (deptName) {
      const code = String(req.body.deptCode || deptName.split(/\s+/).map((w) => w[0]).join('')).toUpperCase().slice(0, 10);
      await Department.findOneAndUpdate({ name: deptName }, { $setOnInsert: { name: deptName, code, school: String(req.body.school || '').trim() } }, { upsert: true });
    }
    const user = await User.create({ name, email, role: 'admin', passwordHash: await bcrypt.hash(password, 10) });
    const cfg = await getConfig();
    res.status(201).json({ token: signToken(user, cfg.security.sessionDays), user: await publicUser(user) });
  } catch (e) { next(e); }
};

/* the public address of the site, used inside the reset link */
function appUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.NETLIFY && process.env.URL) return process.env.URL.replace(/\/+$/, '');     // Netlify
  return (req.headers['x-forwarded-proto'] || req.protocol) + '://' + (req.headers['x-forwarded-host'] || req.get('host'));
}

/* POST /api/auth/forgot { email } - public. ALWAYS answers the same message, so nobody can
   find out which emails have accounts. Sends a one-hour, single-use reset link. */
exports.forgotPassword = async (req, res, next) => {
  const generic = { ok: true, message: 'If an account exists for that email, a reset link has been sent. Check your inbox (and spam folder).' };
  try {
    if (!emailEnabled()) throw fail(503, 'Email is not set up on this server - please ask the Department Head to reset your password.');
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) throw fail(400, 'Enter your email');
    const user = await User.findOne({ email }).populate('invigilator');
    if (!user || !user.active) return res.json(generic);
    /* at most one email per minute per account (stops mail-bombing) */
    if (user.resetRequestedAt && Date.now() - user.resetRequestedAt.getTime() < 60000) return res.json(generic);

    const token = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = sha256(token);
    user.resetExpires = new Date(Date.now() + RESET_MINUTES * 60000);
    user.resetRequestedAt = new Date();
    await user.save();

    /* prefer the invigilator's real mailbox when the login email is an auto-generated one */
    const real = user.invigilator && /^\S+@\S+\.\S+$/.test(user.invigilator.email || '') ? user.invigilator.email : user.email;
    const link = appUrl(req) + '/?reset=' + token;
    try { await sendMail({ to: real, ...resetEmail(user.name, link) }); }
    catch (e) { console.error('[MAIL]', e.message); throw fail(502, 'The email could not be sent. Please ask the Department Head to reset your password.'); }
    res.json(generic);
  } catch (e) { next(e); }
};

/* POST /api/auth/reset { token, password } - public, token from the emailed link */
exports.resetWithToken = async (req, res, next) => {
  try {
    const token = String(req.body.token || '');
    const password = String(req.body.password || '');
    await checkPassword(password);
    const user = token.length === 64 && await User.findOne({ resetTokenHash: sha256(token), resetExpires: { $gt: new Date() } }).populate('invigilator');
    if (!user) throw fail(400, 'This reset link is invalid or has expired. Please request a new one.');
    user.passwordHash = await bcrypt.hash(password, 10);
    user.mustChangePassword = false;
    user.failedLogins = 0; user.lockUntil = null;
    user.resetTokenHash = null; user.resetExpires = null;      // single use
    await user.save();
    res.json({ token: signToken(user, (await getConfig()).security.sessionDays), user: await publicUser(user) });   // sign the person straight in
  } catch (e) { next(e); }
};

/* PUT /api/auth/password  { currentPassword, newPassword } - any logged-in user */
exports.changePassword = async (req, res, next) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');
    await checkPassword(newPassword);
    const user = await User.findById(req.user.id);
    if (!user || !user.active) throw fail(401, 'Account disabled');
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw fail(400, 'Your current password is not correct');
    }
    if (currentPassword === newPassword) throw fail(400, 'Choose a password different from the current one');
    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.mustChangePassword = false;
    await user.save();
    res.json({ ok: true });
  } catch (e) { next(e); }
};

/* GET /api/auth/staff - staff: Department Head + coordinators of MY department (to pick "who coordinates this exam") */
exports.listStaff = async (req, res, next) => {
  try {
    const f = { role: { $in: ['head', 'coordinator'] }, active: true };
    if (req.user.dept) f.dept = req.user.dept;
    const rows = await User.find(f).select('name role').sort({ name: 1 }).lean();
    res.json(rows.map((u) => ({ id: u._id, name: u.name, role: u.role })));
  } catch (e) { next(e); }
};

/* GET /api/auth/users - System Administrator: all accounts (optionally ?department=) */
exports.listUsers = async (req, res, next) => {
  try {
    const f = req.query.department ? { dept: req.query.department } : {};
    const users = await User.find(f).populate('invigilator', 'name staffId').populate('dept', 'name code').sort({ role: 1, name: 1 }).lean();
    res.json(users.map((u) => ({
      id: u._id, name: (u.invigilator && u.invigilator.name) || u.name, email: u.email, role: u.role, active: u.active,
      dept: u.dept ? { id: u.dept._id, name: u.dept.name, code: u.dept.code } : null,
      invigilatorId: u.invigilator && u.invigilator._id,
      invigilatorName: u.invigilator && u.invigilator.name,
      lastLoginAt: u.lastLoginAt, createdAt: u.createdAt,
    })));
  } catch (e) { next(e); }
};

/* POST /api/auth/users - System Administrator: create an account.
   Roles: admin (System Administrator), head (Department Head), coordinator (Exam Coordinator), invigilator.
   head / coordinator belong to a department; an invigilator login is linked to one staff record. */
exports.createUser = async (req, res, next) => {
  try {
    const { name, email, password, role, invigilatorId, dept } = req.body;
    if (!email || !password) throw fail(400, 'Email and password are required');
    await checkPassword(password);
    const r = ROLES.includes(role) ? role : 'invigilator';

    let finalName = String(name || '').trim();
    let deptId = dept || null;
    let invId = null;
    if (r === 'invigilator') {
      if (!invigilatorId) throw fail(400, 'Select which staff member this login belongs to');
      const inv = await Invigilator.findById(invigilatorId);
      if (!inv) throw fail(404, 'Staff member not found');
      invId = inv._id; deptId = inv.dept; finalName = inv.name;   // the name always comes from the staff record
    } else if (r !== 'admin') {
      if (!deptId || !(await Department.exists({ _id: deptId }))) throw fail(400, 'Select the department of this account');
    } else deptId = null;
    if (!finalName) throw fail(400, 'Name is required');

    const user = await User.create({ name: finalName, email: String(email).trim().toLowerCase(), passwordHash: await bcrypt.hash(String(password), 10),
      role: r, dept: deptId, mustChangePassword: true, invigilator: invId });
    res.status(201).json(await publicUser(user));
  } catch (e) {
    if (e.code === 11000) return res.status(400).json({ message: 'An account with this email already exists' });
    next(e);
  }
};

/* PUT /api/auth/users/:id - rename, change email / role / department, re-link staff, enable or disable.
   Safety: you cannot change your own role or disable your own account. */
exports.updateUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) throw fail(404, 'User not found');
    const isSelf = String(user._id) === String(req.user.id);
    const { name, email, role, invigilatorId, active, dept } = req.body;

    /* invigilators: the name is edited in Staff Records only (single source of truth) */
    if (name !== undefined && user.role !== 'invigilator') { const n = String(name).trim(); if (!n) throw fail(400, 'Name cannot be empty'); user.name = n; }
    if (email !== undefined && String(email).trim()) user.email = String(email).trim().toLowerCase();
    if (role !== undefined) {
      if (isSelf && role !== user.role) throw fail(400, 'You cannot change the role of the account you are logged in with');
      if (!ROLES.includes(role)) throw fail(400, 'Unknown role');
      user.role = role;
    }
    if (dept !== undefined) {
      if (dept && !(await Department.exists({ _id: dept }))) throw fail(404, 'Department not found');
      user.dept = dept || null;
    }
    if (user.role === 'admin') user.dept = null;
    else if (user.role !== 'invigilator' && !user.dept) throw fail(400, 'A Department Head / Coordinator must belong to a department');

    if (invigilatorId !== undefined) {
      if (user.role === 'invigilator') {
        if (!invigilatorId) throw fail(400, 'An invigilator login must be linked to a staff member');
        const inv = await Invigilator.findById(invigilatorId);
        if (!inv) throw fail(404, 'Staff member not found');
        user.invigilator = inv._id; user.dept = inv.dept;
      } else user.invigilator = null;
    }
    if (active !== undefined) {
      if (isSelf && !active) throw fail(400, 'You cannot disable the account you are logged in with');
      user.active = !!active;
    }
    await user.save();
    res.json(await publicUser(await User.findById(user._id).populate('invigilator')));
  } catch (e) {
    if (e.code === 11000) return res.status(400).json({ message: 'An account with this email already exists' });
    next(e);
  }
};

/* PUT /api/auth/users/:id/password - System Administrator: reset a password */
exports.resetPassword = async (req, res, next) => {
  try {
    const password = String(req.body.password || '');
    await checkPassword(password);
    const user = await User.findById(req.params.id);
    if (!user) throw fail(404, 'User not found');
    user.passwordHash = await bcrypt.hash(password, 10);
    user.mustChangePassword = true;     // temporary password - user must pick their own
    user.failedLogins = 0; user.lockUntil = null;
    await user.save();
    res.json({ ok: true });
  } catch (e) { next(e); }
};

/* DELETE /api/auth/users/:id */
exports.removeUser = async (req, res, next) => {
  try {
    if (String(req.params.id) === String(req.user.id)) throw fail(400, 'You cannot delete your own account while logged in');
    const user = await User.findById(req.params.id);
    if (!user) throw fail(404, 'User not found');
    if (user.role === 'admin') {
      const admins = await User.countDocuments({ role: 'admin', active: true, _id: { $ne: user._id } });
      if (admins === 0) throw fail(400, 'Cannot delete the last active System Administrator');
    }
    await User.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (e) { next(e); }
};

exports.userPayload = userPayload;
