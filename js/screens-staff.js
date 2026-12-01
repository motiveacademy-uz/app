// Teacher & admin screens
import { api } from './api.js';
import { t } from './i18n.js';
import { esc, icon, num, money, fmtDate, fmtDateTime, monthName, WEEKDAYS, initials, toast, sheet, confirmBox, emptyState, todayISO, formData, coinSvg } from './ui.js';
import { seg } from './screens-student.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const err = (e) => toast(t(e.message), 'err');
const iso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const monthStart = (off = 0) => { const n = new Date(); return iso(new Date(n.getFullYear(), n.getMonth() + off, 1)); };

// ================= TEACHER =================
export const tHome = {
  title: 'My groups',
  async render(ctx) {
    const gs = await api.myGroups();
    const today = ((new Date().getDay() + 6) % 7) + 1;
    return `<div class="page">
      <p class="muted">${t('Hello, {n}!', { n: esc(ctx.me.full_name.split(' ')[0]) })}</p>
      <div class="list">${gs.length ? gs.map((g) => {
        const l = g.schedule.find((s) => s.weekday === today);
        return `<a class="card group-card" href="#/t/g/${g.id}"><span class="tag-sq" style="background:${esc(g.color)}">${esc(g.course.slice(0, 2).toUpperCase())}</span>
          <div><b>${esc(g.name)}</b><small>${t('{n} students', { n: g.students.length })} · ${g.schedule.map((s) => WEEKDAYS()[s.weekday - 1]).join(', ')}</small>
          ${l ? `<span class="pill present">${t('Today')} ${esc(l.start)}</span>` : ''}</div>${icon('chev', 18)}</a>`; }).join('') : emptyState(t('No groups yet. The admin assigns groups to teachers.'))}</div>
    </div>`;
  },
};

