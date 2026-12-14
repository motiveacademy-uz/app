// Student & parent screens
import { api } from './api.js';
import { t, lang, setLang, LANGS } from './i18n.js';
import { esc, icon, starSvg, coinSvg, num, money, fmtDate, fmtDateTime, fmtTime, monthName, WEEKDAYS, initials, avatar, toast, sheet, confirmBox, emptyState, todayISO } from './ui.js';
import { photoBlock, bindPhoto } from './screens-learn.js';
import { shopImage, shopSub, shopDesc } from './shop-images.js';

const readOnly = (ctx) => ctx.me.role !== 'student';
const CAT_ICON = { Snacks: 'cup', Books: 'book', Merch: 'bag', Gadgets: 'phone', Discounts: 'percent', Experiences: 'spark', Study: 'book', Rewards: 'spark' };
const soon = () => toast(t('Coming soon — we are building this feature.'), 'info');
const dayLabel = (k) => (k === 0 ? t('Today') : k === 1 ? t('Tomorrow') : WEEKDAYS()[((new Date().getDay() + 6 + k) % 7)]);

// ---------------- HOME (student & parent) ----------------
export const home = {
  async render(ctx) {
    const [h, fame] = await Promise.all([api.home(ctx.sid), api.wallOfFame().catch(() => [])]);
    const star = fame.find((f) => f.student_id === ctx.sid);
    const parent = ctx.me.role === 'parent';
    const kids = parent ? ctx.children : [];
    const childName = parent ? (kids.find((k) => k.id === ctx.sid)?.full_name || '') : ctx.me.full_name;
    const tools = [
      ['Homework', 'book', '#/homework', 'linear-gradient(140deg,#6366F1,#8B5CF6)', h.hwDue ? t('{n} to do', { n: h.hwDue }) : t('All done'), 1, '#7C3AED'],
      ['Results', 'chart', '#/results', 'linear-gradient(140deg,#14B8A6,#0EA5E9)', t('Scores and progress'), 1, '#0EA5E9'],
      ['Payments', 'wallet', '#/payments', 'linear-gradient(140deg,#FB7185,#F97316)', h.payDue ? t('Due {d}', { d: fmtDate(h.payDue.due_on) }) : t('All paid'), 1, '#F97316'],
      ['Mock exams', 'clip', '#/exams', 'linear-gradient(140deg,#A855F7,#EC4899)', t('Practice tests'), 0, '#D946EF'],
      ['Word builder', 'cards', '#/words', 'linear-gradient(140deg,#3B82F6,#06B6D4)', t('Learn new words'), 0, '#3B82F6'],
      ['Translator', 'translate', '#/translate', 'linear-gradient(140deg,#F59E0B,#F97316)', 'EN · RU · UZ', 0, '#F59E0B'],
      ['Library', 'library', '#/library', 'linear-gradient(140deg,#22C55E,#10B981)', t('Books and audio'), 1, '#10B981'],
    ].filter((x) => !parent || x[5]);
    return `
    <div class="page home">
      <div class="home-top">
        <a class="me-pill" href="#/me">
          ${avatar(ctx.me.full_name, ctx.me.avatar_url)}
          <span class="me-txt"><b>${esc(ctx.me.full_name)}${ctx.me.vip ? ' <i class="vip">VIP</i>' : ''}</b><small>${esc(parent ? t('Parent') : (h.courses.map((c) => c.group).join(' · ') || t('Student')))}</small></span>
          ${icon('chev', 18)}
        </a>
        <a class="round-btn" href="#/news" aria-label="${esc(t('News & events'))}">${icon('bell')}${h.events.length ? '<i class="dot"></i>' : ''}</a>
      </div>
      ${parent ? `<div class="chips" role="tablist" aria-label="${esc(t('Children'))}">${kids.map((k) => `<button class="chip ${k.id === ctx.sid ? 'on' : ''}" data-act="child" data-id="${k.id}" role="tab" aria-selected="${k.id === ctx.sid}">${esc(k.full_name)}</button>`).join('')}</div>` : ''}
      <div class="duo">
        <a class="card pc" href="${parent ? '#/rank' : '#/shop'}">
          <div class="pc-row"><div>${starSvg(32)}<b>${num(h.points)}</b><small>${t('Points')}</small></div><div>${coinSvg(32)}<b>${num(h.coins)}</b><small>${t('Coins')}</small></div></div>
          <small class="muted center">${t('{n} pts to the next coin', { n: h.next_coin ?? 100 })}</small>
          <span class="link">${parent ? t('See ranking →') : t('Spend in Shop →')}</span>
        </a>
        <a class="card rank-card" href="#/rank">
          <div class="rc-top"><div><b>${t('Ranking')}</b><small>${t('in the group')}</small></div><span class="rc-arrow">${icon('arrow', 16)}</span></div>
          <div class="rc-num">${h.rank ? '#' + h.rank.place : '—'}</div>
          <small>${h.rank ? t('of {n}', { n: h.rank.total }) : t('No group yet')}</small>
          <span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>
        </a>
      </div>
      ${star ? `<a class="card fame-banner" href="#/rank">${starSvg(34)}<div><b>${t('Student of the Month')}</b><small>${esc(star.group_name || '')} · ${esc(cap(monthName(new Date())))}</small></div></a>` : ''}
      ${h.next ? `<div class="card next">
        <div class="next-top"><span class="kicker">${t('Next class')} · ${esc(dayLabel(h.next.dayOffset))} ${esc(h.next.start)}</span><span class="muted">${t('Room')} ${esc(h.next.room || '—')}</span></div>
        <b class="next-title">${esc(h.next.title)}</b>
        <span class="muted">${esc(h.next.teacher || '')} · ${esc(h.next.start)}–${esc(h.next.end)}</span>
      </div>` : ''}
      ${h.payDue ? `<a class="card warn" href="#/payments"><div><b>${t('Payment due {d}', { d: fmtDate(h.payDue.due_on) })}</b><small>${money(h.payDue.amount)}</small></div><span>${parent ? t('View →') : t('Details →')}</span></a>` : ''}
      ${h.attPct !== null ? `<a class="card att-mini" href="#/schedule"><span class="ring" style="--p:${h.attPct}"><b>${h.attPct}%</b></span><div><b>${t('Attendance')}</b><small>${t('last 30 days')}</small></div>${icon('chev', 18)}</a>` : ''}
      ${h.events.length ? `<div class="sec-head"><h2>${t('Events')}</h2><a href="#/news">${t('See all ›')}</a></div>
      <div class="hscroll">${h.events.map((e, i) => `<a class="ev-card c${i % 3}" href="#/news"><b>${esc(e.title)}</b>${icon(i % 3 === 0 ? 'mic' : i % 3 === 1 ? 'clip' : 'film', 58, 1.5)}<span>${esc(fmtDate(e.event_at, { weekday: 'short', day: 'numeric', month: 'short' }))}</span></a>`).join('')}</div>` : ''}
      ${h.courses.length ? `<div class="sec-head"><h2>${parent ? t('Courses') : t('My courses')}</h2><a href="#/schedule">${t('Schedule ›')}</a></div>
      <div class="list">${h.courses.map((c) => `<div class="card course" style="--cc:${esc(c.color)}"><span class="tag-sq" style="background:${esc(c.color)}">${esc(c.course.slice(0, 2).toUpperCase())}</span><div><b>${esc(c.course)}</b><small>${esc(c.group)}</small></div></div>`).join('')}</div>` : ''}
      ${!parent ? `<div class="card ai-home">
        <div class="ai-head"><span class="ai-ic">${icon('spark', 26)}</span><div><b>${t('Motive AI tutor')}</b><small>${t('English, IELTS, Russian or Maths — ask in any language')}</small></div></div>
        <form data-ai-ask><input class="inp" name="q" autocomplete="off" placeholder="${esc(t('Ask anything…'))}" aria-label="${esc(t('Ask anything…'))}"><button class="go" aria-label="${esc(t('Send'))}">${icon('send', 20)}</button></form>
        <div class="starters">${[['Explain the Present Perfect with examples', 'Present Perfect'], ['Help me understand fractions step by step', 'Fractions'], ['Check my sentence: "I am agree with you"', 'Check a sentence']].map(([q, l]) => `<button type="button" class="chip" data-ai-q="${esc(q)}">${esc(t(l))}</button>`).join('')}</div>
      </div>` : ''}
      <a class="card row-card progress-link" href="#/student/${ctx.sid}">${starSvg(26)}<div><b>${parent ? t('Progress of {x}', { x: childName.split(' ')[0] }) : t('My progress')}</b><small>${t('Points by month, badges and achievements')}</small></div>${icon('chev')}</a>
      <div class="tools">${tools.map(([label, ic, href, bg, sub, , tc]) => `<a href="${href}" class="tool" style="background:${bg};--tc:${tc}"><span class="tool-top"><b>${t(label)}</b>${icon(ic, 20)}</span><small>${esc(sub)}</small></a>`).join('')}</div>
    </div>`;
  },
  bind(root, ctx) {
    const askAI = (q) => { if (!q.trim()) return; try { sessionStorage.setItem('motive-ai-q', q.trim()); } catch { /* ignore */ } location.hash = '#/tutor'; };
    root.querySelector('[data-ai-ask]')?.addEventListener('submit', (e) => { e.preventDefault(); askAI(e.target.q.value); });
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-ai-q]'); if (b) askAI(b.dataset.aiQ); });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'soon') soon();
      if (b.dataset.act === 'child') { ctx.setChild(b.dataset.id); }
    });
  },
};

