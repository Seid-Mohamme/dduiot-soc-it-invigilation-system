/* "Examination supervision completion report" submitted by an invigilator after the exam */
const { define, T } = require('../db/orm');
module.exports = define('DutyReport', 'duty_reports', {
  assignment:  T.ref('Assignment', { required: true, unique: true }),
  exam:        T.ref('Exam', { required: true }),
  invigilator: T.ref('Invigilator', { required: true }),
  dept:        T.ref('Department', { def: null }),
  studentsPresent: T.int({ def: 0, min: 0 }),
  studentsAbsent:  T.int({ def: 0, min: 0 }),
  booklets:        T.int({ def: 0, min: 0 }),     // answer booklets collected
  startedOnTime:   T.bool({ def: true }),
  incidents:       T.str({ def: '' }),
  remarks:         T.str({ def: '' }),
});
