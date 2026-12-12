const router = require('express').Router();
const c = require('../controllers/evidenceController');
const { requireAuth } = require('../middleware/auth');

router.post('/', requireAuth, c.upload);
router.get('/:id', requireAuth, c.download);
router.delete('/:id', requireAuth, c.remove);

module.exports = router;
