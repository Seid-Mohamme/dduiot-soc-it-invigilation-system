/* "I cannot attend this exam" - sent by an invigilator BEFORE the exam. */
const { define, T } = require('../db/orm');
module.exports = define('AttendanceRequest', 'attendance_requests', {
  dept:         T.ref('Department', { def: null }),
  assignment:   T.ref('Assignment', { required: true }),
  exam:         T.ref('Exam', { required: true }),
  invigilator:  T.ref('Invigilator', { required: true }),
  category:     T.str({ enum: ['Illness', 'Family emergency', 'Official duty', 'Travel / transport', 'Other'], def: 'Other' }),
  reason:       T.str({ required: true, trim: true }),
  evidence:     T.idList({ of: 'Attachment' }),
  late:         T.bool({ def: false }),                        // sent less than 24 h before the exam
  status:       T.str({ enum: ['Pending', 'Replaced', 'ExamCancelled', 'Rejected', 'Withdrawn'], def: 'Pending' }),
  decisionNote: T.str({ def: '' }),
  decidedBy:    T.ref('User', { def: null }),
  decidedAt:    T.date({ def: null }),
  replacement:  T.ref('Invigilator', { def: null }),
}, { indexes: [['assignment', 'status']] });
