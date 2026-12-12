/* Academic calendar entry: academic year + semester + its examination periods */
const { define, T } = require('../db/orm');
module.exports = define('AcademicPeriod', 'academic_periods', {
  name:         T.str({ required: true, unique: true, trim: true }),   // e.g. "2018 E.C - Semester I"
  academicYear: T.str({ required: true, trim: true }),
  semester:     T.str({ def: '', trim: true }),
  startDate:    T.str({ def: '' }),
  endDate:      T.str({ def: '' }),
  examPeriods:  T.json({ arr: true, def: () => [] }),                  // [{ type, startDate, endDate }]
  active:       T.bool({ def: false }),                                // the current period (new exams default to it)
});