export const tGroup = {
  title: 'Group', back: true,
  async render(ctx) {
    const gs = await api.myGroups();
    const g = gs.find((x) => x.id === ctx.params[0]);
    if (!g) return `<div class="page">${emptyState(t('Group not found'))}</div>`;
    ctx.setTitle(g.name);
    const tab = ctx.state.tab || 'att';
    let body = '';
    if (tab === 'att') {
      const date = ctx.state.date || todayISO();
      const saved = await api.groupAttendance(g.id, date);
      ctx.state.marks = ctx.state.marksFor === g.id + date ? ctx.state.marks : { ...saved };
      ctx.state.marksFor = g.id + date;
      const m = ctx.state.marks;
      const cnt = (s) => Object.values(m).filter((v) => v === s).length;
      body = `<div class="card"><label class="lbl" for="d">${t('Lesson date')}</label><input id="d" type="date" class="inp" value="${date}" max="${todayISO()}" data-act="date"></div>
        <div class="row3"><span><b class="g">${cnt('present')}</b> ${t('present')}</span><span><b class="o">${cnt('late')}</b> ${t('late')}</span><span><b class="r">${cnt('absent')}</b> ${t('absent')}</span></div>
        <button class="btn ghost sm" data-act="all">${t('Mark everyone present')}</button>
        <div class="list">${g.students.map((s) => `<div class="card st-row"><span class="avatar sm">${esc(initials(s.full_name))}</span><b>${esc(s.full_name)}</b>
          <div class="pla" role="radiogroup" aria-label="${esc(s.full_name)}">${[['present', 'P'], ['late', 'L'], ['absent', 'A']].map(([k, l]) => `<button role="radio" aria-checked="${m[s.id] === k}" aria-label="${t(cap(k))}" class="${m[s.id] === k ? 'on ' + k : ''}" data-act="mark" data-s="${s.id}" data-v="${k}">${l}</button>`).join('')}</div></div>`).join('') || emptyState(t('No students in this group'))}</div>
        <button class="btn full sticky" data-act="saveatt">${t('Save attendance')}</button>`;
    } else if (tab === 'hw') {
      const hw = await api.groupHomework(g.id);
      body = `<form class="card form" data-form="hw"><h3>${t('New homework')}</h3>
          <label class="lbl" for="hwt">${t('Title')}</label><input id="hwt" name="title" class="inp" required placeholder="${esc(t('e.g. Writing Task 2'))}">
          <label class="lbl" for="hwd">${t('Task')}</label><textarea id="hwd" name="description" class="inp" rows="3"></textarea>
          <label class="lbl" for="hwdue">${t('Deadline')}</label><input id="hwdue" name="due_at" type="datetime-local" class="inp">
          <button class="btn full">${t('Post homework')}</button></form>
        <div class="list">${hw.map((h) => `<div class="card row-card"><div><b>${esc(h.title)}</b><small>${h.due_at ? t('Due') + ' ' + esc(fmtDateTime(h.due_at)) : ''} · ${t('{n} done', { n: h.doneCount })} / ${g.students.length}</small></div><button class="icon-btn" data-act="delhw" data-id="${h.id}" aria-label="${t('Delete')}">${icon('trash', 18)}</button></div>`).join('') || emptyState(t('No homework yet'))}</div>`;
    } else {
      body = `<form class="card form" data-form="res"><h3>${t('Add a result')}</h3>
        <label class="lbl" for="rs">${t('Student')}</label><select id="rs" name="student_id" class="inp" required>${g.students.map((s) => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select>
        <label class="lbl" for="rt">${t('Test name')}</label><input id="rt" name="title" class="inp" required placeholder="${esc(t('e.g. IELTS mock #7'))}">
        <div class="row2"><div><label class="lbl" for="rsc">${t('Score')}</label><input id="rsc" name="score" type="number" step="0.5" min="0" class="inp" required></div>
        <div><label class="lbl" for="rmx">${t('Out of')}</label><input id="rmx" name="max_score" type="number" step="0.5" min="1" class="inp" value="${/ielts/i.test(g.course) ? 9 : 100}" required></div></div>
        <label class="lbl" for="rd">${t('Date')}</label><input id="rd" name="taken_on" type="date" class="inp" value="${todayISO()}">
        <button class="btn full">${t('Save result')}</button><small class="muted">${t('For IELTS enter the band (e.g. 6.5) out of 9.')}</small></form>`;
    }
    return `<div class="page">${seg([['att', t('Attendance')], ['hw', t('Homework')], ['res', t('Results')]], tab)}${body}</div>`;
  },
  bind(root, ctx) {
    const gid = ctx.params[0];
    root.addEventListener('change', (e) => { if (e.target.dataset.act === 'date') { ctx.state.date = e.target.value; ctx.refresh(); } });
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-seg]'); if (s) { ctx.state.tab = s.dataset.seg; return ctx.refresh(); }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'mark') { ctx.state.marks[b.dataset.s] = b.dataset.v; return ctx.refresh(true); }
      if (a === 'all') { root.querySelectorAll('[data-act=mark][data-v=present]').forEach((x) => (ctx.state.marks[x.dataset.s] = 'present')); return ctx.refresh(true); }
      if (a === 'saveatt') {
        b.disabled = true;
        try { await api.saveAttendance(gid, ctx.state.date || todayISO(), ctx.state.marks); toast(t('Attendance saved. Points were added automatically.')); ctx.state.marksFor = null; ctx.refresh(); }
        catch (x) { err(x); b.disabled = false; }
      }
      if (a === 'delhw' && (await confirmBox(t('Delete this homework?'), t('Delete')))) { try { await api.deleteHomework(b.dataset.id); ctx.refresh(); } catch (x) { err(x); } }
    });
    root.addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const d = formData(f); const btn = f.querySelector('button'); btn.disabled = true;
      try {
        if (f.dataset.form === 'hw') { await api.addHomework(gid, { ...d, due_at: d.due_at ? new Date(d.due_at).toISOString() : null }); toast(t('Homework posted')); }
        else { await api.addResult({ ...d, group_id: gid }); toast(t('Result saved')); }
        ctx.refresh();
      } catch (x) { err(x); btn.disabled = false; }
    });
  },
};

