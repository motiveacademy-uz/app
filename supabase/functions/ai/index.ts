// Motive Academy — AI tutor (Supabase Edge Function "ai")
//
// Deploy: Supabase → Edge Functions → Deploy a new function → Via Editor → name it  ai  → paste this file → Deploy.
// Then Edge Functions → Secrets → add ONE of these keys:
//   GEMINI_API_KEY     (Google AI Studio — has a free tier)
//   ANTHROPIC_API_KEY  (Claude — paid)
// Optional: AI_MODEL_FAST (translation and chat, default gemini-3.5-flash-lite) and AI_MODEL (essays and tests, default gemini-3.6-flash).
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
- Write maths with LaTeX between $…$ (or $$…$$ for a formula on its own line), e.g. $\\frac{3}{4}$, $x^2$. Use **bold** for key words and short numbered steps.
- For English and Russian, explain grammar with 2–3 examples and translate key words into ${L}.
- If the student practises conversation, keep the dialogue going with one question at a time and gently correct mistakes.
- Stay on learning topics. For anything personal, unsafe or unrelated, answer kindly and suggest talking to their teacher or parents.
- Never make up facts about Motive Academy (prices, schedules, teachers); tell them to ask the admin.`;
  }
}

// ---------- AI providers ----------
// Speed plan:
//  • quick jobs (translation, chat) use the small "Flash-Lite" models with as little thinking as possible
//  • every model gets a time limit; a model that is slow or busy is skipped instead of waited for
//  • translations are saved, so the same word or sentence comes back instantly next time (for everyone)
//  • the answer carries a short timing trace, so slow steps can be seen
const QUICK = new Set(['translate', 'chat']);
const LEVEL: Record<string, string> = { chat: 'minimal', translate: 'minimal', writing: 'low', exam: 'low', words: 'low' };
const LIMIT_MS: Record<string, number> = { translate: 12000, chat: 20000, writing: 45000, exam: 60000, words: 45000 };

function geminiModels(mode: string) {
  const fast = Deno.env.get('AI_MODEL_FAST'), smart = Deno.env.get('AI_MODEL');
  const list = QUICK.has(mode)
    ? [fast, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite', 'gemini-3.6-flash']
    : [smart, 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite'];
  return [...new Set(list.filter(Boolean) as string[])];
}

function geminiBody(system: string, msgs: Msg[], maxTokens: number, level: string | null) {
  return JSON.stringify({
    system_instruction: { parts: [{ text: system }] },
    contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    // thinking tokens count toward maxOutputTokens, so the limit is generous
    generationConfig: { maxOutputTokens: maxTokens + 2000, temperature: 0.5, ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}) },
  });
}
const partsText = (d: any) => (d?.candidates?.[0]?.content?.parts || []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text || '').join('');

type Trace = string[];
// Opens a Gemini request; a model that errors, refuses the thinking level or is too slow is skipped.
async function openGemini(key: string, mode: string, stream: boolean, system: string, msgs: Msg[], maxTokens: number, trace: Trace) {
  let last = '';
  const limit = LIMIT_MS[mode] || 30000;
  for (const model of geminiModels(mode)) {
    for (const lv of [...new Set([LEVEL[mode] || 'low', 'low', null])]) {
      const t0 = Date.now();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
      let r: Response;
      try {
        r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: geminiBody(system, msgs, maxTokens, lv), signal: AbortSignal.timeout(limit) });
      } catch {
        trace.push(`${model} timeout ${Date.now() - t0}ms`); last = `${model}: too slow`; break;
      }
      if (r.ok) { trace.push(`${model} ${lv || '-'} ok ${Date.now() - t0}ms`); return { r, model }; }
      const d = await r.json().catch(() => ({}));
      last = `${model}: ${d?.error?.message || 'error ' + r.status}`;
      trace.push(`${model} ${lv || '-'} ${r.status} ${Date.now() - t0}ms`);
      if (r.status === 400 && /think/i.test(last)) continue;      // this model does not take that thinking level
      break;
    }
    if (/API key|location|PERMISSION_DENIED/i.test(last)) break;     // wrong key or blocked region: other models will not help
  }
  throw new Error(last || 'AI error');
}

async function openClaude(key: string, model: string, stream: boolean, system: string, msgs: Msg[], maxTokens: number) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: msgs, stream }),
  });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d?.error?.message || 'AI error ' + r.status); }
  return r;
}

// Turns the provider's event stream into plain text, sent to the app piece by piece.
function textStream(r: Response, pick: (ev: any) => string) {
  const dec = new TextDecoder(), enc = new TextEncoder();
  let buf = '';
  return r.body!.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) {
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        try { const t = pick(JSON.parse(line.slice(5).trim())); if (t) ctl.enqueue(enc.encode(t)); } catch { /* keep-alive or partial line */ }
      }
    },
  }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const t0 = Date.now(); const trace: Trace = [];
  try {
    const gemini = Deno.env.get('GEMINI_API_KEY');
    const claude = Deno.env.get('ANTHROPIC_API_KEY');
    if (!gemini && !claude) return json({ error: 'not_configured' }, 503);

    const apiKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    // the user's own login is passed on, so the database knows who is asking
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, apiKey, {
      global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
    });
    const body = await req.json();
    const mode = String(body.mode || 'chat');

    // translations already made by anyone in the center come back instantly
    const cacheKey = mode === 'translate' ? `${body.from}>${body.to}:${String(body.text || '').trim().toLowerCase().slice(0, 300)}` : null;
    if (cacheKey) {
      const { data: hit } = await sb.from('ai_cache').select('reply').eq('key', cacheKey).maybeSingle();
      if (hit?.reply) return json({ reply: hit.reply, cached: true, trace: [`cache ${Date.now() - t0}ms`] });
    }

    const { data: take, error } = await sb.rpc('ai_take');
    trace.push(`login ${Date.now() - t0}ms`);
    if (error) return json({ error: 'auth', message: error.message }, 401);
    if (!take?.allowed) return json({ error: take?.reason === 'limit' ? 'limit' : 'inactive', limit: take?.limit }, 429);
    const staff = ['teacher', 'admin', 'manager', 'kassir'].includes(take.role);
    if ((mode === 'exam' || mode === 'words') && !staff) return json({ error: 'staff_only' }, 403);

    let msgs: Msg[] = Array.isArray(body.messages) ? body.messages : [{ role: 'user', content: String(body.text || '') }];
    msgs = msgs.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.content).slice(-16)
      .map((m) => ({ role: m.role, content: String(m.content).slice(0, mode === 'writing' ? 8000 : 4000) }));
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    if (!msgs.length) return json({ error: 'empty' }, 400);

    const system = systemPrompt(mode, take, String(body.lang || 'uz'), body);
    const maxTokens = mode === 'exam' ? 4000 : mode === 'words' ? 3000 : mode === 'writing' ? 1500 : mode === 'translate' ? 400 : 900;
    const stream = body.stream === true && (mode === 'chat' || mode === 'writing');

    if (stream) {
      const head = { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache', 'X-AI-Left': String(take.left), 'Access-Control-Expose-Headers': 'X-AI-Left, X-AI-Trace' };
      if (gemini) {
        const { r } = await openGemini(gemini, mode, true, system, msgs, maxTokens, trace);
        return new Response(textStream(r, partsText), { headers: { ...head, 'X-AI-Trace': trace.join(' | ') } });
      }
      const r = await openClaude(claude!, Deno.env.get('AI_MODEL') || 'claude-haiku-5-5', true, system, msgs, maxTokens);
      return new Response(textStream(r, (ev) => (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' ? ev.delta.text : '')), { headers: head });
    }

    let reply = '';
    if (gemini) {
      const { r, model } = await openGemini(gemini, mode, false, system, msgs, maxTokens, trace);
      const d = await r.json();
      reply = partsText(d).trim();
      if (!reply) throw new Error(`${model}: empty answer (${d?.candidates?.[0]?.finishReason || d?.promptFeedback?.blockReason || 'unknown'})`);
    } else {
      const d = await (await openClaude(claude!, Deno.env.get('AI_MODEL') || 'claude-haiku-5-5', false, system, msgs, maxTokens)).json();
      reply = (d?.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('').trim();
    }
    if (cacheKey && reply) await sb.from('ai_cache').upsert({ key: cacheKey, reply });
    trace.push(`total ${Date.now() - t0}ms`);
    return json({ reply, left: take.left, trace });
  } catch (e) {
    trace.push(`total ${Date.now() - t0}ms`);
    return json({ error: 'ai_failed', message: String((e as Error)?.message || e).slice(0, 300), trace }, 502);
  }
});
