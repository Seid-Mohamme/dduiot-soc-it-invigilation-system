/* Department scoping: staff only ever see / change the data of THEIR department.
   The System Administrator may pass ?department=<id> to work on one department (or none = all). */
const asId = (v) => (v && /^\d{1,10}$/.test(String(v)) ? String(v) : null);

/* the department this request works on (null = all, admin only) */
function deptOf(req) {
  if (req.user.role === 'admin') return asId(req.query && req.query.department) || asId(req.body && req.body.dept) || asId(req.body && req.body.department);
  return asId(req.user.dept);
}

/* query filter  { dept: id }  or {} */
function scope(req, field = 'dept') {
  const d = deptOf(req);
  return d ? { [field]: d } : {};
}

/* throws 403 when a document belongs to another department */
function assertSameDept(req, doc, what = 'record') {
  if (req.user.role === 'admin' || !doc) return;
  const d = doc.dept && (doc.dept._id || doc.dept);
  if (d && String(d) !== String(req.user.dept)) {
    const e = new Error(`This ${what} belongs to another department`); e.status = 403; throw e;
  }
}

module.exports = { deptOf, scope, assertSameDept, asId };
