const router = require('express').Router();
const c = require('../controllers/eventController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.get('/', requireAuth, c.list);                                           // scoped inside (staff: department, invigilator: own)
router.post('/', requireAuth, c.create);                                        // coordinator / head / invigilator
router.put('/:id/respond', requireAuth, requireCap('incident.review'), c.respond);   // Department Head
router.delete('/:id', requireAuth, requireCap('incident.review'), c.remove);

module.exports = router;
