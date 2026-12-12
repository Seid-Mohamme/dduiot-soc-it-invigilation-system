const router = require('express').Router();
const c = require('../controllers/dutyReportController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.post('/', requireAuth, c.submit);
router.get('/mine', requireAuth, c.mine);
router.get('/', requireAuth, requireCap('monitor.view'), c.list);

module.exports = router;