// ================= ADMIN =================
export const aHome = {
  title: 'Dashboard',
  async render(ctx) {
    const s = await api.stats();
    const tile = (label, value, href, cls = '') => `<a class="card stat ${cls}" href="${href}"><small>${t(label)}</small><b>${value}</b></a>`;
    return `<div class="page">
      <div class="admin-brand"><img src="assets/logo.png" alt="Motive Academy"><small>${t('Admin panel')}</small></div>
      <div class="grid2">
        ${tile('Active students', num(s.students), '#/a/people')}${tile('Groups', num(s.groups), '#/a/groups')}
        ${tile('Paid this month', money(s.paidSum), '#/a/pay', 'ok')}${tile('Not paid yet', `${money(s.dueSum)}<small>${t('{n} bills', { n: s.dueCount })}</small>`, '#/a/pay', 'warn')}
        ${tile('New shop orders', num(s.newOrders), '#/a/shop', s.newOrders ? 'warn' : '')}${tile('News & events', icon('news', 26), '#/a/posts')}
      </div>
      <h2 class="h2">${t('Quick actions')}</h2>
      <div class="list">
        <a class="card row-card" href="#/a/posts?new=1"><div><b>${t('Post news or an event')}</b><small>${t('Students and parents see it in the app')}</small></div>${icon('plus')}</a>
        <a class="card row-card" href="#/a/people?new=1"><div><b>${t('Add a student, parent or teacher')}</b><small>${t('Creates their login')}</small></div>${icon('plus')}</a>
        <a class="card row-card" href="#/t/home"><div><b>${t('Mark attendance')}</b><small>${t('For any group')}</small></div>${icon('chev')}</a>
        <a class="card row-card" href="#/me"><div><b>${t('My profile')}</b><small>${t('Language')} · ${t('Log out')}</small></div>${icon('chev')}</a>
      </div>
    </div>`;
  },
};

// ---------- posts ----------
export const aPosts = {
  title: 'News & events',
  async render(ctx) {
    const posts = await api.posts();
    return `<div class="page">
      <button class="btn full" data-act="new">${icon('plus', 18)} ${t('New post')}</button>
      <div class="list">${posts.map((p) => `<div class="card post-row"><span class="pill ${p.kind === 'event' ? 'late' : 'blue'}">${t(p.kind === 'event' ? 'Event' : 'News')}</span>
        <div><b>${esc(p.title)}</b><small>${p.kind === 'event' && p.event_at ? esc(fmtDateTime(p.event_at)) : esc(fmtDate(p.created_at))}${p.points ? ` · +${p.points} ${t('pts')}` : ''}${p.pinned ? ' · ' + t('Pinned') : ''}</small></div>
        <div class="acts">${p.kind === 'event' ? `<button class="icon-btn" data-act="joins" data-id="${p.id}" aria-label="${t('Participants')}">${icon('users', 18)}</button>` : ''}<button class="icon-btn" data-act="del" data-id="${p.id}" aria-label="${t('Delete')}">${icon('trash', 18)}</button></div></div>`).join('') || emptyState(t('No posts yet'))}</div>
    </div>`;
  },
  bind(root, ctx) {
    const open = () => sheet(t('New post'), `<form class="form" data-form="post">
        <div class="seg" data-kind><button type="button" class="on" data-k="event">${t('Event')}</button><button type="button" data-k="news">${t('News')}</button></div>
        <input type="hidden" name="kind" value="event">
        <label class="lbl" for="pt">${t('Title')}</label><input id="pt" name="title" class="inp" required>
        <label class="lbl" for="pb">${t('Text')}</label><textarea id="pb" name="body" class="inp" rows="4"></textarea>
        <div data-evonly><label class="lbl" for="pd">${t('Date & time')}</label><input id="pd" name="event_at" type="datetime-local" class="inp">
        <label class="lbl" for="pp">${t('Place')}</label><input id="pp" name="place" class="inp" placeholder="${esc(t('e.g. Room 2'))}">
        <label class="lbl" for="ppt">${t('Points for attending')}</label><input id="ppt" name="points" type="number" min="0" value="20" class="inp"></div>
        <label class="check"><input type="checkbox" name="pinned"> ${t('Pin to the top')}</label>
        <button class="btn full">${t('Publish')}</button></form>`, (el, close) => {
        el.querySelector('[data-kind]').addEventListener('click', (e) => { const k = e.target.closest('[data-k]'); if (!k) return; el.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('on', x === k)); el.querySelector('[name=kind]').value = k.dataset.k; el.querySelector('[data-evonly]').hidden = k.dataset.k !== 'event'; });
        el.querySelector('form').addEventListener('submit', async (e) => {
          e.preventDefault(); const d = formData(e.target);
          if (d.kind === 'event' && !d.event_at) return toast(t('Please choose the date and time'), 'err');
          try { await api.createPost({ ...d, pinned: !!d.pinned, event_at: d.event_at ? new Date(d.event_at).toISOString() : null, points: d.kind === 'event' ? d.points : 0 }); close(); toast(t('Published')); ctx.refresh(); } catch (x) { err(x); }
        });
      });
    if (ctx.query.new) { ctx.query.new = null; setTimeout(open, 50); }
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'new') open();
      if (b.dataset.act === 'del' && (await confirmBox(t('Delete this post?'), t('Delete')))) { try { await api.deletePost(b.dataset.id); ctx.refresh(); } catch (x) { err(x); } }
      if (b.dataset.act === 'joins') {
        const js = await api.eventJoins(b.dataset.id);
        sheet(t('Participants'), js.length ? `<p class="muted small">${t('Tick who came — they get the points.')}</p>` + js.map((j) => `<label class="check row-item"><span>${esc(j.full_name)}</span><input type="checkbox" data-sid="${j.student_id}" ${j.attended ? 'checked' : ''}></label>`).join('') : emptyState(t('Nobody has joined yet')), (el) => {
          el.addEventListener('change', async (e) => { const c = e.target; try { await api.markAttended(b.dataset.id, c.dataset.sid, c.checked); toast(c.checked ? t('Points added') : t('Points removed')); } catch (x) { err(x); c.checked = !c.checked; } });
        });
      }
    });
  },
};