// ---------------- SCHEDULE + ATTENDANCE ----------------
export const schedule = {
  title: 'Schedule',
  async render(ctx) {
    const [lessons, att] = await Promise.all([api.schedule(ctx.sid), api.attendance(ctx.sid)]);
    const day = ctx.state.day ?? ((new Date().getDay() + 6) % 7) + 1;
    const todays = lessons.filter((l) => l.weekday === day);
    const recent = att.slice(0, 30);
    const month = att.filter((a) => new Date(a.date) > new Date(Date.now() - 31 * 864e5));
    const c = { present: 0, late: 0, absent: 0 }; month.forEach((a) => c[a.status]++);
    const pct = month.length ? Math.round(((c.present + c.late) / month.length) * 100) : null;
    return `<div class="page">
      <div class="days" role="tablist">${WEEKDAYS().map((w, i) => `<button class="day ${i + 1 === day ? 'on' : ''}" data-act="day" data-d="${i + 1}" role="tab" aria-selected="${i + 1 === day}"><span>${esc(w)}</span><b>${lessons.filter((l) => l.weekday === i + 1).length || '·'}</b></button>`).join('')}</div>
      <div class="list">${todays.length ? todays.map((l) => `<div class="card lesson"><div class="times"><b>${esc(l.start)}</b><small>${esc(l.end)}</small></div><i class="bar" style="background:${esc(l.color)}"></i><div><b>${esc(l.group)}</b><small>${esc(l.teacher || '')} · ${t('Room')} ${esc(l.room || '—')}</small></div></div>`).join('') : emptyState(t('No classes this day'))}</div>
      <h2 class="h2">${t('Attendance · last 30 days')}</h2>
      <div class="card att">
        <div class="att-top">
          <span class="ring big" style="--p:${pct ?? 0}"><b>${pct ?? '—'}${pct !== null ? '%' : ''}</b></span>
          <div class="att-counts"><div><b class="g">${c.present}</b><small>${t('Present')}</small></div><div><b class="o">${c.late}</b><small>${t('Late')}</small></div><div><b class="r">${c.absent}</b><small>${t('Absent')}</small></div></div>
        </div>
        ${recent.length ? `<div class="marks">${recent.slice(0, 24).reverse().map((a) => `<span class="mk ${a.status}" title="${esc(fmtDate(a.date) + ' · ' + a.group + ' · ' + t(cap(a.status)))}">${new Date(a.date + 'T00:00').getDate()}</span>`).join('')}</div>
        <div class="legend"><span class="g">■ ${t('Present')}</span><span class="o">■ ${t('Late')}</span><span class="r">■ ${t('Absent')}</span></div>` : emptyState(t('No attendance yet'))}
      </div>
      ${recent.length ? `<div class="list compact">${recent.slice(0, 10).map((a) => `<div class="row-item"><span>${esc(fmtDate(a.date, { weekday: 'short', day: 'numeric', month: 'short' }))}<small>${esc(a.group)}</small></span><span class="pill ${a.status}">${t(cap(a.status))}</span></div>`).join('')}</div>` : ''}
    </div>`;
  },
  bind(root, ctx) { root.addEventListener('click', (e) => { const b = e.target.closest('[data-act=day]'); if (b) { ctx.state.day = Number(b.dataset.d); ctx.refresh(); } }); },
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------- HOMEWORK ----------------
export const homework = {
  title: 'Homework', back: true,
  async render(ctx) {
    const all = await api.homework(ctx.sid);
    const tab = ctx.state.tab || 'todo';
    const list = all.filter((h) => (tab === 'todo' ? !h.done : h.done));
    const badge = (h) => h.status === 'full' ? `<span class="pill present">${t('Checked: done fully')} · +15</span>` : h.status === 'partial' ? `<span class="pill late">${t('Checked: partly done')}</span>` : `<span class="pill blue">${t('Waiting for the teacher')}</span>`;
    const ro = readOnly(ctx);
    return `<div class="page">
      ${seg([['todo', t('To do') + ` (${all.filter((h) => !h.done).length})`], ['done', t('Done') + ` (${all.filter((h) => h.done).length})`]], tab)}
      <div class="list">${list.length ? list.map((h) => {
        const late = h.due_at && new Date(h.due_at) < new Date() && !h.done;
        return `<div class="card hw">
          <div class="hw-top"><span class="tag">${esc(h.course || h.group)}</span><span class="${h.done ? 'g' : late ? 'r' : 'o'} small b">${h.done ? fmtDate(h.done_at) : h.due_at ? (late ? t('Late') + ' · ' : t('Due') + ' ') + fmtDateTime(h.due_at) : ''}</span></div>
          <b class="hw-title">${esc(h.title)}</b>
          ${h.description ? `<p class="muted">${esc(h.description)}</p>` : ''}
          <div class="hw-foot"><small class="muted">${esc(h.teacher || '')}</small>${h.done ? badge(h) : ''}${ro ? '' : !h.done ? `<button class="btn sm" data-act="done" data-id="${h.id}">${t("I've done it")}</button>` : h.status === 'submitted' ? `<button class="btn sm ghost" data-act="undo" data-id="${h.id}">${t('Undo')}</button>` : ''}</div>
        </div>`; }).join('') : emptyState(tab === 'todo' ? t('Nothing to do — great job!') : t('Nothing here yet'))}</div>
    </div>`;
  },
  bind(root, ctx) {
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-seg]'); if (s) { ctx.state.tab = s.dataset.seg; return ctx.refresh(); }
      const b = e.target.closest('[data-act]'); if (!b) return;
      b.disabled = true;
      try { await api.setHomeworkDone(b.dataset.id, b.dataset.act === 'done'); if (b.dataset.act === 'done') toast(t('Sent! Your teacher checks it — fully done homework gives +15 points.')); ctx.refresh(); }
      catch (err) { toast(t(err.message), 'err'); b.disabled = false; }
    });
  },
};
export const seg = (items, on) => `<div class="seg" role="tablist">${items.map(([k, l]) => `<button role="tab" aria-selected="${k === on}" class="${k === on ? 'on' : ''}" data-seg="${k}">${esc(l)}</button>`).join('')}</div>`;

