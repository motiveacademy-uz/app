import { store } from './store.js';
import { SEED_EXAMS, SEED_VOCAB, SEED_LIBRARY } from './learn-seed.js';
import { parseExam, grade } from './learn.js';
import { SHOP_IMAGES } from './shop-images.js';
// DEMO data source: realistic sample data kept in this browser only.
// It mirrors the Supabase rules (points, coins, shop, rankings) so the app behaves the same.
const KEY = 'motive-demo-v2';
const uid = () => Math.random().toString(36).slice(2, 10);
const iso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const wd = (d) => ((new Date(d).getDay() + 6) % 7) + 1; // 1 = Monday

let db, session;
// same rules as supabase/02_rewards.sql — points only; 100 points = 1 coin
const RULES = {
  attendance_present: [20, 0, 'Attend a lesson on time'], participation: [5, 0, 'Active participation in the lesson'],
  homework_full: [15, 0, 'Homework completed fully'], perfect_week: [50, 0, 'Perfect week (no absences)'],
  perfect_month: [150, 0, 'Perfect month (all lessons and all homework)'], monthly_test: [70, 0, 'Monthly test 70% or higher'],
  monthly_test_top: [100, 0, 'Best monthly test score in the group (70%+)'], early_payment: [50, 0, 'Pay between the 1st and 5th of the month'],
  referral: [200, 0, 'Bring a friend who enrolls and pays'], birthday: [100, 0, 'Birthday bonus'], level_passed: [250, 0, 'Level passed'],
  event_attended: [20, 0, 'Take part in an event'], daily_practice: [5, 0, 'Daily practice (words or a mock exam)'],
};
const PPC = 100, BUDGET = 4000000;
const SHOP = [
  ['Gummy bears / candy pack', 'Snacks', 2, 5000], ['Popcorn pack', 'Snacks', 2, 5000], ['Croissant or pastry', 'Snacks', 2, 7000], ['Pepsi / Coca-Cola 0.5 l', 'Snacks', 3, 8000],
  ['Chocolate bar (KitKat, Snickers…)', 'Snacks', 3, 8000], ['Chips (Lay\'s small)', 'Snacks', 3, 8000], ['Ice cream', 'Snacks', 4, 10000], ['Energy drink (Burn / Adrenaline Rush)', 'Snacks', 6, 15000],
  ['Oreo 100 g', 'Snacks', 6, 14000], ['Alpen Gold', 'Snacks', 6, 15000], ['Milkshake or smoothie', 'Snacks', 8, 20000],
  ['Essential 2,500 words', 'Books', 7, 15000], ['1984 — George Orwell', 'Books', 10, 20000], ['Animal Farm — George Orwell', 'Books', 10, 20000], ['Atomic Habits — James Clear', 'Books', 10, 20000],
  ['Grammar in Use — Murphy', 'Books', 15, 30000], ['The Alchemist — Paulo Coelho', 'Books', 15, 30000], ['The Little Prince', 'Books', 15, 30000], ['Navigate (A1–B2 level)', 'Books', 30, 60000],
  ['Surrounded by Idiots — Thomas Erikson', 'Books', 30, 60000], ['Harry Potter (any book)', 'Books', 30, 60000], ['Rich Dad Poor Dad — Kiyosaki', 'Books', 30, 60000],
  ['Branded pen', 'Merch', 3, 5000], ['Sticker pack (logo + English phrases)', 'Merch', 3, 7500], ['Lanyard with card holder', 'Merch', 5, 12500], ['Branded mug', 'Merch', 15, 40000],
  ['Branded water bottle', 'Merch', 18, 45000], ['Branded notebook / planner', 'Merch', 20, 50000], ['Tote bag with center logo', 'Merch', 20, 50000], ['Cap / snapback with logo', 'Merch', 20, 35000],
  ['Center T-shirt', 'Merch', 35, 85000], ['Center hoodie', 'Merch', 45, 100000],
  ['Phone stand / ring holder', 'Gadgets', 5, 10000], ['Wired earphones', 'Gadgets', 30, 60000], ['Smart watch', 'Gadgets', 40, 150000], ['Power bank (20,000 mAh)', 'Gadgets', 50, 130000],
  ['Bluetooth mini speaker', 'Gadgets', 65, 162500], ['Wireless earbuds (basic)', 'Gadgets', 70, 150000],
  ['Samsung Galaxy Tab', 'Gadgets', 350, 2000000, true, null, 'Manager approval'], ['Samsung Galaxy A56', 'Gadgets', 500, 4800000, true, null, 'Manager approval'], ['iPhone 17 Pro Max', 'Gadgets', 1200, 20000000, true, null, 'Manager approval'],
  ["25% off next month's fee", 'Discounts', 25, null, false, null, '1 discount per month'], ["50% off next month's fee", 'Discounts', 50, null, false, null, '1 discount per month'],
  ['Free month (100% off)', 'Discounts', 80, null, true, null, 'Needs 6+ months of study · manager approval'],
  ['English game tournament entry', 'Experiences', 5, null, false, null, 'Monthly event'], ['Skip one homework', 'Experiences', 5, null, true, 1, 'Once a month · teacher approval'],
  ['Movie / English lesson (group vote)', 'Experiences', 7, null, true, null, 'Starts when half of the group votes'], ['Choose the lesson topic for one class', 'Experiences', 10, null, true, null, 'Teacher approval'],
  ['1-on-1 session with a teacher (20 min)', 'Experiences', 20, null, true, null, 'Booked in advance'], ['VIP Student badge in the app', 'Experiences', 30, null, false, null, 'Shown to everyone in the rankings', 'vip'],
];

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
    shop: SHOP.map(([name, category, price, cost_sums, needs_approval = false, per_month = null, note = null, effect = null], i) => ({ id: 'i' + (i + 1), name, category, price, cost_sums, needs_approval, per_month, note, effect, stock: null, active: true, sort: i })),
    awards: [], posts: [] };
  const today = new Date(); today.setHours(12, 0, 0, 0);
  // attendance for the last 6 weeks
  for (let k = 42; k >= 1; k--) {
    const d = addDays(today, -k);
    for (const g of groups) {
      if (!g.schedule.some((s) => s[0] === wd(d))) continue;
      for (const [gid, sid] of members) {
        if (gid !== g.id) continue;
        const x = rnd(); const st = x < 0.84 ? 'present' : x < 0.93 ? 'late' : 'absent';
        addAttendance(g.id, sid, iso(d), st, g.teacher_id, d, st !== 'absent' && rnd() < 0.3);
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
    if (days < 0) for (const [g2, sid] of members) if (g2 === gid && rnd() < 0.8) checkHw(h.id, sid, rnd() < 0.85 ? 'full' : 'partial', addDays(today, days).toISOString());
    if (days >= 0) for (const [g2, sid] of members) if (g2 === gid && rnd() < 0.3) db.hwDone.push({ homework_id: h.id, student_id: sid, done_at: new Date().toISOString(), status: 'submitted' });
  }
  // results
  const ielts = [5.5, 5.5, 6.0, 6.0, 6.5, 6.5];
  ['s1', 's2', 's3', 's4', 's7'].forEach((sid, n) => ielts.forEach((b, i) => db.results.push({ id: uid(), student_id: sid, group_id: 'g1', title: `IELTS mock #${i + 1}`, score: Math.min(9, b + (n === 2 ? 0.5 : n === 4 ? -0.5 : 0)), max_score: 9, taken_on: iso(addDays(today, -150 + i * 28)), details: i >= 2 ? { L: Math.min(9, b + 0.5), R: b, W: Math.max(4, b - 0.5), S: b } : null })));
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
  // points brought over from the old CRM (they already include their coins)
  [['s1', 2400, 14], ['s2', 2100, 11], ['s3', 2650, 16], ['s4', 1900, 9], ['s5', 1500, 7], ['s6', 1200, 5], ['s7', 1750, 8], ['s8', 900, 4], ['s9', 1300, 6]]
    .forEach(([sid, p, c]) => db.ledger.push({ student_id: sid, points: p, coins: c, reason: 'Imported from the old CRM', ref: 'import:' + sid, converts: false, created_at: addDays(today, -45).toISOString() }));
  people.find((p) => p.id === 's3').birth_date = iso(addDays(today, 9)).replace(/^\d{4}/, '2010');
  people.find((p) => p.id === 's7').referred_by = 's1';
  // one past order
  db.orders.push({ id: uid(), student_id: 's1', item_id: 'i23', price: 3, cost_sums: 5000, code: 'MA-7K2QD', status: 'handed', created_at: addDays(today, -12).toISOString() });
  db.ledger.push({ student_id: 's1', points: 0, coins: -3, reason: 'Shop: Branded pen', ref: 'order:' + db.orders[0].id, converts: false, created_at: addDays(today, -12).toISOString() });
  db.awards.push({ month: iso(new Date(today.getFullYear(), today.getMonth(), 1)), group_id: 'g1', student_id: 's3' });
  save();
}
const at = (d, days, h) => { const x = addDays(d, days); x.setHours(h, 0, 0, 0); return x.toISOString(); };

const unaward = (sid, ref) => { db.ledger = db.ledger.filter((l) => !(l.ref === ref && l.student_id === sid)); };
function award(sid, key, ref, reason, pOverride, when) {
  unaward(sid, ref);
  const p = pOverride ?? RULES[key][0];
  if (p) db.ledger.push({ student_id: sid, points: p, coins: 0, reason, ref, converts: true, created_at: (when ? new Date(when) : new Date()).toISOString() });
}
function addAttendance(gid, sid, date, status, by, when, participated = false) {
  let a = db.attendance.find((x) => x.group_id === gid && x.student_id === sid && x.lesson_date === date);
  if (!a) { a = { id: uid(), group_id: gid, student_id: sid, lesson_date: date }; db.attendance.push(a); }
  a.status = status; a.marked_by = by; a.participated = !!participated && status !== 'absent';
  if (status === 'present') award(sid, 'attendance_present', 'attendance:' + a.id, 'Lesson attended on time', null, when);
  else unaward(sid, 'attendance:' + a.id);
  if (a.participated) award(sid, 'participation', 'participation:' + a.id, 'Active participation', null, when);
  else unaward(sid, 'participation:' + a.id);
}
function checkHw(hid, sid, status, when) {
  db.hwDone = db.hwDone.filter((d) => !(d.homework_id === hid && d.student_id === sid));
  if (status) db.hwDone.push({ homework_id: hid, student_id: sid, done_at: when || new Date().toISOString(), status });
  if (status === 'full') award(sid, 'homework_full', 'homework:' + hid, 'Homework completed fully', null, when);
  else unaward(sid, 'homework:' + hid);
}
function recomputeTest(gid, title) {
  const rows = db.results.filter((r) => r.group_id === gid && r.title === title && r.kind === 'monthly');
  const ref = 'monthly_test:' + gid + '|' + title;
  db.ledger = db.ledger.filter((l) => l.ref !== ref);
  const top = Math.max(...rows.map((r) => r.score / r.max_score));
  rows.forEach((r) => { const pct = r.score / r.max_score; if (pct >= 0.7) db.ledger.push({ student_id: r.student_id, points: pct >= top ? 100 : 70, coins: 0, reason: (pct >= top ? 'Best monthly test score: ' : 'Monthly test 70%+: ') + title, ref, converts: true, created_at: new Date().toISOString() }); });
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
function bal(sid) {
  const L = db.ledger.filter((l) => l.student_id === sid);
  const conv = L.filter((l) => l.converts !== false).reduce((a, l) => a + l.points, 0);
  return { points: L.reduce((a, l) => a + l.points, 0), coins: L.reduce((a, l) => a + l.coins, 0) + Math.floor(conv / PPC), next_coin: PPC - (conv % PPC) };
}
const monthStart = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); };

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
  async me() { const m = me(); return m ? wait({ id: m.id, full_name: m.full_name, role: m.role, phone: m.phone, vip: !!m.vip, avatar_url: m.avatar_url || null }) : null; },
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
      return { ...h, group: g.name, course: course(g.course_id).name, teacher: person(h.created_by)?.full_name, done: !!d, done_at: d?.done_at, status: d?.status || null };
    }).sort((a, b) => (a.due_at || '').localeCompare(b.due_at || '')));
  },
  async setHomeworkDone(hid, done) {
    const m = need('student');
    const cur = db.hwDone.find((d) => d.homework_id === hid && d.student_id === m.id);
    if (done && !cur) db.hwDone.push({ homework_id: hid, student_id: m.id, done_at: new Date().toISOString(), status: 'submitted' });
    if (!done && cur && cur.status === 'submitted') db.hwDone = db.hwDone.filter((d) => d !== cur);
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
  async runRewards() { return true; },
  async wallOfFame() { const m = iso(monthStart()); return wait(db.awards.filter((a) => a.month === m).map((a) => ({ ...a, full_name: person(a.student_id)?.full_name, group_name: group(a.group_id)?.name }))); },
  async ranking(scope, period, sid, grp) {
    const m = me(); const staff = ['teacher', 'admin'].includes(m?.role);
    sid = sid || (staff ? null : m?.id); if (!staff) guard(sid);
    if (grp && !staff && !groupsOf(sid).some((g) => g.id === grp)) grp = null;
    const since = period === 'week' ? addDays(new Date(), -7) : period === 'month' ? new Date(new Date().getFullYear(), new Date().getMonth(), 1) : new Date(0);
    let pool;
    const students = db.people.filter((p) => p.role === 'student' && p.active).map((p) => p.id);
    if (scope === 'all' || (!sid && !grp)) pool = students;
    else if (scope === 'group') { const gs = grp ? [grp] : groupsOf(sid).map((g) => g.id); pool = db.members.filter((x) => gs.includes(x[0])).map((x) => x[1]); }
    else if (scope === 'course') { const cs = grp ? [group(grp).course_id] : groupsOf(sid).map((g) => g.course_id); pool = db.members.filter((x) => cs.includes(group(x[0]).course_id)).map((x) => x[1]); }
    else pool = db.people.filter((p) => p.role === 'student' && p.active && p.branch_id === (person(sid)?.branch_id || 'b1')).map((p) => p.id);
    pool = [...new Set(pool)];
    const rows = pool.map((id) => ({ student_id: id, full_name: person(id).full_name, avatar_url: person(id).avatar_url || null, group_name: groupsOf(id).map((g) => g.name).sort().join(', '),
      points: db.ledger.filter((l) => l.student_id === id && new Date(l.created_at) >= since && (period === 'all' || !String(l.ref).startsWith('import:'))).reduce((a, l) => a + l.points, 0), is_me: id === sid, vip: !!person(id).vip }))
      .sort((a, b) => b.points - a.points || a.full_name.localeCompare(b.full_name));
    rows.forEach((r, i) => { r.place = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].place : i + 1; });
    return wait(rows);
  },
  async shop() { return wait(db.shop.filter((i) => i.active).map((i) => ({ ...i, image_url: i.image_url || SHOP_IMAGES[i.name] || null })).sort((a, b) => (a.sort ?? 99) - (b.sort ?? 99))); },
  async buy(itemId) {
    const m = need('student');
    const it = db.shop.find((i) => i.id === itemId && i.active);
    if (!it) throw new Error('Item not available');
    if (it.stock !== null && it.stock <= 0) throw new Error('Out of stock');
    if (bal(m.id).coins < it.price) throw new Error('Not enough coins');
    const m0 = monthStart();
    const mine = db.orders.filter((o) => o.student_id === m.id && o.status !== 'cancelled' && new Date(o.created_at) >= m0);
    if (it.per_month && mine.filter((o) => o.item_id === it.id).length >= it.per_month) throw new Error('Monthly limit for this item reached');
    if (it.category === 'Discounts' && mine.some((o) => db.shop.find((i) => i.id === o.item_id)?.category === 'Discounts')) throw new Error('Only one discount per month');
    if (it.cost_sums && !it.needs_approval) {
      const spent = db.orders.filter((o) => o.status !== 'cancelled' && new Date(o.created_at) >= m0).reduce((a, o) => a + (o.cost_sums || 0), 0);
      if (spent + it.cost_sums > BUDGET) throw new Error('The prize budget for this month is used up. Please try again next month.');
    }
    const o = { id: uid(), student_id: m.id, item_id: it.id, price: it.price, cost_sums: it.cost_sums, code: 'MA-' + uid().slice(0, 5).toUpperCase(), status: it.needs_approval ? 'pending' : 'new', created_at: new Date().toISOString() };
    db.orders.push(o); db.ledger.push({ student_id: m.id, points: 0, coins: -it.price, reason: 'Shop: ' + it.name, ref: 'order:' + o.id, converts: false, created_at: o.created_at });
    if (it.stock !== null) it.stock--;
    if (it.effect === 'vip' && o.status === 'new') person(m.id).vip = true;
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
  async groupAttendance(gid, date) { need('teacher', 'admin'); const o = {}; db.attendance.filter((a) => a.group_id === gid && a.lesson_date === date).forEach((a) => (o[a.student_id] = { status: a.status, participated: !!a.participated })); return wait(o); },
  async saveAttendance(gid, date, marks) { const m = need('teacher', 'admin'); Object.entries(marks).forEach(([sid, x]) => x && x.status && addAttendance(gid, sid, date, x.status, m.id, null, x.participated)); save(); return wait(true); },
  async homeworkChecks(hid, gid) { need('teacher', 'admin'); return wait(db.members.filter((x) => x[0] === gid).map((x) => ({ id: x[1], full_name: person(x[1]).full_name, status: db.hwDone.find((d) => d.homework_id === hid && d.student_id === x[1])?.status || null })).sort((a, b) => a.full_name.localeCompare(b.full_name))); },
  async setHomeworkCheck(hid, sid, status) { need('teacher', 'admin'); checkHw(hid, sid, status); save(); return wait(true); },
  async awardLevel(sid, level) { need('teacher', 'admin'); award(sid, 'level_passed', 'level:' + level.trim().toLowerCase(), 'Level passed: ' + level.trim()); save(); return wait(true); },
  async nominate(gid, sid) { need('teacher', 'admin'); const m = iso(monthStart()); db.awards = db.awards.filter((a) => !(a.group_id === gid && a.month === m)); if (sid) db.awards.push({ month: m, group_id: gid, student_id: sid }); save(); return wait(true); },
  async groupHomework(gid) { need('teacher', 'admin'); return wait(db.homework.filter((h) => h.group_id === gid).map((h) => ({ ...h, doneCount: db.hwDone.filter((d) => d.homework_id === h.id).length })).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async addHomework(gid, h) { const m = need('teacher', 'admin'); db.homework.push({ id: uid(), group_id: gid, title: h.title, description: h.description, due_at: h.due_at || null, created_by: m.id, created_at: new Date().toISOString() }); save(); return wait(true); },
  async deleteHomework(id) { need('teacher', 'admin'); db.homework = db.homework.filter((h) => h.id !== id); save(); return wait(true); },
  async addResult(r) {
    const m = need('teacher', 'admin');
    db.results.push({ id: uid(), student_id: r.student_id, group_id: r.group_id, title: r.title, score: Number(r.score), max_score: Number(r.max_score), taken_on: r.taken_on || iso(new Date()), kind: r.monthly ? 'monthly' : 'test', created_by: m.id });
    if (r.monthly) recomputeTest(r.group_id, r.title);
    save(); return wait(true);
  },

  // ---------- admin ----------
  async stats() {
    need('admin');
    const m0 = iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const cur = db.payments.filter((p) => p.month === m0);
    return wait({ students: db.people.filter((p) => p.role === 'student' && p.active).length, groups: db.groups.length,
      dueCount: cur.filter((p) => p.status === 'due').length, dueSum: cur.filter((p) => p.status === 'due').reduce((a, p) => a + p.amount, 0),
      paidSum: cur.filter((p) => p.status === 'paid').reduce((a, p) => a + p.amount, 0), newOrders: db.orders.filter((o) => o.status === 'new' || o.status === 'pending').length,
      budgetUsed: db.orders.filter((o) => o.status !== 'cancelled' && new Date(o.created_at) >= monthStart()).reduce((a, o) => a + (o.cost_sums || 0), 0), budget: BUDGET });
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
    p.birth_date = f.birth_date || null; p.referred_by = f.referred_by || null;
    save(); return wait(p);
  },
  async updatePerson(id, f) { need('admin'); Object.assign(person(id), { full_name: f.full_name, birth_date: f.birth_date || null, referred_by: f.referred_by || null }); save(); return wait(true); },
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
  async markPaid(id, method) {
    need('admin'); const p = db.payments.find((x) => x.id === id); p.status = 'paid'; p.method = method; p.paid_at = new Date().toISOString();
    const m = new Date(p.month + 'T00:00'); const by5 = new Date(m.getFullYear(), m.getMonth(), 5, 23, 59);
    if (new Date(p.paid_at) <= by5) award(p.student_id, 'early_payment', 'early_payment:' + p.month.slice(0, 7), 'Paid on time (1st–5th)');
    const ref = person(p.student_id).referred_by; if (ref) award(ref, 'referral', 'referral:' + p.student_id, 'Friend joined: ' + person(p.student_id).full_name);
    save(); return wait(true);
  },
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
  async shopAdmin() { need('admin'); return wait([...db.shop].sort((a, b) => (b.active - a.active) || (a.sort ?? 99) - (b.sort ?? 99))); },
  async saveItem(it) {
    need('admin'); const n0 = (v) => (v === '' || v == null ? null : Number(v));
    const row = { name: it.name, category: it.category, price: Number(it.price), stock: n0(it.stock), active: it.active !== false, cost_sums: n0(it.cost_sums), needs_approval: !!it.needs_approval, per_month: n0(it.per_month), note: it.note || null };
    if (it.id) Object.assign(db.shop.find((x) => x.id === it.id), row); else db.shop.push({ id: uid(), ...row });
    save(); return wait(true);
  },
  async ordersAdmin() { need('admin'); return wait(db.orders.map((o) => ({ ...o, student: person(o.student_id).full_name, name: db.shop.find((i) => i.id === o.item_id)?.name })).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async setOrder(id, status) {
    need('admin'); const o = db.orders.find((x) => x.id === id);
    if (status === 'cancelled' && o.status !== 'cancelled') { db.ledger = db.ledger.filter((l) => l.ref !== 'order:' + id); const it = db.shop.find((i) => i.id === o.item_id); if (it.stock !== null) it.stock++; }
    if (o.status === 'pending' && (status === 'new' || status === 'handed') && db.shop.find((i) => i.id === o.item_id)?.effect === 'vip') person(o.student_id).vip = true;
    o.status = status; save(); return wait(true);
  },
  async bonus(sid, points, coins, reason) { need('admin'); db.ledger.push({ student_id: sid, points: Number(points) || 0, coins: Number(coins) || 0, reason: reason || 'Bonus', ref: 'bonus:' + uid(), converts: true, created_at: new Date().toISOString() }); save(); return wait(true); },
};
// ---------------- learning tools (demo) ----------------
function learnSeed() {
  if (db.exams) return;
  db.exams = SEED_EXAMS.map((e, i) => { const p = parseExam(e.text); return { id: 'e' + (i + 1), title: e.title, subject: e.subject, level: e.level, description: e.description, duration_min: e.duration_min, content: p.content, key: p.key, published: true, show_answers: true, group_id: null, created_at: new Date().toISOString() }; });
  db.attempts = [];
  db.vocab = SEED_VOCAB.map((v, i) => ({ id: 'v' + (i + 1), title: v.title, subject: v.subject, level: v.level, owner_id: null, published: true, group_id: null,
    words: v.words.map(([w, a, b, ex]) => (v.subject === 'Russian' ? { w, uz: a, en: b, ex } : { w, uz: a, ru: b, ex })) }));
  db.vprog = [];
  const ago = (n) => iso(addDays(new Date(), -n));
  db.skills = [['grammar', 62, 'teacher', 'Unit 4 grammar test', 40], ['grammar', 70, 'teacher', 'Unit 6 grammar test', 12], ['vocabulary', 74, 'words', 'Quiz', 9], ['vocabulary', 82, 'words', 'Spelling', 3],
    ['pronunciation', 68, 'teacher', 'Speaking club', 20], ['pronunciation', 76, 'words', 'Say it', 2], ['speaking', 66, 'teacher', 'Speaking test', 15], ['writing', 58, 'teacher', 'Essay: technology', 7]]
    .map(([skill, score, source, title, d]) => ({ student_id: 's1', skill, score, source, title, taken_on: ago(d), created_at: ago(d) + 'T10:00:00Z' }));
  db.library = SEED_LIBRARY.map((l, i) => ({ id: 'l' + (i + 1), ...l, created_at: new Date().toISOString(), published: true }));
  save();
}
const dayKey = () => iso(new Date());
function practice(sid, what) {
  if (person(sid)?.role !== 'student' || db.ledger.some((l) => l.student_id === sid && l.ref === 'practice:' + dayKey())) return false;
  award(sid, 'daily_practice', 'practice:' + dayKey(), what === 'exam' ? 'Daily practice: mock exam' : 'Daily practice: words'); save(); return true;
}
Object.assign(api, {
  async studentCard(id) {
    learnSeed();
    const p = person(id); const m = me();
    if (!p || p.role !== 'student' || !m) throw new Error('Not allowed');
    const full = canSee(id) || m.role === 'teacher';
    const L = db.ledger.filter((l) => l.student_id === id);
    const m0 = monthStart();
    const all = db.people.filter((x) => x.role === 'student' && x.active).map((x) => db.ledger.filter((l) => l.student_id === x.id).reduce((a, l) => a + l.points, 0));
    const pall = L.reduce((a, l) => a + l.points, 0);
    const months = [5, 4, 3, 2, 1, 0].map((k) => { const d = new Date(m0.getFullYear(), m0.getMonth() - k, 1); const e = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      return { m: iso(d), pts: L.filter((l) => !String(l.ref).startsWith('import:') && l.points > 0 && new Date(l.created_at) >= d && new Date(l.created_at) < e).reduce((a, l) => a + l.points, 0) }; });
    const badges = {}; const bump = (k) => (badges[k] = (badges[k] || 0) + 1);
    L.forEach((l) => { const k = String(l.ref).split(':')[0]; if (['perfect_week', 'perfect_month', 'level', 'referral', 'practice', 'early_payment'].includes(k)) bump(k); });
    db.awards.filter((a) => a.student_id === id).forEach(() => bump('star_month'));
    const card = { id, full_name: p.full_name, avatar_url: p.avatar_url || null, vip: !!p.vip, active: p.active, full, is_me: id === m.id,
      groups: groupsOf(id).map((g) => ({ id: g.id, name: g.name, course: course(g.course_id)?.name, color: course(g.course_id)?.color, teacher: person(g.teacher_id)?.full_name })),
      points_all: pall, points_month: L.filter((l) => new Date(l.created_at) >= m0 && !String(l.ref).startsWith('import:')).reduce((a, l) => a + l.points, 0),
      place: all.filter((x) => x > pall).length + 1, total: all.length, months, badges,
      recent: L.filter((l) => l.points > 0 && !String(l.ref).startsWith('import:')).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8).map((l) => ({ reason: l.reason, points: l.points, at: l.created_at })),
      words: db.vprog.filter((v) => v.student_id === id).reduce((a, v) => a + v.learned, 0), exams_done: db.attempts.filter((a) => a.student_id === id).length };
    if (full) {
      const since = iso(addDays(new Date(), -90)); const att = db.attendance.filter((a) => a.student_id === id && a.lesson_date >= since);
      const hw = db.homework.filter((h) => groupsOf(id).some((g) => g.id === h.group_id));
      Object.assign(card, { coins: bal(id).coins,
        attendance: { present: att.filter((a) => a.status === 'present').length, late: att.filter((a) => a.status === 'late').length, absent: att.filter((a) => a.status === 'absent').length, total: att.length },
        homework: { given: hw.length, full: hw.filter((h) => db.hwDone.some((d) => d.homework_id === h.id && d.student_id === id && d.status === 'full')).length,
          partial: hw.filter((h) => db.hwDone.some((d) => d.homework_id === h.id && d.student_id === id && d.status === 'partial')).length,
          submitted: hw.filter((h) => db.hwDone.some((d) => d.homework_id === h.id && d.student_id === id && d.status === 'submitted')).length },
        tests: db.results.filter((r) => r.student_id === id).sort((a, b) => b.taken_on.localeCompare(a.taken_on)).slice(0, 10).map((r) => ({ title: r.title, score: r.score, max: r.max_score, taken_on: r.taken_on, kind: r.kind })) });
    }
    return wait(card);
  },
  async uploadAvatar(blob, who) {
    const url = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
    person(who || me().id).avatar_url = url; save(); return wait(url);
  },
  async removeAvatar(who) { person(who || me().id).avatar_url = null; save(); return wait(true); },
  async practiceDone(kind) { return wait(practice(me()?.id, kind)); },

  async exams() {
    learnSeed(); const m = me();
    return wait(db.exams.filter((e) => e.published || m.role !== 'student').map((e) => {
      const mine = db.attempts.filter((a) => a.exam_id === e.id && a.student_id === m.id);
      const best = mine.reduce((b, a) => (!b || a.score / a.max_score > b.score / b.max_score ? a : b), null);
      return { ...e, content: undefined, key: undefined, questions: e.content.sections.reduce((n, s) => n + s.questions.length, 0), tries: mine.length, best };
    }));
  },
  async exam(id) { learnSeed(); const e = db.exams.find((x) => x.id === id); if (!e) throw new Error('Exam not available'); return wait({ ...e, key: undefined }); },
  async submitExam(id, answers, started) {
    const m = need('student'); const e = db.exams.find((x) => x.id === id);
    const g = grade(e.content, e.key, answers);
    const a = { id: uid(), exam_id: id, student_id: m.id, answers, score: g.score, max_score: g.max, started_at: started, finished_at: new Date().toISOString() };
    db.attempts.push(a);
    db.results.push({ id: uid(), student_id: m.id, group_id: null, title: 'Mock: ' + e.title, score: g.score, max_score: g.max, taken_on: dayKey(), kind: 'mock' });
    practice(m.id, 'exam'); save();
    return wait({ attempt: a.id, score: g.score, max: g.max, percent: Math.round((100 * g.score) / (g.max || 1)), results: g.results, key: e.show_answers ? e.key : null });
  },
  async examReview(attemptId) {
    const a = db.attempts.find((x) => x.id === attemptId); if (!a) throw new Error('Not allowed'); guard(a.student_id);
    const e = db.exams.find((x) => x.id === a.exam_id);
    return wait({ exam: { ...e, key: undefined }, answers: a.answers, score: a.score, max: a.max_score, finished_at: a.finished_at, key: e.show_answers ? e.key : null });
  },
  async myAttempts(sid) { learnSeed(); sid = sid || me().id; return wait(db.attempts.filter((a) => a.student_id === sid).map((a) => ({ ...a, title: db.exams.find((e) => e.id === a.exam_id)?.title, subject: db.exams.find((e) => e.id === a.exam_id)?.subject })).sort((a, b) => b.finished_at.localeCompare(a.finished_at))); },
  async examKey(id) { need('teacher', 'admin'); return wait(db.exams.find((e) => e.id === id)?.key || {}); },
  async saveExam(ex, key) {
    const m = need('teacher', 'admin'); learnSeed();
    let e = ex.id && db.exams.find((x) => x.id === ex.id);
    if (!e) { e = { id: uid(), created_by: m.id, created_at: new Date().toISOString() }; db.exams.push(e); }
    Object.assign(e, { title: ex.title, subject: ex.subject, level: ex.level, description: ex.description, duration_min: Number(ex.duration_min) || 30, content: ex.content, key, group_id: ex.group_id || null, published: ex.published !== false, show_answers: ex.show_answers !== false });
    save(); return wait(e.id);
  },
  async deleteExam(id) { need('teacher', 'admin'); db.exams = db.exams.filter((e) => e.id !== id); db.attempts = db.attempts.filter((a) => a.exam_id !== id); save(); return wait(true); },
  async examResults(id) { need('teacher', 'admin'); return wait(db.attempts.filter((a) => a.exam_id === id).map((a) => ({ ...a, full_name: person(a.student_id)?.full_name })).sort((a, b) => b.finished_at.localeCompare(a.finished_at))); },

  async vocabSets() {
    learnSeed(); const m = me();
    return wait(db.vocab.filter((v) => v.owner_id === m.id || (!v.owner_id && (v.published || m.role !== 'student'))).map((v) => { const p = db.vprog.find((x) => x.set_id === v.id && x.student_id === m.id); return { ...v, mine: v.owner_id === m.id, count: v.words.length, learned: p?.learned || 0, progress: p?.data || {} }; })
      .sort((a, b) => (b.mine - a.mine) || a.title.localeCompare(b.title)));
  },
  async vocabSet(id) { learnSeed(); const m = me(); const v = db.vocab.find((x) => x.id === id); if (!v) throw new Error('Not found'); return wait({ ...v, mine: v.owner_id === m.id, progress: db.vprog.find((x) => x.set_id === id && x.student_id === m.id)?.data || {} }); },
  async saveProgress(setId, data, learned) {
    const m = me(); if (m.role !== 'student') return wait(false);
    let p = db.vprog.find((x) => x.set_id === setId && x.student_id === m.id);
    if (!p) { p = { student_id: m.id, set_id: setId }; db.vprog.push(p); }
    p.data = data; p.learned = learned; save(); return wait(true);
  },
  async addMyWord(word) {
    learnSeed(); const m = me();
    let v = db.vocab.find((x) => x.owner_id === m.id && x.title === 'My words');
    if (!v) { v = { id: uid(), title: 'My words', subject: 'English', owner_id: m.id, words: [], published: true }; db.vocab.push(v); }
    v.words = [word, ...v.words.filter((w) => w.w.toLowerCase() !== word.w.toLowerCase())].slice(0, 500); save(); return wait(v.id);
  },
  async saveVocabSet(v) {
    const m = me(); learnSeed();
    let x = v.id && db.vocab.find((y) => y.id === v.id);
    if (!x) { if (!v.personal) need('teacher', 'admin'); x = { id: uid(), owner_id: v.personal ? m.id : null }; db.vocab.push(x); }
    Object.assign(x, { title: v.title, subject: v.subject || 'English', level: v.level || null, words: v.words || [], group_id: v.group_id || null, published: v.published !== false });
    save(); return wait(true);
  },
  async deleteVocabSet(id) { db.vocab = db.vocab.filter((v) => v.id !== id); db.vprog = db.vprog.filter((p) => p.set_id !== id); save(); return wait(true); },
  async libProgress() { learnSeed(); const m = me(); return wait({ data: db.vprog.find((x) => x.set_id === 'lib' && x.student_id === m.id)?.data || {} }); },
  async saveLibProgress(data, learned) { return this.saveProgress('lib', data, learned); },
  async skillMarks(sid) { learnSeed(); sid = sid || me().id; db.skills ||= []; return wait(db.skills.filter((x) => x.student_id === sid).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async addSkillMark(m) {
    learnSeed(); db.skills ||= []; const sid = m.student_id || me().id;
    if (sid !== me().id) need('teacher', 'admin');
    db.skills.push({ student_id: sid, skill: m.skill, score: Math.max(0, Math.min(100, Math.round(m.score))), source: m.source || 'practice', title: m.title || null, taken_on: iso(new Date()), created_at: new Date().toISOString() });
    save(); return wait(true);
  },

  async library() { learnSeed(); return wait([...db.library].sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async libraryUrl(item) { return item.url || item.data_url || '#'; },
  async addLibraryItem(f, file) {
    need('teacher', 'admin'); learnSeed();
    let data_url = null;
    if (file) { if (file.size > 3 * 1024 * 1024) throw new Error('Demo mode keeps files up to 3 MB in this browser. The live app takes files up to 50 MB.'); data_url = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); }); }
    db.library.push({ id: uid(), title: f.title, author: f.author, kind: f.kind, subject: f.subject, level: f.level, lang: f.lang, description: f.description, url: file ? null : f.url, data_url, file_path: file ? file.name : null, size: file?.size || null, published: true, created_at: new Date().toISOString() });
    save(); return wait(true);
  },
  async deleteLibraryItem(item) { need('teacher', 'admin'); db.library = db.library.filter((x) => x.id !== item.id); save(); return wait(true); },
  async ai() { const e = new Error('not_configured'); e.code = 'not_configured'; throw e; },
  async aiStream() { const e = new Error('not_configured'); e.code = 'not_configured'; throw e; },
});
export default api;
