const router = require('express').Router();
const c = require('../controllers/briefController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/', requireAuth, requireCap('monitor.view', 'exam.view'), c.get);
router.post('/send', requireAuth, requireCap('notify.send'), c.send);
router.post('/remind', requireAuth, requireCap('notify.send'), c.remind);

module.exports = router;
