// Checks that your AI key works (Gemini or Claude). Run: node test-ai.js
require('dotenv').config();
const { ask, provider } = require('./ai');
(async () => {
  const p = provider();
  if (p === 'none') return console.log('No key found. Add GEMINI_API_KEY (or ANTHROPIC_API_KEY) to .env, save, and run this again.');
  try {
    const reply = await ask({ prompt: 'In one sentence, why is regular blood donation important?', maxTokens: 100 });
    console.log(reply ? `WORKING with ${p}.\nReply: ${reply}` : `Connected to ${p} but the reply was empty. Try again.`);
  } catch (e) {
    console.log('FAILED:', e.message);
    if (/401|403|API key/i.test(e.message)) console.log('Hint: the key is wrong, has extra spaces/quotes, or is not allowed.');
    if (/timeout|aborted|fetch failed/i.test(e.message)) console.log('Hint: could not reach the AI service within 20 seconds. Check your internet, VPN/proxy and firewall, or try a mobile hotspot.');
    if (/429|quota/i.test(e.message)) console.log('Hint: free-tier limit reached. Wait a minute and try again.');
    if (p === 'gemini' && /404/.test(e.message)) {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models', { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } });
      const d = await r.json();
      console.log('Models your key can use:\n' + (d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => '  ' + m.name.replace('models/', '')).join('\n'));
      console.log('Put one of these names in GEMINI_MODEL in .env.');
    }
  }
})();
