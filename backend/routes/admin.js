const express = require('express');
const crypto = require('node:crypto');
const { Op } = require('sequelize');
const { sequelize, User, Project, ProjectMember } = require('../models');
const { verifyToken, checkRole } = require('../middleware/auth');
const { rateLimit } = require('express-rate-limit');

const router = express.Router();
const wrap = handler => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
router.use(verifyToken, checkRole('admin'));
router.use((req,res,next) => { res.set('Cache-Control', 'no-store'); next(); });
router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 80, standardHeaders: true, legacyHeaders: false }));

const safeUser = user => ({ id: user.id, name: user.name, email: user.email, role: user.role, avatar: user.avatar });
const createPassword = () => crypto.randomBytes(24).toString('base64url') + '!7';

router.get('/members', wrap(async (req, res) => {
  const users = await User.findAll({
    attributes: ['id','name','email','role','avatar','createdAt'],
    order: [['createdAt','DESC']],
    limit: 500,
  });
  const links = await ProjectMember.findAll({
    attributes: ['userId','projectId','role'],
    include: [{ model: Project, as: 'project', attributes: ['id','name'] }],
  });
  res.json({ members: users.map(u => ({ ...u.toJSON(), projects: links.filter(m => m.userId === u.id)
    .map(m => ({ projectId: m.projectId, name: m.project?.name, role: m.role })) })) });
}));

router.get('/projects', wrap(async (req,res) => {
  const projects = await Project.findAll({ attributes: ['id','name'], order: [['name','ASC']], limit: 500 });
  res.json({ projects });
}));

// Creates a normal member account. The password is generated server-side and returned exactly once.
router.post('/members', wrap(async (req,res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const projectId = req.body?.projectId || null;
  if (name.length < 2 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
    return res.status(400).json({ message: 'Provide a valid name and email address.' });
  }
  if (projectId && !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(projectId)) {
    return res.status(400).json({ message: 'Invalid project.' });
  }
  if (await User.findOne({ where: { email: { [Op.iLike]: email } } })) {
    return res.status(409).json({ message: 'An account already exists with that email. Assign it to a project instead.' });
  }
  if (projectId && !await Project.findByPk(projectId)) return res.status(404).json({ message: 'Project not found.' });
  const password = createPassword();
  let user;
  try {
    user = await sequelize.transaction(async transaction => {
      const created = await User.create({ name, email, password, role: 'member' }, { transaction });
      if (projectId) await ProjectMember.create({ userId: created.id, projectId, role: 'member' }, { transaction });
      return created;
    });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') return res.status(409).json({message:'Email already registered.'});
    throw error;
  }
  res.status(201).json({ message: 'Member created.', member: safeUser(user), temporaryPassword: password });
}));

router.post('/members/:userId/projects', wrap(async (req,res) => {
  const member = await User.findByPk(req.params.userId);
  if (!member) return res.status(404).json({ message: 'Member not found.' });
  const projectId = req.body?.projectId;
  if (!projectId || !await Project.findByPk(projectId)) return res.status(404).json({ message: 'Project not found.' });
  const existing = await ProjectMember.findOne({ where: { userId: member.id, projectId } });
  if (existing) return res.status(409).json({ message: 'Already assigned to this project.' });
  await ProjectMember.create({userId: member.id, projectId, role: 'member'});
  res.status(201).json({ message: 'Member assigned.' });
}));

router.delete('/members/:userId/projects/:projectId', wrap(async (req,res) => {
  const { userId, projectId } = req.params;
  const project = await Project.findByPk(projectId);
  if (!project) return res.status(404).json({ message: 'Project not found.' });
  if (project.createdBy === userId) return res.status(400).json({ message: 'Cannot remove the project creator.' });
  const membership = await ProjectMember.findOne({ where: { userId, projectId } });
  if (!membership) return res.status(404).json({ message: 'Membership not found.' });
  if (membership.role === 'admin') {
    const admins = await ProjectMember.count({where: {projectId, role: 'admin'}});
    if (admins <= 1) return res.status(400).json({message:'Cannot remove the last project admin.'});
  }
  await membership.destroy();
  res.json({message:'Project access removed.'});
}));

// Replaces a member's lost temporary password; never reset another administrator's password.
router.post('/members/:userId/reset-password', wrap(async (req,res) => {
  const member = await User.findByPk(req.params.userId);
  if (!member) return res.status(404).json({message:'Member not found.'});
  if (member.role !== 'member') return res.status(403).json({message:'Administrator passwords cannot be reset here.'});
  const temporaryPassword = createPassword();
  await member.update({password: temporaryPassword});
  res.json({message:'Password reset.', temporaryPassword});
}));

module.exports = router;
