// LIVE data source: Supabase (database + logins). Same functions as api-demo.js.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { SUPABASE_URL, SUPABASE_ANON_KEY, LOGIN_DOMAIN } from './config.js';
import { SHOP_IMAGES } from './shop-images.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, storageKey: 'motive-auth' } });
let profile = null;

const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const phoneDigits = (p) => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 9) d = '998' + d; return d; };
const emailOf = (p) => `${phoneDigits(p)}@${LOGIN_DOMAIN}`;
const iso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const wd = (d) => ((new Date(d).getDay() + 6) % 7) + 1;
const hm = (t) => (t || '').slice(0, 5);
const uid = () => profile?.id;
const LM = (sid) => 'motive-skills-' + sid;
function localMarks(sid) { try { return JSON.parse(localStorage.getItem(LM(sid)) || '[]'); } catch { return []; } }
function saveLocalMark(row) { try { const a = localMarks(row.student_id); a.unshift({ ...row, local: true, created_at: new Date().toISOString() }); localStorage.setItem(LM(row.student_id), JSON.stringify(a.slice(0, 300))); } catch { /* storage full or blocked */ } }

async function loadProfile() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { profile = null; return null; }
  const cols = 'id, full_name, role, phone, active, branch_id, vip';
  const r = await sb.from('profiles').select(cols + ', avatar_url').eq('id', session.user.id).maybeSingle();
  // before 03_learning.sql is run there is no avatar_url column yet
  profile = r.error && /avatar_url/.test(r.error.message) ? ok(await sb.from('profiles').select(cols).eq('id', session.user.id).maybeSingle()) : ok(r);
  return profile;
}

// groups a student belongs to, with course, teacher and timetable
async function studentGroups(sid) {
  const rows = ok(await sb.from('group_members').select('group_id, groups(id, name, room, course_id, courses(name, color), teacher:profiles!groups_teacher_id_fkey(full_name), schedule(weekday, start_time, end_time))').eq('student_id', sid));
  return rows.map((r) => r.groups).filter(Boolean).map((g) => ({ id: g.id, name: g.name, room: g.room, course_id: g.course_id, course: g.courses?.name || '', color: g.courses?.color || '#1E5EFF', teacher: g.teacher?.full_name || '', schedule: g.schedule || [] }));
}

