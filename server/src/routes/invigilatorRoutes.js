const router = require('express').Router();
const c = require('../controllers/invigilatorController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/', requireAuth, requireCap('staff.view', 'assign.view'), c.list);
router.get('/me', requireAuth, c.me);                                   // my own record + unavailable days
router.put('/me/reminders', requireAuth, c.setReminders);                  // when do I want reminders
router.post('/me/unavailable', requireAuth, c.addUnavailable);          // "I am not available on this date"
router.delete('/me/unavailable/:date', requireAuth, c.removeUnavailable);
router.post('/', requireAuth, requireCap('staff.manage'), c.create);
router.post('/sync-logins', requireAuth, requireCap('staff.manage'), c.syncLogins);   // create the missing logins
router.post('/import', requireAuth, requireCap('staff.manage', 'data.io'), c.importInvigilators);
router.put('/:id', requireAuth, requireCap('staff.manage'), c.update);
router.delete('/', requireAuth, requireCap('staff.manage'), c.removeAll);
router.delete('/:id', requireAuth, requireCap('staff.manage'), c.remove);

module.exports = router;
