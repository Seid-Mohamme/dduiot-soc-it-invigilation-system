/* The invigilation plan of ONE department for ONE examination (type + period).
   Workflow:  Draft -> Pending (submitted) -> Approved | Rejected -> Published */
const { define, T } = require('../db/orm');
module.exports = define('AssignmentPlan', 'assignment_plans', {
  dept:      T.ref('Department', { required: true }),
  examType:  T.str({ required: true }),
  period:    T.str({ def: '' }),
  status:    T.str({ enum: ['Draft', 'Pending', 'Approved', 'Rejected', 'Published'], def: 'Draft' }),
  decisionKind:    T.str({ enum: ['', 'Rejected', 'ModificationRequested'], def: '' }),
  decisionComment: T.str({ def: '' }),
  submittedBy: T.ref('User', { def: null }),
  submittedAt: T.date({ def: null }),
  decidedBy:   T.ref('User', { def: null }),
  decidedAt:   T.date({ def: null }),
  publishedBy: T.ref('User', { def: null }),
  publishedAt: T.date({ def: null }),
  history:     T.json({ arr: true, def: () => [] }),    // [{ at, by, role, action, comment }]
}, { unique: [['dept', 'examType', 'period']] });
