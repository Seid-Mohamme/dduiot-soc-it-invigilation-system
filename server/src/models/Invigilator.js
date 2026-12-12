/* Staff record. One login account (User) is created automatically for every invigilator.
   THIS is the one place where the person's name lives - the login shows the same name. */
const { define, T } = require('../db/orm');
module.exports = define('Invigilator', 'invigilators', {
  name:       T.str({ required: true, trim: true }),
  staffId:    T.str({ required: true, unique: true, trim: true }),
  department: T.str({ def: '' }),                       // academic unit / specialization label (e.g. CSE)
  dept:       T.ref('Department', { def: null }),
  email:      T.str({ def: '' }),
  phone:      T.str({ def: '' }),
  maxLoad:    T.int({ def: 4, min: 1 }),
  active:     T.bool({ def: true }),
  /* when this person wants reminders: days before the exam (0 = morning of the exam) and by e-mail too? */
  reminders:  T.json({ def: () => ({ daysBefore: [1, 0], email: true }) }),
  /* days the invigilator told the department they are NOT available: [{ date, reason }] */
  unavailable: T.json({ arr: true, def: () => [] }),
});
