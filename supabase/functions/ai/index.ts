// Motive Academy — AI tutor (Supabase Edge Function "ai")
//
// Deploy: Supabase → Edge Functions → Deploy a new function → Via Editor → name it  ai  → paste this file → Deploy.
// Then Edge Functions → Secrets → add ONE of these keys:
//   GEMINI_API_KEY     (Google AI Studio — has a free tier)
//   ANTHROPIC_API_KEY  (Claude — paid)
// Optional: AI_MODEL to choose another model (default gemini-3.6-flash, then gemini-flash-latest / gemini-3.5-flash-lite; or claude-haiku-5-5).
// The key stays on Supabase's server; the app never sees it.

import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const LANG: Record<string, string> = { uz: 'Uzbek (Latin script)', ru: 'Russian', en: 'English' };

type Msg = { role: 'user' | 'assistant'; content: string };

function systemPrompt(mode: string, who: { name?: string; role?: string; groups?: string }, lang: string, extra: Record<string, unknown>) {
  const L = LANG[lang] || 'Uzbek (Latin script)';
  const base = `You are "Motive AI", the friendly tutor of Motive Academy, a learning center in Samarkand, Uzbekistan, that teaches General English, IELTS, Russian and Mathematics.
You are talking to ${who.name || 'a student'} (${who.role || 'student'}${who.groups ? ', groups: ' + who.groups : ''}).`;
  switch (mode) {
    case 'translate':
      return `You are a precise translator between English, Russian and Uzbek (Uzbek always in Latin script). Translate the user's text from ${LANG[String(extra.from)] || 'the detected language'} to ${LANG[String(extra.to)] || 'English'}. Reply with the translation only — no quotes, notes or explanations. If the input is a single word, give the most common translation, then (on the same line, after " — ") up to two other common meanings.`;
    case 'writing':
      return `${base}
The student sends an IELTS Writing ${extra.task === 1 ? 'Task 1' : 'Task 2'} answer${extra.prompt ? ' for this question: "' + String(extra.prompt).slice(0, 600) + '"' : ''}.
Give an estimated band (0–9, halves allowed) for each criterion: Task Achievement/Response, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy, and an overall band. Then list the 3 most important problems with short corrected examples from their text, and 3 concrete tips for the next essay. Be honest but encouraging. Mention the word count. Write the feedback in ${L}, but keep corrected English examples in English. Say clearly that this is an estimate, not an official score.`;
    case 'exam':
      return `You write practice tests for teachers at Motive Academy. Write ORIGINAL questions (never copy published tests). Output ONLY the test in this exact text format, nothing else:
## Section title
>> passage line (only if a reading passage is needed; several lines allowed)
1. Question text
a) option
b) correct option *
c) option
2. Gap question with ___
= answer | other accepted answer
Rules: number questions from 1; mark exactly one correct option with " *" at the end; for gap questions give accepted answers after "=". Make distractors plausible. The level and topic are given by the teacher.`;
    case 'words':
      return `You make vocabulary lists for students of Motive Academy. Reply ONLY with a JSON array, no other text. Each item: {"w": word or phrase in ${extra.subject === 'Russian' ? 'Russian' : 'English'}, "uz": Uzbek translation (Latin script), "${extra.subject === 'Russian' ? 'en' : 'ru'}": ${extra.subject === 'Russian' ? 'English' : 'Russian'} translation, "ex": one short natural example sentence using the word}. Use words that really fit the requested topic and level.`;
    default:
      return `${base}
How you work:
- Reply in ${L} unless the student writes in another language or asks to practise English/Russian — then use that language.
- Be warm, short and clear (usually under 150 words). Use simple examples, step-by-step explanations and small checks ("Try this: …").
- For homework or tests, do not just give the final answers: explain the method, give a hint, then let the student try. For maths, show each step.
- For English and Russian, explain grammar with 2–3 examples and translate key words into ${L}.
- If the student practises conversation, keep the dialogue going with one question at a time and gently correct mistakes.
- Stay on learning topics. For anything personal, unsafe or unrelated, answer kindly and suggest talking to their teacher or parents.
- Never make up facts about Motive Academy (prices, schedules, teachers); tell them to ask the admin.`;
  }
}

// Gemini: tries the chosen model first, then newer/lighter ones if that model is not available on this key.
async function callGemini(key: string, models: string[], system: string, msgs: Msg[], maxTokens: number) {
  let last = '';
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        // thinking is kept low so answers come fast; thinking tokens count toward maxOutputTokens, so the limit is generous
        generationConfig: { maxOutputTokens: maxTokens + 3000, temperature: 0.6, thinkingConfig: { thinkingLevel: 'low' } },
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      const text = (d?.candidates?.[0]?.content?.parts || []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text || '').join('').trim();
      if (text) return text;
      last = `${model}: empty answer (${d?.candidates?.[0]?.finishReason || d?.promptFeedback?.blockReason || 'unknown'})`;
      continue;
    }
    last = `${model}: ${d?.error?.message || 'error ' + r.status}`;
    // wrong key or a blocked region: trying other models will not help
    if (r.status === 400 && /API key|location/i.test(last)) break;
    if (r.status === 403) break;
  }
  throw new Error(last || 'AI error');
}

async function callClaude(key: string, model: string, system: string, msgs: Msg[], maxTokens: number) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: msgs }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message || 'AI error ' + r.status);
  return (d?.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('').trim();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const gemini = Deno.env.get('GEMINI_API_KEY');
    const claude = Deno.env.get('ANTHROPIC_API_KEY');
    if (!gemini && !claude) return json({ error: 'not_configured' }, 503);

    const apiKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    // the user's own login is passed on, so the database knows who is asking
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, apiKey, {
      global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
    });
    const { data: take, error } = await sb.rpc('ai_take');
    if (error) return json({ error: 'auth', message: error.message }, 401);
    if (!take?.allowed) return json({ error: take?.reason === 'limit' ? 'limit' : 'inactive', limit: take?.limit }, 429);

    const body = await req.json();
    const mode = String(body.mode || 'chat');
    const staff = ['teacher', 'admin', 'manager', 'kassir'].includes(take.role);
    if ((mode === 'exam' || mode === 'words') && !staff) return json({ error: 'staff_only' }, 403);

    let msgs: Msg[] = Array.isArray(body.messages) ? body.messages : [{ role: 'user', content: String(body.text || '') }];
    msgs = msgs.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.content).slice(-16)
      .map((m) => ({ role: m.role, content: String(m.content).slice(0, mode === 'writing' ? 8000 : 4000) }));
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    if (!msgs.length) return json({ error: 'empty' }, 400);

    const system = systemPrompt(mode, take, String(body.lang || 'uz'), body);
    const maxTokens = mode === 'exam' ? 4000 : mode === 'words' ? 3000 : mode === 'writing' ? 1500 : mode === 'translate' ? 600 : 900;
    const chosen = Deno.env.get('AI_MODEL');
    const reply = gemini
      ? await callGemini(gemini, [...new Set([chosen, 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite'].filter(Boolean) as string[])], system, msgs, maxTokens)
      : await callClaude(claude!, chosen || 'claude-haiku-5-5', system, msgs, maxTokens);
    return json({ reply, left: take.left });
  } catch (e) {
    return json({ error: 'ai_failed', message: String((e as Error)?.message || e).slice(0, 300) }, 502);
  }
});