// ---------------- RESULTS ----------------
export const results = {
  title: 'Results', back: true,
  async render(ctx) {
    const rs = await api.results(ctx.sid);
    if (!rs.length) return `<div class="page">${emptyState(t('No results yet'))}</div>`;
    const subjects = [...new Set(rs.map((r) => r.course || t('Other')))];
    const sub = subjects.includes(ctx.state.sub) ? ctx.state.sub : subjects[0];
    const list = rs.filter((r) => (r.course || t('Other')) === sub);
    const ielts = list[0].max_score === 9;
    const show = (r) => (ielts ? r.score.toFixed(1) : Math.round((r.score / r.max_score) * 100) + '%');
    const chron = [...list].reverse().slice(-6);
    const first = chron[0], last = chron[chron.length - 1];
    const diff = ielts ? (last.score - first.score) : Math.round(((last.score / last.max_score) - (first.score / first.max_score)) * 100);
    const det = list.find((r) => r.details);
    return `<div class="page">
      <div class="chips">${subjects.map((s) => `<button class="chip ${s === sub ? 'on' : ''}" data-act="sub" data-s="${esc(s)}">${esc(t(s))}</button>`).join('')}</div>
      <div class="card res-head">
        <div class="res-top"><div><small class="muted">${ielts ? t('Latest overall band') : t('Latest score')}</small><b class="big-num">${show(list[0])}</b></div>
        ${chron.length > 1 ? `<span class="pill ${diff >= 0 ? 'present' : 'absent'}">${diff >= 0 ? '+' : ''}${ielts ? diff.toFixed(1) : diff + '%'} ${t('since')} ${esc(fmtDate(first.taken_on, { month: 'short' }))}</span>` : ''}</div>
        <div class="chart">${chron.map((r, i) => `<div class="col"><small>${show(r)}</small><i style="height:${Math.max(6, Math.round((r.score / r.max_score) * 100))}%" class="${i === chron.length - 1 ? 'on' : ''}"></i><small>${esc(fmtDate(r.taken_on, { month: 'short' }))}</small></div>`).join('')}</div>
      </div>
      ${det && ielts ? `<div class="skills">${[['L', 'Listening'], ['R', 'Reading'], ['W', 'Writing'], ['S', 'Speaking']].map(([k, l]) => `<div class="card"><b>${det.details[k] ?? '—'}</b><small>${t(l)}</small></div>`).join('')}</div>` : ''}
      <h2 class="h2">${t('All tests')}</h2>
      <div class="list">${list.map((r) => `<div class="card row-card"><div><b>${esc(r.title)}</b><small>${esc(fmtDate(r.taken_on, { day: 'numeric', month: 'short', year: 'numeric' }))}${ielts ? '' : ` · ${num(r.score)} / ${num(r.max_score)}`}</small></div><b class="score">${show(r)}</b></div>`).join('')}</div>
    </div>`;
  },
  bind(root, ctx) { root.addEventListener('click', (e) => { const b = e.target.closest('[data-act=sub]'); if (b) { ctx.state.sub = b.dataset.s; ctx.refresh(); } }); },
};

