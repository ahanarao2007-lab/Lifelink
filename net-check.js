// Finds where the connection to Google's AI service breaks. Run: node net-check.js
const dns = require('dns').promises, https = require('https');
const host = 'generativelanguage.googleapis.com';
const show = (label, start, extra = '') => console.log(label.padEnd(26), (Math.round((Date.now() - start) / 100) / 10) + 's', extra);
(async () => {
  console.log('Node', process.version, '| proxy settings:', ['HTTPS_PROXY', 'HTTP_PROXY', 'https_proxy', 'http_proxy'].filter((k) => process.env[k]).join(', ') || 'none');
  let s = Date.now();
  try { const a = await dns.lookup(host, { all: true }); show('1 DNS lookup', s, a.map((x) => x.address).join(' ')); }
  catch (e) { return show('1 DNS lookup FAILED', s, e.code || e.message); }
  s = Date.now();
  await new Promise((done) => {
    const req = https.get({ host, path: '/v1beta/models', timeout: 15000, family: 4 }, (r) => { show('2 https module (IPv4)', s, 'HTTP ' + r.statusCode); r.resume(); done(); });
    req.on('timeout', () => { show('2 https module FAILED', s, 'timeout'); req.destroy(); done(); });
    req.on('error', (e) => { show('2 https module FAILED', s, e.code || e.message); done(); });
  });
  for (const [label, url] of [['3 fetch to Google AI', 'https://' + host + '/v1beta/models'], ['4 fetch google.com', 'https://www.google.com']]) {
    s = Date.now();
    try { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); show(label, s, 'HTTP ' + r.status); }
    catch (e) { show(label + ' FAILED', s, e.cause?.code || e.name + ': ' + e.message); }
  }
  console.log('\nAny "HTTP number" (even 403) means Google answered. Send me all of these lines.');
})();
