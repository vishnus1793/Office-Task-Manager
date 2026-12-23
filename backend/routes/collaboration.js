const router = require('express').Router();
const { DataTypes, Op } = require('sequelize');
const { sequelize, User, Project, ProjectMember, Task } = require('../models');
const { verifyToken } = require('../middleware/auth');
const Request = sequelize.define('AssignmentRequest', {
 id: {type:DataTypes.UUID, primaryKey:true, defaultValue:DataTypes.UUIDV4},
 senderId:{type:DataTypes.UUID,allowNull:false}, recipientId:{type:DataTypes.UUID,allowNull:false},
 projectId:{type:DataTypes.UUID,allowNull:false}, taskId:DataTypes.UUID,
 status:{type:DataTypes.STRING,defaultValue:'pending',allowNull:false}
}, {tableName:'assignment_requests'});
const wrap = f => (req,res,next)=>f(req,res).catch(next);
const member = (userId,projectId,transaction)=>ProjectMember.findOne({where:{userId,projectId},transaction});
async function send(senderId,recipientId,projectId,taskId=null,transaction){
 return Request.create({senderId,recipientId,projectId,taskId},{transaction});
}
router.use(verifyToken);
router.get('/people',wrap(async(req,res)=>res.json({people:await User.findAll({attributes:['id','name','email','avatar'],order:[['name','ASC']]})})));
router.get('/requests',wrap(async(req,res)=>{
 const requests=await Request.findAll({where:{[Op.or]:[{senderId:req.user.id},{recipientId:req.user.id}]},order:[['createdAt','DESC']]});
 res.json({requests:await Promise.all(requests.map(async r=>({...r.toJSON(),projectName:(await Project.findByPk(r.projectId))?.name,taskTitle:r.taskId?(await Task.findByPk(r.taskId))?.title:null,senderName:(await User.findByPk(r.senderId))?.name,recipientName:(await User.findByPk(r.recipientId))?.name})))});
}));
router.post('/requests',wrap(async(req,res)=>{
 const {recipientId,projectId,taskId}=req.body;
 if(recipientId===req.user.id||!await User.findByPk(recipientId)||!await member(req.user.id,projectId))return res.status(400).json({message:'Invalid recipient or project access.'});
 if(taskId&&!await Task.findOne({where:{id:taskId,projectId}}))return res.sendStatus(404);
 if(!taskId&&await member(recipientId,projectId))return res.status(409).json({message:'Already collaborating.'});
 res.status(201).json({request:await send(req.user.id,recipientId,projectId,taskId)});
}));
router.post('/requests/:id/respond',wrap(async(req,res)=>{
 const {accept}=req.body;if(typeof accept!=='boolean')return res.sendStatus(400);
 const result=await sequelize.transaction(async t=>{
 const r=await Request.findOne({where:{id:req.params.id,recipientId:req.user.id,status:'pending'},transaction:t,lock:t.LOCK.UPDATE});
 if(!r)return null;
 if(accept){if(!await member(r.senderId,r.projectId,t)||!await Project.findByPk(r.projectId,{transaction:t}))return null;
 const task=r.taskId?await Task.findOne({where:{id:r.taskId,projectId:r.projectId},transaction:t,lock:t.LOCK.UPDATE}):null;
 if(r.taskId&&!task)return null;
 await ProjectMember.findOrCreate({where:{userId:req.user.id,projectId:r.projectId},transaction:t});
 if(task)await task.update({assignedTo:req.user.id},{transaction:t});}
 return r.update({status:accept?'accepted':'declined'},{transaction:t});
 });if(!result)return res.status(409).json({message:'Request unavailable.'});res.json({request:result});
}));
module.exports={router,send};
