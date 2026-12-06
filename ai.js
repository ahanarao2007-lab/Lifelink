// One place for all AI calls. Provider comes from .env:
//   AI_PROVIDER=gemini | claude   (if empty: uses whichever key is set, Gemini first)
//   GEMINI_API_KEY / GEMINI_MODEL   or   ANTHROPIC_API_KEY / AI_MODEL
const provider = () => process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? 'gemini' : process.env.ANTHROPIC_API_KEY ? 'claude' : 'none');

// Returns the reply text, '' if the model gave nothing, or null if no key is configured. Throws on API errors.
async function ask({ system, prompt, maxTokens = 400 }) {
  const p = provider();
  if (p === 'gemini') {
    if (!process.env.GEMINI_API_KEY) return null;
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(20000), // give up after 20 seconds instead of hanging
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: Math.max(maxTokens, 1000) }, // room for the model's own thinking
      }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(`Gemini ${r.status}: ${d.error?.message || 'request failed'}`);
    return (d.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim();
  }
  if (p === 'claude') {
    if (!process.env.ANTHROPIC_API_KEY) return null;
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(20000), // give up after 20 seconds instead of hanging
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-haiku-5-5', max_tokens: maxTokens, ...(system ? { system } : {}), messages: [{ role: 'user', content: prompt }] }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(`Claude ${r.status}: ${d.error?.message || 'request failed'}`);
    return (d.content?.[0]?.text || '').trim();
  }
  return null;
}
module.exports = { ask, provider };
