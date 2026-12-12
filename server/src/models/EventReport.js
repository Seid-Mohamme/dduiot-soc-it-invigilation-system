/* Exam-day event report: the Exam Coordinator informs the Department Head about anything that happened. */
const { define, T } = require('../db/orm');
module.exports = define('EventReport', 'event_reports', {
  dept:        T.ref('Department', { def: null }),
  exam:        T.ref('Exam', { def: null }),
  type:        T.str({ enum: ['Late start', 'Cheating / malpractice', 'Disruption', 'Shortage of materials', 'Invigilator problem', 'Venue / facility problem', 'Medical emergency', 'Power / technical problem', 'Other'], def: 'Other' }),
  severity:    T.str({ enum: ['Low', 'Medium', 'High', 'Critical'], def: 'Medium' }),
  description: T.str({ required: true, trim: true }),
  evidence:    T.idList({ of: 'Attachment' }),
  reportedBy:  T.ref('User', { required: true }),
  status:      T.str({ enum: ['Open', 'Acknowledged', 'Resolved'], def: 'Open' }),
  response:    T.str({ def: '' }),          // the Department Head's decision / action
  respondedBy: T.ref('User', { def: null }),
  respondedAt: T.date({ def: null }),
});
