// Learning tools (mock exams, word builder, translator, library, AI tutor),
// student progress pages, full rankings and the staff "Learning" hub.
import { api } from './api.js';
import { t, lang } from './i18n.js';
import { esc, icon, starSvg, coinSvg, num, fmtDate, monthName, avatar, toast, sheet, confirmBox, emptyState, formData, loading } from './ui.js';
import { parseExam, examToText, isLearned, resizeImage, freeTranslate, norm } from './learn.js';
import { store } from './store.js';
import { CENTER } from './config.js';
import * as WL from './wordlib.js';

const isStaff = (ctx) => ['teacher', 'admin', 'manager', 'kassir'].includes(ctx.me.role);
const isStudent = (ctx) => ctx.me.role === 'student';
const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
const todayKey = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const SUBJECTS = ['English', 'IELTS', 'Russian', 'Math'];
const SUBJ_COLOR = { English: '#15803D', IELTS: '#1E5EFF', Russian: '#B45309', Math: '#0B1F4B' };
const pctOf = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const onPage = (el) => document.body.contains(el);
const AI_MSG = {
  not_configured: 'The AI is not connected yet. The admin needs to add an AI key in Supabase (see the setup guide).',
  not_deployed: 'The AI is not connected yet. The admin needs to add the "ai" function in Supabase (see the setup guide).',
  limit: 'You have used all AI messages for today. Come back tomorrow!',
  inactive: 'Your account is not active yet. Please contact the admin.',
  staff_only: 'Only teachers can do this.',
};
const aiError = (e) => t(AI_MSG[e.code || e.message] || 'The AI could not answer right now. Please try again.') + (e.detail && !AI_MSG[e.code] ? ` (${String(e.detail).slice(0, 160)})` : '');

