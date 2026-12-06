// Usage: node make-admin.js you@example.com   (register the account first, then run this and log in again)
require('dotenv').config();
const m = require('mongoose');
m.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/lifelink').then(async () => {
  const r = await m.connection.collection('users').updateOne({ email: String(process.argv[2]).toLowerCase() }, { $set: { role: 'admin' } });
  console.log(r.matchedCount ? 'Admin role set. Log in again.' : 'No user with that email.');
  process.exit();
});
