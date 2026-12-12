/* In-app notifications.
   audience: staff (Head + Coordinator) | head | admin (Department Head only) | invigilator | user (one account = targetUser) */
const { define, T } = require('../db/orm');
module.exports = define('Notification', 'notifications', {
  audience:         T.str({ enum: ['staff', 'head', 'admin', 'invigilator', 'user'], required: true }),
  targetUser:       T.ref('User', { def: null }),
  link:             T.str({ def: '' }),          // page to open when clicked (e.g. 'requests')
  key:              T.str({ def: '' }),          // de-duplication key for automatic reminders
  targetInvigilator:T.ref('Invigilator', { def: null }),
  dept:             T.ref('Department', { def: null }),
  type:             T.str({ enum: ['absence', 'excuse', 'measure', 'checkin', 'safe', 'feedback', 'info', 'request', 'decision', 'cancel', 'assign', 'event', 'reply', 'reminder'], def: 'info' }),
  title:            T.str({ required: true }),
  body:             T.str({ def: '' }),
  examId:           T.ref('Exam', { def: null }),
  assignmentId:     T.ref('Assignment', { def: null }),
  urgent:           T.bool({ def: false }),
  readBy:           T.idList({ of: 'User' }),    // user ids who have read it
}, { indexes: [['audience', 'dept'], ['key']] });
