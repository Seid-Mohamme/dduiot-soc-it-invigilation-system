/* One row (key 'main') holding every system-wide setting */
const { define, T } = require('../db/orm');
module.exports = define('SystemConfig', 'system_config', {
  key: T.str({ unique: true, def: 'main' }),
  examTypes: T.json({ def: () => ['Mid', 'Final', 'Supplementary', 'Other'] }),
  assignment: T.json({ def: () => ({
    defaultMaxLoad: 4,
    minGapMinutes: 0,          // minimum rest between two duties of one person (same day)
    requireApproval: true,     // plans must be approved by the Department Head before publishing
    maxDutiesPerDay: 3,
  }) }),
  notifications: T.json({ def: () => ({
    email: true,               // master switch for e-mails (needs SMTP variables)
    telegram: true,
    events: { published: true, decisions: true, requests: true, reminders: true },
  }) }),
  security: T.json({ def: () => ({ minPasswordLength: 8, lockAfterFails: 5, lockMinutes: 15, sessionDays: 7 }) }),
  /* role -> { capability: true|false } overrides of the default permission matrix */
  permissions: T.json({ def: () => ({}) }),
});
