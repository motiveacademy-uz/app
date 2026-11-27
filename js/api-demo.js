import { store } from './store.js';
// DEMO data source: realistic sample data kept in this browser only.
// It mirrors the Supabase rules (points, coins, shop, rankings) so the app behaves the same.
const KEY = 'motive-demo-v1';
const uid = () => Math.random().toString(36).slice(2, 10);
const iso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const wd = (d) => ((new Date(d).getDay() + 6) % 7) + 1; // 1 = Monday

let db, session;
const RULES = {
  attendance_present: [10, 5, 'Attend a lesson on time'], attendance_late: [5, 2, 'Attend a lesson (late)'],
  homework_on_time: [15, 10, 'Homework before the deadline'], homework_late: [5, 0, 'Homework after the deadline'],
  event_attended: [20, 15, 'Take part in an event'],
};

function seed() {
  let r = 42; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const P = (id, full_name, role, phone, extra = {}) => ({ id, full_name, role, phone, active: true, branch_id: 'b1', ...extra });
  const people = [
    P('admin', 'Abdulaziz Mardonov', 'admin', '901000000'),
    P('t1', 'Dilnoza Rashidova', 'teacher', '901000001'), P('t2', 'Bekzod Nurmatov', 'teacher', '901000002'), P('t3', 'Olga Ivanova', 'teacher', '901000003'),
    P('s1', 'Aziza Karimova', 'student', '901112233'), P('s2', 'Bobur Toshev', 'student', '901112234'), P('s3', 'Madina Yusupova', 'student', '901112235'),
    P('s4', 'Sardor Qodirov', 'student', '901112236'), P('s5', 'Zarina Ergasheva', 'student', '901112237'), P('s6', 'Jasur Karimov', 'student', '901112238'),
    P('s7', 'Nodira Aliyeva', 'student', '901112239'), P('s8', 'Dilshod Rahimov', 'student', '901112240'), P('s9', 'Kamola Saidova', 'student', '901112241'),
    P('p1', 'Karim Karimov', 'parent', '901112200'),
  ];
  const courses = [{ id: 'c1', name: 'IELTS', color: '#1E5EFF' }, { id: 'c2', name: 'Mathematics', color: '#0B1F4B' }, { id: 'c3', name: 'Russian', color: '#B45309' }, { id: 'c4', name: 'General English', color: '#15803D' }];
  const groups = [
    { id: 'g1', name: 'IELTS B2', course_id: 'c1', teacher_id: 't1', room: '2', monthly_fee: 500000, schedule: [[1, '14:00', '15:30'], [3, '14:00', '15:30'], [5, '14:00', '15:30']] },
    { id: 'g2', name: 'Mathematics 9', course_id: 'c2', teacher_id: 't2', room: '4', monthly_fee: 400000, schedule: [[1, '16:00', '17:30'], [3, '16:00', '17:30']] },
    { id: 'g3', name: 'Russian A2', course_id: 'c3', teacher_id: 't3', room: '1', monthly_fee: 350000, schedule: [[2, '10:00', '11:30'], [4, '10:00', '11:30']] },
    { id: 'g4', name: 'General English B1', course_id: 'c4', teacher_id: 't1', room: '2', monthly_fee: 400000, schedule: [[2, '18:00', '19:30'], [4, '18:00', '19:30'], [6, '10:00', '11:30']] },
  ];
  const members = [['g1', 's1'], ['g1', 's2'], ['g1', 's3'], ['g1', 's4'], ['g1', 's7'], ['g2', 's1'], ['g2', 's4'], ['g2', 's6'], ['g3', 's5'], ['g3', 's9'], ['g4', 's8'], ['g4', 's9']];
  db = { people, courses, groups, members, links: [['p1', 's1'], ['p1', 's6']], attendance: [], homework: [], hwDone: [], results: [], payments: [], ledger: [], orders: [], joins: [],
    branches: [{ id: 'b1', name: 'Samarkand', address: 'Shukhrat st. 27' }],
    shop: [
      { id: 'i1', name: 'Motive Academy notebook', category: 'Study', price: 120, stock: 30, active: true },
      { id: 'i2', name: 'Pen & highlighter set', category: 'Study', price: 60, stock: null, active: true },
      { id: 'i3', name: 'Free IELTS mock exam', category: 'Rewards', price: 200, stock: null, active: true },
      { id: 'i4', name: 'Extra speaking session', category: 'Rewards', price: 300, stock: 10, active: true },
      { id: 'i5', name: 'Water bottle', category: 'Merch', price: 250, stock: 15, active: true },
      { id: 'i6', name: 'Motive Academy T-shirt', category: 'Merch', price: 400, stock: 20, active: true },
      { id: 'i7', name: 'Motive Academy hoodie', category: 'Merch', price: 900, stock: 8, active: true },
      { id: 'i8', name: '10% off next month', category: 'Rewards', price: 1000, stock: null, active: true },
    ],
    posts: [] };
  const today = new Date(); today.setHours(12, 0, 0, 0);
  // attendance for the last 6 weeks
  for (let k = 42; k >= 1; k--) {
    const d = addDays(today, -k);
    for (const g of groups) {
      if (!g.schedule.some((s) => s[0] === wd(d))) continue;
      for (const [gid, sid] of members) {
        if (gid !== g.id) continue;
        const x = rnd(); const st = x < 0.84 ? 'present' : x < 0.93 ? 'late' : 'absent';
        addAttendance(g.id, sid, iso(d), st, g.teacher_id, d);
      }
    }
  }
  // homework
  const hw = [
    ['g1', 'Writing Task 2: opinion essay', 'Some people think university education should be free. Write at least 250 words.', 0],
    ['g1', 'Reading: matching headings', 'Cambridge practice test, passage 2. Check answers in class.', 2],
    ['g1', 'Listening section 3', 'Listen twice and write down 10 new words.', -3],
    ['g2', 'Quadratic equations', 'Exercises 4.1–4.3, page 52. Show your working.', 2],
    ['g3', 'Родительный падеж', 'Fill in the worksheet from the lesson.', 1],
    ['g4', 'Present Perfect practice', 'Write 10 sentences about your experiences.', 3],
  ];
  for (const [gid, title, description, days] of hw) {
    const h = { id: uid(), group_id: gid, title, description, due_at: addDays(today, days).toISOString(), created_by: groups.find((g) => g.id === gid).teacher_id, created_at: addDays(today, days - 4).toISOString() };
    db.homework.push(h);
    if (days < 0) for (const [g2, sid] of members) if (g2 === gid && rnd() < 0.8) markDone(h.id, sid, addDays(today, days - 1).toISOString());
  }
  // results
  const ielts = [5.5, 5.5, 6.0, 6.0, 6.5, 6.5];
  ['s1', 's2', 's3', 's4', 's7'].forEach((sid, n) => ielts.forEach((b, i) => db.results.push({ id: uid(), student_id: sid, group_id: 'g1', title: `IELTS mock #${i + 1}`, score: Math.min(9, b + (n === 2 ? 0.5 : n === 4 ? -0.5 : 0)), max_score: 9, taken_on: iso(addDays(today, -150 + i * 28)), details: i === 5 ? { L: 7, R: 6.5, W: 6, S: 6.5 } : null })));
  ['s1', 's4', 's6'].forEach((sid) => [64, 70, 68, 74, 76, 80].forEach((v, i) => db.results.push({ id: uid(), student_id: sid, group_id: 'g2', title: i === 5 ? 'Algebra quiz' : `Monthly test ${i + 1}`, score: v - (sid === 's6' ? 6 : 0), max_score: 100, taken_on: iso(addDays(today, -150 + i * 28)) })));
  // payments: last 3 months paid, current month due
  const m0 = new Date(today.getFullYear(), today.getMonth(), 1);
  for (let k = 3; k >= 0; k--) {
    const m = new Date(m0.getFullYear(), m0.getMonth() - k, 1);
    for (const [gid, sid] of members) {
      const g = groups.find((x) => x.id === gid);
      const paid = k > 0 || (rnd() < 0.5 && sid !== 's1');
      db.payments.push({ id: uid(), student_id: sid, group_id: gid, month: iso(m), amount: g.monthly_fee, status: paid ? 'paid' : 'due', due_on: iso(new Date(m.getFullYear(), m.getMonth(), 5)), paid_at: paid ? new Date(m.getFullYear(), m.getMonth(), 3).toISOString() : null, method: paid ? ['Click', 'Cash', 'Payme'][Math.floor(rnd() * 3)] : null });
    }
  }
  // posts
  db.posts.push(
    { id: uid(), kind: 'event', title: 'Speaking club', body: 'Topic: “My dream job”. Talk, play games, make friends. All levels welcome.', event_at: at(today, 3, 17), place: 'Room 2', points: 20, pinned: false, created_at: addDays(today, -2).toISOString() },
    { id: uid(), kind: 'event', title: 'IELTS mock day', body: 'Full exam in real test conditions. Results in 3 days.', event_at: at(today, 9, 9), place: 'Main hall', points: 50, pinned: false, created_at: addDays(today, -3).toISOString() },
    { id: uid(), kind: 'event', title: 'Movie night', body: 'Watch a film in English, then a short discussion.', event_at: at(today, 15, 18), place: 'Main hall', points: 15, pinned: false, created_at: addDays(today, -4).toISOString() },
    { id: uid(), kind: 'news', title: 'New IELTS evening group starts next month', body: 'A B1→B2 group at 19:00, Monday to Friday. Places are limited — register at reception or message the admin.', pinned: true, created_at: addDays(today, -1).toISOString() },
    { id: uid(), kind: 'news', title: 'Hoodies have arrived in the coin shop', body: 'Collect 900 coins and pick yours up at reception.', pinned: false, created_at: addDays(today, -8).toISOString() },
  );
  // one past order
  db.orders.push({ id: uid(), student_id: 's1', item_id: 'i2', price: 60, code: 'MA-7K2QD', status: 'handed', created_at: addDays(today, -12).toISOString() });
  db.ledger.push({ student_id: 's1', points: 0, coins: -60, reason: 'Shop: Pen & highlighter set', ref: 'order:' + db.orders[0].id, created_at: addDays(today, -12).toISOString() });
  save();
}
const at = (d, days, h) => { const x = addDays(d, days); x.setHours(h, 0, 0, 0); return x.toISOString(); };

