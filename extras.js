// Phase-2 extras: distance sorting, city list, health check.
// Wire-up: in server.js, just above "// ---------- Blood requests (CRUD)":
//   require('./extras')(app, { User, Request, auth, wrap, CAN_RECEIVE, eligible });
const CITIES = { // [latitude, longitude]
  bengaluru:[12.9716,77.5946], mysuru:[12.2958,76.6394], mangaluru:[12.9141,74.8560], hubballi:[15.3647,75.1240],
  belagavi:[15.8497,74.4977], kalaburagi:[17.3297,76.8343], ballari:[15.1394,76.9214], davanagere:[14.4644,75.9218],
  shivamogga:[13.9299,75.5681], tumakuru:[13.3379,77.1173], udupi:[13.3409,74.7421], hassan:[13.0068,76.1004],
  chennai:[13.0827,80.2707], hyderabad:[17.3850,78.4867], mumbai:[19.0760,72.8777], pune:[18.5204,73.8567],
  delhi:[28.6139,77.2090], kolkata:[22.5726,88.3639], ahmedabad:[23.0225,72.5714], jaipur:[26.9124,75.7873],
  lucknow:[26.8467,80.9462], kochi:[9.9312,76.2673], thiruvananthapuram:[8.5241,76.9366], kozhikode:[11.2588,75.7804],
  coimbatore:[11.0168,76.9558], madurai:[9.9252,78.1198], visakhapatnam:[17.6868,83.2185], vijayawada:[16.5062,80.6480],
  tirupati:[13.6288,79.4192], nagpur:[21.1458,79.0882], indore:[22.7196,75.8577], bhopal:[23.2599,77.4126],
  patna:[25.5941,85.1376], chandigarh:[30.7333,76.7794], surat:[21.1702,72.8311],
};
// Areas inside cities (approximate centres): city -> { area: [latitude, longitude] }
const AREAS = {
  bengaluru: {
    koramangala:[12.9352,77.6245], indiranagar:[12.9784,77.6408], whitefield:[12.9698,77.7500], jayanagar:[12.9308,77.5838],
    'jp nagar':[12.9063,77.5857], malleshwaram:[13.0035,77.5646], rajajinagar:[12.9916,77.5520], hebbal:[13.0358,77.5970],
    yelahanka:[13.1007,77.5963], 'electronic city':[12.8452,77.6602], marathahalli:[12.9569,77.7011], 'btm layout':[12.9166,77.6101],
    'hsr layout':[12.9121,77.6446], banashankari:[12.9255,77.5468], basavanagudi:[12.9416,77.5740], 'mg road':[12.9756,77.6066],
    majestic:[12.9767,77.5713], bellandur:[12.9304,77.6784], kengeri:[12.9077,77.4838], yeshwanthpur:[13.0285,77.5409],
    'rt nagar':[13.0210,77.5960], hennur:[13.0380,77.6410], 'sarjapur road':[12.9100,77.6850],
  },
  chennai: { 't nagar':[13.0418,80.2341], adyar:[13.0012,80.2565], 'anna nagar':[13.0850,80.2101], velachery:[12.9815,80.2180] },
  hyderabad: { 'hitech city':[17.4435,78.3772], 'banjara hills':[17.4156,78.4347], secunderabad:[17.4399,78.4983], gachibowli:[17.4401,78.3489] },
  mumbai: { andheri:[19.1136,72.8697], bandra:[19.0596,72.8295], borivali:[19.2307,72.8567], powai:[19.1176,72.9060] },
  delhi: { 'connaught place':[28.6315,77.2167], dwarka:[28.5921,77.0460], rohini:[28.7495,77.0565], saket:[28.5245,77.2066] },
  pune: { kothrud:[18.5074,73.8077], hinjewadi:[18.5913,73.7389], 'viman nagar':[18.5679,73.9143] },
};
const areaNames = new Set();
for (const c of Object.keys(AREAS)) for (const a of Object.keys(AREAS[c])) { CITIES[a] = AREAS[c][a]; areaNames.add(a); }
const norm = (s) => String(s || '').trim().toLowerCase();

// Estimated road distance in km: straight-line (haversine) x ROAD_FACTOR, because roads are longer than a straight line.
// 0 for the same place; null if a place is unknown. Set ROAD_FACTOR=1 in .env to get pure straight-line distance.
const ROAD_FACTOR = Number(process.env.ROAD_FACTOR) || 1.3;
function distanceKm(a, b) {
  const A = CITIES[norm(a)], B = CITIES[norm(b)];
  if (!A || !B) return norm(a) && norm(a) === norm(b) ? 0 : null;
  const rad = (x) => (x * Math.PI) / 180;
  const h = Math.sin(rad(B[0] - A[0]) / 2) ** 2 +
    Math.cos(rad(A[0])) * Math.cos(rad(B[0])) * Math.sin(rad(B[1] - A[1]) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * ROAD_FACTOR);
}

module.exports = (app, { User, Request, auth, wrap, CAN_RECEIVE, eligible }) => {
  app.set('trust proxy', 1); // correct client IPs for rate limiting behind Render
  app.get('/health', (_req, res) => res.send('ok'));
  app.get('/api/cities', (_req, res) => res.json(Object.keys(CITIES).sort()));
  app.get('/api/locations', (_req, res) => res.json({ // for the City -> Area dropdowns
    cities: Object.keys(CITIES).filter((c) => !areaNames.has(c)).sort(),
    areas: Object.fromEntries(Object.entries(AREAS).map(([c, a]) => [c, Object.keys(a).sort()])),
  }));

  // Donors: nearest request first (?from=<city>, default = donor's own city); ties by urgency
  app.get('/api/requests', auth(), wrap(async (req, res) => {
    const q = { status: 'open' };
    if (req.user.role === 'hospital') { q.hospital = req.user.id; delete q.status; }
    if (req.query.city) q.city = norm(req.query.city);
    const list = await Request.find(q).populate('hospital', 'name phone city').sort({ createdAt: -1 }).lean();
    if (req.user.role !== 'donor') return res.json(list);
    const me = await User.findById(req.user.id).select('city area');
    const from = req.query.from || me.area || me.city;
    const rank = { critical: 0, urgent: 1, normal: 2 };
    list.forEach((r) => { r.distanceKm = distanceKm(from, r.area || r.city); });
    list.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9) || rank[a.urgency] - rank[b.urgency]);
    res.json(list);
  }));

  // Hospitals: compatible, eligible donors within ?radius km (default 50), exact group then nearest first
  app.get('/api/requests/:id/matches', auth('hospital'), wrap(async (req, res) => {
    const r = await Request.findOne({ _id: req.params.id, hospital: req.user.id });
    if (!r) throw new Error('Not found');
    const radius = Number(req.query.radius) || 50;
    const donors = await User.find({ role: 'donor', bloodGroup: { $in: CAN_RECEIVE[r.bloodGroup] } })
      .select('name bloodGroup city area phone available lastDonation').lean();
    res.json(donors.filter(eligible)
      .map((d) => ({ ...d, distanceKm: distanceKm(r.area || r.city, d.area || d.city) }))
      .filter((d) => d.distanceKm !== null && d.distanceKm <= radius)
      .sort((a, b) => (b.bloodGroup === r.bloodGroup) - (a.bloodGroup === r.bloodGroup) || a.distanceKm - b.distanceKm));
  }));
};
module.exports.distanceKm = distanceKm;
