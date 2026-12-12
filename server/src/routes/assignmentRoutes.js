const router = require('express').Router();
const c = require('../controllers/assignmentController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/', requireAuth, requireCap('assign.view'), c.list);
router.get('/mine', requireAuth, c.mine);                // invigilator: own (published) duties
router.post('/', requireAuth, requireCap('assign.manage'), c.create);
router.post('/auto', requireAuth, requireCap('assign.manage'), c.auto);
router.put('/:id', requireAuth, requireCap('assign.manage'), c.update);
router.patch('/:id', requireAuth, requireCap('assign.manage'), c.setStatus);
router.patch('/:id/confirm', requireAuth, c.confirm);            // invigilator: accept the duty
router.patch('/:id/checkin', requireAuth, c.checkIn);            // invigilator: "I am in the exam room"
router.patch('/:id/confirm-safe', requireAuth, c.confirmSafe);   // invigilator: "exam is running safely"
router.post('/:id/delay', requireAuth, c.delay);                 // invigilator: "I will be late"
router.delete('/', requireAuth, requireCap('assign.manage'), c.removeAll);
router.delete('/:id', requireAuth, requireCap('assign.manage'), c.remove);

module.exports = router;