// open a link or file in a new tab (opens the tab first, so phones don't block it)
async function openLink(getUrl) {
  const w = window.open('about:blank', '_blank');
  try { const url = await getUrl(); if (w) w.location.href = url; else location.href = url; }
  catch (e) { if (w) w.close(); toast(t(e.message), 'err'); }
}
function speak(text, l) {
  try { const u = new SpeechSynthesisUtterance(text); u.lang = l === 'ru' ? 'ru-RU' : l === 'uz' ? 'uz-UZ' : 'en-GB'; speechSynthesis.cancel(); speechSynthesis.speak(u); }
  catch { toast(t('Your phone cannot read text aloud'), 'info'); }
}
// ---------- formatting AI answers: **bold**, *italic*, `code`, lists, and maths ($…$ / $$…$$ / \(…\) / \[…\]) ----------
let katexLoading = null;
export function loadKatex() {
  if (window.katex) return Promise.resolve(true);
  if (!katexLoading) {
    katexLoading = new Promise((resolve) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/katex/katex.min.css'; document.head.appendChild(css);
      const js = document.createElement('script'); js.src = 'vendor/katex/katex.min.js'; js.onload = () => resolve(true); js.onerror = () => resolve(false); document.head.appendChild(js);
    });
  }
  return katexLoading;
}
const hasMath = (t) => /\$[^$\s]|\\\(|\\\[|\\frac|\^\{/.test(t || '');
// when KaTeX is not loaded yet: readable plain maths (½-style is not possible for every fraction, so a/b)
function plainMath(tex) {
  let x = tex;
  for (let k = 0; k < 4; k += 1) x = x.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
  return x.replace(/\\sqrt\{([^{}]*)\}/g, '√($1)').replace(/\\times/g, '×').replace(/\\div/g, '÷').replace(/\\cdot/g, '·').replace(/\\pm/g, '±')
    .replace(/\\le(q)?/g, '≤').replace(/\\ge(q)?/g, '≥').replace(/\\neq/g, '≠').replace(/\\approx/g, '≈').replace(/\\pi/g, 'π').replace(/\\degree|\^\{?\\circ\}?/g, '°')
    .replace(/\^\{?2\}?/g, '²').replace(/\^\{?3\}?/g, '³').replace(/\\(left|right|,|;|!|quad|qquad)/g, ' ').replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\(([\w.²³]+)\)\/\(([\w.²³]+)\)/g, '$1/$2').replace(/[{}]/g, '').replace(/\\/g, '');
}
function renderMath(tex, display) {
  if (!display) tex = tex.replace(/\\frac/g, '\\dfrac'); // bigger, easier-to-read fractions inside sentences
  if (window.katex) { try { return window.katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'html' }); } catch { /* fall through */ } }
  return `<span class="math-fallback">${esc(plainMath(tex))}</span>`;
}
function inline(t) {
  return t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*(?!\s)([^*\n]+?)\*(?=[\s).,:;!?]|$)/g, '$1<i>$2</i>')
    .replace(/(^|[\s(])_(?!\s)([^_\n]+?)_(?=[\s).,:;!?]|$)/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
}
function rich(text) {
  const math = [];
  const keep = (tex, display) => { math.push(renderMath(tex.trim(), display)); return `\u0000${math.length - 1}\u0000`; };
  let s = String(text || '')
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => keep(m, true)).replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => keep(m, true))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => keep(m, false)).replace(/\$(?!\s)([^$\n]{1,200}?)(?<!\s)\$/g, (_, m) => keep(m, false));
  s = esc(s);
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  s.split('\n').forEach((line) => {
    let m;
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); return; }
    if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) { if (list !== 'ol') { close(); out.push(`<ol start="${m[1]}">`); list = 'ol'; } out.push(`<li>${inline(m[2])}</li>`); return; }
    close();
    if ((m = line.match(/^\s*#{1,4}\s+(.*)$/))) { out.push(`<b>${inline(m[1])}</b><br>`); return; }
    out.push(line.trim() ? inline(line) + '<br>' : '<br>');
  });
  close();
  return out.join('').replace(/(<br>){3,}/g, '<br><br>').replace(/^(<br>)+|(<br>)+$/g, '').replace(/\u0000(\d+)\u0000/g, (_, n) => math[Number(n)]);
}
const groupOptions = (groups, sel) => `<option value="">${t('All groups')}</option>` + groups.map((g) => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
async function staffGroups(ctx) { try { return ctx.me.role === 'admin' ? await api.groups() : await api.myGroups(); } catch { return []; } }

// =====================================================================
// RANKING — every student; tap a name to open their progress
// =====================================================================
export const rank = {
  title: 'Ranking',
  async render(ctx) {
    const staff = isStaff(ctx);
    const scope = ctx.state.scope || (staff ? 'all' : 'group'), period = ctx.state.period || 'month';
    const groups = staff ? await staffGroups(ctx) : [];
    const grp = staff && (scope === 'group' || scope === 'course') ? (ctx.state.grp || groups[0]?.id || null) : null;
    const [rows, rules, fame] = await Promise.all([
      api.ranking(scope, period, staff ? null : ctx.sid, grp), staff ? Promise.resolve([]) : api.rules(), api.wallOfFame().catch(() => []),
    ]);
    const q = (ctx.state.q || '').toLowerCase();
    const shown = q ? rows.filter((r) => r.full_name.toLowerCase().includes(q)) : rows;
    const podium = q ? [] : rows.slice(0, 3);
    const order = [podium[1], podium[0], podium[2]].filter(Boolean);
    const list = q ? shown : rows.slice(3);
    const meRow = rows.find((r) => r.is_me);
    const scopes = [['all', t('Center')], ['group', t('Group')], ['course', t('Course')], ['branch', t('Branch')]];
    const row = (r) => `<a class="rank-row ${r.is_me ? 'me' : ''}" href="#/student/${r.student_id}" ${r.is_me ? 'id="me-row"' : ''}><b class="pl">${r.place}</b>${avatar(r.full_name, r.avatar_url, 'sm')}<span class="nm">${esc(r.is_me ? t('You') + ' · ' + r.full_name : r.full_name)}${r.vip ? ' <i class="vip">VIP</i>' : ''}${r.group_name ? `<small>${esc(r.group_name)}</small>` : ''}</span><span class="pts">${starSvg(16)}${num(r.points)}</span></a>`;
    return `<div class="page rank">
      <div class="rank-hero">
        <div class="seg light">${[['week', t('Week')], ['month', t('Month')], ['all', t('All time')]].map(([k, l]) => `<button class="${k === period ? 'on' : ''}" data-act="period" data-v="${k}">${esc(l)}</button>`).join('')}</div>
        <div class="seg dark four">${scopes.map(([k, l]) => `<button class="${k === scope ? 'on' : ''}" data-act="scope" data-v="${k}">${esc(l)}</button>`).join('')}</div>
        ${staff && grp ? `<select class="inp grp-pick" data-grp aria-label="${esc(t('Group'))}">${groups.map((g) => `<option value="${g.id}" ${g.id === grp ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}
        ${order.length ? `<div class="podium">${order.map((r) => `<a class="pod p${r.place}" href="#/student/${r.student_id}">${avatar(r.full_name, r.avatar_url, 'av')}<b>${esc(r.is_me ? t('You') : r.full_name.split(' ')[0])}${r.vip ? ' <i class="vip">VIP</i>' : ''}</b><div class="step"><b>${r.place}</b><small>${num(r.points)} ${t('pts')}</small></div></a>`).join('')}</div>` : rows.length ? '' : `<p class="muted center">${t('No ranking yet')}</p>`}
      </div>
      <div class="rank-tools"><label class="search">${icon('search', 18)}<input class="inp" type="search" data-q placeholder="${esc(t('Find a student'))}" value="${esc(ctx.state.q || '')}"></label>
        <small class="muted">${t('{n} students', { n: rows.length })}</small>${meRow && meRow.place > 3 && !q ? `<button class="btn sm ghost" data-act="me">${t('My place')}: #${meRow.place}</button>` : ''}</div>
      <div class="list rank-list">${list.map(row).join('') || (q ? emptyState(t('Nobody found')) : '')}</div>
      ${fame.length ? `<div class="card fame"><h2>${starSvg(22)} ${t('Student of the Month')}</h2>${fame.map((f) => `<a class="row-item" href="#/student/${f.student_id}"><span>${esc(f.full_name)}<small>${esc(f.group_name || '')}</small></span><span class="pill late">${esc(cap(monthName(f.month)))}</span></a>`).join('')}</div>` : ''}
      ${rules.length ? `<div class="card rules"><h2>${t('How to earn points')}</h2><p class="conv">${coinSvg(20)} <b>${t('100 points = 1 coin')}</b></p>${rules.map((r) => `<div class="row-item"><span>${esc(t(r.label))}</span><span class="b gold">+${r.points} ${t('pts')}</span></div>`).join('')}
      <p class="muted small">${t('Points are added automatically. They decide your rank and never go down. Every 100 points become 1 coin to spend in the Shop.')}</p></div>` : ''}
    </div>`;
  },
  bind(root, ctx) {
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      if (b.dataset.act === 'me') { root.querySelector('#me-row')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      ctx.state[b.dataset.act] = b.dataset.v; ctx.refresh();
    });
    root.querySelector('[data-grp]')?.addEventListener('change', (e) => { ctx.state.grp = e.target.value; ctx.refresh(); });
    const qi = root.querySelector('[data-q]');
    let tm; qi.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { ctx.state.q = qi.value.trim(); ctx.refresh(true); setTimeout(() => { const n = document.querySelector('[data-q]'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }, 30); }, 250); });
  },
};

// =====================================================================
// STUDENT PROGRESS PAGE
// =====================================================================
const BADGES = [
  ['star_month', 'Student of the Month', 'trophy', '#D99A00'], ['perfect_month', 'Perfect month', 'medal', '#7C3AED'], ['perfect_week', 'Perfect week', 'star', '#1E5EFF'],
  ['level', 'Level passed', 'arrow', '#15803D'], ['test_top', 'Best test in the group', 'chart', '#B91C1C'], ['referral', 'Brought a friend', 'users', '#0F766E'], ['practice', 'Practice days', 'fire', '#C2410C'],
];
export const student = {
  title: 'Progress',
  async render(ctx) {
    const id = ctx.params[0] || ctx.sid;
    const c = await api.studentCard(id);
    ctx.setTitle(c.is_me ? t('My progress') : c.full_name);
    const canPhoto = c.is_me || ['admin', 'manager'].includes(ctx.me.role);
    const maxM = Math.max(1, ...c.months.map((m) => m.pts));
    const badges = BADGES.filter(([k]) => c.badges?.[k]);
    const a = c.attendance, h = c.homework;
    return `<div class="page sp">
      <div class="card sp-head">
        <div class="sp-photo">${avatar(c.full_name, c.avatar_url, 'xl')}${canPhoto ? `<label class="photo-btn" aria-label="${esc(t('Change photo'))}">${icon('camera', 18)}<input type="file" accept="image/*" data-photo hidden></label>` : ''}</div>
        <b class="sp-name">${esc(c.full_name)}${c.vip ? ' <i class="vip">VIP</i>' : ''}</b>
        <div class="chips wrap">${c.groups.map((g) => `<span class="chip" style="border-color:${esc(g.color || '#1E5EFF')}">${esc(g.name)}${g.teacher ? ` · <small>${esc(g.teacher)}</small>` : ''}</span>`).join('') || `<small class="muted">${t('No group yet')}</small>`}</div>
        ${c.since ? `<small class="muted">${t('Studying since {d}', { d: fmtDate(c.since, { day: 'numeric', month: 'long', year: 'numeric' }) })}</small>` : ''}
      </div>
      <div class="sp-stats ${c.coins !== undefined ? 'n4' : 'n3'}">
        <div class="card"><small>${t('Place in the center')}</small><b>#${c.place}</b><small>${t('of {n}', { n: c.total })}</small></div>
        <div class="card"><small>${t('Points')}</small><b>${num(c.points_all)}</b><small>${t('+{n} this month', { n: num(c.points_month) })}</small></div>
        ${c.coins !== undefined ? `<div class="card"><small>${t('Coins')}</small><b>${num(c.coins)}</b><small>${coinSvg(14)}</small></div>` : ''}
        <div class="card"><small>${t('Words learned')}</small><b>${num(c.words)}</b><small>${t('Mock exams: {n}', { n: c.exams_done })}</small></div>
      </div>
      <div class="card"><h2 class="h3">${t('Points by month')}</h2>
        <div class="bars6">${c.months.map((m) => `<div class="b6"><span class="v">${m.pts ? num(m.pts) : ''}</span><i style="height:${Math.max(3, Math.round((m.pts / maxM) * 100))}%"></i><small>${esc(fmtDate(m.m, { month: 'short' }))}</small></div>`).join('')}</div>
      </div>
      ${badges.length ? `<div class="card"><h2 class="h3">${t('Badges')}</h2><div class="badges">${badges.map(([k, l, ic, col]) => `<div class="badge"><span style="background:${col}">${icon(ic, 20)}</span><b>${c.badges[k] > 1 ? '×' + c.badges[k] : ''}</b><small>${t(l)}</small></div>`).join('')}</div></div>` : ''}
      ${a && a.total ? `<div class="card att-mini sp-att"><span class="ring" style="--p:${pctOf(a.present + a.late, a.total)}"><b>${pctOf(a.present + a.late, a.total)}%</b></span><div><b>${t('Attendance')}</b><small>${t('last 90 days')} · ${t('{p} on time, {l} late, {a} absent', { p: a.present, l: a.late, a: a.absent })}</small></div></div>` : ''}
      ${h && h.given ? `<div class="card"><h2 class="h3">${t('Homework')} <small class="muted">${t('last 90 days')}</small></h2><div class="hbar"><i class="f" style="width:${pctOf(h.full, h.given)}%"></i><i class="p" style="width:${pctOf(h.partial, h.given)}%"></i></div>
        <small class="muted">${t('{f} of {n} done fully, {p} partly', { f: h.full, n: h.given, p: h.partial })}</small></div>` : ''}
      ${c.tests?.length ? `<div class="card"><h2 class="h3">${t('Test results')}</h2>${c.tests.map((x) => `<div class="row-item"><span>${esc(x.title)}<small>${esc(fmtDate(x.taken_on))}</small></span><b>${num(x.score)} / ${num(x.max)}</b></div>`).join('')}</div>` : ''}
      ${c.recent.length ? `<div class="card"><h2 class="h3">${t('Latest achievements')}</h2>${c.recent.map((r) => `<div class="row-item"><span>${esc(t(r.reason))}<small>${esc(fmtDate(r.at))}</small></span><span class="b gold">+${r.points} ${t('pts')}</span></div>`).join('')}</div>` : ''}
      ${!c.full ? `<p class="muted small center">${t('Attendance, homework and test scores are visible only to the student, their parents and teachers.')}</p>` : ''}
      ${c.full !== false ? `<a class="btn full" href="#/skills${c.is_me ? '' : '/' + esc(id)}">${icon('chart', 18)} ${t('Skills and exam results')}</a>` : ''}
      ${c.is_me ? `<div class="row2"><a class="btn ghost" href="#/rank">${icon('trophy', 18)} ${t('Ranking')}</a><a class="btn ghost" href="#/words">${icon('cards', 18)} ${t('Word builder')}</a></div>` : ''}
    </div>`;
  },
  bind(root, ctx) {
    root.querySelector('[data-photo]')?.addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { toast(t('Uploading…'), 'info'); const blob = await resizeImage(f); await api.uploadAvatar(blob, ctx.params[0] && ctx.params[0] !== ctx.me.id ? ctx.params[0] : null); toast(t('Photo updated')); ctx.refresh(); }
      catch (err) { toast(t(err.message), 'err'); }
    });
  },
};

// =====================================================================
// MOCK EXAMS
// =====================================================================
export const exams = {
  title: 'Mock exams',
  async render(ctx) {
    const [p0, p1] = ctx.params;
    if (p0 === 'r') return reviewView(ctx, p1);
    if (p0 === 'edit') return editExamView(ctx, p1);
    if (p0 === 'res') return resultsView(ctx, p1);
    if (p0) return takeView(ctx, p0);
    const staff = isStaff(ctx);
    const [list, mine] = await Promise.all([api.exams(), isStudent(ctx) ? api.myAttempts() : Promise.resolve([])]);
    const subj = ctx.state.subj || 'All';
    const shown = subj === 'All' ? list : list.filter((e) => e.subject === subj);
    return `<div class="page">
      ${staff ? `<a class="btn full" href="#/exams/edit/new">${icon('plus', 18)} ${t('New exam')}</a>` : `<p class="muted small">${t('Practise in real exam conditions. Your score is saved and you get +5 points for daily practice.')}</p>`}
      <div class="chips">${['All', ...SUBJECTS].map((s) => `<button class="chip ${s === subj ? 'on' : ''}" data-subj="${s}">${t(s)}</button>`).join('')}</div>
      <div class="list">${shown.map((e) => `<div class="card exam-card" style="--c:${SUBJ_COLOR[e.subject] || '#334155'}">
          <div class="ec-top"><span class="tag">${esc(t(e.subject))}${e.level ? ' · ' + esc(e.level) : ''}</span>${e.best ? `<span class="pill ${e.best.score / e.best.max_score >= 0.7 ? 'present' : 'late'}">${t('Best')}: ${pctOf(e.best.score, e.best.max_score)}%</span>` : ''}${staff && !e.published ? `<span class="pill absent">${t('Hidden')}</span>` : ''}</div>
          <b>${esc(e.title)}</b>${e.description ? `<small class="muted">${esc(e.description)}</small>` : ''}
          <div class="ec-foot"><small>${icon('clip', 14)} ${t('{n} questions', { n: e.questions })} · ${icon('clock', 14)} ${t('{n} min', { n: e.duration_min })}</small>
          ${staff ? `<span class="acts"><a class="icon-btn" href="#/exams/res/${e.id}" aria-label="${esc(t('Results'))}">${icon('chart', 18)}</a><a class="icon-btn" href="#/exams/edit/${e.id}" aria-label="${esc(t('Edit'))}">${icon('edit', 18)}</a><a class="btn sm ghost" href="#/exams/${e.id}">${t('Preview')}</a></span>` : `<a class="btn sm" href="#/exams/${e.id}">${e.tries ? t('Try again') : t('Start')}</a>`}</div>
        </div>`).join('') || emptyState(t('No exams yet'))}</div>
      ${mine.length ? `<h2 class="h2">${t('My results')}</h2><div class="card">${mine.slice(0, 15).map((a) => `<a class="row-item" href="#/exams/r/${a.id}"><span>${esc(a.title)}<small>${esc(fmtDate(a.finished_at, { day: 'numeric', month: 'short', year: 'numeric' }))}</small></span><b>${a.score}/${a.max_score} · ${pctOf(a.score, a.max_score)}%</b></a>`).join('')}</div>` : ''}
    </div>`;
  },
  bind(root, ctx) {
    const [p0] = ctx.params;
    if (p0 === 'edit') return bindEditExam(root, ctx);
    if (p0 && p0 !== 'r' && p0 !== 'res') return bindTake(root, ctx);
    root.addEventListener('click', (e) => { const s = e.target.closest('[data-subj]'); if (s) { ctx.state.subj = s.dataset.subj; ctx.refresh(); } });
  },
};

const qHtml = (q, ans, res, key) => {
  const mark = res ? (res[q.id] ? 'ok' : 'bad') : '';
  const right = key?.[q.id] || [];
  return `<div class="card q ${mark}" id="${q.id}"><b class="qn">${q.n}</b><p class="qt">${esc(q.text).replace(/_{2,}/g, '<span class="gap">_____</span>').replace(/\n/g, '<br>')}</p>
    ${q.options.length ? `<div class="opts" role="radiogroup">${q.options.map((o) => `<label class="opt ${res && right.includes(o.k) ? 'right' : ''} ${res && ans?.[q.id] === o.k && !res[q.id] ? 'wrong' : ''}"><input type="radio" name="${q.id}" value="${o.k}" ${ans?.[q.id] === o.k ? 'checked' : ''} ${res ? 'disabled' : ''}><span class="ok">${o.k.toUpperCase()}</span><span>${esc(o.t)}</span></label>`).join('')}</div>`
    : `<input class="inp" name="${q.id}" value="${esc(ans?.[q.id] || '')}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(t('Your answer'))}" ${res ? 'disabled' : ''}>${res && !res[q.id] && right.length ? `<small class="right-ans">${t('Correct answer')}: <b>${esc(right[0])}</b></small>` : ''}`}
  </div>`;
};
const sectionsHtml = (content, ans, res, key) => content.sections.map((s) => `<section class="ex-sec">
  ${s.title ? `<h2 class="h2">${esc(s.title)}</h2>` : ''}
  ${s.audio ? `<audio controls preload="none" src="${esc(s.audio)}" class="ex-audio"></audio>` : ''}
  ${s.passage ? `<details class="card passage" open><summary>${t('Reading passage')}</summary>${s.passage.split('\n').map((p) => `<p>${esc(p)}</p>`).join('')}</details>` : ''}
  ${s.questions.map((q) => qHtml(q, ans, res, key)).join('')}</section>`).join('');

async function takeView(ctx, id) {
  const ex = await api.exam(id);
  ctx.state.exam = ex;
  ctx.setTitle(ex.title);
  const total = ex.content.sections.reduce((n, s) => n + s.questions.length, 0);
  const st = ctx.state;
  if (st.result) {
    const r = st.result;
    return `<div class="page">
      <div class="card score-card ${r.percent >= 70 ? 'good' : r.percent >= 50 ? 'mid' : 'low'}"><span class="ring big" style="--p:${r.percent}"><b>${r.percent}%</b></span>
        <div><b>${t('{s} of {m} correct', { s: r.score, m: r.max })}</b><small>${r.percent >= 85 ? t('Excellent work!') : r.percent >= 70 ? t('Good result!') : r.percent >= 50 ? t('Not bad — keep practising.') : t('Keep going — review the mistakes below.')}</small></div></div>
      <div class="row2"><button class="btn ghost" data-act="again">${icon('refresh', 18)} ${t('Try again')}</button><a class="btn" href="#/exams">${t('All exams')}</a></div>
      ${r.key ? '' : `<p class="muted small">${t('The teacher has hidden the correct answers for this exam.')}</p>`}
      ${sectionsHtml(ex.content, st.answers, r.results, r.key)}
    </div>`;
  }
  if (!st.running) {
    const saved = store.get('motive-exam-' + id + '-' + ctx.me.id);
    return `<div class="page"><div class="card exam-intro" style="--c:${SUBJ_COLOR[ex.subject] || '#334155'}">
      <span class="tag">${esc(t(ex.subject))}${ex.level ? ' · ' + esc(ex.level) : ''}</span><h2>${esc(ex.title)}</h2>${ex.description ? `<p class="muted">${esc(ex.description)}</p>` : ''}
      <div class="ei-facts"><span>${icon('clip', 18)} ${t('{n} questions', { n: total })}</span><span>${icon('clock', 18)} ${t('{n} min', { n: ex.duration_min })}</span></div>
      <ul class="muted small"><li>${t('The timer starts when you press Start. When time is up, the exam is sent automatically.')}</li><li>${t('Your answers are kept on this phone if the page closes.')}</li><li>${t('You will see your score and mistakes at the end.')}</li></ul>
      ${isStudent(ctx) ? `<button class="btn full big" data-act="start">${saved ? t('Continue') : t('Start')}</button>` : `<button class="btn full ghost" data-act="start">${t('Preview as a student')}</button>`}
    </div></div>`;
  }
  return `<div class="page exam-run">
    <div class="ex-bar"><span class="timer" data-timer>--:--</span><span class="muted" data-count>0/${total}</span><button class="btn sm" data-act="submit">${t('Finish')}</button></div>
    <form data-exam>${sectionsHtml(ex.content, st.answers, null, null)}</form>
    <button class="btn full big" data-act="submit">${t('Finish and see my score')}</button>
  </div>`;
}

function bindTake(root, ctx) {
  const st = ctx.state, ex = st.exam, id = ex.id;
  const saveKey = 'motive-exam-' + id + '-' + ctx.me.id;
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'start') {
      let saved = null; try { saved = JSON.parse(store.get(saveKey) || 'null'); } catch { /* ignore */ }
      Object.assign(st, { running: true, answers: saved?.answers || {}, started: saved?.started || new Date().toISOString(), result: null });
      ctx.refresh(); return;
    }
    if (b.dataset.act === 'again') { Object.assign(st, { running: false, result: null, answers: {} }); store.remove?.(saveKey); ctx.refresh(); return; }
    if (b.dataset.act === 'submit') submit(false);
  });
  if (!st.running || st.result) return;
  const form = root.querySelector('[data-exam]');
  const total = ex.content.sections.reduce((n, s) => n + s.questions.length, 0);
  const count = () => { const n = Object.values(st.answers).filter((v) => String(v).trim()).length; root.querySelectorAll('[data-count]').forEach((x) => (x.textContent = `${n}/${total}`)); return n; };
  const persist = () => store.set(saveKey, JSON.stringify({ answers: st.answers, started: st.started }));
  form.addEventListener('input', (e) => { const el = e.target; if (!el.name) return; st.answers[el.name] = el.value; count(); persist(); });
  count();
  const end = new Date(st.started).getTime() + ex.duration_min * 60000;
  const tEl = root.querySelector('[data-timer]');
  let sent = false;
  const tick = () => {
    if (!onPage(root)) { clearInterval(iv); return; }
    const left = Math.max(0, end - Date.now());
    tEl.textContent = `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`;
    tEl.classList.toggle('low', left < 120000);
    if (left <= 0) { clearInterval(iv); submit(true); }
  };
  const iv = setInterval(tick, 1000); tick();
  async function submit(auto) {
    if (sent) return;
    if (!isStudent(ctx)) { toast(t('This is a preview. Only students can send answers.'), 'info'); return; }
    const n = count();
    if (!auto && n < total && !(await confirmBox(t('You answered {n} of {m} questions. Finish anyway?', { n, m: total }), t('Finish')))) return;
    sent = true; clearInterval(iv);
    try {
      const r = await api.submitExam(id, st.answers, st.started);
      store.remove?.(saveKey);
      Object.assign(st, { result: r, running: false });
      if (auto) toast(t('Time is up — your answers were sent.'), 'info');
      ctx.refresh(); window.scrollTo?.(0, 0);
    } catch (err) { sent = false; toast(t(err.message), 'err'); }
  }
}

async function reviewView(ctx, attemptId) {
  const r = await api.examReview(attemptId);
  ctx.setTitle(r.exam.title);
  const res = {}; r.exam.content.sections.forEach((s) => s.questions.forEach((q) => { res[q.id] = r.key ? (r.key[q.id] || []).map(norm).includes(norm(r.answers[q.id])) : null; }));
  const pc = pctOf(r.score, r.max);
  return `<div class="page"><div class="card score-card ${pc >= 70 ? 'good' : pc >= 50 ? 'mid' : 'low'}"><span class="ring big" style="--p:${pc}"><b>${pc}%</b></span><div><b>${t('{s} of {m} correct', { s: r.score, m: r.max })}</b><small>${esc(fmtDate(r.finished_at, { day: 'numeric', month: 'long', year: 'numeric' }))}</small></div></div>
    ${r.key ? sectionsHtml(r.exam.content, r.answers, res, r.key) : `<p class="muted">${t('The teacher has hidden the correct answers for this exam.')}</p>`}</div>`;
}

async function resultsView(ctx, id) {
  const [ex, rows] = await Promise.all([api.exam(id), api.examResults(id)]);
  ctx.setTitle(t('Results') + ': ' + ex.title);
  const avg = rows.length ? Math.round(rows.reduce((a, r) => a + pctOf(r.score, r.max_score), 0) / rows.length) : 0;
  return `<div class="page"><div class="grid2"><div class="card stat"><small>${t('Attempts')}</small><b>${rows.length}</b></div><div class="card stat"><small>${t('Average')}</small><b>${avg}%</b></div></div>
    <div class="card">${rows.map((r) => `<div class="row-item"><a href="#/student/${r.student_id}">${esc(r.full_name)}<small>${esc(fmtDate(r.finished_at, { day: 'numeric', month: 'short' }))}</small></a><a href="#/exams/r/${r.id}"><b>${r.score}/${r.max_score} · ${pctOf(r.score, r.max_score)}%</b></a></div>`).join('') || emptyState(t('Nobody has taken this exam yet'))}</div></div>`;
}

const FORMAT_HELP = `## Section 1
>> A reading passage (optional, one or more lines)
1. She ___ to school every day.
a) go
b) goes *
c) going
2. The capital of Uzbekistan is ___.
= Tashkent | Toshkent`;

async function editExamView(ctx, id) {
  const groups = await staffGroups(ctx);
  let ex = { title: '', subject: 'English', level: '', duration_min: 30, description: '', content: { sections: [] }, group_id: '', show_answers: true, published: true }, key = {};
  if (id && id !== 'new') { [ex, key] = await Promise.all([api.exam(id), api.examKey(id)]); }
  ctx.setTitle(id === 'new' ? t('New exam') : t('Edit exam'));
  ctx.state.editing = ex;
  const text = ctx.state.draft ?? (id === 'new' ? '' : examToText(ex.content, key));
  return `<div class="page"><form class="form card" data-exform>
    <label class="lbl" for="et">${t('Title')}</label><input id="et" name="title" class="inp" required value="${esc(ex.title)}" placeholder="${esc(t('e.g. IELTS Reading — Test 2'))}">
    <div class="row2"><div><label class="lbl" for="es">${t('Subject')}</label><select id="es" name="subject" class="inp">${SUBJECTS.map((s) => `<option value="${s}" ${s === ex.subject ? 'selected' : ''}>${t(s)}</option>`).join('')}</select></div>
      <div><label class="lbl" for="el">${t('Level')}</label><input id="el" name="level" class="inp" value="${esc(ex.level || '')}" placeholder="${esc(t('e.g. B1'))}"></div></div>
    <div class="row2"><div><label class="lbl" for="ed">${t('Minutes')}</label><input id="ed" name="duration_min" type="number" min="1" max="240" class="inp" value="${ex.duration_min}"></div>
      <div><label class="lbl" for="eg">${t('Who can take it')}</label><select id="eg" name="group_id" class="inp">${groupOptions(groups, ex.group_id)}</select></div></div>
    <label class="lbl" for="edesc">${t('Short description')}</label><input id="edesc" name="description" class="inp" value="${esc(ex.description || '')}">
    <label class="check"><input type="checkbox" name="show_answers" ${ex.show_answers !== false ? 'checked' : ''}> ${t('Show correct answers after finishing')}</label>
    <label class="check"><input type="checkbox" name="published" ${ex.published !== false ? 'checked' : ''}> ${t('Visible to students')}</label>
    <div class="ai-row"><button type="button" class="btn sm ghost" data-act="ai">${icon('spark', 16)} ${t('Write questions with AI')}</button><button type="button" class="btn sm ghost" data-act="help">${t('Format help')}</button></div>
    <label class="lbl" for="etx">${t('Questions')}</label>
    <textarea id="etx" name="text" class="inp mono" rows="16" placeholder="${esc(FORMAT_HELP)}">${esc(text)}</textarea>
    <p class="small" data-check></p>
    <button class="btn full big">${t('Save exam')}</button>
    ${id !== 'new' ? `<button type="button" class="btn full ghost danger" data-act="del">${icon('trash', 18)} ${t('Delete exam')}</button>` : ''}
  </form></div>`;
}

function bindEditExam(root, ctx) {
  const id = ctx.params[1];
  const form = root.querySelector('[data-exform]');
  const ta = form.querySelector('textarea');
  const chk = form.querySelector('[data-check]');
  const check = () => { const p = parseExam(ta.value); chk.className = 'small ' + (p.errors.length ? 'r' : 'ok-t'); chk.textContent = p.count ? (p.errors.length ? p.errors.slice(0, 3).join(' · ') : t('{n} questions — ready to save', { n: p.count })) : ''; return p; };
  ta.addEventListener('input', () => { ctx.state.draft = ta.value; check(); });
  check();
  form.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'help') sheet(t('Format help'), `<p class="muted small">${t('Write each question on a new line starting with its number. Put * after the correct option. For gap questions write = and the answer (several answers with |). Start a new section with ##, add a reading passage with >>.')}</p><pre class="mono pre">${esc(FORMAT_HELP)}</pre>`);
    if (b.dataset.act === 'del') {
      if (!(await confirmBox(t('Delete this exam and all its results?'), t('Delete')))) return;
      try { await api.deleteExam(id); toast(t('Deleted')); location.hash = '#/exams'; } catch (err) { toast(t(err.message), 'err'); }
    }
    if (b.dataset.act === 'ai') {
      sheet(t('Write questions with AI'), `<form class="form" data-aif>
        <label class="lbl" for="at">${t('Topic')}</label><input id="at" name="topic" class="inp" required placeholder="${esc(t('e.g. Past Simple vs Present Perfect'))}">
        <div class="row2"><div><label class="lbl" for="al">${t('Level')}</label><input id="al" name="level" class="inp" value="${esc(form.level.value)}" placeholder="B1"></div>
          <div><label class="lbl" for="an">${t('Questions')}</label><input id="an" name="n" type="number" min="3" max="40" class="inp" value="15"></div></div>
        <label class="check"><input type="checkbox" name="passage"> ${t('Include a reading passage')}</label>
        <button class="btn full">${icon('spark', 18)} ${t('Write')}</button><p class="muted small">${t('Always check AI questions before saving.')}</p></form>`, (el, close) => {
        el.querySelector('form').addEventListener('submit', async (ev) => {
          ev.preventDefault(); const f = formData(ev.target); const btn = ev.target.querySelector('.btn'); btn.disabled = true; btn.textContent = t('Writing…');
          try {
            const r = await api.ai('exam', { text: `Subject: ${form.subject.value}. Level: ${f.level || 'any'}. Topic: ${f.topic}. Number of questions: ${f.n}. ${f.passage ? 'Start with a reading passage of about 300 words, then questions about it.' : ''} Mix multiple-choice and gap-fill questions.`, lang: lang() });
            ta.value = (ta.value.trim() ? ta.value.trim() + '\n\n' : '') + r.reply.replace(/^```\w*\n?|```$/g, '').trim();
            ctx.state.draft = ta.value; check(); close();
            if (!form.title.value) form.title.value = f.topic;
          } catch (err) { toast(aiError(err), 'err'); btn.disabled = false; btn.textContent = t('Write'); }
        });
      });
    }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(form); const p = check();
    if (!p.count) return toast(t('Add at least one question'), 'err');
    if (p.errors.length) return toast(p.errors[0], 'err');
    const btn = form.querySelector('.btn.big'); btn.disabled = true;
    try {
      await api.saveExam({ id: id !== 'new' ? id : null, title: f.title, subject: f.subject, level: f.level, description: f.description, duration_min: Number(f.duration_min) || 30,
        group_id: f.group_id || null, show_answers: form.show_answers.checked, published: form.published.checked, content: p.content }, p.key);
      ctx.state.draft = undefined; toast(t('Saved')); location.hash = '#/exams';
    } catch (err) { toast(t(err.message), 'err'); btn.disabled = false; }
  });
}

// =====================================================================
// WORD BUILDER
// =====================================================================
const meaningOf = (w, set) => (set.subject === 'Russian' ? (lang() === 'en' ? w.en || w.uz : w.uz || w.en) : (lang() === 'ru' ? w.ru || w.uz : w.uz || w.ru)) || '';
const otherOf = (w, set) => (set.subject === 'Russian' ? (lang() === 'en' ? w.uz : w.en) : (lang() === 'ru' ? w.uz : w.ru)) || '';
const speakLang = (set) => (set.subject === 'Russian' ? 'ru' : 'en');
const dueCount = (set) => (set.words || []).filter((w) => { const p = set.progress?.[w.w]; return !p || p.d <= todayKey(); }).length;

export const words = {
  title: 'Word builder',
  async render(ctx) {
    const id = ctx.params[0];
    if (id === 'lib') return libDeckView(ctx, ctx.params[1]);
    if (id) return setView(ctx, id);
    const staff = isStaff(ctx);
    const [sets, lib] = await Promise.all([api.vocabSets(), libraryBlock(ctx).catch(() => '')]);
    const mine = sets.filter((s) => s.mine), center = sets.filter((s) => !s.mine);
    const card = (s) => `<a class="card vset" href="#/words/${s.id}" style="--c:${SUBJ_COLOR[s.subject] || '#334155'}">
      <div class="vs-top"><span class="tag">${esc(t(s.subject))}${s.level ? ' · ' + esc(s.level) : ''}</span>${staff && !s.mine && !s.published ? `<span class="pill absent">${t('Hidden')}</span>` : ''}</div>
      <b>${esc(s.mine ? t('My words') : s.title)}</b>
      ${isStudent(ctx) ? `<div class="pbar"><i style="width:${pctOf(s.learned, s.count)}%"></i></div><small class="muted">${t('{l} of {n} learned', { l: s.learned, n: s.count })} · ${t('{n} to review', { n: dueCount(s) })}</small>` : `<small class="muted">${t('{n} words', { n: s.count })}</small>`}
    </a>`;
    return `<div class="page wb">
      ${lib}
      <div class="row2"><button class="btn ghost" data-act="add">${icon('plus', 18)} ${t('Add a word')}</button>${staff ? `<button class="btn" data-act="newset">${icon('plus', 18)} ${t('New word set')}</button>` : `<a class="btn ghost" href="#/translate">${icon('translate', 18)} ${t('Translator')}</a>`}</div>
      ${mine.length ? `<div class="list">${mine.map(card).join('')}</div>` : ''}
      ${center.length || staff ? `<h2 class="h2">${t('Word sets from teachers')}</h2><div class="list">${center.map(card).join('') || emptyState(t('No word sets yet'))}</div>` : ''}
      <p class="muted small">${t('Words come back for review on the right day (1, 2, 4, 8, 16 days). A word is "learned" after 4 correct answers in a row.')}</p>
    </div>`;
  },
  bind(root, ctx) {
    if (ctx.params[0] === 'lib') return bindLibDeck(root, ctx);
    if (ctx.params[0]) return bindSet(root, ctx);
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'add') addWordSheet(ctx);
      if (b.dataset.act === 'newset') vocabSetSheet(ctx, null);
      if (b.dataset.act === 'libtab') { ctx.state.lib = b.dataset.v; ctx.refresh(true); }
      if (b.dataset.act === 'lv') { ctx.state['lv_' + (ctx.state.lib || 'en')] = b.dataset.v; ctx.refresh(true); }
    });
  },
};

// ---------- the built-in word library on the Word builder page
const LIB_TABS = [['en', 'English', 'Oxford 3000'], ['ru', 'Русский', 'Russian'], ['ph', 'Phrases', 'Everyday phrases']];
async function availableLevels(kind) {
  const lv = kind === 'en' ? WL.EN_LEVELS : kind === 'ru' ? WL.RU_LEVELS : ['en', 'ru'];
  const n = await Promise.all(lv.map((l) => WL.levelCount(kind, l)));
  return lv.map((l, i) => [l, n[i]]).filter(([, c]) => c > 0);
}
async function libraryBlock(ctx) {
  const tab = ctx.state.lib || 'en';
  const lvs = await availableLevels(tab);
  if (!lvs.length) return '';
  const lv = lvs.find(([l]) => l === ctx.state['lv_' + tab])?.[0] || lvs[0][0];
  const [decks, prog] = await Promise.all([WL.levelDecks(tab, lv), isStudent(ctx) ? WL.libProgress() : Promise.resolve({})]);
  await WL.resolveImages(decks.map((d) => d.words[0]?.img), 3000);
  const all = decks.flatMap((d) => d.words);
  const learned = WL.learnedIn(all, prog), later = WL.laterIn(all, prog);
  const lvLabel = (l) => (tab === 'ph' ? (l === 'ru' ? 'Русский' : 'English') : l);
  return `<section class="lib">
    <div class="lib-tabs">${LIB_TABS.map(([k, a, b]) => `<button class="${k === tab ? 'on' : ''}" data-act="libtab" data-v="${k}"><b>${esc(k === 'ph' ? t(a) : a)}</b><small>${esc(t(b))}</small></button>`).join('')}</div>
    <div class="chips lib-lv">${lvs.map(([l, c]) => `<button class="chip ${l === lv ? 'on' : ''}" data-act="lv" data-v="${l}">${esc(lvLabel(l))} <small>${num(c)}</small></button>`).join('')}</div>
    <div class="card lib-head">
      <div class="lib-h1"><div><b>${tab === 'ph' ? t('Everyday phrases') : tab === 'ru' ? t('Russian words · {l}', { l: lv }) : t('Oxford 3000 · {l}', { l: lv })}</b><small class="muted">${isStudent(ctx) ? t('{l} of {n} learned', { l: learned, n: all.length }) : t('{n} words', { n: all.length })}</small></div>
        ${isStudent(ctx) ? `<span class="ring sm" style="--p:${pctOf(learned, all.length)}"><b>${pctOf(learned, all.length)}%</b></span>` : ''}</div>
      ${isStudent(ctx) ? `<div class="pbar"><i style="width:${pctOf(learned, all.length)}%"></i></div>` : ''}
      <div class="row2"><a class="btn" href="#/words/lib/${tab}.${lv}.all.0">${icon('cards', 18)} ${t('Learn new words')}</a>${later ? `<a class="btn ghost later-btn" href="#/words/lib/${tab}.${lv}.later.0">${t('Learn later')} <b>${later}</b></a>` : `<a class="btn ghost" href="#/words/lib/${tab}.${lv}.all.0?m=quiz">${icon('check', 18)} ${t('Quiz')}</a>`}</div>
    </div>
    <div class="deck-grid">${decks.map((d) => { const l = WL.learnedIn(d.words, prog); return `<a class="deck" href="#/words/lib/${d.id}" style="--c:${d.color}">
      ${WL.picture(d.words[0], 'cover')}<span class="deck-b"><b>${esc(d.title)}</b><small>${t('{n} words', { n: d.words.length })}${isStudent(ctx) && l ? ` · ${l} ✓` : ''}</small>${isStudent(ctx) ? `<span class="pbar thin"><i style="width:${pctOf(l, d.words.length)}%"></i></span>` : ''}</span></a>`; }).join('')}</div>
  </section>`;
}

// ---------- one deck of the library: word list + practice
async function libDeckView(ctx, id) {
  const s = ctx.state;
  const [deck, prog] = await Promise.all([WL.deckById(id), isStudent(ctx) ? WL.libProgress() : Promise.resolve({})]);
  s.deck = deck; s.prog = { ...prog };
  ctx.setTitle(deck.title);
  if (s.sess) { await WL.resolveImages(s.sess.list.map((w) => w.img), 3500); return WL.sessionHtml(s.sess); }
  // straight into practice from the level card (#/words/lib/x.all.0 or .later.0)
  if (deck.topic === 'all' || deck.topic === 'later') {
    const list = WL.pickWords(deck.words, s.prog, 20, deck.topic === 'later');
    if (!list.length) return `<div class="page">${emptyState(t('Nothing to practise here yet'))}</div>`;
    s.sess = WL.newSession(ctx.query?.m === 'quiz' ? 'quiz' : 'swipe', list, deck.words); await WL.resolveImages(list.map((w) => w.img), 3500); return WL.sessionHtml(s.sess);
  }
  await WL.resolveImages(deck.words.map((w) => w.img), 3500);
  const learned = WL.learnedIn(deck.words, s.prog), later = WL.laterIn(deck.words, s.prog);
  const stateOf = (w) => { const p = s.prog[w.k]; return isLearned(p) ? `<span class="pill present">${t('learned')}</span>` : p && !p.b ? `<span class="pill late">${t('later')}</span>` : p ? `<span class="lv">${'●'.repeat(p.b)}${'○'.repeat(Math.max(0, 4 - p.b))}</span>` : ''; };
  return `<div class="page wb">
    <div class="card deck-head" style="--c:${deck.color}">${WL.picture(deck.words[0], 'cover')}<div><small>${esc(deck.kind === 'ph' ? t('Everyday phrases') : (deck.kind === 'ru' ? 'Русский' : 'Oxford 3000') + ' · ' + deck.lv)}</small><b>${esc(deck.title)}</b>
      <small>${isStudent(ctx) ? t('{l} of {n} learned', { l: learned, n: deck.words.length }) + (later ? ' · ' + t('{n} to learn later', { n: later }) : '') : t('{n} words', { n: deck.words.length })}</small>${isStudent(ctx) ? `<span class="pbar"><i style="width:${pctOf(learned, deck.words.length)}%"></i></span>` : ''}</div></div>
    <button class="card mode main" data-mode="swipe">${icon('cards', 28)}<span><b>${t('Swipe cards')}</b><small>${t('Right = I know it · Left = learn later')}</small></span>${icon('chev', 20)}</button>
    <div class="modes ${WL.canListen() ? 'm3' : 'm2'}">
      <button class="card mode" data-mode="quiz">${icon('check', 24)}<b>${t('Quiz')}</b><small>${t('Choose the right translation')}</small></button>
      <button class="card mode" data-mode="spell">${icon('edit', 24)}<b>${t('Spelling')}</b><small>${t('Type the word')}</small></button>
      ${WL.canListen() ? `<button class="card mode" data-mode="say">${icon('mic', 24)}<b>${t('Say it')}</b><small>${t('Check your pronunciation')}</small></button>` : ''}
    </div>
    ${later ? `<button class="btn ghost full later-btn" data-mode="later">${t('Practise "learn later" words')} <b>${later}</b></button>` : ''}
    <h2 class="h2">${t('All words')}</h2>
    <div class="wlist">${deck.words.map((w, i) => `<div class="witem">${WL.picture(w, 'thumb')}<span class="wi-t"><b>${esc(w.w)}</b>${w.ipa ? `<small class="ipa">${esc(w.ipa)}</small>` : ''}<small>${esc(w.mean)}${w.other ? ' · ' + esc(w.other) : ''}</small></span><span class="wi-r">${stateOf(w)}<button class="icon-btn xs" data-say="${i}" aria-label="${esc(t('Listen'))}">${icon('volume', 16)}</button></span></div>`).join('')}</div>
  </div>`;
}
function bindLibDeck(root, ctx) {
  const s = ctx.state;
  if (s.sess) {
    return WL.bindSession(root, {
      ss: s.sess, progress: s.prog,
      save: async (p) => { if (isStudent(ctx)) await WL.saveLib({ ...(await WL.libProgress()), ...p }); },
      refresh: () => ctx.refresh(true),
      exit: () => { s.sess = null; if (s.deck.topic === 'all' || s.deck.topic === 'later') { if (history.length > 1) history.back(); else location.hash = '#/words'; } else ctx.refresh(true); },
      restart: (mode, list) => { s.sess = WL.newSession(mode, list || WL.pickWords(s.deck.words, s.prog, 20), s.deck.words); ctx.refresh(true); },
    });
  }
  root.addEventListener('click', (e) => {
    const say = e.target.closest('[data-say]'); if (say) { const w = s.deck.words[Number(say.dataset.say)]; return WL.speak(w.w, w.say); }
    const m = e.target.closest('[data-mode]'); if (!m) return;
    const later = m.dataset.mode === 'later';
    const list = WL.pickWords(s.deck.words, s.prog, 20, later);
    if (!list.length) return toast(t('Nothing to practise here yet'), 'info');
    s.sess = WL.newSession(later ? 'swipe' : m.dataset.mode, list, s.deck.words); ctx.refresh(true);
  });
}

function addWordSheet(ctx, preset = {}) {
  sheet(t('Add a word'), `<form class="form">
    <label class="lbl" for="aw">${t('Word or phrase')}</label><input id="aw" name="w" class="inp" required value="${esc(preset.w || '')}" autocapitalize="off">
    <label class="lbl" for="au">${t('In Uzbek')}</label><input id="au" name="uz" class="inp" value="${esc(preset.uz || '')}">
    <label class="lbl" for="ar">${t('In Russian')}</label><input id="ar" name="ru" class="inp" value="${esc(preset.ru || '')}">
    <label class="lbl" for="ae">${t('Example sentence (optional)')}</label><input id="ae" name="ex" class="inp" value="${esc(preset.ex || '')}">
    <button class="btn full">${t('Save to My words')}</button></form>`, (el, close) => {
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = formData(e.target);
      if (!f.uz && !f.ru) return toast(t('Add a translation'), 'err');
      try { await api.addMyWord({ w: f.w, uz: f.uz || null, ru: f.ru || null, ex: f.ex || null }); toast(t('Saved to My words')); close(); ctx.refresh?.(); }
      catch (err) { toast(t(err.message), 'err'); }
    });
  });
}

const WORD_LINE_HELP = 'family — oila — семья — I live with my family.';
function vocabSetSheet(ctx, set) {
  staffGroups(ctx).then((groups) => {
    const lines = (set?.words || []).map((w) => [w.w, w.uz || '', set.subject === 'Russian' ? w.en || '' : w.ru || '', w.ex || ''].join(' — ')).join('\n');
    sheet(set ? t('Edit word set') : t('New word set'), `<form class="form">
      <label class="lbl" for="vt">${t('Title')}</label><input id="vt" name="title" class="inp" required value="${esc(set?.title || '')}">
      <div class="row2"><div><label class="lbl" for="vs">${t('Subject')}</label><select id="vs" name="subject" class="inp">${SUBJECTS.map((s) => `<option value="${s}" ${s === (set?.subject || 'English') ? 'selected' : ''}>${t(s)}</option>`).join('')}</select></div>
        <div><label class="lbl" for="vl">${t('Level')}</label><input id="vl" name="level" class="inp" value="${esc(set?.level || '')}"></div></div>
      <label class="lbl" for="vg">${t('Who can see it')}</label><select id="vg" name="group_id" class="inp">${groupOptions(groups, set?.group_id)}</select>
      <button type="button" class="btn sm ghost" data-ai>${icon('spark', 16)} ${t('Make a word list with AI')}</button>
      <label class="lbl" for="vw">${t('Words — one per line: word — Uzbek — Russian — example')}</label>
      <textarea id="vw" name="words" class="inp mono" rows="12" placeholder="${esc(WORD_LINE_HELP)}">${esc(lines)}</textarea>
      <small class="muted" data-n></small>
      <button class="btn full">${t('Save')}</button>
      ${set ? `<button type="button" class="btn full ghost danger" data-del>${icon('trash', 18)} ${t('Delete word set')}</button>` : ''}</form>`, (el, close) => {
      const form = el.querySelector('form'); const ta = form.words;
      const parse = () => ta.value.split('\n').map((l) => l.split(/\s+[—–|-]\s+|\t/).map((x) => x.trim())).filter((p) => p[0])
        .map(([w, uz, other, ex]) => (form.subject.value === 'Russian' ? { w, uz: uz || null, en: other || null, ex: ex || null } : { w, uz: uz || null, ru: other || null, ex: ex || null }));
      const upd = () => (form.querySelector('[data-n]').textContent = t('{n} words', { n: parse().length }));
      ta.addEventListener('input', upd); upd();
      form.querySelector('[data-ai]').onclick = async (ev) => {
        const topic = prompt(t('Topic and level, e.g. "Food and cooking, A2, 25 words"')); if (!topic) return;
        ev.target.disabled = true; ev.target.textContent = t('Writing…');
        try {
          const r = await api.ai('words', { text: topic, subject: form.subject.value, lang: lang() });
          const arr = JSON.parse(r.reply.replace(/^```\w*\n?|```$/g, '').trim());
          ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + arr.map((w) => [w.w, w.uz || '', w.ru || w.en || '', w.ex || ''].join(' — ')).join('\n');
          if (!form.title.value) form.title.value = topic.split(',')[0];
          upd();
        } catch (err) { toast(err instanceof SyntaxError ? t('The AI answer was not a word list. Please try again.') : aiError(err), 'err'); }
        ev.target.disabled = false; ev.target.innerHTML = `${icon('spark', 16)} ${t('Make a word list with AI')}`;
      };
      form.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!(await confirmBox(t('Delete this word set?'), t('Delete')))) return;
        await api.deleteVocabSet(set.id); close(); toast(t('Deleted')); location.hash = '#/words';
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); const f = formData(form); const w = parse();
        if (!w.length) return toast(t('Add at least one word'), 'err');
        try { await api.saveVocabSet({ id: set?.id, title: f.title, subject: f.subject, level: f.level, group_id: f.group_id || null, words: w }); close(); toast(t('Saved')); ctx.refresh(); }
        catch (err) { toast(t(err.message), 'err'); }
      });
    });
  });
}

const setEntries = (set) => set.words.map((w) => ({ k: w.w, w: w.w, ipa: '', pos: '', ex: w.ex || '', mean: meaningOf(w, set), other: otherOf(w, set), img: set.subject === 'Russian' ? w.en || '' : w.w, tp: 'school', say: speakLang(set) }));
async function setView(ctx, id) {
  const set = await api.vocabSet(id);
  ctx.state.set = set;
  ctx.setTitle(set.mine ? t('My words') : set.title);
  const s = ctx.state;
  if (s.sess) { await WL.resolveImages(s.sess.list.map((w) => w.img), 3000); return WL.sessionHtml(s.sess); }
  const learned = set.words.filter((w) => isLearned(set.progress[w.w])).length;
  const due = dueCount(set);
  const canEdit = set.mine || isStaff(ctx);
  return `<div class="page">
    <div class="card vs-head"><div><b>${t('{l} of {n} learned', { l: learned, n: set.words.length })}</b><small class="muted">${t('{n} to review today', { n: due })}</small></div><div class="pbar"><i style="width:${pctOf(learned, set.words.length)}%"></i></div></div>
    <button class="card mode main" data-mode="swipe">${icon('cards', 28)}<span><b>${t('Swipe cards')}</b><small>${t('Right = I know it · Left = learn later')}</small></span>${icon('chev', 20)}</button>
    <div class="modes ${WL.canListen() ? 'm3' : 'm2'}">
      <button class="card mode" data-mode="quiz">${icon('check', 24)}<b>${t('Quiz')}</b><small>${t('Choose the right translation')}</small></button>
      <button class="card mode" data-mode="spell">${icon('edit', 24)}<b>${t('Spelling')}</b><small>${t('Type the word')}</small></button>
      ${WL.canListen() ? `<button class="card mode" data-mode="say">${icon('mic', 24)}<b>${t('Say it')}</b><small>${t('Check your pronunciation')}</small></button>` : ''}
    </div>
    <div class="sec-head"><h2>${t('All words')}</h2>${canEdit && !set.mine ? `<button class="btn sm ghost" data-act="edit">${icon('edit', 16)} ${t('Edit')}</button>` : set.mine ? `<button class="btn sm ghost" data-act="addw">${icon('plus', 16)} ${t('Add')}</button>` : ''}</div>
    <div class="card">${set.words.map((w, i) => { const p = set.progress[w.w]; return `<div class="row-item word-row"><span><span class="wtop"><b>${esc(w.w)}</b><button class="icon-btn xs" data-say="${i}" aria-label="${esc(t('Listen'))}">${icon('volume', 16)}</button></span><small>${esc(meaningOf(w, set))}${otherOf(w, set) ? ' · ' + esc(otherOf(w, set)) : ''}</small>${w.ex ? `<small class="ex">${esc(w.ex)}</small>` : ''}</span>
      <span class="wr-r">${isLearned(p) ? `<span class="pill present">${t('learned')}</span>` : p ? `<span class="lv">${'●'.repeat(p.b)}${'○'.repeat(Math.max(0, 4 - p.b))}</span>` : ''}${set.mine ? `<button class="icon-btn xs" data-delw="${i}" aria-label="${esc(t('Remove'))}">${icon('x', 16)}</button>` : ''}</span></div>`; }).join('') || emptyState(t('No words yet'))}</div>
  </div>`;
}

function bindSet(root, ctx) {
  const s = ctx.state, set = s.set;
  if (s.sess) {
    const all = setEntries(set);
    return WL.bindSession(root, {
      ss: s.sess, progress: set.progress,
      save: async (p) => { const learned = set.words.filter((x) => isLearned(p[x.w])).length; await api.saveProgress(set.id, p, learned); },
      refresh: () => ctx.refresh(true),
      exit: () => { s.sess = null; ctx.refresh(true); },
      restart: (mode, list) => { s.sess = WL.newSession(mode, list || WL.pickWords(all, set.progress, 15), all); ctx.refresh(true); },
    });
  }
  root.addEventListener('click', async (e) => {
    const m = e.target.closest('[data-mode]');
    if (m) { const all = setEntries(set); const list = WL.pickWords(all, set.progress, 15); if (!list.length) return toast(t('Add some words first'), 'info'); s.sess = WL.newSession(m.dataset.mode, list, all); return ctx.refresh(true); }
    const say = e.target.closest('[data-say]'); if (say) return speak(set.words[Number(say.dataset.say)].w, speakLang(set));
    const dw = e.target.closest('[data-delw]');
    if (dw) { set.words.splice(Number(dw.dataset.delw), 1); await api.saveVocabSet({ id: set.id, title: set.title, subject: set.subject, level: set.level, words: set.words, personal: true }); return ctx.refresh(true); }
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'edit') vocabSetSheet(ctx, set);
    if (b.dataset.act === 'addw') addWordSheet(ctx);
  });
}

// =====================================================================
// TRANSLATOR
// =====================================================================
const TL = [['en', 'English'], ['ru', 'Русский'], ['uz', "O'zbekcha"]];
export const translate = {
  title: 'Translator',
  async render(ctx) {
    const s = ctx.state;
    s.from ||= lang() === 'en' ? 'uz' : 'en'; s.to ||= s.from === 'en' ? (lang() === 'en' ? 'uz' : lang()) : 'en';
    let hist = []; try { hist = JSON.parse(store.get('motive-tr2-' + ctx.me.id) || '[]'); } catch { /* ignore */ }
    const sel = (name, v) => `<select class="inp" name="${name}" aria-label="${esc(t(name === 'from' ? 'From' : 'To'))}">${TL.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    return `<div class="page tr">
      <form class="card form" data-tr>
        <div class="tr-langs">${sel('from', s.from)}<button type="button" class="icon-btn" data-act="swap" aria-label="${esc(t('Swap languages'))}">${icon('swap')}</button>${sel('to', s.to)}</div>
        <textarea class="inp" name="text" rows="4" maxlength="2000" placeholder="${esc(t('Type a word or a sentence'))}">${esc(s.text || '')}</textarea>
        <button class="btn full">${icon('translate', 18)} ${t('Translate')}</button>
      </form>
      ${s.out ? `<div class="card tr-out"><p>${esc(s.out)}</p><small class="muted">${s.via === 'ai' ? t('Translated by AI') : t('Free translator')}${s.ms ? ` · ${(s.ms / 1000).toFixed(1)} s` : ''}${s.trace && isStaff(ctx) ? `<br>${esc(s.trace)}` : ''}</small>
        <div class="acts"><button class="icon-btn" data-act="say" aria-label="${esc(t('Listen'))}">${icon('volume', 18)}</button><button class="icon-btn" data-act="copy" aria-label="${esc(t('Copy'))}">${icon('copy', 18)}</button>${isStudent(ctx) || isStaff(ctx) ? `<button class="btn sm ghost" data-act="save">${icon('plus', 16)} ${t('My words')}</button>` : ''}</div></div>` : ''}
      ${hist.length ? `<h2 class="h2">${t('Recent')}</h2><div class="card">${hist.slice(0, 10).map((h, i) => `<button class="row-item tr-h" data-h="${i}"><span>${esc(h.text)}<small>${esc(h.out)}</small></span><small class="muted">${h.from.toUpperCase()}→${h.to.toUpperCase()}</small></button>`).join('')}</div>` : ''}
    </div>`;
  },
  bind(root, ctx) {
    const s = ctx.state, form = root.querySelector('[data-tr]');
    form.from.onchange = () => { s.from = form.from.value; if (s.to === s.from) s.to = s.from === 'en' ? 'uz' : 'en'; s.text = form.text.value; ctx.refresh(true); };
    form.to.onchange = () => { s.to = form.to.value; if (s.to === s.from) s.from = s.to === 'en' ? 'uz' : 'en'; s.text = form.text.value; ctx.refresh(true); };
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const text = form.text.value.trim(); if (!text) return;
      const btn = form.querySelector('.btn'); btn.disabled = true; btn.textContent = t('Translating…');
      s.text = text;
      // the same text translated before on this phone: show it at once
      let hist0 = []; try { hist0 = JSON.parse(store.get('motive-tr2-' + ctx.me.id) || '[]'); } catch { /* ignore */ }
      const seen = hist0.find((h) => h.text.toLowerCase() === text.toLowerCase() && h.from === s.from && h.to === s.to);
      if (seen) { Object.assign(s, { out: seen.out, via: 'ai', ms: 0, trace: '' }); ctx.refresh(true); return; }
      const t0 = performance.now();
      try {
        try { const r = await api.ai('translate', { text, from: s.from, to: s.to, lang: lang() }); s.out = r.reply; s.via = 'ai'; s.trace = (r.trace || []).join(' · '); }
        catch (err) {
          // the free translator is poor for Uzbek, so it is used only between English and Russian
          if (s.from !== 'uz' && s.to !== 'uz' && ['limit', 'not_configured', 'not_deployed', 'ai_failed'].includes(err.code)) { s.out = await freeTranslate(text, s.from, s.to); s.via = 'free'; }
          else throw new Error(aiError(err));
        }
        let hist = []; try { hist = JSON.parse(store.get('motive-tr2-' + ctx.me.id) || '[]'); } catch { /* ignore */ }
        s.ms = Math.round(performance.now() - t0);
        hist = [{ text, out: s.out, from: s.from, to: s.to }, ...hist.filter((h) => h.text !== text)].slice(0, 30);
        store.set('motive-tr2-' + ctx.me.id, JSON.stringify(hist));
        ctx.refresh(true);
      } catch (err) { toast(t(err.message), 'err'); btn.disabled = false; btn.textContent = t('Translate'); }
    });
    root.addEventListener('click', async (e) => {
      const h = e.target.closest('[data-h]');
      if (h) { const hist = JSON.parse(store.get('motive-tr2-' + ctx.me.id) || '[]'); Object.assign(s, hist[Number(h.dataset.h)]); ctx.refresh(true); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'swap') { [s.from, s.to] = [s.to, s.from]; s.text = s.out || form.text.value; s.out = ''; ctx.refresh(true); }
      if (b.dataset.act === 'say') speak(s.out, s.to);
      if (b.dataset.act === 'copy') { try { await navigator.clipboard.writeText(s.out); toast(t('Copied')); } catch { toast(t('Could not copy'), 'err'); } }
      if (b.dataset.act === 'save') {
        const short = (x) => x.split(' — ')[0].trim();
        const pair = { [s.from]: s.text, [s.to]: short(s.out) };
        addWordSheet(ctx, { w: pair.en || pair.ru || s.text, uz: pair.uz || '', ru: pair.en ? pair.ru || '' : '', ex: '' });
      }
    });
  },
};

