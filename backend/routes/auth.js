const express = require('express');
const router = express.Router();
const { signup, login, getMe } = require('../controllers/authController');
const { verifyToken } = require('../middleware/auth');
const { signupRules, loginRules, validate } = require('../validators');

router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.use(require('express-rate-limit').rateLimit({windowMs: 15*60*1000, limit: 100, standardHeaders: true, legacyHeaders: false}));
router.post('/signup', signupRules, validate, signup);
router.post('/login', loginRules, validate, login);
router.get('/me', verifyToken, getMe);

require('../security').routes(router, verifyToken);
module.exports = router;
