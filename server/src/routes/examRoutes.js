const router = require('express').Router();
const c = require('../controllers/examController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/', requireAuth, requireCap('exam.view'), c.list);
router.post('/', requireAuth, requireCap('exam.manage'), c.create);
router.post('/import', requireAuth, requireCap('exam.manage', 'data.io'), c.importExams);
router.put('/:id', requireAuth, requireCap('exam.manage'), c.update);
router.post('/:id/cancel', requireAuth, requireCap('exam.manage'), c.cancel);
router.post('/:id/reinstate', requireAuth, requireCap('exam.manage'), c.reinstate);
router.delete('/', requireAuth, requireCap('exam.manage'), c.removeAll);
router.delete('/:id', requireAuth, requireCap('exam.manage'), c.remove);

module.exports = router;