// =====================================================================
// LIBRARY
// =====================================================================
const KIND_ICON = { pdf: 'file', doc: 'file', audio: 'headphones', video: 'film', link: 'link', image: 'camera' };
const fmtSize = (b) => (!b ? '' : b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB');
export const library = {
  title: 'Library',
  async render(ctx) {
    const items = await api.library();
    const staff = isStaff(ctx);
    const subj = ctx.state.subj || 'All', q = (ctx.state.q || '').toLowerCase();
    const subjects = [...new Set(items.map((i) => i.subject).filter(Boolean))];
    const shown = items.filter((i) => (subj === 'All' || i.subject === subj) && (!q || [i.title, i.author, i.description, i.level].join(' ').toLowerCase().includes(q)));
    return `<div class="page">
      ${staff ? `<button class="btn full" data-act="add">${icon('upload', 18)} ${t('Add a book, audio or link')}</button>` : ''}
      <label class="search">${icon('search', 18)}<input class="inp" type="search" data-q placeholder="${esc(t('Search the library'))}" value="${esc(ctx.state.q || '')}"></label>
      <div class="chips">${['All', ...subjects].map((s) => `<button class="chip ${s === subj ? 'on' : ''}" data-subj="${esc(s)}">${esc(t(s))}</button>`).join('')}</div>
      <div class="list">${shown.map((i) => `<div class="card lib-item">
        <button class="lib-open" data-open="${i.id}"><span class="lib-ic k-${esc(i.kind)}">${icon(KIND_ICON[i.kind] || 'file', 24)}</span>
        <span class="lib-txt"><b>${esc(i.title)}</b><small>${[i.author, i.level, i.subject && t(i.subject), fmtSize(i.size)].filter(Boolean).map(esc).join(' · ')}</small>${i.description ? `<small class="muted">${esc(i.description)}</small>` : ''}</span>
        ${icon(i.kind === 'link' ? 'external' : 'chev', 18)}</button>
        ${staff ? `<button class="icon-btn" data-del="${i.id}" aria-label="${esc(t('Delete'))}">${icon('trash', 18)}</button>` : ''}</div>`).join('') || emptyState(t('Nothing here yet'))}</div>
    </div>`;
  },
  bind(root, ctx) {
    const items = () => api.library();
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-subj]'); if (s) { ctx.state.subj = s.dataset.subj; return ctx.refresh(true); }
      const o = e.target.closest('[data-open]');
      if (o) { const it = (await items()).find((x) => x.id === o.dataset.open); return openLink(() => api.libraryUrl(it)); }
      const d = e.target.closest('[data-del]');
      if (d) { const it = (await items()).find((x) => x.id === d.dataset.del); if (await confirmBox(t('Delete "{x}"?', { x: it.title }), t('Delete'))) { await api.deleteLibraryItem(it); toast(t('Deleted')); ctx.refresh(); } return; }
      if (e.target.closest('[data-act=add]')) addLibrarySheet(ctx);
    });
    const qi = root.querySelector('[data-q]');
    let tm; qi.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { ctx.state.q = qi.value.trim(); ctx.refresh(true); setTimeout(() => { const n = document.querySelector('[data-q]'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }, 30); }, 300); });
  },
};
function addLibrarySheet(ctx) {
  staffGroups(ctx).then((groups) => sheet(t('Add to the library'), `<form class="form">
    <label class="lbl" for="lt">${t('Title')}</label><input id="lt" name="title" class="inp" required>
    <label class="lbl" for="la">${t('Author (optional)')}</label><input id="la" name="author" class="inp">
    <div class="row2"><div><label class="lbl" for="lk">${t('Type')}</label><select id="lk" name="kind" class="inp">${[['pdf', 'PDF / book'], ['audio', 'Audio'], ['video', 'Video'], ['doc', 'Document'], ['image', 'Picture'], ['link', 'Web link']].map(([k, l]) => `<option value="${k}">${t(l)}</option>`).join('')}</select></div>
      <div><label class="lbl" for="ls">${t('Subject')}</label><select id="ls" name="subject" class="inp">${SUBJECTS.map((s) => `<option value="${s}">${t(s)}</option>`).join('')}</select></div></div>
    <div class="row2"><div><label class="lbl" for="ll">${t('Level')}</label><input id="ll" name="level" class="inp" placeholder="A2"></div><div><label class="lbl" for="lg">${t('Who can see it')}</label><select id="lg" name="group_id" class="inp">${groupOptions(groups, '')}</select></div></div>
    <label class="lbl" for="ld">${t('Short description')}</label><input id="ld" name="description" class="inp">
    <div data-filebox><label class="lbl" for="lf">${t('File (up to 50 MB)')}</label><input id="lf" name="file" type="file" class="inp" accept=".pdf,.doc,.docx,.ppt,.pptx,.mp3,.m4a,.wav,.mp4,.jpg,.jpeg,.png,.epub,.txt"></div>
    <div data-urlbox hidden><label class="lbl" for="lu">${t('Link (YouTube, Google Drive, website…)')}</label><input id="lu" name="url" type="url" class="inp" placeholder="https://"></div>
    <button class="btn full">${icon('upload', 18)} ${t('Add')}</button></form>`, (el, close) => {
    const form = el.querySelector('form');
    const toggle = () => { const link = form.kind.value === 'link'; el.querySelector('[data-filebox]').hidden = link; el.querySelector('[data-urlbox]').hidden = !link; };
    form.kind.onchange = toggle; toggle();
    form.file.onchange = () => { const f = form.file.files[0]; if (f && !form.title.value) form.title.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '); };
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const f = formData(form); const file = form.kind.value === 'link' ? null : form.file.files[0];
      if (form.kind.value === 'link' ? !/^https?:\/\//.test(f.url || '') : !file) return toast(t(form.kind.value === 'link' ? 'Add a link that starts with https://' : 'Choose a file'), 'err');
      const btn = form.querySelector('.btn'); btn.disabled = true; btn.textContent = t('Uploading…');
      try { await api.addLibraryItem({ ...f, file: undefined }, file); close(); toast(t('Added to the library')); ctx.refresh(); }
      catch (err) { toast(t(err.message), 'err'); btn.disabled = false; btn.innerHTML = `${icon('upload', 18)} ${t('Add')}`; }
    });
  }));
}

