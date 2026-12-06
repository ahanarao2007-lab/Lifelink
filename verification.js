// Email verification with a demo bypass.
// Wire-up in server.js, just ABOVE "// ---------- Auth routes ----------":
//   require('./verification')(app, { User, wrap });
// .env: SKIP_EMAIL_VERIFICATION=true  -> demo mode, accounts work instantly (no email step)
//       SKIP_EMAIL_VERIFICATION=false -> real mode, users must click the emailed link
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Schema } = mongoose;

const Verification = mongoose.model('Verification', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  verified: { type: Boolean, default: false }, hash: String, expires: Date,
}));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex'); // only the hash is stored
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const bypass = () => process.env.SKIP_EMAIL_VERIFICATION === 'true';
const session = (u) => ({ token: jwt.sign({ id: u._id, role: u.role, name: u.name }, process.env.JWT_SECRET || 'change-me', { expiresIn: '2d' }), role: u.role, name: u.name });

let transport = null;
try {
  if (process.env.SMTP_HOST) transport = require('nodemailer').createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
} catch { console.log('nodemailer not installed: run npm install nodemailer'); }

async function sendLink(u) {
  const raw = crypto.randomBytes(32).toString('hex');
  await Verification.findOneAndUpdate({ user: u._id }, { hash: sha(raw), expires: new Date(Date.now() + 24 * 3600 * 1000) }, { upsert: true });
  const link = `${process.env.BASE_URL || 'http://localhost:3000'}/api/verify?token=${raw}`;
  if (!transport) return console.log('VERIFY LINK (no SMTP) for', u.email, '->', link);
  await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to: u.email, subject: 'Verify your LifeLink account',
    text: `Hi ${u.name}, confirm your email to start using LifeLink: ${link}\nThis link expires in 24 hours.` });
}

module.exports = (app, { User, wrap }) => {
  app.post('/api/register', wrap(async (req, res) => {
    const { name, email, password, role, bloodGroup, city, area, phone } = req.body;
    if (!EMAIL.test(String(email || '').trim())) throw new Error('Enter a valid email address');
    if (!password || password.length < 8) throw new Error('Password must be 8+ characters');
    if (role === 'admin') throw new Error('Invalid role');
    if (await User.exists({ email: String(email).trim().toLowerCase() })) throw new Error('An account with this email already exists');
    const u = await User.create({ name, email, role, bloodGroup, city, area, phone, password: await bcrypt.hash(password, 10) });
    if (bypass()) { await Verification.create({ user: u._id, verified: true }); return res.json(session(u)); }
    await Verification.create({ user: u._id });
    await sendLink(u);
    res.json({ message: 'Account created. Check your email and click the link, then log in.' });
  }));

  app.post('/api/login', wrap(async (req, res) => {
    const u = await User.findOne({ email: String(req.body.email || '').trim().toLowerCase() });
    if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password))) throw new Error('Invalid credentials');
    const v = await Verification.findOne({ user: u._id }); // accounts with no record (older ones) are allowed in
    if (v && !v.verified && !bypass()) throw new Error('Please verify your email first. Check your inbox.');
    res.json(session(u));
  }));

  app.get('/api/verify', wrap(async (req, res) => {
    const v = await Verification.findOne({ hash: sha(String(req.query.token || '')), expires: { $gt: new Date() } });
    if (!v) return res.status(400).send('This link is invalid or expired. Request a new one from the login page.');
    v.verified = true; v.hash = undefined; v.expires = undefined; await v.save();
    res.redirect('/?verified=1');
  }));

  app.post('/api/resend-verification', wrap(async (req, res) => {
    const u = await User.findOne({ email: String(req.body.email || '').trim().toLowerCase() });
    const v = u && await Verification.findOne({ user: u._id });
    if (v && !v.verified) await sendLink(u);
    res.json({ message: 'If that account exists and is not verified, a new link has been sent.' });
  }));
};
