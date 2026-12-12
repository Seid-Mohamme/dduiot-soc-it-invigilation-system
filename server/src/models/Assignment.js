const { define, T } = require('../db/orm');
module.exports = define('Assignment', 'assignments', {
  exam:        T.ref('Exam', { required: true }),
  invigilator: T.ref('Invigilator', { required: true }),
  dept:        T.ref('Department', { def: null }),
  delayMinutes:T.int({ def: 0 }),          // reported delay (IN-10)
  delayNote:   T.str({ def: '' }),
  role:        T.str({ enum: ['Instructor', 'Member'], def: 'Member' }),
  status:      T.str({ enum: ['Assigned', 'Accepted', 'Declined'], def: 'Assigned' }),
  checkInAt:         T.date({ def: null }),   // "I am in the exam room"
  runningConfirmedAt:T.date({ def: null }),   // "the exam is running safely"
}, { unique: [['exam', 'invigilator']] });   // one invigilator can appear only once per exam
