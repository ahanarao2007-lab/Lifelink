// Phase-2 features: hospital approval, donation history, email notifications.
// Wire-up in server.js (next to the extras line):
//   require('./features')(app, { User, Request, auth, wrap, CAN_RECEIVE, eligible });
const mongoose = require('mongoose');
const { distanceKm } = require('./extras');
const { Schema } = mongoose;
const ref = (m) => ({ type: Schema.Types.ObjectId, ref: m, required: true });

const Donation = mongoose.model('Donation', new Schema({
  donor: ref('User'), hospital: ref('User'), request: ref('Request'), date: { type: Date, default: Date.now },
}));
const Approval = mongoose.model('Approval', new Schema({
  hospital: { ...ref('User'), unique: true }, approved: { type: Boolean, default: false },
}));

let transport = null; // email is optional: without SMTP settings, emails are printed in the terminal
try {
  if (process.env.SMTP_HOST) transport = require('nodemailer').createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
} catch { console.log('nodemailer not installed: run npm install nodemailer'); }

module.exports = (app, { User, Request, auth, wrap, CAN_RECEIVE, eligible }) => {
  // ---- Admin approval: hospitals must be approved before posting requests ----
  const approved = async (id) => process.env.AUTO_APPROVE === 'true' || !!(await Approval.findOne({ hospital: id, approved: true }));

  app.post('/api/requests', auth('hospital'), wrap(async (req, res) => {
    if (!(await approved(req.user.id))) throw new Error('Your hospital account is waiting for admin approval');
    const { patientNote, bloodGroup, units, city, area, urgency } = req.body;
    res.json(await Request.create({ hospital: req.user.id, patientNote, bloodGroup, units, city, area, urgency }));
  }));

  app.get('/api/admin/hospitals', auth('admin'), wrap(async (_req, res) => {
    const [hs, ap] = await Promise.all([User.find({ role: 'hospital' }).select('name email city phone').lean(), Approval.find({ approved: true }).lean()]);
    const ok = new Set(ap.map((a) => String(a.hospital)));
    res.json(hs.map((h) => ({ ...h, approved: ok.has(String(h._id)) })));
  }));

  app.post('/api/admin/hospitals/:id/approve', auth('admin'), wrap(async (req, res) => {
    const a = await Approval.findOneAndUpdate({ hospital: req.params.id }, { approved: req.body.approved !== false }, { upsert: true, new: true });
    res.json(a);
  }));

  // ---- Donation history: hospital confirms a donation, donor's 90-day clock restarts ----
  app.post('/api/requests/:id/confirm-donation', auth('hospital'), wrap(async (req, res) => {
    const r = await Request.findOne({ _id: req.params.id, hospital: req.user.id });
    if (!r) throw new Error('Not found');
    if (!r.responders.map(String).includes(String(req.body.donorId))) throw new Error('This donor has not volunteered for this request');
    await Donation.create({ donor: req.body.donorId, hospital: req.user.id, request: r._id });
    await User.findByIdAndUpdate(req.body.donorId, { lastDonation: new Date() });
    if ((await Donation.countDocuments({ request: r._id })) >= r.units) { r.status = 'fulfilled'; await r.save(); }
    res.json({ ok: true, status: r.status });
  }));

  app.get('/api/my-donations', auth('donor'), wrap(async (req, res) =>
    res.json(await Donation.find({ donor: req.user.id }).populate('hospital', 'name city').sort({ date: -1 }))));

  // ---- Email notifications to matching donors ----
  app.post('/api/requests/:id/notify', auth('hospital'), wrap(async (req, res) => {
    const r = await Request.findOne({ _id: req.params.id, hospital: req.user.id }).populate('hospital', 'name phone');
    if (!r) throw new Error('Not found');
    const radius = Number(req.body.radius) || 50;
    const donors = (await User.find({ role: 'donor', bloodGroup: { $in: CAN_RECEIVE[r.bloodGroup] } }).select('name email city area available lastDonation').lean())
      .filter(eligible).filter((d) => { const k = distanceKm(r.area || r.city, d.area || d.city); return k !== null && k <= radius; });
    const text = (d) => `Hi ${d.name}, ${r.hospital.name} in ${r.city} needs ${r.units} unit(s) of ${r.bloodGroup} blood (${r.urgency}). ` +
      `If you can donate, please log in to LifeLink and tap "I can donate". Contact: ${r.hospital.phone || 'see the app'}.`;
    for (const d of donors) {
      if (transport) await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to: d.email, subject: `Blood needed: ${r.bloodGroup} in ${r.city}`, text: text(d) });
      else console.log('EMAIL (not sent, no SMTP) to', d.email, '->', text(d));
    }
    res.json({ notified: donors.length, mode: transport ? 'email' : 'terminal only (no SMTP settings)' });
  }));
};
