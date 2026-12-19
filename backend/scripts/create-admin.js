// Run only in your private development environment.
// Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/create-admin.js
require('dotenv').config();
const { sequelize, User } = require('../models');

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Provide a valid ADMIN_EMAIL');
  if (password.length < 12 || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters and include a number and symbol');
  }
  await sequelize.authenticate();
  let user = await User.findOne({ where: { email } });
  if (user) {
    // Sequelize beforeUpdate hashes the new password; MFA remains enabled if configured.
    user.password = password;
    user.role = 'admin';
    await user.save();
    console.log(`Updated local admin credentials for ${email}.`);
  } else {
    user = await User.create({ name: 'Taskflow Admin', email, password, role: 'admin' });
    console.log(`Created local admin account ${user.email}.`);
  }
  console.log('Existing MFA enrollment, if any, remains active.');
}
main().catch(err => { console.error(err.message); process.exitCode = 1; }).finally(() => sequelize.close());
