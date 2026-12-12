const router = require('express').Router();
const c = require('../controllers/missedController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/', requireAuth, requireCap('monitor.view', 'absence.review'), c.list);   // absence records of my department
router.post('/', requireAuth, requireCap('monitor.manage'), c.record);               // coordinator records an absence
router.get('/mine', requireAuth, c.mine);                // invigilator: own records
router.post('/:id/excuse', requireAuth, c.excuse);       // invigilator: why they missed (with evidence)
router.put('/:id/action', requireAuth, requireCap('absence.review'), c.takeAction);  // Department Head measure
router.delete('/:id', requireAuth, requireCap('absence.review'), c.remove);

module.exports = router;