// ---------------- PAYMENTS ----------------
export const payments = {
  title: 'Payments', back: true,
  async render(ctx) {
    const ps = await api.payments(ctx.sid);
    const due = ps.filter((p) => p.status === 'due');
    const dueSum = due.reduce((a, p) => a + Number(p.amount), 0);
    const months = [...new Set(ps.map((p) => p.month))];
    return `<div class="page">
      <div class="card balance-card ${due.length ? '' : 'ok'}">
        <small>${due.length ? t('To pay') : t('Balance')}</small>
        <b class="big-num">${due.length ? money(dueSum) : t('All paid')}</b>
        ${due.length ? `<small>${t('Due {d}', { d: fmtDate(due[0].due_on, { day: 'numeric', month: 'long' }) })}</small>` : `<small>${t('Thank you!')}</small>`}
        ${due.length ? `<p class="pay-how">${t('Pay at reception or by Click / Payme. The admin confirms your payment and it shows here.')}</p>` : ''}
      </div>
      <h2 class="h2">${t('History')}</h2>
      <div class="list">${months.length ? months.map((m) => {
        const rows = ps.filter((p) => p.month === m);
        return `<div class="card pay-month"><b>${esc(cap(monthName(m)))}</b>${rows.map((p) => `<div class="row-item"><span>${esc(p.group)}<small>${money(p.amount)}${p.method ? ' · ' + esc(p.method) : ''}</small></span><span class="pill ${p.status === 'paid' ? 'present' : 'late'}">${p.status === 'paid' ? t('Paid') + (p.paid_at ? ' ' + fmtDate(p.paid_at) : '') : t('Due')}</span></div>`).join('')}</div>`; }).join('') : emptyState(t('No payments yet'))}</div>
    </div>`;
  },
};

