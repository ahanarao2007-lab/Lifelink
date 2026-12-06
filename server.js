// LifeLink - Blood Donation Coordination (SDG 3: Good Health & Well-being)
// Stack: Node.js, Express, MongoDB (Mongoose), JWT auth, Claude API (AI assistant)
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '50kb' }));
app.use('/api', rateLimit({ windowMs: 60_000, max: 120 }));
app.use(express.static(path.join(__dirname, 'public')));

const SECRET = process.env.JWT_SECRET || 'change-me';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) throw new Error('JWT_SECRET is required in production');
const GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
// Which donor groups can give to which recipient group
const CAN_RECEIVE = {
  'A+': ['A+', 'A-', 'O+', 'O-'], 'A-': ['A-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'], 'B-': ['B-', 'O-'],
  'AB+': GROUPS, 'AB-': ['A-', 'B-', 'AB-', 'O-'],
  'O+': ['O+', 'O-'], 'O-': ['O-'],
};

// ---------- Models ----------
const User = mongoose.model('User', new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['donor', 'hospital', 'admin'], default: 'donor' },
  bloodGroup: { type: String, enum: GROUPS },       // donors
  city: { type: String, required: true, trim: true, lowercase: true },
  area: { type: String, trim: true, lowercase: true },
  phone: String,
  available: { type: Boolean, default: true },       // donors
  lastDonation: Date,                                // 90-day eligibility gap
}, { timestamps: true }));

const Request = mongoose.model('Request', new mongoose.Schema({
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  patientNote: { type: String, maxlength: 200 },
  bloodGroup: { type: String, enum: GROUPS, required: true },
  units: { type: Number, min: 1, max: 20, required: true },
  city: { type: String, required: true, lowercase: true },
  area: { type: String, trim: true, lowercase: true },
  urgency: { type: String, enum: ['normal', 'urgent', 'critical'], default: 'normal' },
  status: { type: String, enum: ['open', 'fulfilled', 'cancelled'], default: 'open' },
  responders: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
}, { timestamps: true }));

// ---------- Auth middleware ----------
const auth = (...roles) => (req, res, next) => {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    req.user = jwt.verify(token, SECRET);
    if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
    next();
  } catch { res.status(401).json({ error: 'Login required' }); }
};
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(400).json({ error: e.message }));
const eligible = (d) => d.available && (!d.lastDonation || Date.now() - d.lastDonation > 90 * 864e5);

require('./verification')(app, { User, wrap }); // email verification + demo bypass (overrides register/login below)

// ---------- Auth routes ----------
app.post('/api/register', wrap(async (req, res) => {
  const { name, email, password, role, bloodGroup, city, phone } = req.body;
  if (!password || password.length < 8) throw new Error('Password must be 8+ characters');
  if (role === 'admin') throw new Error('Invalid role');
  const u = await User.create({ name, email, role, bloodGroup, city, phone, password: await bcrypt.hash(password, 10) });
  res.json({ token: jwt.sign({ id: u._id, role: u.role, name: u.name }, SECRET, { expiresIn: '2d' }), role: u.role, name: u.name });
}));

app.post('/api/login', wrap(async (req, res) => {
  const u = await User.findOne({ email: String(req.body.email).toLowerCase() });
  if (!u || !(await bcrypt.compare(req.body.password, u.password))) throw new Error('Invalid credentials');
  res.json({ token: jwt.sign({ id: u._id, role: u.role, name: u.name }, SECRET, { expiresIn: '2d' }), role: u.role, name: u.name });
}));

// ---------- Donor profile ----------
app.get('/api/me', auth(), wrap(async (req, res) => res.json(await User.findById(req.user.id).select('-password'))));
app.patch('/api/me', auth('donor'), wrap(async (req, res) => {
  const { available, lastDonation, city, phone } = req.body;
  res.json(await User.findByIdAndUpdate(req.user.id, { available, lastDonation, city, phone }, { new: true, runValidators: true }).select('-password'));
}));

app.delete('/api/me', auth(), wrap(async (req, res) => {
  const u = await User.findById(req.user.id);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password))) throw new Error('Password is incorrect');
  if (u.role === 'hospital') await Request.deleteMany({ hospital: u._id });
  else await Request.updateMany({}, { $pull: { responders: u._id } });
  await u.deleteOne();
  res.json({ ok: true });
}));

require('./extras')(app, { User, Request, auth, wrap, CAN_RECEIVE, eligible });   // distance sorting, cities, health
require('./features')(app, { User, Request, auth, wrap, CAN_RECEIVE, eligible }); // approval, donation history, notifications

// ---------- Blood requests (CRUD) ----------
app.post('/api/requests', auth('hospital'), wrap(async (req, res) => {
  const { patientNote, bloodGroup, units, city, urgency } = req.body;
  res.json(await Request.create({ hospital: req.user.id, patientNote, bloodGroup, units, city, urgency }));
}));

