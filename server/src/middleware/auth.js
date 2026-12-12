/* JWT authentication + capability checks */
const jwt = require('jsonwebtoken');
const { can } = require('../services/configService');

/* In production JWT_SECRET is mandatory (app.js answers 503 until it is set).
   The fallback below exists ONLY for local development. */
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-do-not-use-in-production';

const signToken = (user, sessionDays = 7) => jwt.sign(
  {
    id: user._id || user.id,
    role: user.role,
    name: (user.invigilator && user.invigilator.name) || user.name,
    dept: user.dept ? String(user.dept._id || user.dept) : null,          // the department the account belongs to
    /* user.invigilator can be a raw ObjectId OR a populated document */
    invigilatorId: user.invigilator ? (user.invigilator._id || user.invigilator) : null,
  },
  JWT_SECRET,
  { expiresIn: `${Math.max(1, Number(sessionDays) || 7)}d` }
);

/* every logged-in user */
function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Please login first' });
  try { req.user = jwt.verify(token, JWT_SECRET); }
  catch { return res.status(401).json({ message: 'Session expired - please login again' }); }
  next();
}

/* requireCap('assign.manage') or requireCap('exam.view', 'assign.view') = ANY of the listed capabilities */
const requireCap = (...caps) => async (req, res, next) => {
  try {
    if (!req.user) return res.status(401).json({ message: 'Please login first' });
    for (const c of caps) if (await can(req.user, c)) return next();
    return res.status(403).json({ message: 'Your role is not allowed to do this' });
  } catch (e) { next(e); }
};

/* role shortcuts used by controllers */
const isStaffRole = (r) => r === 'head' || r === 'coordinator';

module.exports = { signToken, requireAuth, requireCap, isStaffRole, JWT_SECRET };
