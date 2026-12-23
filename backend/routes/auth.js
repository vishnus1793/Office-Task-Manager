const express = require('express');
const router = express.Router();
const { getMe } = require('../controllers/authController');
const { verifyToken } = require('../middleware/auth');


router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.use(require('express-rate-limit').rateLimit({windowMs: 15*60*1000, limit: 300, standardHeaders: true, legacyHeaders: false}));


router.get('/me', verifyToken, getMe);

require('../security/qr').routes(router);
module.exports = router;
