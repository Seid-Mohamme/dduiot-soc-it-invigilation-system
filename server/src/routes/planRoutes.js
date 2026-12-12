const router = require('express').Router();
const c = require('../controllers/planController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/', requireAuth, requireCap('plan.view'), c.list);
router.get('/:id', requireAuth, requireCap('plan.view'), c.get);
router.post('/:id/submit', requireAuth, requireCap('plan.submit'), c.submit);               // coordinator -> head
router.post('/:id/reopen', requireAuth, requireCap('plan.submit'), c.reopen);
router.post('/:id/approve', requireAuth, requireCap('plan.review'), c.approve);             // Department Head
router.post('/:id/reject', requireAuth, requireCap('plan.review'), c.reject);
router.post('/:id/request-changes', requireAuth, requireCap('plan.review'), c.requestChanges);
router.post('/:id/publish', requireAuth, requireCap('plan.publish'), c.publish);            // coordinator

module.exports = router;
