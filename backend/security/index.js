const crypto = require('node:crypto');
const { sequelize, User } = require('../models');
const { QueryTypes } = require('sequelize');
const { authenticator } = require('otplib');
authenticator.options = { window: 0 }; 
const QR = require('qrcode');
const web = require('@simplewebauthn/server');
const origin = process.env.FRONTEND_URL || 'http://localhost:3001';
const rpID = new URL(origin).hostname;
const key = () => { if(!/^[a-fA-F0-9]{64}$/.test(process.env.MFA_ENCRYPTION_KEY || '')) throw Error('Set MFA_ENCRYPTION_KEY to 64 hex characters'); const k = Buffer.from(process.env.MFA_ENCRYPTION_KEY || '', 'hex'); if(k.length !== 32) throw Error('Set MFA_ENCRYPTION_KEY to 64 hex characters'); return k; };
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const random = () => crypto.randomBytes(32).toString('hex');
const query = (sql, bind=[], transaction) => sequelize.query(sql,{bind,transaction,type:QueryTypes.SELECT});
const exec = (sql,bind=[],transaction) => sequelize.query(sql,{bind,transaction});
const encrypt = s => { const iv=crypto.randomBytes(12), c=crypto.createCipheriv('aes-256-gcm',key(),iv); return [iv,c.update(s,'utf8'),c.final(),c.getAuthTag()].map(b=>b.toString('hex')).join(':'); };
const decrypt = s => { const [iv,a,b,tag]=s.split(':').map(x=>Buffer.from(x,'hex')); const d=crypto.createDecipheriv('aes-256-gcm',key(),iv); d.setAuthTag(tag); return Buffer.concat([d.update(a),d.update(b),d.final()]).toString(); };
async function migrate(){ key(); await sequelize.transaction(async t=>{for(const sql of [
'CREATE TABLE IF NOT EXISTS auth_mfa (user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, secret text NOT NULL, last_step bigint NOT NULL DEFAULT -1)',
'CREATE TABLE IF NOT EXISTS auth_passkeys (id text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, public_key text NOT NULL, counter bigint NOT NULL, transports jsonb NOT NULL)',
'CREATE TABLE IF NOT EXISTS auth_challenges (id text PRIMARY KEY, user_id uuid REFERENCES users(id) ON DELETE CASCADE, purpose text NOT NULL, payload text NOT NULL, expires timestamptz NOT NULL)',
'CREATE TABLE IF NOT EXISTS auth_recovery (user_id uuid REFERENCES users(id) ON DELETE CASCADE, digest text NOT NULL, PRIMARY KEY(user_id,digest))']) await exec(sql,[],t);}); }
async function challenge(uid,purpose,payload){const id=random(); await exec('DELETE FROM auth_challenges WHERE expires < now()'); await exec("INSERT INTO auth_challenges VALUES ($1,$2,$3,$4,now()+interval '5 minutes')",[hash(id),uid,purpose,payload]); return id;}
async function consume(id,purpose,uid=null){if(typeof id!=='string') return; return (await query('DELETE FROM auth_challenges WHERE id=$1 AND purpose=$2 AND expires>now() AND ($3::uuid IS NULL OR user_id=$3) RETURNING *',[hash(id),purpose,uid]))[0];}
const mfa = async uid => (await query('SELECT * FROM auth_mfa WHERE user_id=$1',[uid]))[0];
const passkeys = uid => query('SELECT * FROM auth_passkeys WHERE user_id=$1',[uid]);
const fail = res => res.status(400).json({message:'Verification failed or expired. Try again.'});
const session = (res,user) => res.json({token:require('../controllers/authController').generateToken(user),user:user.toSafeJSON()});
async function verifyFactor(uid,code){if(typeof code!=='string')return false; return sequelize.transaction(async t=>{const row=(await query('SELECT * FROM auth_mfa WHERE user_id=$1 FOR UPDATE',[uid],t))[0]; if(!row)return false; const step=Math.floor(Date.now()/30000); if(/^\d{6}$/.test(code)&&step>Number(row.last_step)&&authenticator.check(code,decrypt(row.secret))){await exec('UPDATE auth_mfa SET last_step=$2 WHERE user_id=$1',[uid,step],t);return true;} return (await query('DELETE FROM auth_recovery WHERE user_id=$1 AND digest=$2 RETURNING digest',[uid,hash(code.trim().toLowerCase())],t)).length===1;});}
async function reauth(req){return typeof req.body.password==='string' && await req.user.comparePassword(req.body.password) && (!(await mfa(req.user.id)) || await verifyFactor(req.user.id,req.body.code));}
function routes(router,auth){const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
router.post('/mfa/login',wrap(async(req,res)=>{const c=await consume(req.body.ticket,'login');if(!c||!await verifyFactor(c.user_id,req.body.code))return fail(res);const u=await User.findByPk(c.user_id);if(!u)return fail(res);session(res,u);}));
router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.get('/security',auth,wrap(async(req,res)=>res.json({totp:!!await mfa(req.user.id),passkeys:(await passkeys(req.user.id)).map(x=>({id:x.id})),recoveryCount:Number((await query('SELECT count(*) FROM auth_recovery WHERE user_id=$1',[req.user.id]))[0].count)})));
router.post('/totp/setup',auth,wrap(async(req,res)=>{if(await mfa(req.user.id)||!await reauth(req))return fail(res);const secret=authenticator.generateSecret();const ticket=await challenge(req.user.id,'totp',encrypt(secret));res.json({ticket,secret,qr:await QR.toDataURL(authenticator.keyuri(req.user.email,'Taskflow',secret))});}));
router.post('/totp/confirm',auth,wrap(async(req,res)=>{const c=await consume(req.body.ticket,'totp',req.user.id);if(!c||typeof req.body.code!=='string'||!authenticator.check(req.body.code,decrypt(c.payload)))return fail(res);const codes=Array.from({length:10},()=>crypto.randomBytes(16).toString('hex'));await sequelize.transaction(async t=>{await exec('INSERT INTO auth_mfa(user_id,secret,last_step) VALUES ($1,$2,$3)',[req.user.id,c.payload,Math.floor(Date.now()/30000)],t);for(const code of codes)await exec('INSERT INTO auth_recovery VALUES ($1,$2)',[req.user.id,hash(code)],t);});res.json({codes});}));
router.post('/passkey/register/options',auth,wrap(async(req,res)=>{if(!await reauth(req))return fail(res);const options=await web.generateRegistrationOptions({rpName:'Taskflow',rpID,userName:req.user.email,userID:Buffer.from(req.user.id),attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'},excludeCredentials:(await passkeys(req.user.id)).map(x=>({id:x.id,transports:x.transports}))});res.json({options,ticket:await challenge(req.user.id,'register',options.challenge)});}));
router.post('/passkey/register/verify',auth,wrap(async(req,res)=>{const c=await consume(req.body.ticket,'register',req.user.id);if(!c)return fail(res);let result;try{result=await web.verifyRegistrationResponse({response:req.body.response,expectedChallenge:c.payload,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true});}catch{return fail(res);}if(!result.verified)return fail(res);const k=result.registrationInfo.credential;await exec('INSERT INTO auth_passkeys VALUES ($1,$2,$3,$4,$5)',[k.id,req.user.id,Buffer.from(k.publicKey).toString('base64'),k.counter,JSON.stringify(k.transports||[])]);res.json({ok:true});}));
router.post('/passkey/login/options',wrap(async(req,res)=>{const options=await web.generateAuthenticationOptions({rpID,userVerification:'required'});res.json({options,ticket:await challenge(null,'passkey',options.challenge)});}));
router.post('/passkey/login/verify',wrap(async(req,res)=>{const c=await consume(req.body.ticket,'passkey');if(!c||typeof req.body.response?.id!=='string')return fail(res);const uid=await sequelize.transaction(async t=>{const k=(await query('SELECT * FROM auth_passkeys WHERE id=$1 FOR UPDATE',[req.body.response.id],t))[0];if(!k)return null;let result;try{result=await web.verifyAuthenticationResponse({response:req.body.response,expectedChallenge:c.payload,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,credential:{id:k.id,publicKey:Buffer.from(k.public_key,'base64'),counter:Number(k.counter),transports:k.transports}});}catch{return null;}if(!result.verified)return null;const handle=req.body.response.response?.userHandle;if(handle && handle!==Buffer.from(k.user_id).toString('base64url'))return null;await exec('UPDATE auth_passkeys SET counter=$2 WHERE id=$1',[k.id,result.authenticationInfo.newCounter],t);return k.user_id;});if(!uid)return fail(res);const u=await User.findByPk(uid);if(!u)return fail(res);session(res,u);}));
router.post('/passkey/remove',auth,wrap(async(req,res)=>{if(!await reauth(req))return fail(res);await exec('DELETE FROM auth_passkeys WHERE user_id=$1 AND id=$2',[req.user.id,req.body.id]);res.json({ok:true});}));
}
module.exports={migrate,routes,mfa,challenge};