// ---------------- RANKING ----------------
export const rank = {
  title: 'Ranking',
  async render(ctx) {
    const scope = ctx.state.scope || 'group', period = ctx.state.period || 'month';
    const [rows, rules, fame] = await Promise.all([api.ranking(scope, period, ctx.sid), api.rules(), api.wallOfFame().catch(() => [])]);
    const podium = rows.slice(0, 3);
    const order = [podium[1], podium[0], podium[2]].filter(Boolean);
    const meRow = rows.find((r) => r.is_me);
    const rest = rows.slice(3, 20);
    if (meRow && meRow.place > 3 && !rest.includes(meRow)) rest.push(meRow);
    return `<div class="page rank">
      <div class="rank-hero">
        <div class="seg light">${[['week', t('Week')], ['month', t('Month')], ['all', t('All time')]].map(([k, l]) => `<button class="${k === period ? 'on' : ''}" data-act="period" data-v="${k}">${esc(l)}</button>`).join('')}</div>
        <div class="seg dark">${[['group', t('Group')], ['branch', t('Branch')], ['course', t('Course')]].map(([k, l]) => `<button class="${k === scope ? 'on' : ''}" data-act="scope" data-v="${k}">${esc(l)}</button>`).join('')}</div>
        ${rows.length ? `<div class="podium">${order.map((r) => `<div class="pod p${r.place}"><span class="av">${esc(initials(r.full_name))}</span><b>${esc(r.is_me ? t('You') : r.full_name.split(' ')[0])}${r.vip ? ' <i class="vip">VIP</i>' : ''}</b><div class="step"><b>${r.place}</b><small>${num(r.points)} ${t('pts')}</small></div></div>`).join('')}</div>` : `<p class="muted center">${t('No ranking yet')}</p>`}
      </div>
      <div class="list">${rest.map((r) => `<div class="rank-row ${r.is_me ? 'me' : ''}"><b class="pl">${r.place}</b><span class="avatar sm">${esc(initials(r.full_name))}</span><span class="nm">${esc(r.is_me ? t('You') : r.full_name)}${r.vip ? ' <i class="vip">VIP</i>' : ''}</span><span class="pts">${starSvg(16)}${num(r.points)}</span></div>`).join('')}</div>
      ${fame.length ? `<div class="card fame"><h2>${starSvg(22)} ${t('Student of the Month')}</h2>${fame.map((f) => `<div class="row-item"><span>${esc(f.full_name)}<small>${esc(f.group_name || '')}</small></span><span class="pill late">${esc(cap(monthName(f.month)))}</span></div>`).join('')}</div>` : ''}
      <div class="card rules"><h2>${t('How to earn points')}</h2><p class="conv">${coinSvg(20)} <b>${t('100 points = 1 coin')}</b></p>${rules.map((r) => `<div class="row-item"><span>${esc(t(r.label))}</span><span class="b gold">+${r.points} ${t('pts')}</span></div>`).join('')}
      <p class="muted small">${t('Points are added automatically. They decide your rank and never go down. Every 100 points become 1 coin to spend in the Shop.')}</p></div>
    </div>`;
  },
  bind(root, ctx) { root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (!b) return; ctx.state[b.dataset.act] = b.dataset.v; ctx.refresh(); }); },
};

