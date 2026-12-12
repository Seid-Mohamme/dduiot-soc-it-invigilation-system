/* Audit trail: who created / modified / approved / published what, and when.
   Mutating API calls are logged AUTOMATICALLY by the route table below (before the response is sent, so it
   also works on serverless); services may add extra entries with logAudit(). */
const AuditLog = require('../models/AuditLog');

async function logAudit({ user, dept, action, entity = '', entityId = '', summary = '', method = '', path = '' }) {
  try {
    await AuditLog.create({
      user: user && (user.id || user._id) || null, userName: (user && user.name) || '', role: (user && user.role) || '',
      dept: dept || (user && user.dept) || null, action, entity, entityId: String(entityId || ''), summary: String(summary).slice(0, 300), method, path,
    });
  } catch (e) { console.error('[AUDIT]', e.message); }
}

/* a department reference may be an id, a populated document or the {id,name,code} payload */
const toId = (v) => { const x = v && (v._id || v.id || v); return x && /^\d{1,10}$/.test(String(x)) ? String(x) : null; };

const L = (b, ...keys) => { for (const k of keys) if (b && b[k]) return b[k]; return ''; };
const ID = '(\\d+)';

/* [method, path regex, entity, action, label(req, responseBody)] */
const RULES = [
  ['POST', /^\/exams$/, 'exam', 'Created exam', (q, b) => L(b, 'courseCode')],
  ['POST', /^\/exams\/import$/, 'exam', 'Imported exam schedule', (q, b) => `${(b && b.imported) || 0} exam(s)`],
  ['PUT', new RegExp(`^/exams/${ID}$`), 'exam', 'Updated exam', (q, b) => L(b, 'courseCode')],
  ['DELETE', new RegExp(`^/exams/${ID}$`), 'exam', 'Deleted exam', () => ''],
  ['DELETE', /^\/exams$/, 'exam', 'Deleted ALL exams', () => ''],
  ['POST', new RegExp(`^/exams/${ID}/cancel$`), 'exam', 'Cancelled exam session', (q, b) => L(b, 'courseCode')],
  ['POST', new RegExp(`^/exams/${ID}/reinstate$`), 'exam', 'Reinstated exam session', (q, b) => L(b, 'courseCode')],
  ['POST', /^\/assignments$/, 'assignment', 'Assigned invigilator', (q, b) => `${(b && b.invigilator && b.invigilator.name) || ''} -> ${(b && b.exam && b.exam.courseCode) || ''}`],
  ['POST', /^\/assignments\/auto$/, 'assignment', 'Automatic assignment', (q, b) => `${(b && b.assigned) || 0} assigned`],
  ['PUT', new RegExp(`^/assignments/${ID}$`), 'assignment', 'Changed / replaced invigilator', (q, b) => `${(b && b.invigilator && b.invigilator.name) || ''}`],
  ['DELETE', new RegExp(`^/assignments/${ID}$`), 'assignment', 'Removed assignment', () => ''],
  ['DELETE', /^\/assignments$/, 'assignment', 'Cleared ALL assignments', () => ''],
  ['PATCH', new RegExp(`^/assignments/${ID}$`), 'assignment', 'Changed assignment status', (q) => q.body && q.body.status],
  ['POST', new RegExp(`^/plans/${ID}/submit$`), 'plan', 'Submitted plan for approval', (q, b) => L(b, 'examType')],
  ['POST', new RegExp(`^/plans/${ID}/approve$`), 'plan', 'Approved plan', (q, b) => L(b, 'examType')],
  ['POST', new RegExp(`^/plans/${ID}/reject$`), 'plan', 'Rejected plan', (q) => q.body && q.body.comment],
  ['POST', new RegExp(`^/plans/${ID}/request-changes$`), 'plan', 'Requested modification of plan', (q) => q.body && q.body.comment],
  ['POST', new RegExp(`^/plans/${ID}/publish$`), 'plan', 'Published plan', (q, b) => L(b, 'examType')],
  ['POST', new RegExp(`^/plans/${ID}/reopen$`), 'plan', 'Re-opened plan as draft', (q, b) => L(b, 'examType')],
  ['POST', new RegExp(`^/requests/${ID}/replace$`), 'request', 'Replaced invigilator (request)', (q, b) => `${(b && b.replacement && b.replacement.name) || ''}`],
  ['POST', new RegExp(`^/requests/${ID}/cancel-exam$`), 'request', 'Cancelled exam from request', () => ''],
  ['POST', new RegExp(`^/requests/${ID}/reject$`), 'request', 'Rejected "cannot attend" request', (q) => q.body && q.body.note],
  ['POST', /^\/requests$/, 'request', 'Invigilator sent "cannot attend" request', (q) => q.body && q.body.category],
  ['POST', /^\/invigilators$/, 'staff', 'Registered staff member', (q, b) => L(b, 'name')],
  ['PUT', new RegExp(`^/invigilators/${ID}$`), 'staff', 'Updated staff member', (q, b) => L(b, 'name')],
  ['DELETE', new RegExp(`^/invigilators/${ID}$`), 'staff', 'Removed staff member', () => ''],
  ['POST', /^\/invigilators\/import$/, 'staff', 'Imported staff', (q, b) => `${(b && b.imported) || 0} staff`],
  ['POST', /^\/auth\/users$/, 'user', 'Created user account', (q, b) => `${L(b, 'email')} (${L(b, 'role')})`],
  ['PUT', new RegExp(`^/auth/users/${ID}$`), 'user', 'Updated user account', (q, b) => `${L(b, 'email')} (${L(b, 'role')})`],
  ['PUT', new RegExp(`^/auth/users/${ID}/password$`), 'user', 'Reset user password', () => ''],
  ['DELETE', new RegExp(`^/auth/users/${ID}$`), 'user', 'Deleted user account', () => ''],
  ['POST', /^\/departments$/, 'department', 'Created department', (q, b) => L(b, 'name')],
  ['PUT', new RegExp(`^/departments/${ID}$`), 'department', 'Updated department', (q, b) => L(b, 'name')],
  ['DELETE', new RegExp(`^/departments/${ID}$`), 'department', 'Deleted department', () => ''],
  ['POST', /^\/courses$/, 'course', 'Created course', (q, b) => L(b, 'code')],
  ['PUT', new RegExp(`^/courses/${ID}$`), 'course', 'Updated course', (q, b) => L(b, 'code')],
  ['DELETE', new RegExp(`^/courses/${ID}$`), 'course', 'Deleted course', () => ''],
  ['POST', /^\/courses\/import$/, 'course', 'Imported courses', (q, b) => `${(b && b.imported) || 0}`],
  ['POST', /^\/rooms$/, 'room', 'Created room', (q, b) => L(b, 'name')],
  ['PUT', new RegExp(`^/rooms/${ID}$`), 'room', 'Updated room', (q, b) => L(b, 'name')],
  ['DELETE', new RegExp(`^/rooms/${ID}$`), 'room', 'Deleted room', () => ''],
  ['POST', /^\/rooms\/import$/, 'room', 'Imported rooms', (q, b) => `${(b && b.imported) || 0}`],
  ['POST', /^\/calendar$/, 'calendar', 'Created academic period', (q, b) => L(b, 'name')],
  ['PUT', new RegExp(`^/calendar/${ID}$`), 'calendar', 'Updated academic period', (q, b) => L(b, 'name')],
  ['DELETE', new RegExp(`^/calendar/${ID}$`), 'calendar', 'Deleted academic period', () => ''],
  ['PUT', /^\/config$/, 'config', 'Changed system configuration', (q) => Object.keys(q.body || {}).join(', ')],
  ['PUT', /^\/config\/permissions$/, 'config', 'Changed role permissions', () => ''],
  ['POST', /^\/backup\/restore$/, 'backup', 'RESTORED database from backup', () => ''],
  ['POST', /^\/missed$/, 'absence', 'Recorded absence', () => ''],
  ['PUT', new RegExp(`^/missed/${ID}/action$`), 'absence', 'Took measure on absence', (q) => q.body && q.body.verdict],
  ['PUT', new RegExp(`^/events/${ID}/respond$`), 'incident', 'Responded to incident report', (q) => q.body && q.body.status],
  ['POST', /^\/events$/, 'incident', 'Filed incident / event report', (q) => q.body && q.body.type],
  ['POST', /^\/duty-reports$/, 'duty', 'Submitted duty report', () => ''],
];

function auditMiddleware(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const rule = RULES.find((r) => r[0] === req.method && r[1].test(req.path));
  if (!rule) return next();
  const original = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 400 || !req.user) return original(body);
    const m = req.path.match(rule[1]);
    const done = logAudit({
      user: req.user, action: rule[3], entity: rule[2],
      entityId: (m && m[1]) || (body && (body._id || body.id)) || '',
      summary: rule[4] ? rule[4](req, body) : '',
      dept: toId(body && body.dept) || toId(req.user.dept) || toId(req.query && req.query.department) || null,
      method: req.method, path: '/api' + req.path,
    });
    done.finally(() => original(body));
    return res;
  };
  next();
}

module.exports = { logAudit, auditMiddleware };