// =====================================================================
// AI TUTOR
// =====================================================================
const TUTOR_STARTERS = [
  ['Explain the Present Perfect with examples', 'Present Perfect'], ['Check my sentence: "I am agree with you"', 'Check a sentence'],
  ["Let's practise English conversation. Ask me questions about my day.", 'Speaking practice'], ['Help me understand fractions step by step', 'Fractions'],
  ['Give me 5 useful Russian phrases for a shop', 'Russian phrases'], ['How can I improve my IELTS Listening score?', 'IELTS tips'],
];
export const tutor = {
  title: 'AI tutor',
  async render(ctx) {
    const s = ctx.state;
    const k = 'motive-ai-' + ctx.me.id;
    if (!s.msgs) { try { s.msgs = JSON.parse(store.get(k) || '[]'); } catch { s.msgs = []; } }
    const mode = s.mode || 'chat';
    return `<div class="page tutor">
      ${seg2([['chat', t('Ask anything')], ['writing', t('Check my writing')]], mode)}
      ${mode === 'writing' ? `<form class="card form" data-wr>
        <p class="muted small">${t('Paste your IELTS essay. You get an estimated band for each criterion and tips. It is an estimate, not an official score.')}</p>
        <div class="seg">${[[2, 'Task 2'], [1, 'Task 1']].map(([v, l]) => `<button type="button" class="${(s.task || 2) === v ? 'on' : ''}" data-task="${v}">${l}</button>`).join('')}</div>
        <label class="lbl" for="wq">${t('The question (optional)')}</label><textarea id="wq" name="prompt" class="inp" rows="2">${esc(s.wprompt || '')}</textarea>
        <label class="lbl" for="we">${t('Your answer')}</label><textarea id="we" name="essay" class="inp" rows="10" required>${esc(s.essay || '')}</textarea>
        <small class="muted" data-wc></small>
        <button class="btn full">${icon('spark', 18)} ${t('Check my writing')}</button></form>
        ${s.feedback ? `<div class="card bubble ai" data-fb>${rich(s.feedback)}</div>` : ''}`
      : `<div class="chat" data-chat>
        ${s.msgs.length ? s.msgs.map((m) => `<div class="bubble ${m.role === 'user' ? 'me' : 'ai'}">${m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') : rich(m.content)}</div>`).join('')
          : `<div class="card tutor-hi">${icon('spark', 28)}<b>${t('Hi! I am Motive AI, your tutor.')}</b><small class="muted">${t('Ask me about English, IELTS, Russian or Maths. I explain step by step and in your language.')}</small>
            <div class="starters">${TUTOR_STARTERS.map(([q, l]) => `<button class="chip" data-start="${esc(q)}">${esc(t(l))}</button>`).join('')}</div></div>`}
        ${s.busy ? `<div class="bubble ai typing" data-live>${loading()}</div>` : ''}
        ${s.err ? `<div class="card error"><small>${esc(s.err)}</small></div>` : ''}
      </div>
      <form class="chat-bar" data-send><textarea class="inp" name="q" rows="1" placeholder="${esc(t('Write a message…'))}" ${s.busy ? 'disabled' : ''}></textarea><button class="btn round" aria-label="${esc(t('Send'))}" ${s.busy ? 'disabled' : ''}>${icon('send', 20)}</button></form>
      ${s.msgs.length ? `<button class="btn sm ghost clear-chat" data-act="clear">${t('New chat')}</button>` : ''}
      ${s.left !== undefined ? `<small class="muted center">${t('{n} messages left today', { n: s.left })}</small>` : ''}`}
    </div>`;
  },
  bind(root, ctx) {
    const s = ctx.state, k = 'motive-ai-' + ctx.me.id;
    if (!window.katex && ((s.msgs || []).some((m) => hasMath(m.content)) || hasMath(s.feedback))) loadKatex().then((ok) => ok && ctx.refresh(true));
    const save = () => store.set(k, JSON.stringify(s.msgs.slice(-30)));
    const send = async (q) => {
      if (!q.trim() || s.busy) return;
      s.msgs.push({ role: 'user', content: q.trim() }); s.busy = true; s.err = ''; save(); ctx.refresh(true);
      try {
        const payload = { messages: s.msgs.slice(-12), lang: lang() };
        const live = (txt) => { const el = document.querySelector('[data-live]'); if (el) { el.classList.remove('typing'); el.innerHTML = rich(txt); const v = document.getElementById('view'); v?.scrollTo?.(0, v.scrollHeight); } };
        const r = api.aiStream ? await api.aiStream('chat', payload, live) : await api.ai('chat', payload);
        s.msgs.push({ role: 'assistant', content: r.reply }); s.left = r.left;
        if (hasMath(r.reply)) await loadKatex();
      } catch (e) { s.err = aiError(e); s.msgs.pop(); }
      s.busy = false; save(); ctx.refresh(true);
    };
    root.addEventListener('click', (e) => {
      const sg = e.target.closest('[data-seg]'); if (sg) { s.mode = sg.dataset.seg; return ctx.refresh(); }
      const st = e.target.closest('[data-start]'); if (st) return send(st.dataset.start);
      const tk = e.target.closest('[data-task]'); if (tk) { s.task = Number(tk.dataset.task); const f = root.querySelector('[data-wr]'); s.essay = f.essay.value; s.wprompt = f.prompt.value; return ctx.refresh(true); }
      if (e.target.closest('[data-act=clear]')) { s.msgs = []; s.err = ''; save(); ctx.refresh(true); }
    });
    let pending = null; try { pending = sessionStorage.getItem('motive-ai-q'); sessionStorage.removeItem('motive-ai-q'); } catch { /* ignore */ }
    if (pending && !s.busy) { s.mode = 'chat'; setTimeout(() => send(pending), 0); }
    const chat = root.querySelector('[data-chat]'); if (chat) { const v = document.getElementById('view'); setTimeout(() => v?.scrollTo?.(0, v.scrollHeight), 20); }
    const bar = root.querySelector('[data-send]');
    if (bar) {
      const ta = bar.q;
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); bar.requestSubmit(); } });
      ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; });
      bar.addEventListener('submit', (e) => { e.preventDefault(); send(ta.value); });
      if (!s.busy && s.msgs.length) setTimeout(() => ta.focus({ preventScroll: true }), 50);
    }
    const wr = root.querySelector('[data-wr]');
    if (wr) {
      const wc = () => (wr.querySelector('[data-wc]').textContent = t('{n} words', { n: (wr.essay.value.match(/\S+/g) || []).length }));
      wr.essay.addEventListener('input', wc); wc();
      wr.addEventListener('submit', async (e) => {
        e.preventDefault(); s.essay = wr.essay.value; s.wprompt = wr.prompt.value;
        if ((s.essay.match(/\S+/g) || []).length < 40) return toast(t('Please write at least 40 words.'), 'err');
        const btn = wr.querySelector('.btn.full'); btn.disabled = true; btn.textContent = t('Checking… (about 20 seconds)');
        try {
          const payload = { text: s.essay, prompt: s.wprompt, task: s.task || 2, lang: lang() };
          let box = root.querySelector('[data-fb]');
          const live = (txt) => { if (!box) { box = document.createElement('div'); box.className = 'card bubble ai'; box.dataset.fb = '1'; wr.after(box); } box.innerHTML = rich(txt); };
          const r = api.aiStream ? await api.aiStream('writing', payload, live) : await api.ai('writing', payload);
          s.feedback = r.reply; s.left = r.left; ctx.refresh(true);
        }
        catch (err) { toast(aiError(err), 'err'); btn.disabled = false; btn.innerHTML = `${icon('spark', 18)} ${t('Check my writing')}`; }
      });
    }
  },
};
const seg2 = (items, on) => `<div class="seg" role="tablist">${items.map(([k, l]) => `<button role="tab" aria-selected="${k === on}" class="${k === on ? 'on' : ''}" data-seg="${k}">${esc(l)}</button>`).join('')}</div>`;