app.get('/api/requests', auth(), wrap(async (req, res) => {
  const q = { status: 'open' };
  if (req.user.role === 'hospital') { q.hospital = req.user.id; delete q.status; }
  if (req.query.city) q.city = String(req.query.city).toLowerCase();
  res.json(await Request.find(q).populate('hospital', 'name phone city').sort({ urgency: 1, createdAt: -1 }));
}));

app.patch('/api/requests/:id', auth('hospital'), wrap(async (req, res) => {
  const r = await Request.findOneAndUpdate({ _id: req.params.id, hospital: req.user.id }, { status: req.body.status }, { new: true });
  if (!r) throw new Error('Not found');
  res.json(r);
}));

app.delete('/api/requests/:id', auth('hospital'), wrap(async (req, res) => {
  await Request.deleteOne({ _id: req.params.id, hospital: req.user.id });
  res.json({ ok: true });
}));

// Donor volunteers for a request
app.post('/api/requests/:id/respond', auth('donor'), wrap(async (req, res) => {
  const r = await Request.findByIdAndUpdate(req.params.id, { $addToSet: { responders: req.user.id } }, { new: true });
  res.json(r);
}));

// Smart matching: compatible, eligible donors in the same city, ranked
app.get('/api/requests/:id/matches', auth('hospital'), wrap(async (req, res) => {
  const r = await Request.findOne({ _id: req.params.id, hospital: req.user.id });
  if (!r) throw new Error('Not found');
  const donors = await User.find({ role: 'donor', city: r.city, bloodGroup: { $in: CAN_RECEIVE[r.bloodGroup] } }).select('name bloodGroup phone available lastDonation');
  const ranked = donors.filter(eligible)
    .sort((a, b) => (b.bloodGroup === r.bloodGroup) - (a.bloodGroup === r.bloodGroup)); // exact match first
  res.json(ranked);
}));

// Dashboard stats
app.get('/api/stats', wrap(async (_req, res) => {
  const [donors, open, fulfilled] = await Promise.all([
    User.countDocuments({ role: 'donor' }), Request.countDocuments({ status: 'open' }), Request.countDocuments({ status: 'fulfilled' })]);
  res.json({ donors, open, fulfilled });
}));

// ---------- Generative AI (Claude API): eligibility chat + outreach message ----------
const SYSTEM = `You are LifeLink Assistant for a blood donation platform in India. Answer donor questions about
eligibility, preparation and recovery in simple language. Give general educational info only, never a diagnosis;
for medical doubts tell users to consult the blood bank doctor. Keep answers under 120 words.`;

app.post('/api/ai/chat', auth(), wrap(async (req, res) => {
  const message = String(req.body.message || '').slice(0, 500);
  if (!process.env.ANTHROPIC_API_KEY) return res.json({ reply: 'AI is not configured (set ANTHROPIC_API_KEY).' });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-haiku-5-5', max_tokens: 400, system: SYSTEM, messages: [{ role: 'user', content: message }] }),
  });
  const data = await r.json();
  if (!r.ok) { console.error('Claude API error:', r.status, data.error?.message); return res.json({ reply: `AI error (${r.status}): ${data.error?.message || 'check your API key and credit'}` }); }
  res.json({ reply: data.content?.[0]?.text || 'Sorry, the assistant is unavailable.' });
}));

app.post('/api/ai/outreach', auth('hospital'), wrap(async (req, res) => {
  const r0 = await Request.findOne({ _id: req.body.requestId, hospital: req.user.id }).populate('hospital', 'name');
  if (!r0) throw new Error('Not found');
  const prompt = `Write a short, polite WhatsApp/SMS message (max 50 words) from ${r0.hospital.name} asking ${r0.bloodGroup}-compatible donors in ${r0.city} to donate ${r0.units} unit(s). Urgency: ${r0.urgency}. Do not include patient identity.`;
  if (!process.env.ANTHROPIC_API_KEY) return res.json({ reply: `Urgent: ${r0.hospital.name} needs ${r0.units} unit(s) of ${r0.bloodGroup} blood in ${r0.city}. Please reply if you can donate.` });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-haiku-5-5', max_tokens: 200, messages: [{ role: 'user', content: prompt }] }),
  });
  const data = await r.json();
  if (!r.ok) console.error('Claude API error:', r.status, data.error?.message);
  res.json({ reply: data.content?.[0]?.text || `Urgent: ${r0.hospital.name} needs ${r0.units} unit(s) of ${r0.bloodGroup} blood in ${r0.city}. Please reply if you can donate.` });
}));

mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/lifelink')
  .then(() => app.listen(process.env.PORT || 3000, () => console.log('LifeLink running on :' + (process.env.PORT || 3000))))
  .catch((e) => { console.error(e); process.exit(1); });
