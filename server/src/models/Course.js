const { define, T } = require('../db/orm');
module.exports = define('Course', 'courses', {
  dept:        T.ref('Department', { required: true }),
  code:        T.str({ required: true, upper: true, trim: true }),
  title:       T.str({ required: true, trim: true }),
  creditHours: T.num({ def: 3, min: 0 }),
  instructor:  T.ref('Invigilator', { def: null }),
  instructorName: T.str({ def: '' }),
  enrollment:  T.int({ def: 0, min: 0 }),
  batch:       T.str({ def: '' }),
  active:      T.bool({ def: true }),
}, { unique: [['dept', 'code']] });
