/* Feedback sent by invigilators to the department */
const { define, T } = require('../db/orm');
module.exports = define('Feedback', 'feedback', {
  invigilator: T.ref('Invigilator', { required: true }),
  exam:        T.ref('Exam', { def: null }),
  assignment:  T.ref('Assignment', { def: null }),
  category:    T.str({ enum: ['General', 'Issue', 'Suggestion', 'Other'], def: 'General' }),
  dept:        T.ref('Department', { def: null }),
  message:     T.str({ required: true, trim: true }),
  reply:       T.str({ def: '' }),       // answer from the department
  repliedAt:   T.date({ def: null }),
  repliedBy:   T.ref('User', { def: null }),
});
