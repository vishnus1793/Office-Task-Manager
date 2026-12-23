const crypto=require('node:crypto');
const QR=require('qrcode');
const {sequelize,User}=require('../models');
const {QueryTypes}=require('sequelize');
const random=()=>crypto.randomBytes(32).toString('hex');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const valid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const query=(sql,bind=[])=>sequelize.query(sql,{bind,type:QueryTypes.SELECT});
const origin=new URL(process.env.FRONTEND_URL||'http://localhost:3001').origin;
async function migrate(){await sequelize.query('CREATE TABLE IF NOT EXISTS qr_sessions (scan text PRIMARY KEY, poll text UNIQUE NOT NULL, user_id uuid REFERENCES users(id) ON DELETE CASCADE, expires timestamptz NOT NULL)');await sequelize.query('CREATE TABLE IF NOT EXISTS qr_devices (digest text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE)');}
function routes(router){const wrap=f=>(req,res,next)=>f(req,res).catch(next);
 router.post('/qr/start',wrap(async(req,res)=>{const scan=random(),poll=random();await sequelize.query('DELETE FROM qr_sessions WHERE expires<now()');await sequelize.query("INSERT INTO qr_sessions VALUES ($1,$2,NULL,now()+interval '2 minutes')",{bind:[hash(scan),hash(poll)]});res.json({poll,qr:await QR.toDataURL(origin+'/scan#'+scan),expiresIn:120});}));
 router.post('/qr/scan',wrap(async(req,res)=>{const {scan,device}=req.body;if(!valid(scan)||!valid(device))return res.sendStatus(400);const rows=await query('UPDATE qr_sessions SET user_id=(SELECT user_id FROM qr_devices WHERE digest=$2) WHERE scan=$1 AND expires>now() AND user_id IS NULL AND EXISTS(SELECT 1 FROM qr_devices WHERE digest=$2) RETURNING user_id',[hash(scan),hash(device)]);if(!rows.length)return res.status(400).json({message:'Unknown device or expired QR.'});res.json({ok:true});}));
 router.post('/qr/poll',wrap(async(req,res)=>{if(!valid(req.body.poll))return res.sendStatus(400);const rows=await query('DELETE FROM qr_sessions WHERE poll=$1 AND expires>now() AND user_id IS NOT NULL RETURNING user_id',[hash(req.body.poll)]);if(!rows.length)return res.json({pending:true});const user=await User.findByPk(rows[0].user_id);if(!user)return res.sendStatus(400);res.json({token:require('../controllers/authController').generateToken(user),user:user.toSafeJSON()});}));
}
module.exports={migrate,routes};
