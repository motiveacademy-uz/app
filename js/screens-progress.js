// "Progress" tab: a student's 7 skills (listening, reading, writing, speaking, vocabulary, grammar,
// pronunciation) worked out from test results, mock exams, teacher scores and app practice,
// plus all exam results. Teachers can add skill scores from here.
import { api } from './api.js';
import { t } from './i18n.js';
import { esc, icon, num, fmtDate, toast, sheet, emptyState } from './ui.js';

const SKILLS = [
  ['listening', 'Listening', 'headphones', '#0EA5E9', 'L'],
  ['reading', 'Reading', 'book', '#22C55E', 'R'],
  ['writing', 'Writing', 'edit', '#F97316', 'W'],
  ['speaking', 'Speaking', 'mic', '#EC4899', 'S'],
  ['vocabulary', 'Vocabulary', 'cards', '#8B5CF6', 'V'],
  ['grammar', 'Grammar', 'check', '#6366F1', 'G'],
  ['pronunciation', 'Pronunciation', 'volume', '#14B8A6', 'P'],
];
const KEYWORDS = [
  ['listening', /listen|аудир|tingla/i], ['reading', /read|чтен|o'qish|oqish/i], ['writing', /writ|essay|письм|эссе|yozish|insho/i],
  ['speaking', /speak|говор|gapir|so'zlash/i], ['grammar', /gramm|грамм/i], ['vocabulary', /vocab|word|лексик|слов|lug'at|so'z/i], ['pronunciation', /pronun|произнош|talaffuz/i],
];
const isStaff = (ctx) => ['teacher', 'admin', 'manager', 'kassir'].includes(ctx.me.role);
const pctOf = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const asPct = (v, max) => { const n = Number(v); if (!Number.isFinite(n)) return null; if (max) return Math.round((100 * n) / max); return n <= 9 ? Math.round((n / 9) * 100) : Math.round(Math.min(100, n)); };
export function levelOf(p) { return p == null ? '—' : p < 20 ? 'A1' : p < 40 ? 'A2' : p < 60 ? 'B1' : p < 75 ? 'B2' : p < 88 ? 'C1' : 'C2'; }
const bandOf = (p) => (Math.round((p / 100) * 9 * 2) / 2).toFixed(1);

// every piece of evidence becomes {skill, pct, date, title, src}
function evidence(results, marks, attempts) {
  const ev = [];
  results.forEach((r) => {
    const d = r.details || {};
    let found = false;
    SKILLS.forEach(([k, , , , letter]) => {
      const v = d[letter] ?? d[k] ?? d[k[0].toUpperCase() + k.slice(1)];
      if (v != null && v !== '') { const p = asPct(v, r.max_score === 9 || Number(v) <= 9 ? 9 : 100); if (p != null) { ev.push({ skill: k, pct: p, date: r.taken_on, title: r.title, src: 'test' }); found = true; } }
    });
    if (d.sections && typeof d.sections === 'object') {
      Object.entries(d.sections).forEach(([name, x]) => { const k = KEYWORDS.find(([, re]) => re.test(name))?.[0]; if (k && x && x.m) { ev.push({ skill: k, pct: pctOf(x.s, x.m), date: r.taken_on, title: r.title + ' · ' + name, src: 'mock' }); found = true; } });
    }
    if (!found) { const k = KEYWORDS.find(([, re]) => re.test(r.title))?.[0]; if (k) ev.push({ skill: k, pct: pctOf(r.score, r.max_score), date: r.taken_on, title: r.title, src: 'test' }); }
  });
  marks.forEach((m) => ev.push({ skill: m.skill, pct: Math.round(Number(m.score)), date: m.taken_on || (m.created_at || '').slice(0, 10), title: m.title || '', src: m.source || 'practice' }));
  (attempts || []).forEach((a) => { const k = KEYWORDS.find(([, re]) => re.test((a.title || '') + ' ' + (a.subject || '')))?.[0]; if (k && !results.some((r) => r.details?.attempt === a.id)) ev.push({ skill: k, pct: pctOf(a.score, a.max_score), date: (a.finished_at || '').slice(0, 10), title: a.title, src: 'mock' }); });
  return ev.filter((e) => SKILLS.some(([k]) => k === e.skill) && Number.isFinite(e.pct));
}
// newest results count most; teacher / test scores count more than quick app practice
function score(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 8);
  let sum = 0, wsum = 0;
  s.forEach((e, i) => { const w = (e.src === 'words' || e.src === 'practice' ? 0.6 : 1) * Math.pow(0.8, i); sum += e.pct * w; wsum += w; });
  return Math.round(sum / wsum);
}
function trend(list) {
  if (list.length < 2) return 0;
  const s = [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const half = Math.max(1, Math.floor(s.length / 2));
  const avg = (a) => a.reduce((x, e) => x + e.pct, 0) / a.length;
  return Math.round(avg(s.slice(half)) - avg(s.slice(0, half)));
}

function radar(vals) {
  const N = vals.length, C = 130, R = 92;
  const pt = (i, r) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / N; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const ring = (f) => vals.map((_, i) => pt(i, R * f).join(',')).join(' ');
  const shape = vals.map((v, i) => pt(i, R * Math.max(0.04, (v.p ?? 0) / 100)).join(',')).join(' ');
  return `<svg class="radar" viewBox="-34 -4 328 268" role="img" aria-label="${esc(t('Skills chart'))}">
    <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4F6BFF" stop-opacity=".55"/><stop offset="1" stop-color="#EC4899" stop-opacity=".45"/></linearGradient></defs>
    ${[1, 0.75, 0.5, 0.25].map((f) => `<polygon points="${ring(f)}" fill="${f === 1 ? '#F5F7FF' : 'none'}" stroke="#DDE3F3" stroke-width="1"/>`).join('')}
    ${vals.map((_, i) => `<line x1="${C}" y1="${C}" x2="${pt(i, R)[0]}" y2="${pt(i, R)[1]}" stroke="#DDE3F3"/>`).join('')}
    <polygon points="${shape}" fill="url(#rg)" stroke="#4F6BFF" stroke-width="2.5" stroke-linejoin="round"/>
    ${vals.map((v, i) => { const [x, y] = pt(i, R * Math.max(0.04, (v.p ?? 0) / 100)); return v.p == null ? '' : `<circle cx="${x}" cy="${y}" r="4.5" fill="${v.c}" stroke="#fff" stroke-width="2"/>`; }).join('')}
    ${vals.map((v, i) => { const [x, y] = pt(i, R + 22); return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-size="11" font-weight="800" fill="${v.c}">${esc(v.short)}</text>`; }).join('')}
  </svg>`;
}

const TIP = {
  listening: ['Listen to a podcast in the Library', '#/library'], reading: ['Do a reading mock exam', '#/exams'], writing: ['Check an essay with the AI tutor', '#/tutor'],
  speaking: ['Practise speaking with the AI tutor', '#/tutor'], vocabulary: ['Learn new words in the Word builder', '#/words'], grammar: ['Do a grammar mock exam', '#/exams'],
  pronunciation: ['Use “Say it” in the Word builder', '#/words'],
};

export const skills = {
  title: 'Progress',
  async render(ctx) {
    const sid = ctx.params[0] || ctx.sid;
    if (!sid) return `<div class="page">${emptyState(t('Choose a student first'))}</div>`;
    const [results, marks, attempts, card] = await Promise.all([
      api.results(sid).catch(() => []), api.skillMarks(sid).catch(() => []), api.myAttempts ? api.myAttempts(sid).catch(() => []) : [], api.studentCard(sid).catch(() => null),
    ]);
    if (card && !card.is_me) ctx.setTitle(card.full_name);
    const ev = evidence(results, marks, attempts);
    const rows = SKILLS.map(([k, label, ic, c]) => { const list = ev.filter((e) => e.skill === k); return { k, label, ic, c, p: score(list), n: list.length, tr: trend(list), last: list.sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] }; });
    const have = rows.filter((r) => r.p != null);
    const overall = have.length ? Math.round(have.reduce((a, r) => a + r.p, 0) / have.length) : null;
    const weakest = have.length ? [...have].sort((a, b) => a.p - b.p)[0] : null;
    const ielts = results.filter((r) => Number(r.max_score) === 9);
    const lastI = ielts[0];
    const det = ielts.find((r) => r.details && (r.details.L || r.details.R));
    const open = ctx.state.open;
    return `<div class="page prog">
      <div class="card prog-hero">
        <div class="ph-top"><div><small>${t('Overall level')}</small><b class="ph-lv">${overall == null ? '—' : levelOf(overall)}</b><small>${overall == null ? t('No scores yet') : t('{p}% · based on {n} results', { p: overall, n: ev.length })}</small></div>
          ${lastI ? `<div class="ph-band"><small>IELTS</small><b>${Number(lastI.score).toFixed(1)}</b><small>${esc(fmtDate(lastI.taken_on))}</small></div>` : ''}</div>
        ${radar(rows.map((r) => ({ p: r.p, c: r.c, short: t(r.label) })))}
      </div>
      <h2 class="h2">${t('My skills')}</h2>
      <div class="skill-list">${rows.map((r) => `<button class="card skill-row ${open === r.k ? 'open' : ''}" data-open="${r.k}" style="--c:${r.c}">
          <span class="sk-ic">${icon(r.ic, 20)}</span>
          <span class="sk-main"><span class="sk-top"><b>${t(r.label)}</b><span class="sk-val">${r.p == null ? '—' : r.p + '%'}${r.p != null ? ` <i class="sk-lv">${levelOf(r.p)}</i>` : ''}</span></span>
            <span class="sk-bar"><i style="width:${r.p ?? 0}%"></i></span>
            <small>${r.n ? t('{n} results', { n: r.n }) + (r.tr ? ` · <b class="${r.tr > 0 ? 'up' : 'down'}">${r.tr > 0 ? '▲ +' : '▼ '}${r.tr}%</b>` : '') + (r.last ? ` · ${esc(fmtDate(r.last.date))}` : '') : t('No scores yet')}</small>
            ${open === r.k ? `<span class="sk-more">${ev.filter((e) => e.skill === r.k).slice(0, 6).map((e) => `<span><em>${esc(e.title || t(e.src === 'words' ? 'Word builder' : 'Practice'))}</em><b>${e.pct}%</b></span>`).join('') || `<span><em>${t('Do a test or practise in the app to see this skill.')}</em></span>`}</span>` : ''}
          </span></button>`).join('')}</div>
      ${weakest ? `<a class="card tip-card" href="${TIP[weakest.k][1]}" style="--c:${weakest.c}">${icon('spark', 22)}<span><small>${t('Work on: {s}', { s: t(weakest.label) })}</small><b>${t(TIP[weakest.k][0])}</b></span>${icon('chev', 18)}</a>` : ''}
      ${isStaff(ctx) && card && !card.is_me ? `<button class="btn full" data-act="mark">${icon('plus', 18)} ${t('Add skill scores')}</button>` : ''}
      <h2 class="h2">${t('Exam results')}</h2>
      ${det ? `<div class="skills">${[['L', 'Listening'], ['R', 'Reading'], ['W', 'Writing'], ['S', 'Speaking']].map(([k, l]) => `<div class="card"><b>${det.details[k] ?? '—'}</b><small>${t(l)}</small></div>`).join('')}</div>` : ''}
      ${results.length ? `<div class="list">${results.slice(0, 10).map((r) => { const p = pctOf(r.score, r.max_score); return `<div class="card row-card res-row"><div><b>${esc(r.title)}</b><small>${esc(fmtDate(r.taken_on, { day: 'numeric', month: 'short', year: 'numeric' }))}${r.course ? ' · ' + esc(t(r.course)) : ''}</small></div>
          <span class="res-score ${p >= 75 ? 'g' : p >= 50 ? 'm' : 'l'}">${Number(r.max_score) === 9 ? Number(r.score).toFixed(1) : num(r.score) + '/' + num(r.max_score)}<small>${p}%</small></span></div>`; }).join('')}</div>
        ${results.length > 10 || card?.is_me ? `<a class="btn ghost full" href="#/results">${t('All results')}</a>` : ''}` : emptyState(t('No exam results yet'))}
      ${attempts.length ? `<h2 class="h2">${t('Mock exams')}</h2><div class="list">${attempts.slice(0, 6).map((a) => `<a class="card row-card" href="#/exams/r/${a.id}"><div><b>${esc(a.title || t('Mock exam'))}</b><small>${esc(fmtDate(a.finished_at))}</small></div><span class="res-score ${pctOf(a.score, a.max_score) >= 75 ? 'g' : pctOf(a.score, a.max_score) >= 50 ? 'm' : 'l'}">${a.score}/${a.max_score}<small>${pctOf(a.score, a.max_score)}%</small></span></a>`).join('')}</div>` : ''}
      ${card ? `<div class="sp-stats n3"><div class="card"><small>${t('Words learned')}</small><b>${num(card.words)}</b></div><div class="card"><small>${t('Mock exams')}</small><b>${num(card.exams_done)}</b></div><div class="card"><small>${t('Points')}</small><b>${num(card.points_all)}</b></div></div>` : ''}
      <p class="muted small">${t('Skills are worked out from your test results, mock exams, your teachers’ scores and your practice in the app. Newer results count more.')}</p>
    </div>`;
  },
  bind(root, ctx) {
    root.addEventListener('click', (e) => {
      const o = e.target.closest('[data-open]'); if (o) { ctx.state.open = ctx.state.open === o.dataset.open ? null : o.dataset.open; return ctx.refresh(true); }
      if (e.target.closest('[data-act=mark]')) markSheet(ctx, ctx.params[0]);
    });
  },
};

function markSheet(ctx, sid) {
  sheet(t('Add skill scores'), `<form class="form">
    <label class="lbl" for="mt">${t('What was it? (e.g. Speaking test, unit 5)')}</label><input id="mt" name="title" class="inp" required>
    <p class="muted small" style="margin:0">${t('Write a percent (0–100) or an IELTS band (0–9). Leave empty what you did not check.')}</p>
    <div class="mark-grid">${SKILLS.map(([k, l, , c]) => `<label class="mark-in" style="--c:${c}"><span>${t(l)}</span><input name="${k}" class="inp" inputmode="decimal" placeholder="—"></label>`).join('')}</div>
    <button class="btn full">${t('Save')}</button></form>`, (el, close) => {
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const title = f.title.value.trim();
      const items = SKILLS.map(([k]) => [k, f[k].value.trim().replace(',', '.')]).filter(([, v]) => v !== '' && Number.isFinite(Number(v)));
      if (!items.length) return toast(t('Write at least one score'), 'err');
      try { for (const [k, v] of items) await api.addSkillMark({ student_id: sid, skill: k, score: asPct(v), source: 'teacher', title }); toast(t('Saved')); close(); ctx.refresh(); }
      catch (err) { toast(t(err.message), 'err'); }
    });
  });
}
export { bandOf };
