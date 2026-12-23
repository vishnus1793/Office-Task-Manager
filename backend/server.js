require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { sequelize } = require('./models');
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const taskRoutes = require('./routes/tasks');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3001',
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date() }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/normal', require('./routes/normal'));
app.use('/api/collaboration', require('./routes/collaboration').router);

// Error handling
app.use(notFound);
app.use(errorHandler);

// DB sync and start
const start = async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ Database connected.');
    // Existing PostgreSQL installations need these columns before Sequelize queries them.
    await sequelize.query('ALTER TABLE IF EXISTS tasks ADD COLUMN IF NOT EXISTS "reminderAt" TIMESTAMPTZ');
    await sequelize.query('ALTER TABLE IF EXISTS personal_tasks ADD COLUMN IF NOT EXISTS "reminderAt" TIMESTAMPTZ');
    await sequelize.sync();
    await require('./security/qr').migrate();
    console.log('✅ Database synced.');
    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('❌ Startup error:', err);
    process.exit(1);
  }
};

start();
