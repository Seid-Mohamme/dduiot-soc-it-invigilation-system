/* System configuration + Access Control matrix */
const { getConfig, updateConfig, can } = require('../services/configService');
const { CAPS, DEFAULTS, ROLES, ROLE_LABEL, LOCKED, HEAD_AUTHORISED, allows } = require('../config/permissions');
const AcademicPeriod = require('../models/AcademicPeriod');

const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const num = (v, min, max, name) => { const n = Number(v); if (!Number.isFinite(n) || n < min || n > max) throw fail(400, `${name} must be between ${min} and ${max}`); return n; };

/* GET /api/config/public - what every screen needs (exam types, rules, active period) */
exports.getPublic = async (req, res, next) => {
  try {
    const c = await getConfig();
    const period = await AcademicPeriod.findOne({ active: true }).lean();
    res.json({ examTypes: c.examTypes, assignment: c.assignment, activePeriod: period ? period.name : '', passwordMin: c.security.minPasswordLength });
  } catch (e) { next(e); }
};

/* GET /api/config - System Administrator */
exports.get = async (req, res, next) => {
  try { const c = await getConfig(true); const { permissions, ...rest } = c; res.json(rest); } catch (e) { next(e); }
};

/* PUT /api/config  { examTypes?, assignment?, notifications?, security? } - each section needs its own capability */
exports.put = async (req, res, next) => {
  try {
    const b = req.body || {}; const patch = {}; const cur = await getConfig(true);
    if (b.examTypes !== undefined || b.assignment !== undefined) {
      if (!(await can(req.user, 'config.manage'))) throw fail(403, 'Not allowed');
      if (b.examTypes !== undefined) {
        const t = [...new Set((Array.isArray(b.examTypes) ? b.examTypes : []).map((x) => String(x).trim()).filter(Boolean))];
        if (!t.length) throw fail(400, 'Keep at least one examination type');
        patch.examTypes = t;
      }
      if (b.assignment !== undefined) {
        const a = b.assignment;
        patch.assignment = { defaultMaxLoad: num(a.defaultMaxLoad, 1, 30, 'Default maximum load'), minGapMinutes: num(a.minGapMinutes, 0, 600, 'Minimum gap'),
          requireApproval: !!a.requireApproval, maxDutiesPerDay: num(a.maxDutiesPerDay, 1, 10, 'Maximum duties per day') };
      }
    }
    if (b.notifications !== undefined) {
      if (!(await can(req.user, 'notif.config'))) throw fail(403, 'Not allowed');
      const n = b.notifications; const e = n.events || {};
      patch.notifications = { email: !!n.email, telegram: !!n.telegram,
        events: { published: !!e.published, decisions: !!e.decisions, requests: !!e.requests, reminders: !!e.reminders } };
    }
    if (b.security !== undefined) {
      if (!(await can(req.user, 'security.manage'))) throw fail(403, 'Not allowed');
      const s = b.security;
      patch.security = { minPasswordLength: num(s.minPasswordLength, 6, 64, 'Minimum password length'), lockAfterFails: num(s.lockAfterFails, 3, 20, 'Failed attempts before lock'),
        lockMinutes: num(s.lockMinutes, 1, 1440, 'Lock duration'), sessionDays: num(s.sessionDays, 1, 90, 'Session length') };
    }
    if (!Object.keys(patch).length) throw fail(400, 'Nothing to change');
    const out = await updateConfig(patch); const { permissions, ...rest } = out; res.json(rest);
  } catch (e) { next(e); }
};

/* GET /api/config/permissions - the matrix: roles x capabilities (effective values) */
exports.getPermissions = async (req, res, next) => {
  try {
    const c = await getConfig(true);
    const matrix = {};
    for (const r of ROLES) { matrix[r] = {}; for (const cap of Object.keys(CAPS)) matrix[r][cap] = allows(c.permissions, r, cap); }
    res.json({ roles: ROLES.map((r) => ({ id: r, label: ROLE_LABEL[r] })), caps: CAPS, matrix, locked: LOCKED, headAuthorised: HEAD_AUTHORISED,
      defaults: Object.fromEntries(ROLES.map((r) => [r, DEFAULTS[r]])) });
  } catch (e) { next(e); }
};

/* PUT /api/config/permissions { matrix: { role: { cap: bool } } } - stores only differences from the defaults */
exports.putPermissions = async (req, res, next) => {
  try {
    const m = req.body.matrix || {}; const overrides = {};
    for (const r of ROLES) {
      for (const cap of Object.keys(CAPS)) {
        const want = m[r] && m[r][cap];
        if (typeof want !== 'boolean') continue;
        if ((LOCKED[r] || []).includes(cap)) continue;
        const def = (DEFAULTS[r] || []).includes(cap);
        if (want !== def) (overrides[r] = overrides[r] || {})[cap] = want;
      }
    }
    await updateConfig({ permissions: overrides });
    res.json({ ok: true, overrides });
  } catch (e) { next(e); }
};
