/* A recorded absence: the coordinator marks an assignment as "missed invigilation", the invigilator
   submits WHY (excuse), and the Department Head takes the final measure. */
const { define, T } = require('../db/orm');
module.exports = define('MissedInvigilation', 'missed_invigilations', {
  dept:         T.ref('Department', { def: null }),
  assignment:   T.ref('Assignment', { required: true, unique: true }),
  exam:         T.ref('Exam', { required: true }),
  invigilator:  T.ref('Invigilator', { required: true }),
  note:         T.str({ def: '' }),                 // why the coordinator recorded it
  reportedBy:   T.ref('User', { def: null }),
  excuseText:   T.str({ def: '' }),                 // the invigilator's reason
  excuseAt:     T.date({ def: null }),
  excuseCategory: T.str({ def: '' }),
  evidence:     T.idList({ of: 'Attachment' }),     // uploaded proof
  verdict:      T.str({ enum: ['', 'Excused', 'Not excused'], def: '' }),   // Department Head's judgement
  actionTaken:  T.str({ def: '' }),                 // measure taken by the Department Head
  actionAt:     T.date({ def: null }),
  actionBy:     T.ref('User', { def: null }),
  status:       T.str({ enum: ['Open', 'Explained', 'Closed'], def: 'Open' }),
});
