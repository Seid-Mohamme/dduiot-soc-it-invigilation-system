const { define, T } = require('../db/orm');
const { BATCHES } = require('../utils/batches');
const Exam = define('Exam', 'exams', {
  courseCode:   T.str({ required: true, upper: true, trim: true }),
  courseTitle:  T.str({ def: '' }),
  section:      T.str({ def: '' }),
  batch:        T.str({ def: '', enum: [...BATCHES, ''] }),
  examType:     T.str({ def: 'Final', trim: true }),    // validated against the configured exam types
  period:       T.str({ def: '' }),                     // academic period name (Academic Calendar)
  dept:         T.ref('Department', { def: null }),
  plan:         T.ref('AssignmentPlan', { def: null }),
  date:         T.str({ required: true }),              // YYYY-MM-DD
  startTime:    T.str({ required: true }),              // HH:MM (24h)
  endTime:      T.str({ required: true }),              // HH:MM (24h)
  venue:        T.str({ def: '' }),
  studentsCount:T.int({ def: 0 }),
  requiredInvigilators: T.int({ def: 1, min: 1 }),
  status:       T.str({ enum: ['Scheduled', 'Cancelled'], def: 'Scheduled' }),
  cancelReason: T.str({ def: '' }),
  cancelledAt:  T.date({ def: null }),
  coordinator:  T.ref('User', { def: null }),           // who coordinates this exam
}, { indexes: [['dept', 'date']] });
Exam.BATCHES = BATCHES;
module.exports = Exam;