// =====================================================================
// STAFF: LEARNING HUB
// =====================================================================
export const learn = {
  title: 'Learning',
  async render(ctx) {
    const tiles = [
      ['Mock exams', 'clip', '#/exams', '#6D28D9', 'Create tests, see results'], ['Word builder', 'cards', '#/words', '#1E5EFF', 'Word sets for your groups'],
      ['Library', 'library', '#/library', '#C2410C', 'Upload books, audio and links'], ['AI tutor', 'spark', '#/tutor', '#15803D', 'Ask, or check a student essay'],
      ['Translator', 'translate', '#/translate', '#0B1F4B', 'English · Русский · O‘zbek'], ['Ranking', 'trophy', '#/rank', '#B45309', 'All students, every group'],
    ];
    return `<div class="page"><div class="tools">${tiles.map(([l, ic, href, bg, sub]) => `<a href="${href}" class="tool" style="background:${bg}"><span class="tool-top"><b>${t(l)}</b>${icon(ic, 20)}</span><small>${esc(t(sub))}</small></a>`).join('')}</div>
      ${ctx.me.role === 'admin' ? `<a class="card row-card" href="${esc(CENTER.crm || 'https://motiveacademy-uz.github.io/crm/')}" target="_blank" rel="noopener"><div><b>${t('Open the CRM')}</b><small>${t('Same login as the app')}</small></div>${icon('external')}</a>` : ''}
    </div>`;
  },
};

// profile photo control for the "My profile" page
export function photoBlock(ctx) {
  return `<label class="card photo-row">${avatar(ctx.me.full_name, ctx.me.avatar_url, 'lg')}<span><b>${t('Profile photo')}</b><small class="muted">${t(ctx.me.avatar_url ? 'Tap to change' : 'Tap to add your photo')}</small></span>${icon('camera')}<input type="file" accept="image/*" data-myphoto hidden></label>`;
}
export function bindPhoto(root, ctx) {
  root.querySelector('[data-myphoto]')?.addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { toast(t('Uploading…'), 'info'); const url = await api.uploadAvatar(await resizeImage(f)); ctx.me.avatar_url = url; toast(t('Photo updated')); ctx.refresh(); }
    catch (err) { toast(t(/bucket|not found|row-level/i.test(err.message) ? 'Photos are not switched on yet. The admin needs to run 03_learning.sql.' : err.message), 'err'); }
  });
}
