/* A department / academic unit (e.g. School of Computing -> Information Technology).
   Every exam, staff member, assignment and user account belongs to ONE department. */
const { define, T } = require('../db/orm');
module.exports = define('Department', 'departments', {
  name:        T.str({ required: true, unique: true, trim: true }),
  code:        T.str({ required: true, unique: true, upper: true, trim: true }),
  school:      T.str({ def: '', trim: true }),          // school / faculty it belongs to
  description: T.str({ def: '' }),
  active:      T.bool({ def: true }),
  /* "The Department Head should not modify assignments unless explicitly authorized":
     the System Administrator can switch this on per department. */
  allowHeadModify: T.bool({ def: false }),
});