// ---------------- SHOP ----------------
const COIN = (s = 18) => `<img class="coin-img" src="assets/coin.png" width="${s}" height="${s}" alt="">`;
const itemImg = (i) => i.image_url || shopImage(i.name);
function shopDetail(i, bal, ro, ctx) {
  const can = bal.coins >= i.price && (i.stock === null || i.stock > 0);
  const img = itemImg(i);
  const body = `<div class="sd-img">${img ? `<img src="${esc(img)}" alt="">` : icon(CAT_ICON[i.category] || 'spark', 80, 1.4)}</div>
    <div class="sd-top"><div><small class="sd-cat">${esc(t(i.category))}</small>${shopSub(i.name) ? `<p class="sd-sub">${esc(shopSub(i.name))}</p>` : ''}</div>
      <span class="sd-price">${COIN(28)}${num(i.price)}</span></div>
    ${shopDesc(i.name) ? `<p class="sd-desc">${esc(shopDesc(i.name))}</p>` : ''}
    ${i.note || i.needs_approval || (i.stock !== null && i.stock <= 5) ? `<div class="sd-tags">${i.note ? `<span>${icon('clock', 14)} ${esc(t(i.note))}</span>` : i.needs_approval ? `<span>${icon('clock', 14)} ${esc(t('Manager approval'))}</span>` : ''}${i.stock !== null && i.stock <= 5 ? `<span class="r">${i.stock > 0 ? t('Only {n} left', { n: i.stock }) : t('Out of stock')}</span>` : ''}</div>` : ''}
    ${ro ? '' : `<button class="btn big ${can ? '' : 'off'}" data-buy ${can ? '' : 'aria-disabled="true"'}>${can ? `${t('Buy')} · ${num(i.price)} ${t('coins')}` : i.stock === 0 ? t('Out of stock') : t('Need {n} more', { n: i.price - bal.coins })}</button>
    <small class="muted sd-have">${t('Your coins')}: <b>${num(bal.coins)}</b></small>`}`;
  sheet(i.name, body, (el, close) => {
    el.classList.add('sheet-shop');
    const b = el.querySelector('[data-buy]'); if (!b) return;
    b.onclick = async () => {
      if (b.getAttribute('aria-disabled')) return toast(t('Not enough coins yet — keep learning!'), 'info');
      close();
      if (!(await confirmBox(t('Buy "{x}" for {n} coins?', { x: i.name, n: i.price }), t('Buy')))) return;
      try { const o = await api.buy(i.id); toast(o.status === 'pending' ? t('Request sent! The manager will approve it soon.') : t('Done! Show code {c} at reception.', { c: o.code })); ctx.refresh(); }
      catch (err) { toast(t(err.message), 'err'); }
    };
  });
}
export const shop = {
  title: 'Shop',
  async render(ctx) {
    const [items, bal, orders] = await Promise.all([api.shop(), api.balance(ctx.sid), api.orders(ctx.sid)]);
    ctx.state.items = items; ctx.state.bal = bal;
    const cat = ctx.state.cat || 'All';
    const shown = cat === 'All' ? items : items.filter((i) => i.category === cat);
    const open = orders.filter((o) => o.status === 'new' || o.status === 'pending').length;
    return `<div class="page shop2">
      <div class="shop-intro"><p>${t('Get cool items, support Motive Academy and be part of our community!')}</p>
        ${orders.length ? `<button class="shop-cart" data-act="orders" aria-label="${esc(t('My orders'))}">${icon('bag', 22)}${open ? '<i></i>' : ''}</button>` : ''}</div>
      <div class="shop-banner"><img src="assets/logo.png" alt="Motive Academy">
        <div class="shop-wallet"><span class="sw-coins">${COIN(26)}<b>${num(bal.coins)}</b> <small>${t('coins')}</small></span><small>${t('{n} pts to the next coin', { n: bal.next_coin ?? 100 })}</small></div></div>
      <div class="chips shop-chips">${['All', 'Snacks', 'Books', 'Merch', 'Gadgets', 'Discounts', 'Experiences'].map((c) => `<button class="chip ${c === cat ? 'on' : ''}" data-act="cat" data-c="${c}">${t(c)}</button>`).join('')}</div>
      <div class="sgrid">${shown.map((i) => {
        const img = itemImg(i); const sub = shopSub(i.name);
        const soon = bal.coins < i.price;
        return `<button class="sitem" data-act="open" data-id="${i.id}">
          <span class="simg">${img ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async">` : icon(CAT_ICON[i.category] || 'spark', 40, 1.5)}${i.stock === 0 ? `<em class="sflag">${t('Out of stock')}</em>` : ''}</span>
          <b class="sname">${esc(i.name)}</b>
          ${sub ? `<small class="ssub">${esc(sub)}</small>` : ''}
          <span class="sprice ${soon ? 'soon' : ''}">${COIN(18)}${num(i.price)}</span>
        </button>`; }).join('') || emptyState(t('Nothing here yet'))}</div>
      <a class="earn-card" href="#/rank"><img src="assets/coin.png" alt="" width="56" height="56"><span><b>${t('Earn more coins')}</b><small>${t('Complete tasks, join events and get rewards!')}</small></span><span class="earn-go">${t('Learn more')} ›</span></a>
      ${orders.length ? `<h2 class="h2" id="my-orders">${t('My orders')}</h2><div class="list">${orders.map((o) => `<div class="card row-card"><div><b>${esc(o.name)}</b><small>${esc(fmtDate(o.created_at))} · ${t('Code')} <b>${esc(o.code)}</b></small></div><span class="pill ${o.status === 'handed' ? 'present' : o.status === 'cancelled' ? 'absent' : o.status === 'pending' ? 'blue' : 'late'}">${t(o.status === 'new' ? 'Ready at reception' : o.status === 'handed' ? 'Received' : o.status === 'pending' ? 'Waiting for approval' : 'Cancelled')}</span></div>`).join('')}</div>` : ''}
    </div>`;
  },
  bind(root, ctx) {
    root.addEventListener('click', (e) => {
      const c = e.target.closest('[data-act=cat]'); if (c) { ctx.state.cat = c.dataset.c; return ctx.refresh(); }
      if (e.target.closest('[data-act=orders]')) return root.querySelector('#my-orders')?.scrollIntoView({ behavior: 'smooth' });
      const o = e.target.closest('[data-act=open]'); if (!o) return;
      const it = (ctx.state.items || []).find((x) => String(x.id) === o.dataset.id);
      if (it) shopDetail(it, ctx.state.bal, readOnly(ctx), ctx);
    });
  },
};

// ---------------- NEWS & EVENTS ----------------
export const news = {
  title: 'News & events',
  async render(ctx) {
    const posts = await api.posts();
    const tab = ctx.state.tab || 'events';
    const now = new Date();
    const evs = posts.filter((p) => p.kind === 'event').sort((a, b) => new Date(a.event_at) - new Date(b.event_at));
    const upcoming = evs.filter((e) => !e.event_at || new Date(e.event_at) > new Date(now - 3 * 3600e3));
    const nws = posts.filter((p) => p.kind === 'news');
    const canJoin = ctx.me.role === 'student';
    return `<div class="page">
      ${seg([['events', t('Events')], ['news', t('News')]], tab)}
      ${tab === 'events' ? `<div class="list">${upcoming.length ? upcoming.map((e, i) => `<div class="ev-big c${i % 3}">
          ${icon(i % 3 === 0 ? 'mic' : i % 3 === 1 ? 'clip' : 'film', 110, 1.2)}
          <div class="ev-tags"><span>${esc(e.event_at ? fmtDateTime(e.event_at) : '')}</span>${e.points ? `<span class="goldtag">+${e.points} ${t('pts')}</span>` : ''}</div>
          <b>${esc(e.title)}</b>${e.body ? `<p>${esc(e.body)}</p>` : ''}${e.place ? `<small>${icon('pin', 14)} ${esc(e.place)}</small>` : ''}
          <div class="ev-foot"><small>${e.going ? t('{n} going', { n: e.going }) : ''}</small>${canJoin ? `<button class="btn ${e.joined ? 'outline-w' : 'white'}" data-act="join" data-id="${e.id}" data-j="${e.joined ? 0 : 1}">${e.joined ? t('Joined ✓') : t('Join')}</button>` : ''}</div>
        </div>`).join('') : emptyState(t('No upcoming events'))}</div>`
      : `<div class="list">${nws.length ? nws.map((n) => `<article class="card news-item">${n.pinned ? `<span class="pill absent">${t('Pinned')}</span>` : ''}<small class="muted">${esc(fmtDate(n.created_at, { day: 'numeric', month: 'long' }))}</small><h3>${esc(n.title)}</h3>${n.image_url ? `<img src="${esc(n.image_url)}" alt="" loading="lazy">` : ''}${n.body ? `<p>${esc(n.body)}</p>` : ''}<small class="muted">${t('Posted by Motive Academy')}</small></article>`).join('') : emptyState(t('No news yet'))}</div>`}
    </div>`;
  },
  bind(root, ctx) {
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-seg]'); if (s) { ctx.state.tab = s.dataset.seg; return ctx.refresh(); }
      const b = e.target.closest('[data-act=join]'); if (!b) return;
      b.disabled = true;
      try { await api.joinEvent(b.dataset.id, b.dataset.j === '1'); if (b.dataset.j === '1') toast(t("You're in! Points are added when you attend.")); ctx.refresh(); }
      catch (err) { toast(t(err.message), 'err'); b.disabled = false; }
    });
  },
};

