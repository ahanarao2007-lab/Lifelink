// Checks that your Claude API key works. Run: node test-ai.js
require('dotenv').config();
const key = process.env.ANTHROPIC_API_KEY;
if (!key) { console.log('No ANTHROPIC_API_KEY found in .env. Add it, save the file, and run this again.'); process.exit(1); }
const model = process.env.AI_MODEL || 'claude-haiku-5-5';
fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
  body: JSON.stringify({ model, max_tokens: 100, messages: [{ role: 'user', content: 'In one sentence, why is regular blood donation important?' }] }),
}).then(async (r) => {
  const d = await r.json();
  if (r.ok) return console.log('WORKING. Model:', model, '\nReply:', d.content?.[0]?.text);
  const hints = { 401: 'The key is wrong or has extra spaces/quotes.', 402: 'Add credit in the Anthropic console (Billing).', 403: 'This key is not allowed to use that model.', 404: 'Model name not found: check AI_MODEL in .env.', 429: 'Too many requests or out of credit. Wait or check Billing.' };
  console.log('FAILED, status', r.status, '-', d.error?.message, '\nHint:', hints[r.status] || 'See the message above.');
}).catch((e) => console.log('Could not reach the API. Check your internet connection.', e.message));