// ---------- people ----------
export const aPeople = {
  title: 'People',
  async render(ctx) {
    const role = ctx.state.role || 'student';
    const [ps, groups] = await Promise.all([api.people(role), api.groups()]);
    ctx.state.groups = groups;
    const q = (ctx.state.q || '').toLowerCase();
    const list = ps.filter((p) => !q || p.full_name.toLowerCase().includes(q) || (p.phone || '').includes(q));
    return `<div class="page">
      ${seg([['student', t('Students')], ['parent', t('Parents')], ['teacher', t('Teachers')], ['admin', t('Admins')]], role)}
      <div class="row2"><input class="inp" type="search" placeholder="${esc(t('Search name or phone'))}" value="${esc(ctx.state.q || '')}" data-act="q" aria-label="${esc(t('Search'))}"><button class="btn" data-act="new">${icon('plus', 18)} ${t('Add')}</button></div>
      <div class="list">${list.map((p) => `<div class="card person ${p.active ? '' : 'inactive'}"><span class="avatar sm">${esc(initials(p.full_name))}</span>
        <div><b>${esc(p.full_name)}</b><small>+998 ${esc(p.phone || '')}${p.groups.length ? ' · ' + esc(p.groups.join(', ')) : ''}${p.children.length ? ' · ' + esc(p.children.join(', ')) : ''}${p.active ? '' : ' · ' + t('Not active')}</small></div>
        <div class="acts">${role === 'student' ? `<button class="icon-btn" data-act="bonus" data-id="${p.id}" data-n="${esc(p.full_name)}" aria-label="${t('Give bonus')}">${coinSvg(20)}</button>` : ''}${role === 'parent' ? `<button class="icon-btn" data-act="link" data-id="${p.id}" aria-label="${t('Link a child')}">${icon('users', 18)}</button>` : ''}
        <button class="icon-btn" data-act="active" data-id="${p.id}" data-v="${p.active ? 0 : 1}" aria-label="${p.active ? t('Deactivate') : t('Activate')}">${icon(p.active ? 'x' : 'check', 18)}</button></div></div>`).join('') || emptyState(t('Nobody here yet'))}</div>
    </div>`;
  },
  bind(root, ctx) {
    const role = ctx.state.role || 'student';
    const add = async () => {
      const students = role === 'parent' ? await api.people('student') : [];
      sheet(t('Add a person'), `<form class="form">
        <label class="lbl" for="pr">${t('Role')}</label><select id="pr" name="role" class="inp">${['student', 'parent', 'teacher', 'admin'].map((r) => `<option value="${r}" ${r === role ? 'selected' : ''}>${t(cap(r))}</option>`).join('')}</select>
        <label class="lbl" for="pn">${t('Full name')}</label><input id="pn" name="full_name" class="inp" required>
        <label class="lbl" for="pph">${t('Phone number')}</label><div class="phone-inp"><span>+998</span><input id="pph" name="phone" class="inp" inputmode="tel" required placeholder="90 123 45 67"></div>
        <label class="lbl" for="ppw">${t('Password (at least 6 characters)')}</label><input id="ppw" name="password" class="inp" required minlength="6" value="${Math.random().toString(36).slice(2, 8)}">
        ${role === 'student' ? `<label class="lbl" for="pg">${t('Group')}</label><select id="pg" name="group_id" class="inp"><option value="">—</option>${ctx.state.groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select>` : ''}
        ${role === 'parent' ? `<label class="lbl" for="pc">${t('Child')}</label><select id="pc" name="child_id" class="inp"><option value="">—</option>${students.map((s) => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select>` : ''}
        <small class="muted">${t('Give the phone number and password to the person. They log in with them.')}</small>
        <button class="btn full">${t('Create account')}</button></form>`, (el, close) => {
        el.querySelector('form').addEventListener('submit', async (e) => {
          e.preventDefault(); const d = formData(e.target); const btn = e.target.querySelector('button'); btn.disabled = true;
          try { await api.createPerson(d); close(); toast(t('Account created: +998 {p}', { p: String(d.phone).replace(/\D/g, '').replace(/^998/, '') })); ctx.refresh(); } catch (x) { err(x); btn.disabled = false; }
        });
      });
    };
    if (ctx.query.new) { ctx.query.new = null; setTimeout(add, 50); }
    let tm;
    root.addEventListener('input', (e) => { if (e.target.dataset.act === 'q') { clearTimeout(tm); tm = setTimeout(() => { ctx.state.q = e.target.value; ctx.refresh(true); }, 250); } });
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-seg]'); if (s) { ctx.state.role = s.dataset.seg; return ctx.refresh(); }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'new') add();
      if (a === 'active') { try { await api.setActive(b.dataset.id, b.dataset.v === '1'); ctx.refresh(); } catch (x) { err(x); } }
      if (a === 'bonus') sheet(t('Give bonus to {n}', { n: b.dataset.n }), `<form class="form"><div class="row2"><div><label class="lbl" for="bp">${t('Points')}</label><input id="bp" name="points" type="number" class="inp" value="20"></div><div><label class="lbl" for="bc">${t('Coins')}</label><input id="bc" name="coins" type="number" class="inp" value="10"></div></div><label class="lbl" for="br">${t('Reason')}</label><input id="br" name="reason" class="inp" required placeholder="${esc(t('e.g. Won the speaking contest'))}"><button class="btn full">${t('Give bonus')}</button></form>`, (el, close) => {
        el.querySelector('form').addEventListener('submit', async (e2) => { e2.preventDefault(); const d = formData(e2.target); try { await api.bonus(b.dataset.id, d.points, d.coins, d.reason); close(); toast(t('Bonus given')); } catch (x) { err(x); } });
      });
      if (a === 'link') {
        const st = await api.people('student');
        sheet(t('Link a child'), `<form class="form"><select name="child" class="inp" aria-label="${t('Child')}">${st.map((s) => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select><button class="btn full">${t('Link')}</button></form>`, (el, close) => {
          el.querySelector('form').addEventListener('submit', async (e2) => { e2.preventDefault(); try { await api.linkChild(b.dataset.id, formData(e2.target).child); close(); ctx.refresh(); } catch (x) { err(x); } });
        });
      }
    });
  },
};

