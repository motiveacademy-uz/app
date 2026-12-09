// Shared helpers for the learning tools: the mock-exam text format and answer checking.
//
// Exam text format (teachers type or paste this; the AI can write it too):
//   ## Section title            → starts a new section
//   >> passage line             → added to the section's reading passage
//   @audio https://…            → audio for the section (listening)
//   1. Question text            → a numbered question
//   a) option                   → answer options; put * at the end of the correct one
//   b) correct option *
//   = answer | other answer     → for gap / short answers (any listed answer is accepted)

export const norm = (s) => String(s ?? '').toLowerCase().replace(/[’`]/g, "'").replace(/[.,!?;:"«»]+$/g, '').replace(/\s+/g, ' ').trim();

export function parseExam(text) {
  const sections = [];
  const key = {};
  const errors = [];
  let sec = null, q = null, n = 0;
  const newSection = (title) => { sec = { title: title || '', passage: '', audio: null, questions: [] }; sections.push(sec); q = null; };
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    let m;
    if ((m = line.match(/^##\s*(.*)$/))) return newSection(m[1]);
    if (!sec) newSection('');
    if ((m = line.match(/^>>\s?(.*)$/))) { sec.passage += (sec.passage ? '\n' : '') + m[1]; return; }
    if ((m = line.match(/^@audio\s+(\S+)/i))) { sec.audio = m[1]; return; }
    if ((m = line.match(/^(\d+)[.)]\s+(.+)$/))) {
      n += 1;
      q = { id: 'q' + n, n, text: m[2].trim(), options: [] };
      sec.questions.push(q);
      return;
    }
    if (q && (m = line.match(/^\*?\s*([a-hA-H])[).]\s+(.+)$/))) {
      let opt = m[2].trim();
      const starred = /^\*/.test(line) || /\s\*$/.test(opt) || opt === '*';
      opt = opt.replace(/\s*\*$/, '').trim();
      const letter = m[1].toLowerCase();
      q.options.push({ k: letter, t: opt });
      if (starred) key[q.id] = [letter];
      return;
    }
    if (q && (m = line.match(/^=\s*(.+)$/))) { key[q.id] = m[1].split('|').map((x) => x.trim()).filter(Boolean); return; }
    if (q && !q.options.length) { q.text += '\n' + line; return; }
    errors.push(`Line ${i + 1}: ${line.slice(0, 40)}`);
  });
  const all = sections.flatMap((s) => s.questions);
  all.forEach((x) => {
    x.type = x.options.length ? 'mcq' : 'gap';
    if (!key[x.id]) errors.push(`Question ${x.n}: no correct answer (mark an option with * or add "= answer")`);
  });
  return { content: { sections: sections.filter((s) => s.questions.length || s.passage) }, key, count: all.length, errors };
}

// back to text (for editing an exam that was saved earlier)
export function examToText(content, key = {}) {
  return (content.sections || []).map((s) => [
    s.title || s.passage || s.audio ? `## ${s.title || ''}` : '',
    ...(s.passage ? s.passage.split('\n').map((l) => '>> ' + l) : []),
    s.audio ? '@audio ' + s.audio : '',
    ...s.questions.flatMap((q) => [
      `${q.n}. ${q.text}`,
      ...(q.options.length ? q.options.map((o) => `${o.k}) ${o.t}${(key[q.id] || []).includes(o.k) ? ' *' : ''}`) : [`= ${(key[q.id] || []).join(' | ')}`]),
    ]),
  ].filter(Boolean).join('\n')).join('\n\n');
}

export function grade(content, key, answers) {
  const res = {};
  let score = 0, max = 0;
  (content.sections || []).forEach((s) => s.questions.forEach((q) => {
    max += 1;
    const ok = (key[q.id] || []).map(norm).includes(norm(answers?.[q.id]));
    res[q.id] = ok;
    if (ok) score += 1;
  }));
  return { score, max, results: res };
}

// spaced repetition (Leitner boxes 0–5): days until the next review
export const BOX_DAYS = [0, 1, 2, 4, 8, 16];
export const isLearned = (st) => (st?.b || 0) >= 4;
export function review(st, right, today) {
  const b = right ? Math.min(5, (st?.b || 0) + 1) : 0;
  const d = new Date(today); d.setDate(d.getDate() + BOX_DAYS[b]);
  return { b, d: d.toISOString().slice(0, 10), c: (st?.c || 0) + (right ? 1 : 0), x: (st?.x || 0) + (right ? 0 : 1) };
}

// resize a photo in the browser before uploading (keeps uploads small)
export function resizeImage(file, size = 480) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = Math.min(size, s);
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read this photo'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this photo')); };
    img.src = url;
  });
}

// free machine translation (used when the AI tutor is not connected yet)
export async function freeTranslate(text, from, to) {
  const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 480))}&langpair=${from}|${to}`);
  const d = await r.json();
  const out = d?.responseData?.translatedText;
  if (!out || d.responseStatus >= 400 || /MYMEMORY WARNING|QUERY LENGTH/i.test(out)) throw new Error('Translation is not available right now. Please try again later.');
  return out;
}
