const router = require('express').Router();
const { DataTypes } = require('sequelize');
const { sequelize, User } = require('../models');
const { verifyToken } = require('../middleware/auth');
const { taskUpdateRules, validate } = require('../validators');

const PersonalTask = sequelize.define('PersonalTask', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  ownerId: { type: DataTypes.UUID, allowNull: false, references: { model: User, key: 'id' }, onDelete: 'CASCADE' },
  title: { type: DataTypes.STRING(200), allowNull: false, validate: { len: [2, 200] } },
  description: DataTypes.TEXT,
  status: { type: DataTypes.STRING, defaultValue: 'todo', allowNull: false },
  priority: { type: DataTypes.STRING, defaultValue: 'medium', allowNull: false },
  dueDate: DataTypes.DATEONLY,
  reminderAt: DataTypes.DATE,
}, { tableName: 'personal_tasks', indexes: [{ fields: ['ownerId'] }] });

const handle = fn => (req, res, next) => fn(req, res).catch(next);
const fields = ['title', 'description', 'priority', 'status', 'dueDate', 'reminderAt'];
const values = body => Object.fromEntries(fields.filter(k => body[k] !== undefined).map(k => [k, body[k]]));
const scope = req => ({ ownerId: req.user.id, id: req.params.id });

router.use(verifyToken);
router.get('/', handle(async (req, res) => {
  const tasks = await PersonalTask.findAll({ where: { ownerId: req.user.id }, order: [['createdAt', 'DESC']] });
  res.json({ tasks });
}));
router.post('/', taskUpdateRules, validate, handle(async (req, res) => {
  if (!req.body.title) return res.status(400).json({ message: 'A title is required.' });
  const task = await PersonalTask.create({ ...values(req.body), ownerId: req.user.id });
  res.status(201).json({ task });
}));
router.put('/:id', taskUpdateRules, validate, handle(async (req, res) => {
  const task = await PersonalTask.findOne({ where: scope(req) });
  if (!task) return res.status(404).json({ message: 'Task not found.' });
  await task.update(values(req.body));
  res.json({ task });
}));
router.delete('/:id', handle(async (req, res) => {
  const count = await PersonalTask.destroy({ where: scope(req) });
  res.sendStatus(count ? 204 : 404);
}));
module.exports = router;
