const router = require('express').Router();
const c = require('../controllers/statsController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/stats/summary', requireAuth, requireCap('exam.view', 'plan.view'), c.summary);
router.get('/reports/attendance', requireAuth, requireCap('report.view', 'monitor.view'), c.attendanceReport);
router.post('/sample', requireAuth, requireCap('exam.manage', 'data.io'), c.loadSample);

module.exports = router;
