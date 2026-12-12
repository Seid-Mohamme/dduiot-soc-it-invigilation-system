const router = require('express').Router();
const c = require('../controllers/requestController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.post('/', requireAuth, c.create);                                 // invigilator: "I cannot attend"
router.get('/mine', requireAuth, c.mine);
router.get('/', requireAuth, requireCap('request.manage', 'monitor.view'), c.list);
router.get('/:id/candidates', requireAuth, requireCap('request.manage'), c.candidates);  // free replacements
router.post('/:id/replace', requireAuth, requireCap('request.manage'), c.replace);
router.post('/:id/cancel-exam', requireAuth, requireCap('request.manage'), c.cancelExamSession);
router.post('/:id/reject', requireAuth, requireCap('request.manage'), c.reject);
router.post('/:id/withdraw', requireAuth, c.withdraw);                   // invigilator

module.exports = router;
