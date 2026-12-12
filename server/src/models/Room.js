/* Examination room. dept = null means a shared room usable by every department. */
const { define, T } = require('../db/orm');
module.exports = define('Room', 'rooms', {
  dept:     T.ref('Department', { def: null }),
  name:     T.str({ required: true, trim: true }),
  location: T.str({ def: '', trim: true }),     // building / block / floor
  capacity: T.int({ def: 0, min: 0 }),
  active:   T.bool({ def: true }),
}, { unique: [['dept', 'name']] });
