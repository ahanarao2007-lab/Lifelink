// Manual verify from the terminal (live demo fallback): node verify-user.js user@example.com
require('dotenv').config();
const m = require('mongoose');
m.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/lifelink').then(async () => {
  const u = await m.connection.collection('users').findOne({ email: String(process.argv[2]).toLowerCase() });
  if (!u) console.log('No user with that email.');
  else { await m.connection.collection('verifications').updateOne({ user: u._id }, { $set: { verified: true } }, { upsert: true }); console.log('Verified. They can log in now.'); }
  process.exit();
});