const api = {
  async init() { await loadProfile(); },
  demoAccounts: () => [],
  async me() {
    const p = profile || await loadProfile();
    if (!p) return null;
    if (!p.active) { await sb.auth.signOut(); profile = null; throw new Error('Your account is not active yet. Please contact the admin.'); }
    return { id: p.id, full_name: p.full_name, role: p.role, phone: p.phone, vip: !!p.vip, avatar_url: p.avatar_url || null };
  },
  async login(phone, password) {
    const { error } = await sb.auth.signInWithPassword({ email: emailOf(phone), password });
    if (error) throw new Error('Wrong phone number or password');
    await loadProfile();
    return this.me();
  },
  async logout() { await sb.auth.signOut(); profile = null; },

  // ---------- student / parent ----------
  async home(sid) {
    const gs = await studentGroups(sid);
    const now = new Date();
    let next = null;
    for (let k = 0; k < 8 && !next; k++) {
      const d = addDays(now, k);
      const opts = gs.flatMap((g) => g.schedule.filter((s) => s.weekday === wd(d)).map((s) => ({ g, s })))
        .filter(({ s }) => k > 0 || hm(s.end_time) > now.toTimeString().slice(0, 5)).sort((a, b) => a.s.start_time.localeCompare(b.s.start_time));
      if (opts.length) { const { g, s } = opts[0]; next = { title: g.name, course: g.course, start: hm(s.start_time), end: hm(s.end_time), room: g.room, teacher: g.teacher, dayOffset: k }; }
    }
    const [att, hw, pays, bal, rank, posts] = await Promise.all([
      sb.from('attendance').select('status').eq('student_id', sid).gte('lesson_date', iso(addDays(now, -31))).then(ok),
      this.homework(sid, gs),
      sb.from('payments').select('amount, due_on').eq('student_id', sid).eq('status', 'due').order('due_on').then(ok),
      this.balance(sid), this.ranking('group', 'month', sid), this.posts(),
    ]);
    const mine = rank.find((r) => r.is_me);
    return { ...bal, rank: mine ? { place: mine.place, total: rank.length } : null, next,
      attPct: att.length ? Math.round((att.filter((a) => a.status !== 'absent').length / att.length) * 100) : null,
      hwDue: hw.filter((h) => !h.done).length,
      payDue: pays.length ? { amount: pays.reduce((a, p) => a + Number(p.amount), 0), due_on: pays[0].due_on } : null,
      events: posts.filter((p) => p.kind === 'event' && p.event_at && new Date(p.event_at) > now).slice(0, 4),
      courses: gs.map((g) => ({ group: g.name, course: g.course, color: g.color })) };
  },
  async schedule(sid) {
    const gs = await studentGroups(sid);
    return gs.flatMap((g) => g.schedule.map((s) => ({ weekday: s.weekday, start: hm(s.start_time), end: hm(s.end_time), group: g.name, course: g.course, color: g.color, room: g.room, teacher: g.teacher })))
      .sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
  },
  async attendance(sid) {
    const rows = ok(await sb.from('attendance').select('lesson_date, status, groups(name)').eq('student_id', sid).order('lesson_date', { ascending: false }).limit(200));
    return rows.map((a) => ({ date: a.lesson_date, status: a.status, group: a.groups?.name || '' }));
  },
  async homework(sid, gs) {
    gs = gs || await studentGroups(sid);
    const ids = gs.map((g) => g.id);
    if (!ids.length) return [];
    const [hw, done] = await Promise.all([
      sb.from('homework').select('id, group_id, title, description, due_at, created_at, author:profiles!homework_created_by_fkey(full_name)').in('group_id', ids).order('due_at', { ascending: true, nullsFirst: false }).limit(100).then(ok),
      sb.from('homework_done').select('homework_id, done_at, status').eq('student_id', sid).then(ok),
    ]);
    return hw.map((h) => { const g = gs.find((x) => x.id === h.group_id); const d = done.find((x) => x.homework_id === h.id);
      return { ...h, group: g?.name, course: g?.course, teacher: h.author?.full_name || '', done: !!d, done_at: d?.done_at, status: d?.status || null }; });
  },
  async setHomeworkDone(hid, done) {
    if (done) ok(await sb.from('homework_done').insert({ homework_id: hid, student_id: uid() }));
    else ok(await sb.from('homework_done').delete().eq('homework_id', hid).eq('student_id', uid()));
    return true;
  },
  async results(sid) {
    const rows = ok(await sb.from('test_results').select('id, title, score, max_score, taken_on, details, groups(courses(name))').eq('student_id', sid).order('taken_on', { ascending: false }));
    return rows.map((r) => ({ ...r, score: Number(r.score), max_score: Number(r.max_score), course: r.groups?.courses?.name || '' }));
  },
  async payments(sid) {
    const rows = ok(await sb.from('payments').select('id, month, amount, status, due_on, paid_at, method, groups(name)').eq('student_id', sid).order('month', { ascending: false }));
    return rows.map((p) => ({ ...p, amount: Number(p.amount), group: p.groups?.name || '' }));
  },
  async balance(sid) { const r = ok(await sb.rpc('balance', { s: sid })); return r?.[0] || { points: 0, coins: 0, next_coin: 100 }; },
  async ledger(sid) { return ok(await sb.from('points_ledger').select('points, coins, reason, created_at').eq('student_id', sid).order('created_at', { ascending: false }).limit(30)); },
  async rules() { return ok(await sb.from('points_rules').select('label, points, coins, sort').gt('points', 0).order('sort')); },
  async ranking(scope, period, sid, grp) { return ok(await sb.rpc('ranking', { scope, period, who: sid || (profile?.role === 'student' ? uid() : null), grp: grp || null })) || []; },
  // a picture set by the admin wins; otherwise the built-in picture for that item name
  async shop() { return ok(await sb.from('shop_items').select('*').eq('active', true).order('sort').order('price')).map((i) => ({ ...i, image_url: i.image_url || SHOP_IMAGES[i.name] || null })); },
  async runRewards() { try { await sb.rpc('run_reward_jobs'); } catch { /* not installed yet */ } },
  async wallOfFame() { try { return ok(await sb.rpc('wall_of_fame')); } catch { return []; } },
  async buy(itemId) {
    const o = ok(await sb.rpc('buy_item', { item: itemId }));
    const it = ok(await sb.from('shop_items').select('name').eq('id', itemId).maybeSingle());
    return { ...o, name: it?.name };
  },
  async orders(sid) {
    const rows = ok(await sb.from('orders').select('id, price, code, status, created_at, shop_items(name)').eq('student_id', sid).order('created_at', { ascending: false }));
    return rows.map((o) => ({ ...o, name: o.shop_items?.name }));
  },
  async posts() {
    const [posts, joins] = await Promise.all([
      sb.from('posts').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(60).then(ok),
      profile?.role === 'student' ? sb.from('event_joins').select('post_id').eq('student_id', uid()).then(ok) : Promise.resolve([]),
    ]);
    return posts.map((p) => ({ ...p, joined: joins.some((j) => j.post_id === p.id), going: null }));
  },
  async joinEvent(pid, join) {
    if (join) ok(await sb.from('event_joins').insert({ post_id: pid, student_id: uid() }));
    else ok(await sb.from('event_joins').delete().eq('post_id', pid).eq('student_id', uid()));
    return true;
  },
  async children() {
    const rows = ok(await sb.from('parent_links').select('student:profiles!parent_links_student_id_fkey(id, full_name)').eq('parent_id', uid()));
    return rows.map((r) => r.student).filter(Boolean);
  },

  // ---------- profiles: photos and progress ----------
  async studentCard(id) { const c = ok(await sb.rpc('student_card', { s: id })); if (!c) throw new Error('Not allowed'); return c; },
  async uploadAvatar(blob, who) {
    const target = who || uid();
    const path = `${target}/${Date.now()}.jpg`;
    ok(await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
    const url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    ok(await sb.rpc('set_avatar', { url, who: target }));
    // tidy up older photos of this person
    try { const old = ok(await sb.storage.from('avatars').list(target)); const del = old.map((f) => `${target}/${f.name}`).filter((x) => x !== path); if (del.length) await sb.storage.from('avatars').remove(del); } catch { /* not important */ }
    if (target === uid() && profile) profile.avatar_url = url;
    return url;
  },
  async removeAvatar(who) { ok(await sb.rpc('set_avatar', { url: null, who: who || uid() })); if (!who && profile) profile.avatar_url = null; return true; },
  async practiceDone(kind) { try { return ok(await sb.rpc('practice_done', { what: kind })); } catch { return false; } },

  // ---------- mock exams ----------
  async exams() {
    const [ex, att] = await Promise.all([
      sb.from('exams').select('id, title, subject, level, description, duration_min, content, group_id, published, created_at').order('subject').order('title').then(ok),
      profile?.role === 'student' ? sb.from('exam_attempts').select('id, exam_id, score, max_score, finished_at').eq('student_id', uid()).not('finished_at', 'is', null).then(ok) : Promise.resolve([]),
    ]);
    return ex.map((e) => {
      const mine = att.filter((a) => a.exam_id === e.id);
      const best = mine.reduce((b, a) => (!b || a.score / a.max_score > b.score / b.max_score ? a : b), null);
      return { ...e, questions: (e.content?.sections || []).reduce((n, s) => n + s.questions.length, 0), content: undefined, tries: mine.length, best };
    });
  },
  async exam(id) { return ok(await sb.from('exams').select('*').eq('id', id).single()); },
  async submitExam(id, answers, started) { return ok(await sb.rpc('submit_exam', { e: id, ans: answers, started })); },
  async examReview(attemptId) { const r = ok(await sb.rpc('exam_review', { att: attemptId })); if (!r) throw new Error('Not allowed'); return r; },
  async myAttempts(sid) {
    const rows = ok(await sb.from('exam_attempts').select('id, exam_id, score, max_score, finished_at, exams(title, subject)').eq('student_id', sid || uid()).not('finished_at', 'is', null).order('finished_at', { ascending: false }).limit(50));
    return rows.map((r) => ({ ...r, title: r.exams?.title || '', subject: r.exams?.subject || '' }));
  },
  async examKey(id) { const r = ok(await sb.from('exam_keys').select('answers').eq('exam_id', id).maybeSingle()); return r?.answers || {}; },
  async saveExam(ex, key) { return ok(await sb.rpc('save_exam', { ex, k: key })); },
  async deleteExam(id) { ok(await sb.from('exams').delete().eq('id', id)); return true; },
  async examResults(id) {
    const rows = ok(await sb.from('exam_attempts').select('id, score, max_score, finished_at, student:profiles(id, full_name)').eq('exam_id', id).not('finished_at', 'is', null).order('finished_at', { ascending: false }).limit(300));
    return rows.map((r) => ({ ...r, student_id: r.student?.id, full_name: r.student?.full_name || '' }));
  },

  // ---------- word builder ----------
  async vocabSets() {
    const [sets, prog] = await Promise.all([
      sb.from('vocab_sets').select('id, title, subject, level, words, owner_id, group_id, published, created_at').order('owner_id', { nullsFirst: false }).order('title').then(ok),
      profile?.role === 'student' ? sb.from('vocab_progress').select('set_id, learned, data').eq('student_id', uid()).then(ok) : Promise.resolve([]),
    ]);
    return sets.filter((v) => v.title !== '__library__').map((v) => { const p = prog.find((x) => x.set_id === v.id); return { ...v, mine: v.owner_id === uid(), count: (v.words || []).length, learned: p?.learned || 0, progress: p?.data || {} }; });
  },
  async vocabSet(id) {
    const [v, p] = await Promise.all([sb.from('vocab_sets').select('*').eq('id', id).single().then(ok),
      profile?.role === 'student' ? sb.from('vocab_progress').select('data, learned').eq('student_id', uid()).eq('set_id', id).maybeSingle().then(ok) : Promise.resolve(null)]);
    return { ...v, mine: v.owner_id === uid(), progress: p?.data || {} };
  },
  async saveProgress(setId, data, learned) {
    if (profile?.role !== 'student') return false;
    ok(await sb.from('vocab_progress').upsert({ student_id: uid(), set_id: setId, data, learned, updated_at: new Date().toISOString() }, { onConflict: 'student_id,set_id' }));
    return true;
  },
  async addMyWord(word) {
    let set = ok(await sb.from('vocab_sets').select('id, words').eq('owner_id', uid()).eq('title', 'My words').maybeSingle());
    if (!set) set = ok(await sb.from('vocab_sets').insert({ title: 'My words', subject: 'English', owner_id: uid(), words: [] }).select('id, words').single());
    const words = (set.words || []).filter((w) => w.w.toLowerCase() !== word.w.toLowerCase());
    words.unshift(word);
    ok(await sb.from('vocab_sets').update({ words: words.slice(0, 500) }).eq('id', set.id));
    return set.id;
  },
  async saveVocabSet(v) {
    const row = { title: v.title, subject: v.subject || 'English', level: v.level || null, words: v.words || [], group_id: v.group_id || null, published: v.published !== false };
    if (v.id) ok(await sb.from('vocab_sets').update(row).eq('id', v.id));
    else ok(await sb.from('vocab_sets').insert({ ...row, owner_id: v.personal ? uid() : null, created_by: uid() }));
    return true;
  },
  async deleteVocabSet(id) { ok(await sb.from('vocab_sets').delete().eq('id', id)); return true; },
  // built-in word library (Oxford 3000, Russian, phrases): progress lives in one hidden personal set
  async libProgress() {
    if (profile?.role !== 'student') return { data: {} };
    const set = ok(await sb.from('vocab_sets').select('id').eq('owner_id', uid()).eq('title', '__library__').maybeSingle());
    if (!set) return { data: {} };
    const p = ok(await sb.from('vocab_progress').select('data').eq('student_id', uid()).eq('set_id', set.id).maybeSingle());
    return { id: set.id, data: p?.data || {} };
  },
  async saveLibProgress(data, learned) {
    if (profile?.role !== 'student') return false;
    let set = ok(await sb.from('vocab_sets').select('id').eq('owner_id', uid()).eq('title', '__library__').maybeSingle());
    if (!set) set = ok(await sb.from('vocab_sets').insert({ title: '__library__', subject: 'English', owner_id: uid(), words: [], published: false }).select('id').single());
    ok(await sb.from('vocab_progress').upsert({ student_id: uid(), set_id: set.id, data, learned, updated_at: new Date().toISOString() }, { onConflict: 'student_id,set_id' }));
    return true;
  },
  // skill scores (0–100) for the progress page; before 06_skills.sql is run they stay on this phone
  async skillMarks(sid) {
    sid = sid || uid();
    const r = await sb.from('skill_marks').select('skill, score, source, title, taken_on, created_at').eq('student_id', sid).order('created_at', { ascending: false }).limit(400);
    if (r.error) return localMarks(sid);
    return [...r.data, ...localMarks(sid).filter((m) => m.local)];
  },
  async addSkillMark(m) {
    const row = { student_id: m.student_id || uid(), skill: m.skill, score: Math.max(0, Math.min(100, Math.round(m.score))), source: m.source || 'practice', title: m.title || null, taken_on: iso(new Date()) };
    const r = await sb.from('skill_marks').insert(row);
    if (r.error) { if (row.student_id !== uid()) throw new Error('Please run 06_skills.sql in Supabase first'); saveLocalMark(row); }
    return true;
  },

  // ---------- library ----------
  async library() { return ok(await sb.from('library_items').select('*').order('created_at', { ascending: false }).limit(500)); },
  async libraryUrl(item) {
    if (item.url) return item.url;
    const r = ok(await sb.storage.from('library').createSignedUrl(item.file_path, 3600));
    return r.signedUrl;
  },
  async addLibraryItem(f, file) {
    let file_path = null, size = null;
    if (file) {
      if (file.size > 50 * 1024 * 1024) throw new Error('The file is too big (max 50 MB). Upload it to Google Drive or Telegram and add the link instead.');
      const safe = file.name.normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(-80);
      file_path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
      ok(await sb.storage.from('library').upload(file_path, file, { contentType: file.type || 'application/octet-stream' }));
      size = file.size;
    }
    ok(await sb.from('library_items').insert({ title: f.title, author: f.author || null, kind: f.kind, subject: f.subject || null, level: f.level || null, lang: f.lang || null,
      description: f.description || null, url: file ? null : f.url, file_path, size, group_id: f.group_id || null, created_by: uid() }));
    return true;
  },
  async deleteLibraryItem(item) {
    if (item.file_path) await sb.storage.from('library').remove([item.file_path]);
    ok(await sb.from('library_items').delete().eq('id', item.id));
    return true;
  },

  // ---------- AI tutor & translator ----------
  async ai(mode, payload) {
    const { data, error } = await sb.functions.invoke('ai', { body: { mode, ...payload } });
    if (error) {
      let body = null;
      try { body = await error.context.json(); } catch { /* no body */ }
      const status = error.context?.status;
      const code = body?.error || (status === 404 || /Failed to send|fetch/i.test(error.message) ? 'not_deployed' : status === 401 ? 'inactive' : 'ai_failed');
      const e = new Error(code); e.code = code; e.detail = body?.message || (code === 'ai_failed' ? `HTTP ${status || '?'}` : ''); e.limit = body?.limit; throw e;
    }
    return data;
  },

  // same as ai(), but the answer arrives piece by piece; onText gets the text so far
  async aiStream(mode, payload, onText) {
    const { data: { session } } = await sb.auth.getSession();
    let res;
    try {
      res = await fetch(`${SUPABASE_URL}/functions/v1/ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session?.access_token || SUPABASE_ANON_KEY}` },
        body: JSON.stringify({ mode, stream: true, ...payload }),
      });
    } catch { const e = new Error('not_deployed'); e.code = 'not_deployed'; throw e; }
    if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/plain')) {
      const body = await res.json().catch(() => null);
      const code = body?.error || (res.status === 404 ? 'not_deployed' : 'ai_failed');
      const e = new Error(code); e.code = code; e.detail = body?.message || `HTTP ${res.status}`; e.limit = body?.limit; throw e;
    }
    const reader = res.body.getReader(); const dec = new TextDecoder(); let text = '';
    for (;;) { const { done, value } = await reader.read(); if (done) break; text += dec.decode(value, { stream: true }); onText?.(text); }
    if (!text.trim()) { const e = new Error('ai_failed'); e.code = 'ai_failed'; e.detail = 'empty answer'; throw e; }
    const left = Number(res.headers.get('X-AI-Left'));
    return { reply: text.trim(), left: Number.isFinite(left) ? left : undefined };
  },
  // ---------- teacher ----------
  async myGroups() {
    let q = sb.from('groups').select('id, name, room, courses(name, color), schedule(weekday, start_time, end_time), group_members(student:profiles(id, full_name))').eq('active', true);
    if (profile?.role !== 'admin') q = q.eq('teacher_id', uid());
    const rows = ok(await q.order('name'));
    return rows.map((g) => ({ id: g.id, name: g.name, room: g.room, course: g.courses?.name || '', color: g.courses?.color || '#1E5EFF',
      schedule: (g.schedule || []).map((s) => ({ weekday: s.weekday, start: hm(s.start_time), end: hm(s.end_time) })),
      students: (g.group_members || []).map((m) => m.student).filter(Boolean).sort((a, b) => a.full_name.localeCompare(b.full_name)) }));
  },
  async groupAttendance(gid, date) {
    const rows = ok(await sb.from('attendance').select('student_id, status, participated').eq('group_id', gid).eq('lesson_date', date));
    return Object.fromEntries(rows.map((r) => [r.student_id, { status: r.status, participated: !!r.participated }]));
  },
  async saveAttendance(gid, date, marks) {
    const rows = Object.entries(marks).filter(([, m]) => m && m.status).map(([student_id, m]) => ({ group_id: gid, student_id, lesson_date: date, status: m.status, participated: !!m.participated && m.status !== 'absent', marked_by: uid() }));
    if (rows.length) ok(await sb.from('attendance').upsert(rows, { onConflict: 'group_id,student_id,lesson_date' }));
    return true;
  },
  async groupHomework(gid) {
    const rows = ok(await sb.from('homework').select('id, title, description, due_at, created_at, homework_done(count)').eq('group_id', gid).order('created_at', { ascending: false }));
    return rows.map((h) => ({ ...h, doneCount: h.homework_done?.[0]?.count || 0 }));
  },
  async addHomework(gid, h) { ok(await sb.from('homework').insert({ group_id: gid, title: h.title, description: h.description || null, due_at: h.due_at || null, created_by: uid() })); return true; },
  async deleteHomework(id) { ok(await sb.from('homework').delete().eq('id', id)); return true; },
  async addResult(r) { ok(await sb.from('test_results').insert({ student_id: r.student_id, group_id: r.group_id, title: r.title, score: Number(r.score), max_score: Number(r.max_score), taken_on: r.taken_on || iso(new Date()), kind: r.monthly ? 'monthly' : 'test', created_by: uid() })); return true; },
  async homeworkChecks(hid, gid) {
    const [mem, done] = await Promise.all([this.members(gid), sb.from('homework_done').select('student_id, status').eq('homework_id', hid).then(ok)]);
    return mem.map((m) => ({ ...m, status: done.find((d) => d.student_id === m.id)?.status || null })).sort((a, b) => a.full_name.localeCompare(b.full_name));
  },
  async setHomeworkCheck(hid, sid, status) {
    if (!status) ok(await sb.from('homework_done').delete().eq('homework_id', hid).eq('student_id', sid));
    else ok(await sb.from('homework_done').upsert({ homework_id: hid, student_id: sid, status, checked_by: uid(), checked_at: new Date().toISOString() }, { onConflict: 'homework_id,student_id' }));
    return true;
  },
  async awardLevel(sid, level) { ok(await sb.rpc('award_level', { s: sid, level })); return true; },
  async nominate(gid, sid) {
    const month = iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    ok(await sb.from('monthly_awards').delete().eq('group_id', gid).eq('month', month));
    if (sid) ok(await sb.from('monthly_awards').insert({ group_id: gid, student_id: sid, month, created_by: uid() }));
    return true;
  },

  // ---------- admin ----------
  async stats() {
    const m0 = iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const [st, gr, pays, ord] = await Promise.all([
      sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student').eq('active', true),
      sb.from('groups').select('id', { count: 'exact', head: true }).eq('active', true),
      sb.from('payments').select('amount, status').eq('month', m0).then(ok),
      sb.from('orders').select('id', { count: 'exact', head: true }).in('status', ['new', 'pending']),
    ]);
    const due = pays.filter((p) => p.status === 'due');
    let budget = { used: 0, budget: 4000000 };
    try { const b = ok(await sb.rpc('prize_budget')); if (b?.[0]) budget = { used: Number(b[0].used), budget: Number(b[0].budget) }; } catch { /* not installed */ }
    return { students: st.count || 0, groups: gr.count || 0, dueCount: due.length, dueSum: due.reduce((a, p) => a + Number(p.amount), 0),
      paidSum: pays.filter((p) => p.status === 'paid').reduce((a, p) => a + Number(p.amount), 0), newOrders: ord.count || 0, budgetUsed: budget.used, budget: budget.budget };
  },
  async people(role) {
    let q = sb.from('profiles').select('id, full_name, phone, role, active, birth_date, referred_by, vip').order('full_name');
    if (role) q = q.eq('role', role);
    const [ps, mem, links] = await Promise.all([q.then(ok), sb.from('group_members').select('student_id, groups(name)').then(ok), sb.from('parent_links').select('parent_id, student_id').then(ok)]);
    const name = Object.fromEntries(ps.map((p) => [p.id, p.full_name]));
    return ps.map((p) => ({ ...p, phone: (p.phone || '').replace(/^998/, ''), groups: mem.filter((m) => m.student_id === p.id).map((m) => m.groups?.name).filter(Boolean),
      children: links.filter((l) => l.parent_id === p.id).map((l) => name[l.student_id] || '') }));
  },
  async createPerson(f) {
    const digits = phoneDigits(f.phone);
    if (digits.length !== 12) throw new Error('Phone number must have 9 digits after +998');
    if (!f.password || f.password.length < 6) throw new Error('Password must be at least 6 characters');
    const tmp = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'motive-tmp' } });
    const { data, error } = await tmp.auth.signUp({ email: emailOf(digits), password: f.password, options: { data: { full_name: f.full_name } } });
    if (error) throw new Error(/registered/i.test(error.message) ? 'This phone number is already registered' : error.message);
    const id = data.user?.id;
    if (!id || (data.user.identities && data.user.identities.length === 0)) throw new Error('This phone number is already registered');
    const br = ok(await sb.from('branches').select('id').limit(1));
    ok(await sb.from('profiles').update({ full_name: f.full_name, role: f.role, active: true, phone: digits, branch_id: br[0]?.id || null }).eq('id', id));
    if (f.group_id && f.role === 'student') ok(await sb.from('group_members').insert({ group_id: f.group_id, student_id: id }));
    if (f.child_id && f.role === 'parent') ok(await sb.from('parent_links').insert({ parent_id: id, student_id: f.child_id }));
    if (f.birth_date || f.referred_by) ok(await sb.from('profiles').update({ birth_date: f.birth_date || null, referred_by: f.referred_by || null }).eq('id', id));
    return { id };
  },
  async updatePerson(id, f) {
    ok(await sb.from('profiles').update({ full_name: f.full_name, birth_date: f.birth_date || null, referred_by: f.referred_by || null }).eq('id', id));
    return true;
  },
  async setActive(id, active) { ok(await sb.from('profiles').update({ active }).eq('id', id)); return true; },
  async linkChild(parentId, childId) { ok(await sb.from('parent_links').upsert({ parent_id: parentId, student_id: childId })); return true; },
  async courses() { return ok(await sb.from('courses').select('*').order('name')); },
  async groups() {
    const rows = ok(await sb.from('groups').select('*, courses(name), teacher:profiles!groups_teacher_id_fkey(full_name), schedule(weekday, start_time, end_time), group_members(count)').order('name'));
    return rows.map((g) => ({ ...g, course: g.courses?.name || '', teacher: g.teacher?.full_name || '', members: g.group_members?.[0]?.count || 0,
      schedule: (g.schedule || []).map((s) => ({ weekday: s.weekday, start: hm(s.start_time), end: hm(s.end_time) })) }));
  },
  async saveGroup(g) {
    const row = { name: g.name, course_id: g.course_id || null, teacher_id: g.teacher_id || null, room: g.room || null, monthly_fee: Number(g.monthly_fee) || 0 };
    if (!g.id) { const br = ok(await sb.from('branches').select('id').limit(1)); row.branch_id = br[0]?.id || null; }
    const saved = g.id ? ok(await sb.from('groups').update(row).eq('id', g.id).select().single()) : ok(await sb.from('groups').insert(row).select().single());
    ok(await sb.from('schedule').delete().eq('group_id', saved.id));
    const sch = (g.schedule || []).filter((s) => s.start && s.end).map((s) => ({ group_id: saved.id, weekday: Number(s.weekday), start_time: s.start, end_time: s.end }));
    if (sch.length) ok(await sb.from('schedule').insert(sch));
    return true;
  },
  async members(gid) { const rows = ok(await sb.from('group_members').select('student:profiles(id, full_name)').eq('group_id', gid)); return rows.map((r) => r.student).filter(Boolean); },
  async addMember(gid, sid) { ok(await sb.from('group_members').upsert({ group_id: gid, student_id: sid })); return true; },
  async removeMember(gid, sid) { ok(await sb.from('group_members').delete().eq('group_id', gid).eq('student_id', sid)); return true; },
  async paymentsAdmin(month) {
    const rows = ok(await sb.from('payments').select('*, profiles(full_name), groups(name)').eq('month', month));
    return rows.map((p) => ({ ...p, amount: Number(p.amount), student: p.profiles?.full_name || '', group: p.groups?.name || '' }))
      .sort((a, b) => a.status.localeCompare(b.status) || a.student.localeCompare(b.student));
  },
  async generateMonth(month) {
    const [mem, existing] = await Promise.all([
      sb.from('group_members').select('group_id, student_id, groups(monthly_fee, active)').then(ok),
      sb.from('payments').select('student_id, group_id').eq('month', month).then(ok),
    ]);
    const m = new Date(month);
    const rows = mem.filter((x) => x.groups?.active && !existing.some((e) => e.student_id === x.student_id && e.group_id === x.group_id))
      .map((x) => ({ student_id: x.student_id, group_id: x.group_id, month, amount: Number(x.groups.monthly_fee) || 0, status: 'due', due_on: iso(new Date(m.getFullYear(), m.getMonth(), 5)) }));
    if (rows.length) ok(await sb.from('payments').insert(rows));
    return rows.length;
  },
  async markPaid(id, method) { ok(await sb.from('payments').update({ status: 'paid', method, paid_at: new Date().toISOString() }).eq('id', id)); return true; },
  async markUnpaid(id) { ok(await sb.from('payments').update({ status: 'due', method: null, paid_at: null }).eq('id', id)); return true; },
  async createPost(p) {
    ok(await sb.from('posts').insert({ kind: p.kind, title: p.title, body: p.body || null, event_at: p.event_at || null, place: p.place || null, points: Number(p.points) || 0, pinned: !!p.pinned, created_by: uid() }));
    return true;
  },
  async deletePost(id) { ok(await sb.from('posts').delete().eq('id', id)); return true; },
  async eventJoins(pid) { const rows = ok(await sb.from('event_joins').select('student_id, attended, profiles(full_name)').eq('post_id', pid)); return rows.map((r) => ({ ...r, full_name: r.profiles?.full_name || '' })); },
  async markAttended(pid, sid, attended) { ok(await sb.from('event_joins').update({ attended }).eq('post_id', pid).eq('student_id', sid)); return true; },
  async shopAdmin() { return ok(await sb.from('shop_items').select('*').order('active', { ascending: false }).order('sort').order('price')); },
  async saveItem(it) {
    const num0 = (v) => (v === '' || v == null ? null : Number(v));
    const row = { name: it.name, category: it.category, price: Number(it.price), stock: num0(it.stock), active: it.active !== false,
      cost_sums: num0(it.cost_sums), needs_approval: !!it.needs_approval, per_month: num0(it.per_month), note: it.note || null };
    if (it.id) ok(await sb.from('shop_items').update(row).eq('id', it.id)); else ok(await sb.from('shop_items').insert(row));
    return true;
  },
  async ordersAdmin() {
    const rows = ok(await sb.from('orders').select('*, profiles(full_name), shop_items(name)').order('created_at', { ascending: false }).limit(200));
    return rows.map((o) => ({ ...o, student: o.profiles?.full_name || '', name: o.shop_items?.name || '' }));
  },
  async setOrder(id, status) { ok(await sb.from('orders').update({ status }).eq('id', id)); return true; },
  async bonus(sid, points, coins, reason) { ok(await sb.from('points_ledger').insert({ student_id: sid, points: Number(points) || 0, coins: Number(coins) || 0, reason: reason || 'Bonus', ref_type: 'bonus', ref_id: crypto.randomUUID() })); return true; },
};
export default api;
