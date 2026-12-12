/* Who did what, when - created / modified / approved / published ... */
const { define, T } = require('../db/orm');
module.exports = define('AuditLog', 'audit_logs', {
  at:       T.date({ def: () => new Date(), index: true }),
  user:     T.ref('User', { def: null }),
  userName: T.str({ def: '' }),
  role:     T.str({ def: '' }),
  dept:     T.ref('Department', { def: null }),
  action:   T.str({ required: true }),         // e.g. "Created exam"
  entity:   T.str({ def: '' }),                // exam | assignment | plan | user | department | ...
  entityId: T.str({ def: '' }),
  summary:  T.str({ def: '' }),
  method:   T.str({ def: '' }),
  path:     T.str({ def: '' }),
}, { timestamps: false });
