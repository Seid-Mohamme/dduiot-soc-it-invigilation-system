const router = require('express').Router();
const c = require('../controllers/authController');
const { requireAuth, requireCap } = require('../middleware/auth');

router.post('/login', c.login);                 // public
router.post('/forgot', c.forgotPassword);       // public: email a reset link
router.post('/reset', c.resetWithToken);        // public: set a new password from the link
router.get('/setup-status', c.setupStatus);     // public: is the first System Administrator still missing?
router.post('/setup', c.setup);                 // public, only while no administrator exists
router.get('/me', requireAuth, c.me);
router.get('/staff', requireAuth, requireCap('exam.view', 'plan.view'), c.listStaff);
router.put('/password', requireAuth, c.changePassword);   // change my own password

/* System Administrator */
router.get('/users', requireAuth, requireCap('users.manage'), c.listUsers);
router.post('/users', requireAuth, requireCap('users.manage'), c.createUser);
router.put('/users/:id', requireAuth, requireCap('users.manage'), c.updateUser);
router.put('/users/:id/password', requireAuth, requireCap('users.manage'), c.resetPassword);
router.delete('/users/:id', requireAuth, requireCap('users.manage'), c.removeUser);

module.exports = router;
