const router = require('express').Router();
const c = require('../controllers/feedbackController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.post('/', requireAuth, c.submit);                                          // invigilator
router.get('/mine', requireAuth, c.mine);
router.get('/', requireAuth, requireCap('feedback.reply', 'monitor.view'), c.list);
router.put('/:id/reply', requireAuth, requireCap('feedback.reply'), c.reply);

module.exports = router;