function award(sid, key, ref, reason, pOverride, when) {
  db.ledger = db.ledger.filter((l) => !(l.ref === ref && l.student_id === sid));
  const [p, c] = RULES[key];
  db.ledger.push({ student_id: sid, points: pOverride ?? p, coins: c, reason, ref, created_at: (when ? new Date(when) : new Date()).toISOString() });
}
function addAttendance(gid, sid, date, status, by, when) {
  let a = db.attendance.find((x) => x.group_id === gid && x.student_id === sid && x.lesson_date === date);
  if (!a) { a = { id: uid(), group_id: gid, student_id: sid, lesson_date: date }; db.attendance.push(a); }
  a.status = status; a.marked_by = by;
  const ref = 'attendance:' + a.id;
  if (status === 'present') award(sid, 'attendance_present', ref, 'Lesson attended', null, when);
  else if (status === 'late') award(sid, 'attendance_late', ref, 'Lesson attended (late)', null, when);
  else db.ledger = db.ledger.filter((l) => l.ref !== ref);
}
function markDone(hid, sid, when) {
  if (db.hwDone.some((d) => d.homework_id === hid && d.student_id === sid)) return;
  const done_at = when || new Date().toISOString();
  db.hwDone.push({ homework_id: hid, student_id: sid, done_at });
  const h = db.homework.find((x) => x.id === hid);
  const onTime = !h.due_at || new Date(done_at) <= new Date(h.due_at);
  award(sid, onTime ? 'homework_on_time' : 'homework_late', 'homework:' + hid, onTime ? 'Homework on time' : 'Homework (late)', null, done_at);
}
const save = () => store.set(KEY, JSON.stringify(db));
const wait = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 120));
const person = (id) => db.people.find((p) => p.id === id);
const group = (id) => db.groups.find((g) => g.id === id);
const course = (id) => db.courses.find((c) => c.id === id);
const groupsOf = (sid) => db.members.filter((m) => m[1] === sid).map((m) => group(m[0]));
const me = () => session && person(session);
function need(...roles) { const m = me(); if (!m || !roles.includes(m.role)) throw new Error('Not allowed'); return m; }
function canSee(sid) { const m = me(); if (!m) return false; return m.role === 'admin' || m.id === sid || db.links.some((l) => l[0] === m.id && l[1] === sid) || (m.role === 'teacher' && groupsOf(sid).some((g) => g.teacher_id === m.id)); }
function guard(sid) { if (!canSee(sid)) throw new Error('Not allowed'); }
const bal = (sid) => db.ledger.filter((l) => l.student_id === sid).reduce((a, l) => ({ points: a.points + l.points, coins: a.coins + l.coins }), { points: 0, coins: 0 });

