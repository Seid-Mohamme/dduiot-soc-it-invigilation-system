const router = require('express').Router();
const c = require('../controllers/telegramController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/settings', requireAuth, requireCap('notif.config', 'telegram.send'), c.getSettings);
router.put('/settings', requireAuth, requireCap('notif.config'), c.saveSettings);
router.post('/test', requireAuth, requireCap('notif.config'), c.test);
router.post('/send-text', requireAuth, requireCap('telegram.send'), c.sendText);
router.post('/send-file', requireAuth, requireCap('telegram.send'), c.sendFile);

module.exports = router;