// ---------- groups ----------
export const aGroups = {
  title: 'Groups', back: true,
  async render(ctx) {
    const gs = await api.groups();
    return `<div class="page">
      <button class="btn full" data-act="new">${icon('plus', 18)} ${t('New group')}</button>
      <div class="list">${gs.map((g) => `<div class="card group-card"><div><b>${esc(g.name)}</b><small>${esc(g.course)} · ${esc(g.teacher || t('No teacher'))} · ${t('Room')} ${esc(g.room || '—')}</small>
        <small>${g.schedule.map((s) => `${WEEKDAYS()[s.weekday - 1]} ${s.start}`).join(', ') || t('No timetable')} · ${money(g.monthly_fee)}/${t('month')}</small></div>
        <div class="acts"><button class="btn sm ghost" data-act="mem" data-id="${g.id}">${t('{n} students', { n: g.members })}</button><button class="icon-btn" data-act="edit" data-id="${g.id}" aria-label="${t('Edit')}">${icon('edit', 18)}</button></div></div>`).join('') || emptyState(t('No groups yet'))}</div>
    </div>`;
  },
  bind(root, ctx) {
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const gs = await api.groups();
      if (b.dataset.act === 'new' || b.dataset.act === 'edit') {
        const g = gs.find((x) => x.id === b.dataset.id) || { schedule: [] };
        const [courses, teachers] = await Promise.all([api.courses(), api.people('teacher')]);
        const rows = [...g.schedule, {}, {}].slice(0, Math.max(3, g.schedule.length + 1));
        sheet(g.id ? t('Edit group') : t('New group'), `<form class="form">
          <label class="lbl" for="gn">${t('Group name')}</label><input id="gn" name="name" class="inp" required value="${esc(g.name || '')}" placeholder="${esc(t('e.g. IELTS B2'))}">
          <label class="lbl" for="gc">${t('Course')}</label><select id="gc" name="course_id" class="inp">${courses.map((c) => `<option value="${c.id}" ${c.id === g.course_id ? 'selected' : ''}>${esc(t(c.name))}</option>`).join('')}</select>
          <label class="lbl" for="gt">${t('Teacher')}</label><select id="gt" name="teacher_id" class="inp"><option value="">—</option>${teachers.map((p) => `<option value="${p.id}" ${p.id === g.teacher_id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select>
          <div class="row2"><div><label class="lbl" for="gr">${t('Room')}</label><input id="gr" name="room" class="inp" value="${esc(g.room || '')}"></div><div><label class="lbl" for="gf">${t("Monthly fee (so'm)")}</label><input id="gf" name="monthly_fee" type="number" class="inp" value="${g.monthly_fee || ''}"></div></div>
          <label class="lbl">${t('Timetable')}</label>
          ${rows.map((s, i) => `<div class="row3 sched"><select name="wd${i}" class="inp" aria-label="${t('Day')}"><option value="">—</option>${WEEKDAYS().map((w, k) => `<option value="${k + 1}" ${s.weekday === k + 1 ? 'selected' : ''}>${w}</option>`).join('')}</select><input type="time" name="st${i}" class="inp" value="${s.start || ''}" aria-label="${t('Start')}"><input type="time" name="en${i}" class="inp" value="${s.end || ''}" aria-label="${t('End')}"></div>`).join('')}
          <button class="btn full">${t('Save')}</button></form>`, (el, close) => {
          el.querySelector('form').addEventListener('submit', async (e2) => {
            e2.preventDefault(); const d = formData(e2.target);
            const schedule = rows.map((_, i) => ({ weekday: d['wd' + i], start: d['st' + i], end: d['en' + i] })).filter((s) => s.weekday && s.start && s.end);
            try { await api.saveGroup({ id: g.id, name: d.name, course_id: d.course_id, teacher_id: d.teacher_id, room: d.room, monthly_fee: d.monthly_fee, schedule }); close(); toast(t('Saved')); ctx.refresh(); } catch (x) { err(x); }
          });
        });
      }
      if (b.dataset.act === 'mem') {
        const gid = b.dataset.id;
        const render = async (el) => {
          const [mem, all] = await Promise.all([api.members(gid), api.people('student')]);
          const out = all.filter((s) => !mem.some((m) => m.id === s.id));
          el.querySelector('.sheet-body').innerHTML = `<div class="list">${mem.map((m) => `<div class="row-item"><span>${esc(m.full_name)}</span><button class="icon-btn" data-rm="${m.id}" aria-label="${t('Remove')}">${icon('x', 18)}</button></div>`).join('') || emptyState(t('No students in this group'))}</div>
            <form class="form row2" data-addm><select name="sid" class="inp" aria-label="${t('Student')}">${out.map((s) => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select><button class="btn">${t('Add')}</button></form>`;
        };
        sheet(gs.find((x) => x.id === gid).name, loadingHtml(), (el) => {
          render(el);
          el.addEventListener('click', async (e2) => { const r = e2.target.closest('[data-rm]'); if (r) { await api.removeMember(gid, r.dataset.rm); render(el); ctx.refresh(); } });
          el.addEventListener('submit', async (e2) => { e2.preventDefault(); const sid = formData(e2.target).sid; if (sid) { await api.addMember(gid, sid); render(el); ctx.refresh(); } });
        });
      }
    });
  },
};
const loadingHtml = () => '<div class="loading"><span></span><span></span><span></span></div>';

// ---------- payments ----------
export const aPay = {
  title: 'Payments',
  async render(ctx) {
    const off = ctx.state.off || 0;
    const month = monthStart(off);
    const ps = await api.paymentsAdmin(month);
    const filter = ctx.state.f || 'due';
    const list = ps.filter((p) => filter === 'all' || p.status === filter);
    const sum = (s) => ps.filter((p) => p.status === s).reduce((a, p) => a + Number(p.amount), 0);
    return `<div class="page">
      <div class="month-nav"><button class="icon-btn" data-act="m" data-v="${off - 1}" aria-label="${t('Previous month')}">${icon('back')}</button><b>${esc(cap(monthName(month)))}</b><button class="icon-btn" data-act="m" data-v="${off + 1}" aria-label="${t('Next month')}">${icon('chev')}</button></div>
      <div class="grid2"><div class="card stat ok"><small>${t('Paid')}</small><b>${money(sum('paid'))}</b></div><div class="card stat warn"><small>${t('Not paid yet')}</small><b>${money(sum('due'))}</b></div></div>
      <button class="btn ghost full" data-act="gen">${t('Create this month’s bills for all groups')}</button>
      ${seg([['due', t('Not paid') + ` (${ps.filter((p) => p.status === 'due').length})`], ['paid', t('Paid')], ['all', t('All')]], filter)}
      <div class="list">${list.map((p) => `<div class="card row-card"><div><b>${esc(p.student)}</b><small>${esc(p.group)} · ${money(p.amount)}${p.paid_at ? ' · ' + esc(fmtDate(p.paid_at)) + ' ' + esc(p.method || '') : ''}</small></div>
        ${p.status === 'due' ? `<button class="btn sm" data-act="paid" data-id="${p.id}" data-n="${esc(p.student)}">${t('Mark paid')}</button>` : `<button class="btn sm ghost" data-act="undo" data-id="${p.id}">${t('Undo')}</button>`}</div>`).join('') || emptyState(ps.length ? t('Nothing here') : t('No bills for this month yet. Tap the button above to create them.'))}</div>
    </div>`;
  },
  bind(root, ctx) {
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-seg]'); if (s) { ctx.state.f = s.dataset.seg; return ctx.refresh(); }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'm') { ctx.state.off = Number(b.dataset.v); return ctx.refresh(); }
      if (a === 'gen') { try { const n = await api.generateMonth(monthStart(ctx.state.off || 0)); toast(n ? t('{n} bills created', { n }) : t('All bills already exist')); ctx.refresh(); } catch (x) { err(x); } }
      if (a === 'undo') { try { await api.markUnpaid(b.dataset.id); ctx.refresh(); } catch (x) { err(x); } }
      if (a === 'paid') sheet(t('Payment from {n}', { n: b.dataset.n }), `<div class="list">${['Cash', 'Click', 'Payme', 'Card', 'Bank transfer'].map((m) => `<button class="btn ghost full" data-m="${m}">${t(m)}</button>`).join('')}</div>`, (el, close) => {
        el.addEventListener('click', async (e2) => { const m = e2.target.closest('[data-m]'); if (!m) return; try { await api.markPaid(b.dataset.id, m.dataset.m); close(); toast(t('Payment confirmed')); ctx.refresh(); } catch (x) { err(x); } });
      });
    });
  },
};

// ---------- shop admin ----------
export const aShop = {
  title: 'Shop',
  async render(ctx) {
    const tab = ctx.state.tab || 'orders';
    if (tab === 'orders') {
      const os = await api.ordersAdmin();
      return `<div class="page">${seg([['orders', t('Orders') + ` (${os.filter((o) => o.status === 'new').length})`], ['items', t('Items')]], tab)}
        <div class="list">${os.map((o) => `<div class="card row-card"><div><b>${esc(o.name)}</b><small>${esc(o.student)} · ${t('Code')} <b>${esc(o.code)}</b> · ${esc(fmtDate(o.created_at))}</small></div>
        ${o.status === 'new' ? `<div class="acts"><button class="btn sm" data-act="hand" data-id="${o.id}">${t('Handed')}</button><button class="icon-btn" data-act="cancel" data-id="${o.id}" aria-label="${t('Cancel order')}">${icon('x', 18)}</button></div>` : `<span class="pill ${o.status === 'handed' ? 'present' : 'absent'}">${t(o.status === 'handed' ? 'Handed' : 'Cancelled')}</span>`}</div>`).join('') || emptyState(t('No orders yet'))}</div></div>`;
    }
    const items = await api.shopAdmin();
    return `<div class="page">${seg([['orders', t('Orders')], ['items', t('Items')]], tab)}
      <button class="btn full" data-act="newitem">${icon('plus', 18)} ${t('New item')}</button>
      <div class="list">${items.map((i) => `<div class="card row-card ${i.active ? '' : 'inactive'}"><div><b>${esc(i.name)}</b><small>${t(i.category)} · ${num(i.price)} ${t('coins')} · ${i.stock === null ? t('unlimited') : t('{n} in stock', { n: i.stock })}${i.active ? '' : ' · ' + t('Hidden')}</small></div><button class="icon-btn" data-act="edit" data-id="${i.id}" aria-label="${t('Edit')}">${icon('edit', 18)}</button></div>`).join('')}</div></div>`;
  },
  bind(root, ctx) {
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-seg]'); if (s) { ctx.state.tab = s.dataset.seg; return ctx.refresh(); }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'hand') { await api.setOrder(b.dataset.id, 'handed').catch(err); ctx.refresh(); }
      if (a === 'cancel' && (await confirmBox(t('Cancel this order? The coins go back to the student.'), t('Cancel order')))) { await api.setOrder(b.dataset.id, 'cancelled').catch(err); ctx.refresh(); }
      if (a === 'newitem' || a === 'edit') {
        const it = (await api.shopAdmin()).find((x) => x.id === b.dataset.id) || { category: 'Merch', active: true };
        sheet(it.id ? t('Edit item') : t('New item'), `<form class="form">
          <label class="lbl" for="in">${t('Name')}</label><input id="in" name="name" class="inp" required value="${esc(it.name || '')}">
          <label class="lbl" for="ic">${t('Category')}</label><select id="ic" name="category" class="inp">${['Merch', 'Study', 'Rewards'].map((c) => `<option value="${c}" ${c === it.category ? 'selected' : ''}>${t(c)}</option>`).join('')}</select>
          <div class="row2"><div><label class="lbl" for="ip">${t('Price (coins)')}</label><input id="ip" name="price" type="number" min="1" class="inp" required value="${it.price || ''}"></div><div><label class="lbl" for="is">${t('Stock (empty = unlimited)')}</label><input id="is" name="stock" type="number" min="0" class="inp" value="${it.stock ?? ''}"></div></div>
          <label class="check"><input type="checkbox" name="active" ${it.active ? 'checked' : ''}> ${t('Show in the shop')}</label>
          <button class="btn full">${t('Save')}</button></form>`, (el, close) => {
          el.querySelector('form').addEventListener('submit', async (e2) => { e2.preventDefault(); const d = formData(e2.target); try { await api.saveItem({ ...d, id: it.id, active: !!d.active }); close(); toast(t('Saved')); ctx.refresh(); } catch (x) { err(x); } });
        });
      }
    });
  },
};