const api = {
  async init() {
    try { db = JSON.parse(store.get(KEY)); } catch { db = null; }
    if (!db) seed();
    session = store.get(KEY + '-session');
  },
  demoAccounts: () => [
    { role: 'student', name: 'Aziza Karimova', phone: '901112233' }, { role: 'parent', name: 'Karim Karimov', phone: '901112200' },
    { role: 'teacher', name: 'Dilnoza Rashidova', phone: '901000001' }, { role: 'admin', name: 'Abdulaziz Mardonov', phone: '901000000' },
  ],
  resetDemo() { store.remove(KEY); seed(); },
  async me() { const m = me(); return m ? wait({ id: m.id, full_name: m.full_name, role: m.role, phone: m.phone }) : null; },
  async login(phone, password) {
    const digits = String(phone).replace(/\D/g, '').replace(/^998/, '');
    const p = db.people.find((x) => x.phone === digits);
    if (!p || password !== 'demo123') throw new Error('Wrong phone number or password');
    if (!p.active) throw new Error('Your account is not active yet. Please contact the admin.');
    session = p.id; store.set(KEY + '-session', p.id);
    return this.me();
  },
  async logout() { session = null; store.remove(KEY + '-session'); },

  // ---------- student / parent ----------
  async home(sid) {
    guard(sid);
    const gs = groupsOf(sid); const now = new Date();
    let next = null;
    for (let k = 0; k < 8 && !next; k++) {
      const d = addDays(now, k);
      const opts = gs.flatMap((g) => g.schedule.filter((s) => s[0] === wd(d)).map((s) => ({ g, s })))
        .filter(({ s }) => k > 0 || s[2] > now.toTimeString().slice(0, 5)).sort((a, b) => a.s[1].localeCompare(b.s[1]));
      if (opts.length) { const { g, s } = opts[0]; next = { title: g.name, course: course(g.course_id).name, start: s[1], end: s[2], room: g.room, teacher: person(g.teacher_id)?.full_name, dayOffset: k }; }
    }
    const att = db.attendance.filter((a) => a.student_id === sid && new Date(a.lesson_date) > addDays(now, -31));
    const attPct = att.length ? Math.round((att.filter((a) => a.status !== 'absent').length / att.length) * 100) : null;
    const hw = await this.homework(sid);
    const pays = db.payments.filter((p) => p.student_id === sid && p.status === 'due');
    const rank = (await this.ranking('group', 'month', sid));
    const mine = rank.find((r) => r.is_me);
    return wait({ ...bal(sid), rank: mine ? { place: mine.place, total: rank.length } : null, next, attPct, hwDue: hw.filter((h) => !h.done).length,
      payDue: pays.length ? { amount: pays.reduce((a, p) => a + Number(p.amount), 0), due_on: pays[0].due_on } : null,
      events: (await this.posts()).filter((p) => p.kind === 'event' && new Date(p.event_at) > now).slice(0, 4),
      courses: gs.map((g) => ({ group: g.name, course: course(g.course_id).name, color: course(g.course_id).color })) });
  },
  async schedule(sid) {
    guard(sid);
    return wait(groupsOf(sid).flatMap((g) => g.schedule.map(([weekday, start, end]) => ({ weekday, start, end, group: g.name, course: course(g.course_id).name, color: course(g.course_id).color, room: g.room, teacher: person(g.teacher_id)?.full_name }))).sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start)));
  },
  async attendance(sid) {
    guard(sid);
    return wait(db.attendance.filter((a) => a.student_id === sid).map((a) => ({ date: a.lesson_date, status: a.status, group: group(a.group_id).name })).sort((a, b) => b.date.localeCompare(a.date)));
  },
  async homework(sid) {
    guard(sid);
    const gids = groupsOf(sid).map((g) => g.id);
    return wait(db.homework.filter((h) => gids.includes(h.group_id)).map((h) => {
      const d = db.hwDone.find((x) => x.homework_id === h.id && x.student_id === sid);
      const g = group(h.group_id);
      return { ...h, group: g.name, course: course(g.course_id).name, teacher: person(h.created_by)?.full_name, done: !!d, done_at: d?.done_at };
    }).sort((a, b) => (a.due_at || '').localeCompare(b.due_at || '')));
  },
  async setHomeworkDone(hid, done) {
    const m = need('student');
    if (done) markDone(hid, m.id);
    else { db.hwDone = db.hwDone.filter((d) => !(d.homework_id === hid && d.student_id === m.id)); db.ledger = db.ledger.filter((l) => !(l.ref === 'homework:' + hid && l.student_id === m.id)); }
    save(); return wait(true);
  },
  async results(sid) {
    guard(sid);
    return wait(db.results.filter((r) => r.student_id === sid).map((r) => ({ ...r, course: course(group(r.group_id)?.course_id)?.name || '' })).sort((a, b) => b.taken_on.localeCompare(a.taken_on)));
  },
  async payments(sid) {
    guard(sid);
    return wait(db.payments.filter((p) => p.student_id === sid).map((p) => ({ ...p, group: group(p.group_id)?.name })).sort((a, b) => b.month.localeCompare(a.month)));
  },
  async balance(sid) { guard(sid); return wait(bal(sid)); },
  async ledger(sid) { guard(sid); return wait(db.ledger.filter((l) => l.student_id === sid).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30)); },
  async rules() { return wait(Object.values(RULES).map(([points, coins, label]) => ({ points, coins, label }))); },
  async ranking(scope, period, sid) {
    sid = sid || me()?.id; guard(sid);
    const since = period === 'week' ? addDays(new Date(), -7) : period === 'month' ? new Date(new Date().getFullYear(), new Date().getMonth(), 1) : new Date(0);
    let pool;
    if (scope === 'group') { const gs = groupsOf(sid).map((g) => g.id); pool = db.members.filter((m) => gs.includes(m[0])).map((m) => m[1]); }
    else if (scope === 'course') { const cs = groupsOf(sid).map((g) => g.course_id); pool = db.members.filter((m) => cs.includes(group(m[0]).course_id)).map((m) => m[1]); }
    else pool = db.people.filter((p) => p.role === 'student' && p.branch_id === person(sid).branch_id).map((p) => p.id);
    pool = [...new Set(pool)];
    const rows = pool.map((id) => ({ student_id: id, full_name: person(id).full_name, points: db.ledger.filter((l) => l.student_id === id && new Date(l.created_at) >= since).reduce((a, l) => a + l.points, 0), is_me: id === sid }))
      .sort((a, b) => b.points - a.points || a.full_name.localeCompare(b.full_name));
    rows.forEach((r, i) => { r.place = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].place : i + 1; });
    return wait(rows);
  },
  async shop() { return wait(db.shop.filter((i) => i.active)); },
  async buy(itemId) {
    const m = need('student');
    const it = db.shop.find((i) => i.id === itemId && i.active);
    if (!it) throw new Error('Item not available');
    if (it.stock !== null && it.stock <= 0) throw new Error('Out of stock');
    if (bal(m.id).coins < it.price) throw new Error('Not enough coins');
    const o = { id: uid(), student_id: m.id, item_id: it.id, price: it.price, code: 'MA-' + uid().slice(0, 5).toUpperCase(), status: 'new', created_at: new Date().toISOString() };
    db.orders.push(o); db.ledger.push({ student_id: m.id, points: 0, coins: -it.price, reason: 'Shop: ' + it.name, ref: 'order:' + o.id, created_at: o.created_at });
    if (it.stock !== null) it.stock--;
    save(); return wait({ ...o, name: it.name });
  },
  async orders(sid) { guard(sid); return wait(db.orders.filter((o) => o.student_id === sid).map((o) => ({ ...o, name: db.shop.find((i) => i.id === o.item_id)?.name })).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async posts() {
    const m = me();
    return wait(db.posts.map((p) => ({ ...p, joined: !!db.joins.find((j) => j.post_id === p.id && j.student_id === m?.id), going: db.joins.filter((j) => j.post_id === p.id).length }))
      .sort((a, b) => (b.pinned - a.pinned) || b.created_at.localeCompare(a.created_at)));
  },
  async joinEvent(pid, join) {
    const m = need('student');
    db.joins = db.joins.filter((j) => !(j.post_id === pid && j.student_id === m.id && !j.attended));
    if (join) db.joins.push({ post_id: pid, student_id: m.id, attended: false, joined_at: new Date().toISOString() });
    save(); return wait(true);
  },
  async children() { const m = need('parent'); return wait(db.links.filter((l) => l[0] === m.id).map((l) => ({ id: l[1], full_name: person(l[1]).full_name }))); },

  // ---------- teacher ----------
  async myGroups() {
    const m = need('teacher', 'admin');
    return wait(db.groups.filter((g) => m.role === 'admin' || g.teacher_id === m.id).map((g) => ({ id: g.id, name: g.name, course: course(g.course_id).name, color: course(g.course_id).color, room: g.room,
      schedule: g.schedule.map(([weekday, start, end]) => ({ weekday, start, end })),
      students: db.members.filter((x) => x[0] === g.id).map((x) => ({ id: x[1], full_name: person(x[1]).full_name })).sort((a, b) => a.full_name.localeCompare(b.full_name)) })));
  },
  async groupAttendance(gid, date) { need('teacher', 'admin'); const o = {}; db.attendance.filter((a) => a.group_id === gid && a.lesson_date === date).forEach((a) => (o[a.student_id] = a.status)); return wait(o); },
  async saveAttendance(gid, date, marks) { const m = need('teacher', 'admin'); Object.entries(marks).forEach(([sid, st]) => addAttendance(gid, sid, date, st, m.id)); save(); return wait(true); },
  async groupHomework(gid) { need('teacher', 'admin'); return wait(db.homework.filter((h) => h.group_id === gid).map((h) => ({ ...h, doneCount: db.hwDone.filter((d) => d.homework_id === h.id).length })).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async addHomework(gid, h) { const m = need('teacher', 'admin'); db.homework.push({ id: uid(), group_id: gid, title: h.title, description: h.description, due_at: h.due_at || null, created_by: m.id, created_at: new Date().toISOString() }); save(); return wait(true); },
  async deleteHomework(id) { need('teacher', 'admin'); db.homework = db.homework.filter((h) => h.id !== id); save(); return wait(true); },
  async addResult(r) { const m = need('teacher', 'admin'); db.results.push({ id: uid(), ...r, score: Number(r.score), max_score: Number(r.max_score), taken_on: r.taken_on || iso(new Date()), created_by: m.id }); save(); return wait(true); },

  // ---------- admin ----------
  async stats() {
    need('admin');
    const m0 = iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const cur = db.payments.filter((p) => p.month === m0);
    return wait({ students: db.people.filter((p) => p.role === 'student' && p.active).length, groups: db.groups.length,
      dueCount: cur.filter((p) => p.status === 'due').length, dueSum: cur.filter((p) => p.status === 'due').reduce((a, p) => a + p.amount, 0),
      paidSum: cur.filter((p) => p.status === 'paid').reduce((a, p) => a + p.amount, 0), newOrders: db.orders.filter((o) => o.status === 'new').length });
  },
  async people(role) {
    need('admin');
    return wait(db.people.filter((p) => !role || p.role === role).map((p) => ({ ...p, groups: groupsOf(p.id).map((g) => g.name), children: db.links.filter((l) => l[0] === p.id).map((l) => person(l[1]).full_name) })).sort((a, b) => a.full_name.localeCompare(b.full_name)));
  },
  async createPerson(f) {
    need('admin');
    const phone = String(f.phone).replace(/\D/g, '').replace(/^998/, '');
    if (phone.length !== 9) throw new Error('Phone number must have 9 digits after +998');
    if (db.people.some((p) => p.phone === phone)) throw new Error('This phone number is already registered');
    const p = { id: uid(), full_name: f.full_name, role: f.role, phone, active: true, branch_id: 'b1' };
    db.people.push(p);
    if (f.group_id && f.role === 'student') db.members.push([f.group_id, p.id]);
    if (f.child_id && f.role === 'parent') db.links.push([p.id, f.child_id]);
    save(); return wait(p);
  },
  async setActive(id, active) { need('admin'); person(id).active = active; save(); return wait(true); },
  async linkChild(parentId, childId) { need('admin'); if (!db.links.some((l) => l[0] === parentId && l[1] === childId)) db.links.push([parentId, childId]); save(); return wait(true); },
  async courses() { return wait(db.courses); },
  async groups() {
    need('admin');
    return wait(db.groups.map((g) => ({ ...g, course: course(g.course_id).name, teacher: person(g.teacher_id)?.full_name || '', members: db.members.filter((m) => m[0] === g.id).length, schedule: g.schedule.map(([weekday, start, end]) => ({ weekday, start, end })) })));
  },
  async saveGroup(g) {
    need('admin');
    const row = { name: g.name, course_id: g.course_id, teacher_id: g.teacher_id || null, room: g.room, monthly_fee: Number(g.monthly_fee) || 0, schedule: (g.schedule || []).map((s) => [Number(s.weekday), s.start, s.end]) };
    if (g.id) Object.assign(group(g.id), row); else db.groups.push({ id: uid(), ...row });
    save(); return wait(true);
  },
  async members(gid) { need('admin'); return wait(db.members.filter((m) => m[0] === gid).map((m) => ({ id: m[1], full_name: person(m[1]).full_name }))); },
  async addMember(gid, sid) { need('admin'); if (!db.members.some((m) => m[0] === gid && m[1] === sid)) db.members.push([gid, sid]); save(); return wait(true); },
  async removeMember(gid, sid) { need('admin'); db.members = db.members.filter((m) => !(m[0] === gid && m[1] === sid)); save(); return wait(true); },
  async paymentsAdmin(month) {
    need('admin');
    return wait(db.payments.filter((p) => p.month === month).map((p) => ({ ...p, student: person(p.student_id).full_name, group: group(p.group_id)?.name })).sort((a, b) => a.status.localeCompare(b.status) || a.student.localeCompare(b.student)));
  },
  async generateMonth(month) {
    need('admin'); let n = 0;
    for (const [gid, sid] of db.members) {
      if (db.payments.some((p) => p.student_id === sid && p.group_id === gid && p.month === month)) continue;
      const g = group(gid); const m = new Date(month);
      db.payments.push({ id: uid(), student_id: sid, group_id: gid, month, amount: g.monthly_fee, status: 'due', due_on: iso(new Date(m.getFullYear(), m.getMonth(), 5)) }); n++;
    }
    save(); return wait(n);
  },
  async markPaid(id, method) { need('admin'); const p = db.payments.find((x) => x.id === id); p.status = 'paid'; p.method = method; p.paid_at = new Date().toISOString(); save(); return wait(true); },
  async markUnpaid(id) { need('admin'); const p = db.payments.find((x) => x.id === id); p.status = 'due'; p.method = null; p.paid_at = null; save(); return wait(true); },
  async createPost(p) { const m = need('admin'); db.posts.push({ id: uid(), kind: p.kind, title: p.title, body: p.body, event_at: p.event_at || null, place: p.place || null, points: Number(p.points) || 0, pinned: !!p.pinned, created_by: m.id, created_at: new Date().toISOString() }); save(); return wait(true); },
  async deletePost(id) { need('admin'); db.posts = db.posts.filter((p) => p.id !== id); db.joins = db.joins.filter((j) => j.post_id !== id); save(); return wait(true); },
  async eventJoins(pid) { need('admin'); return wait(db.joins.filter((j) => j.post_id === pid).map((j) => ({ ...j, full_name: person(j.student_id).full_name }))); },
  async markAttended(pid, sid, attended) {
    need('admin'); const j = db.joins.find((x) => x.post_id === pid && x.student_id === sid); j.attended = attended;
    const post = db.posts.find((p) => p.id === pid);
    if (attended) award(sid, 'event_attended', 'event:' + pid, 'Event attended', post.points || null); else db.ledger = db.ledger.filter((l) => !(l.ref === 'event:' + pid && l.student_id === sid));
    save(); return wait(true);
  },
  async shopAdmin() { need('admin'); return wait(db.shop); },
  async saveItem(it) {
    need('admin'); const row = { name: it.name, category: it.category, price: Number(it.price), stock: it.stock === '' || it.stock == null ? null : Number(it.stock), active: it.active !== false };
    if (it.id) Object.assign(db.shop.find((x) => x.id === it.id), row); else db.shop.push({ id: uid(), ...row });
    save(); return wait(true);
  },
  async ordersAdmin() { need('admin'); return wait(db.orders.map((o) => ({ ...o, student: person(o.student_id).full_name, name: db.shop.find((i) => i.id === o.item_id)?.name })).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async setOrder(id, status) {
    need('admin'); const o = db.orders.find((x) => x.id === id);
    if (status === 'cancelled' && o.status !== 'cancelled') { db.ledger = db.ledger.filter((l) => l.ref !== 'order:' + id); const it = db.shop.find((i) => i.id === o.item_id); if (it.stock !== null) it.stock++; }
    o.status = status; save(); return wait(true);
  },
  async bonus(sid, points, coins, reason) { need('admin'); db.ledger.push({ student_id: sid, points: Number(points) || 0, coins: Number(coins) || 0, reason: reason || 'Bonus', ref: 'bonus:' + uid(), created_at: new Date().toISOString() }); save(); return wait(true); },
};
export default api;
