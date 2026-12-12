/* Login accounts.
   admin = System Administrator | head = Department Head | coordinator = Exam Coordinator | invigilator = instructor */
const { define, T } = require('../db/orm');
module.exports = define('User', 'users', {
  name:         T.str({ required: true, trim: true }),
  email:        T.str({ required: true, unique: true, lower: true, trim: true }),
  passwordHash: T.str({ required: true }),
  role:         T.str({ enum: ['admin', 'head', 'coordinator', 'invigilator'], def: 'invigilator' }),
  dept:         T.ref('Department', { def: null }),
  invigilator:  T.ref('Invigilator', { def: null }),
  active:       T.bool({ def: true }),
  mustChangePassword: T.bool({ def: false }),   // forced at next login (default / reset passwords)
  failedLogins: T.int({ def: 0 }),              // brute-force protection
  lockUntil:    T.date({ def: null }),
  lastLoginAt:  T.date({ def: null }),
  resetTokenHash: T.str({ def: null }),         // SHA-256 of the emailed reset token (never the token itself)
  resetExpires: T.date({ def: null }),
  resetRequestedAt: T.date({ def: null }),
});