// ---------------- PROFILE ----------------
export const me = {
  title: 'My profile', back: true,
  async render(ctx) {
    const isStudentView = ctx.me.role === 'student' || ctx.me.role === 'parent';
    const led = isStudentView && ctx.sid ? await api.ledger(ctx.sid) : [];
    return `<div class="page">
      <div class="card profile">${avatar(ctx.me.full_name, ctx.me.avatar_url, 'lg')}<div><b>${esc(ctx.me.full_name)}</b><small>+998 ${esc(String(ctx.me.phone || '').replace(/^998/, ''))} · ${t(cap(ctx.me.role))}</small></div></div>
      ${ctx.me.role !== 'parent' ? photoBlock(ctx) : ''}
      ${ctx.me.role === 'student' ? `<a class="card row-card progress-link" href="#/student/${ctx.me.id}">${starSvg(24)}<div><b>${t('My progress')}</b><small>${t('Points by month, badges and achievements')}</small></div>${icon('chev')}</a>` : ''}
      <div class="card"><label class="lbl" for="lang">${icon('globe', 18)} ${t('Language')}</label>
        <div class="seg" id="lang">${LANGS.map(([k, l]) => `<button class="${k === lang() ? 'on' : ''}" data-act="lang" data-l="${k}">${l}</button>`).join('')}</div></div>
      ${led.length ? `<h2 class="h2">${t('Points history')}</h2><div class="card">${led.map((l) => `<div class="row-item"><span>${esc(t(l.reason.startsWith('Shop: ') ? 'Shop' : l.reason))}${l.reason.startsWith('Shop: ') ? ': ' + esc(l.reason.slice(6)) : ''}<small>${esc(fmtDate(l.created_at))}</small></span><span class="b">${l.points ? `<span class="gold">+${l.points} ${t('pts')}</span> ` : ''}${l.coins ? `<span class="${l.coins < 0 ? 'r' : 'muted'}">${l.coins > 0 ? '+' : ''}${l.coins} ${t('coins')}</span>` : ''}</span></div>`).join('')}</div>` : ''}
      <div class="card about"><img src="assets/logo.png" alt="Motive Academy — Where Leaders Learn." class="about-logo"><small class="muted center">${t('Install: open the browser menu and choose “Add to Home screen”.')}</small></div>
      <button class="btn ghost full" data-act="logout">${icon('logout', 18)} ${t('Log out')}</button>
    </div>`;
  },
  bind(root, ctx) {
    bindPhoto(root, ctx);
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'lang') { setLang(b.dataset.l); ctx.rerenderAll(); }
      if (b.dataset.act === 'logout') { await api.logout(); location.replace(location.pathname + location.search); }
    });
  },
};
