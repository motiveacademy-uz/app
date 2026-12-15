// Word library: Oxford 3000 English words (A1–B2), Russian core words and everyday phrases,
// each with Uzbek / Russian / English meanings and a real photo; plus the practice engine
// (swipe cards, quiz, spelling, pronunciation) with sound effects.
import { api } from './api.js';
import { t, lang } from './i18n.js';
import { esc, icon, num, toast } from './ui.js';
import { review, isLearned, norm } from './learn.js';

// ---------------------------------------------------------------- topics
// [key, English, Russian, Uzbek, colour, merge-into (when a level has only a few words in it)]
const TOPICS = [
  ['food', 'Food', 'Еда', 'Ovqat', '#F97316'], ['drink', 'Drinks', 'Напитки', 'Ichimliklar', '#0EA5E9', 'food'],
  ['animal', 'Animals', 'Животные', 'Hayvonlar', '#84CC16'], ['nature', 'Nature', 'Природа', 'Tabiat', '#16A34A'],
  ['weather', 'Weather', 'Погода', 'Ob-havo', '#38BDF8', 'nature'], ['body', 'Body', 'Тело', 'Tana', '#F43F5E'],
  ['health', 'Health', 'Здоровье', 'Salomatlik', '#EF4444', 'body'], ['family', 'Family', 'Семья', 'Oila', '#EC4899'],
  ['people', 'People', 'Люди', 'Odamlar', '#D946EF'], ['job', 'Jobs', 'Профессии', 'Kasblar', '#8B5CF6'],
  ['work', 'Work', 'Работа', 'Ish', '#6366F1'], ['home', 'Home', 'Дом', 'Uy', '#F59E0B'],
  ['clothes', 'Clothes', 'Одежда', 'Kiyim', '#E11D48'], ['school', 'School & study', 'Учёба', "O'qish", '#2563EB'],
  ['city', 'City', 'Город', 'Shahar', '#64748B'], ['travel', 'Travel & transport', 'Путешествия', 'Sayohat', '#0891B2'],
  ['time', 'Time & dates', 'Время и даты', 'Vaqt va sanalar', '#7C3AED'], ['number', 'Numbers', 'Числа', 'Sonlar', '#0D9488'],
  ['colour', 'Colours', 'Цвета', 'Ranglar', '#DB2777', 'describe'], ['sport', 'Sport', 'Спорт', 'Sport', '#22C55E'],
  ['hobby', 'Free time & arts', 'Досуг и искусство', "Bo'sh vaqt va san'at", '#A855F7'], ['media', 'Media & technology', 'СМИ и технологии', 'Media va texnologiya', '#3B82F6'],
  ['money', 'Shopping & money', 'Покупки и деньги', 'Xarid va pul', '#CA8A04'], ['social', 'Social life', 'Общение', 'Ijtimoiy hayot', '#F472B6'],
  ['feel', 'Feelings', 'Чувства', 'His-tuyg\'ular', '#FB7185'], ['mind', 'Thinking & talking', 'Мысли и речь', 'Fikrlash va nutq', '#4F46E5'],
  ['action', 'Everyday actions', 'Действия', 'Harakatlar', '#0EA5E9'], ['move', 'Movement', 'Движение', 'Harakatlanish', '#14B8A6', 'action'],
  ['describe', 'Describing things', 'Описание', 'Tavsiflash', '#EAB308'], ['world', 'World & society', 'Мир и общество', 'Dunyo va jamiyat', '#0F766E'],
  ['science', 'Science', 'Наука', 'Fan', '#0369A1', 'world'], ['grammar', 'Grammar words', 'Служебные слова', "Grammatik so'zlar", '#475569'],
];
const TOPIC = Object.fromEntries(TOPICS.map((x) => [x[0], x]));
const L = () => ({ ru: 2, uz: 3 }[lang()] || 1);
export const topicName = (k) => (TOPIC[k] ? TOPIC[k][L()] : k);
export const topicColor = (k) => TOPIC[k]?.[4] || '#4F6BFF';

// everyday phrase sections
const PHRASE_SECTIONS = {
  greet: ['Greetings & meeting people', 'Приветствие и знакомство', 'Salomlashish va tanishish', '#EC4899'],
  polite: ['Polite words', 'Вежливые слова', "Xushmuomala so'zlar", '#F472B6'],
  class: ['In the classroom', 'На уроке', 'Darsda', '#2563EB'],
  feel: ['Feelings & opinions', 'Чувства и мнения', 'His-tuyg\'u va fikrlar', '#FB7185'],
  time: ['Time & plans', 'Время и планы', 'Vaqt va rejalar', '#7C3AED'],
  shop: ['Shopping', 'Покупки', 'Xarid', '#CA8A04'],
  food: ['Café & restaurant', 'Кафе и ресторан', 'Kafe va restoran', '#F97316'],
  travel: ['Travel & directions', 'Путешествие и дорога', "Sayohat va yo'l", '#0891B2'],
  phone: ['Phone & messages', 'Телефон и сообщения', 'Telefon va xabarlar', '#3B82F6'],
  health: ['Health & help', 'Здоровье и помощь', 'Salomatlik va yordam', '#EF4444'],
  home: ['At home', 'Дома', 'Uyda', '#F59E0B'],
  friends: ['With friends', 'С друзьями', "Do'stlar bilan", '#22C55E'],
  work: ['Work & study', 'Работа и учёба', "Ish va o'qish", '#6366F1'],
  weather: ['Weather & small talk', 'Погода и светская беседа', "Ob-havo va kichik suhbat", '#38BDF8'],
};
export const phraseSection = (k) => (PHRASE_SECTIONS[k] ? PHRASE_SECTIONS[k][L() - 1] : k);

// ---------------------------------------------------------------- data
const files = {};
async function load(name) {
  if (!files[name]) files[name] = fetch(`data/${name}.json`).then((r) => { if (!r.ok) throw new Error('Could not load the word list'); return r.json(); }).catch((e) => { delete files[name]; throw e; });
  return files[name];
}
export const EN_LEVELS = ['A1', 'A2', 'B1', 'B2'];
export const RU_LEVELS = ['A1', 'A2', 'B1', 'B2'];

// one shape for every card: k = progress key, w = what you learn, mean / other = meanings, say = speech language
function enEntry(r) {
  const [w, pos, ipa, ex, uz, ru, img, tp] = r;
  const mean = lang() === 'ru' ? ru : uz;
  return { k: 'en:' + w, w, pos, ipa, ex, mean: mean.startsWith('(') ? (lang() === 'ru' ? uz : ru) : mean, other: lang() === 'ru' ? uz : ru, img, tp, say: 'en', lv: null };
}
function ruEntry(r) {
  const [w, lv, uz, en, img, tp] = r;
  return { k: 'ru:' + w, w, pos: '', ipa: '', ex: '', mean: lang() === 'en' ? en : uz, other: lang() === 'en' ? uz : en, img, tp, say: 'ru', lv };
}
function phEntry(r, target) {
  const [sec, en, ru, uz, img] = r;
  const w = target === 'ru' ? ru : en;
  return { k: (target === 'ru' ? 'pr:' : 'pe:') + w, w, pos: '', ipa: '', ex: '', mean: target === 'ru' ? (lang() === 'en' ? en : uz) : (lang() === 'ru' ? ru : uz), other: target === 'ru' ? (lang() === 'en' ? uz : en) : (lang() === 'ru' ? uz : ru), img, tp: sec, say: target, phrase: true };
}

// group a level into topic decks of at most 30 words
function topicDecks(entries, prefix) {
  const by = {};
  entries.forEach((e) => { let k = e.tp; if (!TOPIC[k]) k = 'describe'; by[k] ||= []; by[k].push(e); });
  Object.keys(by).forEach((k) => { const into = TOPIC[k]?.[5]; if (into && by[k].length < 10) { by[into] = [...(by[into] || []), ...by[k]]; delete by[k]; } });
  const decks = [];
  TOPICS.forEach(([k]) => {
    const list = by[k]; if (!list) return;
    const parts = Math.ceil(list.length / 30); const size = Math.ceil(list.length / parts);
    for (let p = 0; p < parts; p += 1) decks.push({ id: `${prefix}.${k}.${p + 1}`, topic: k, part: parts > 1 ? p + 1 : 0, color: topicColor(k), title: topicName(k) + (parts > 1 ? ` ${p + 1}` : ''), words: list.slice(p * size, (p + 1) * size) });
  });
  return decks;
}
export async function levelDecks(kind, lv) {
  if (kind === 'en') return topicDecks((await load('en-' + lv)).map(enEntry), `en.${lv}`);
  if (kind === 'ru') return topicDecks((await load('ru-core')).filter((r) => r[1] === lv).map(ruEntry), `ru.${lv}`);
  const rows = await load('phrases'); const target = lv === 'ru' ? 'ru' : 'en';
  return Object.keys(PHRASE_SECTIONS).map((sec) => ({ id: `ph.${target}.${sec}.0`, topic: sec, color: PHRASE_SECTIONS[sec][3], title: phraseSection(sec), words: rows.filter((r) => r[0] === sec).map((r) => phEntry(r, target)) })).filter((d) => d.words.length);
}
export async function levelCount(kind, lv) {
  try { if (kind === 'en') return (await load('en-' + lv)).length; if (kind === 'ru') return (await load('ru-core')).filter((r) => r[1] === lv).length; return (await load('phrases')).length; } catch { return 0; }
}
export async function deckById(id) {
  const [kind, lv, topic, part] = id.split('.');
  if (topic === 'all' || topic === 'later') {
    const decks = await levelDecks(kind, lv);
    const words = decks.flatMap((d) => d.words);
    return { id, kind, lv, topic, color: '#4F6BFF', title: topic === 'later' ? t('Learn later') : t('All words'), words };
  }
  const decks = await levelDecks(kind, lv);
  const d = decks.find((x) => x.id === id) || decks.find((x) => x.topic === topic);
  if (!d) throw new Error('Not found');
  return { ...d, kind, lv };
}

// ---------------------------------------------------------------- progress
let progCache = null;
export async function libProgress(force) {
  if (!progCache || force) progCache = api.libProgress().then((p) => p.data || {}).catch(() => ({}));
  return progCache;
}
export async function saveLib(data) {
  const learned = Object.values(data).filter(isLearned).length;
  progCache = Promise.resolve(data);
  await api.saveLibProgress(data, learned);
}
export const learnedIn = (words, prog) => words.filter((w) => isLearned(prog[w.k])).length;
export const laterIn = (words, prog) => words.filter((w) => prog[w.k] && !isLearned(prog[w.k]) && (prog[w.k].b || 0) === 0).length;

// ---------------------------------------------------------------- photos
// Each word has the title of a Wikipedia article; the article's main photo is used (asked in groups of 50,
// remembered on the phone). If an article has no photo, Wikimedia Commons is searched instead.
const IMG_KEY = 'motive-wimg-1';
let imgMap = null;
const imgStore = () => { if (!imgMap) { try { imgMap = JSON.parse(localStorage.getItem(IMG_KEY) || '{}'); } catch { imgMap = {}; } } return imgMap; };
let saveTm;
const imgSave = () => { clearTimeout(saveTm); saveTm = setTimeout(() => { try { localStorage.setItem(IMG_KEY, JSON.stringify(imgMap)); } catch { /* full */ } }, 400); };
export const imgOf = (title) => (title ? imgStore()[title] || '' : '');
const WIKI = 'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&prop=pageimages&piprop=thumbnail&pithumbsize=500&pilimit=50&redirects=1&titles=';
async function commonsSearch(q) {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=search&gsrnamespace=6&gsrlimit=3&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&prop=imageinfo&iiprop=url&iiurlwidth=500`;
  const j = await (await fetch(u)).json();
  const pages = (j.query?.pages || []).sort((a, b) => (a.index || 0) - (b.index || 0));
  return pages.map((p) => p.imageinfo?.[0]?.thumburl).find(Boolean) || '';
}
export async function resolveImages(titles, timeout = 4000) {
  const m = imgStore();
  const need = [...new Set(titles.filter((x) => x && m[x] === undefined))];
  if (!need.length) return m;
  const job = (async () => {
    for (let i = 0; i < need.length; i += 50) {
      const part = need.slice(i, i + 50);
      try {
        const j = await (await fetch(WIKI + encodeURIComponent(part.join('|')))).json();
        const back = {}; // final title -> asked title(s)
        const hop = (x) => { let y = x; (j.query?.normalized || []).forEach((n) => { if (n.from === y) y = n.to; }); (j.query?.redirects || []).forEach((n) => { if (n.from === y) y = n.to; }); return y; };
        part.forEach((x) => { const f = hop(x); (back[f] ||= []).push(x); });
        (j.query?.pages || []).forEach((p) => (back[p.title] || []).forEach((x) => { m[x] = p.thumbnail?.source || ''; }));
        part.forEach((x) => { if (m[x] === undefined) m[x] = ''; });
      } catch { return; }
    }
    const missing = need.filter((x) => !m[x]).slice(0, 40);
    for (let i = 0; i < missing.length; i += 4) {
      await Promise.all(missing.slice(i, i + 4).map(async (x) => { try { m[x] = await commonsSearch(x); } catch { /* offline */ } }));
    }
    imgSave();
  })();
  await Promise.race([job, new Promise((r) => setTimeout(r, timeout))]);
  return m;
}
// picture box: the photo, or a soft coloured card with the word while it loads / when there is none
export const picture = (e, cls = '') => {
  const src = imgOf(e.img);
  return `<span class="wpic ${cls}" style="--c:${topicColor(e.tp)}">${src ? `<img src="${esc(src)}" alt="" draggable="false" loading="lazy" decoding="async" crossorigin="anonymous" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<b>${esc(e.w)}</b></span>`;
};

// ---------------------------------------------------------------- sound
let ac = null;
const SFX_KEY = 'motive-sfx-off';
export const sfxOn = () => { try { return localStorage.getItem(SFX_KEY) !== '1'; } catch { return true; } };
export const setSfx = (on) => { try { localStorage.setItem(SFX_KEY, on ? '0' : '1'); } catch { /* ignore */ } };
function audio() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; } catch { return null; } }
function tone(a, f, start, dur, type = 'sine', vol = 0.16, to = null) {
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, a.currentTime + start);
  if (to) o.frequency.exponentialRampToValueAtTime(to, a.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, a.currentTime + start);
  g.gain.exponentialRampToValueAtTime(vol, a.currentTime + start + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  o.connect(g).connect(a.destination); o.start(a.currentTime + start); o.stop(a.currentTime + start + dur + 0.05);
}
export function sfx(kind) {
  if (!sfxOn()) return; const a = audio(); if (!a) return;
  if (kind === 'right') { tone(a, 784, 0, 0.16, 'triangle', 0.2); tone(a, 1175, 0.09, 0.28, 'triangle', 0.2); tone(a, 1568, 0.09, 0.3, 'sine', 0.06); }
  else if (kind === 'wrong') { tone(a, 233, 0, 0.22, 'sine', 0.18, 165); }
  else if (kind === 'know') { tone(a, 988, 0, 0.12, 'triangle', 0.15); tone(a, 1319, 0.07, 0.2, 'triangle', 0.15); }
  else if (kind === 'later') { tone(a, 523, 0, 0.14, 'sine', 0.1, 392); }
  else if (kind === 'done') { [523, 659, 784, 1047].forEach((f, i) => tone(a, f, i * 0.11, 0.32, 'triangle', 0.17)); }
}

// ---------------------------------------------------------------- speech
export function speak(text, l) {
  try {
    const u = new SpeechSynthesisUtterance(text); u.lang = l === 'ru' ? 'ru-RU' : 'en-GB'; u.rate = 0.92;
    const v = speechSynthesis.getVoices().find((x) => x.lang === u.lang) || speechSynthesis.getVoices().find((x) => x.lang.startsWith(l === 'ru' ? 'ru' : 'en'));
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch { toast(t('Your phone cannot read text aloud'), 'info'); }
}
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => !!SR();
function similar(a, b) {
  a = norm(a).replace(/[^\p{L}\p{N} ]/gu, ''); b = norm(b).replace(/[^\p{L}\p{N} ]/gu, '');
  if (!a || !b) return 0; if (a === b) return 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
}
function listen(l) {
  return new Promise((resolve, reject) => {
    const R = SR(); if (!R) return reject(new Error('no'));
    const r = new R(); r.lang = l === 'ru' ? 'ru-RU' : 'en-US'; r.interimResults = false; r.maxAlternatives = 5;
    let done = false;
    r.onresult = (e) => { done = true; resolve([...e.results[0]].map((x) => x.transcript)); };
    r.onerror = (e) => { if (!done) reject(new Error(e.error || 'error')); };
    r.onend = () => { if (!done) resolve([]); };
    r.start(); setTimeout(() => { try { r.stop(); } catch { /* ignore */ } }, 6000);
  });
}

// ---------------------------------------------------------------- practice engine
// opts: { words, progress, mode, save(progress) , onFinish(summary) }
const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const todayKey = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export function pickWords(words, prog, size = 20, onlyLater = false) {
  const today = todayKey();
  if (onlyLater) return shuffle(words.filter((w) => prog[w.k] && !isLearned(prog[w.k]) && (prog[w.k].b || 0) === 0)).slice(0, size);
  const due = words.filter((w) => prog[w.k] && prog[w.k].d <= today && !isLearned(prog[w.k]));
  const fresh = words.filter((w) => !prog[w.k]);
  const old = words.filter((w) => prog[w.k] && prog[w.k].d <= today && isLearned(prog[w.k]));
  let pick = [...shuffle(due), ...fresh, ...shuffle(old)].slice(0, size);
  if (pick.length < Math.min(6, words.length)) pick = shuffle(words).slice(0, Math.min(size, words.length));
  return pick;
}
export function newSession(mode, list, all) { return { mode, list, all: all || list, i: 0, right: 0, known: [], later: [], answers: 0 }; }

const MODE_NAME = { swipe: 'Swipe cards', quiz: 'Quiz', spell: 'Spelling', say: 'Say it' };
export function sessionHtml(ss) {
  const head = `<div class="sess-top"><button class="icon-btn" data-sx="exit" aria-label="${esc(t('Close'))}">${icon('x')}</button><div class="pbar"><i style="width:${Math.round((100 * ss.i) / Math.max(1, ss.list.length))}%"></i></div><small>${Math.min(ss.i + 1, ss.list.length)}/${ss.list.length}</small><button class="icon-btn" data-sx="sound" aria-label="${esc(t('Sound effects'))}">${icon(sfxOn() ? 'volume' : 'x', 18)}</button></div>`;
  if (ss.i >= ss.list.length) return summaryHtml(ss);
  const w = ss.list[ss.i];
  const meta = [w.ipa, w.pos ? t(posName(w.pos)) : '', w.lv].filter(Boolean).join(' · ');
  if (ss.mode === 'swipe') {
    const next = ss.list[ss.i + 1];
    return `<div class="page sess swipe-page">${head}
      <div class="sw-stage">
        ${next ? `<div class="sw-card under" aria-hidden="true">${picture(next, 'big')}<div class="sw-body"><b class="sw-word">${esc(next.w)}</b></div></div>` : ''}
        <div class="sw-card top ${ss.flipped ? 'flipped' : ''}" data-card tabindex="0" role="button" aria-label="${esc(t('Tap to see the meaning'))}">
          <span class="sw-tag yes">${t('I know')}</span><span class="sw-tag no">${t('Learn later')}</span>
          ${ss.flipped ? `<div class="sw-back">${picture(w, 'small')}<b class="sw-mean">${esc(w.mean)}</b>${w.other ? `<small class="sw-other">${esc(w.other)}</small>` : ''}<b class="sw-word2">${esc(w.w)}</b>${w.ex ? `<p class="sw-ex">${esc(w.ex)}</p>` : ''}</div>`
            : `${picture(w, 'big')}<div class="sw-body"><b class="sw-word">${esc(w.w)}</b>${meta ? `<small>${esc(meta)}</small>` : ''}<small class="sw-hint">${t('Tap to see the meaning')}</small></div>`}
          <button class="sw-say" data-sx="say" aria-label="${esc(t('Listen'))}">${icon('volume', 20)}</button>
        </div>
      </div>
      <div class="sw-ctrl"><button class="sw-btn no" data-sx="no" aria-label="${esc(t('Learn later'))}">${icon('x', 28, 2.6)}<small>${t('Learn later')}</small></button>
        <button class="sw-btn flip" data-sx="flip" aria-label="${esc(t('Turn over'))}">${icon('refresh', 22)}</button>
        <button class="sw-btn yes" data-sx="yes" aria-label="${esc(t('I know'))}">${icon('check', 28, 2.6)}<small>${t('I know')}</small></button></div>
      <p class="muted small center">${t('Swipe right if you know it, left to learn it later.')}</p></div>`;
  }
  if (ss.mode === 'quiz') {
    if (ss.optFor !== ss.i) {
      const pool = ss.all.filter((x) => x.k !== w.k && x.mean && x.mean !== w.mean);
      ss.opts = shuffle([w, ...shuffle(pool).slice(0, 3)]).map((x) => x.mean); ss.optFor = ss.i; ss.picked = null;
    }
    return `<div class="page sess">${head}<div class="card q-card">${picture(w, 'mid')}<div class="q-w"><b>${esc(w.w)}</b><button class="icon-btn" data-sx="say" aria-label="${esc(t('Listen'))}">${icon('volume')}</button></div>${meta ? `<small class="muted">${esc(meta)}</small>` : ''}</div>
      <div class="list">${ss.opts.map((o, k) => `<button class="card qopt ${ss.picked != null ? (o === w.mean ? 'right' : k === ss.picked ? 'wrong' : '') : ''}" data-opt="${k}" ${ss.picked != null ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>
      ${ss.picked != null ? `${w.ex ? `<p class="muted center"><i>${esc(w.ex)}</i></p>` : ''}<button class="btn full" data-sx="next">${t('Next')}</button>` : ''}</div>`;
  }
  if (ss.mode === 'say') {
    return `<div class="page sess">${head}<div class="card q-card">${picture(w, 'mid')}<div class="q-w"><b>${esc(w.w)}</b><button class="icon-btn" data-sx="say" aria-label="${esc(t('Listen'))}">${icon('volume')}</button></div><small class="muted">${esc([w.ipa, w.mean].filter(Boolean).join(' · '))}</small></div>
      ${ss.heard ? `<div class="card ${ss.ok ? 'okbox' : 'badbox'}"><b>${ss.ok ? t('Great pronunciation!') : t('Not quite — listen and try again')}</b><small>${t('We heard')}: “${esc(ss.heard)}” · ${ss.score}%</small></div>` : `<p class="muted center">${t('Listen, then press the microphone and say the word.')}</p>`}
      <div class="say-row"><button class="mic-btn ${ss.listening ? 'on' : ''}" data-sx="mic" aria-label="${esc(t('Speak'))}">${icon('mic', 34, 2.2)}</button></div>
      ${ss.heard ? `<div class="row2"><button class="btn ghost" data-sx="mic">${icon('refresh', 18)} ${t('Try again')}</button><button class="btn" data-sx="next">${t('Next')}</button></div>` : `<button class="btn ghost full" data-sx="skip">${t('Skip')}</button>`}</div>`;
  }
  // spelling
  return `<div class="page sess">${head}<div class="card q-card">${picture(w, 'mid')}<div class="q-w"><b>${esc(w.mean)}</b><button class="icon-btn" data-sx="say" aria-label="${esc(t('Listen'))}">${icon('volume')}</button></div>${w.other ? `<small class="muted">${esc(w.other)}</small>` : ''}</div>
    <form data-spell class="form"><input class="inp big-inp" name="a" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${esc(t('Type the word'))}" ${ss.checked ? 'disabled' : ''} value="${esc(ss.typed || '')}">
    ${ss.checked ? `<div class="card ${ss.ok ? 'okbox' : 'badbox'}"><b>${ss.ok ? t('Correct!') : t('Correct answer') + ':'} ${esc(w.w)}</b>${w.ex ? `<small>${esc(w.ex)}</small>` : ''}</div><button type="button" class="btn full" data-sx="next">${t('Next')}</button>` : `<button class="btn full">${t('Check')}</button><button type="button" class="btn ghost full" data-sx="hint">${t('Show the first letters')}</button>`}</form></div>`;
}
const POS_NAME = { n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb', prep: 'preposition', pron: 'pronoun', conj: 'conjunction', det: 'determiner', excl: 'exclamation', modal: 'modal verb', aux: 'auxiliary verb', num: 'number', art: 'article', part: 'particle' };
const posName = (p) => p.split(' ').slice(0, 2).map((x) => POS_NAME[x] || x).join(', ');
function summaryHtml(ss) {
  const total = ss.list.length;
  const score = ss.mode === 'swipe' ? ss.known.length : ss.right;
  return `<div class="page sess"><div class="card score-card good"><span class="ring big" style="--p:${Math.round((100 * score) / Math.max(1, total))}"><b>${score}/${total}</b></span>
    <div><b>${t('Session finished!')}</b><small>${ss.mode === 'swipe' ? t('{k} you know · {l} to learn later', { k: ss.known.length, l: ss.later.length }) : ''}${ss.points ? ' ' + t('+5 points for today’s practice') : ''}</small></div></div>
    ${ss.later.length ? `<div class="card later-card"><b>${t('Learn later')}: ${ss.later.length}</b><div class="later-list">${ss.later.slice(0, 12).map((w) => `<span>${esc(w.w)} — <small>${esc(w.mean)}</small></span>`).join('')}</div>
      <button class="btn full" data-sx="drill">${icon('check', 18)} ${t('Practise these words now')}</button></div>` : ''}
    <div class="row2"><button class="btn ghost" data-sx="again">${icon('refresh', 18)} ${t('Once more')}</button><button class="btn" data-sx="exit">${t('Done')}</button></div></div>`;
}

// wire a session. h = { ss, progress, save(progress), refresh(), exit(), restart(mode, list) }
export function bindSession(root, h) {
  const ss = h.ss;
  const w = () => ss.list[ss.i];
  const step = async (right, mark = true) => {
    const cur = w(); if (!cur) return;
    if (mark) h.progress[cur.k] = review(h.progress[cur.k], right, todayKey());
    if (right) { ss.right += 1; ss.known.push(cur); } else ss.later.push(cur);
    ss.answers += 1; ss.i += 1; ss.flipped = false; ss.checked = false; ss.typed = ''; ss.picked = null; ss.heard = ''; ss.optFor = -1;
    if (ss.i >= ss.list.length) {
      sfx('done');
      try { await h.save(h.progress); } catch (e) { toast(t(e.message), 'err'); }
      if (ss.answers >= Math.min(10, ss.list.length)) { try { ss.points = await api.practiceDone('words'); } catch { /* no points */ } }
      const pct = Math.round((100 * ss.right) / Math.max(1, ss.list.length));
      if (ss.mode === 'quiz' || ss.mode === 'spell') api.addSkillMark({ skill: 'vocabulary', score: pct, source: 'words', title: t(MODE_NAME[ss.mode]) }).catch(() => {});
      if (ss.mode === 'say') api.addSkillMark({ skill: 'pronunciation', score: Math.round(Object.values(ss.sayScores || {}).reduce((a, b) => a + b, 0) / Math.max(1, ss.list.length)), source: 'words', title: t('Say it') }).catch(() => {});
    }
    h.refresh();
  };
  root.addEventListener('click', async (e) => {
    const opt = e.target.closest('[data-opt]');
    if (opt && ss.picked == null) { ss.picked = Number(opt.dataset.opt); ss.lastRight = ss.opts[ss.picked] === w().mean; sfx(ss.lastRight ? 'right' : 'wrong'); speak(w().w, w().say); return h.refresh(); }
    const b = e.target.closest('[data-sx]'); if (!b) return;
    const a = b.dataset.sx;
    if (a === 'exit') return h.exit();
    if (a === 'sound') { setSfx(!sfxOn()); if (sfxOn()) sfx('know'); return h.refresh(); }
    if (a === 'say') { e.stopPropagation(); return speak(w().w, w().say); }
    if (a === 'flip') { ss.flipped = !ss.flipped; if (ss.flipped) speak(w().w, w().say); return h.refresh(); }
    if (a === 'yes' || a === 'no') return fly(a === 'yes');
    if (a === 'next') return step(ss.mode === 'quiz' ? ss.lastRight : ss.mode === 'say' ? ss.ok : ss.ok);
    if (a === 'skip') return step(false, false);
    if (a === 'hint') { const x = w().w; const inp = root.querySelector('[name=a]'); inp.value = x.slice(0, Math.max(1, Math.ceil(x.length / 3))); inp.focus(); return; }
    if (a === 'again') return h.restart(ss.mode, null);
    if (a === 'drill') return h.restart('quiz', ss.later);
    if (a === 'mic') {
      if (ss.listening) return;
      ss.listening = true; ss.heard = ''; h.refresh();
      try {
        const alts = await listen(w().say);
        const best = Math.max(0, ...alts.map((x) => similar(x, w().w)));
        ss.heard = alts[0] || '…'; ss.score = Math.round(best * 100); ss.ok = best >= 0.8;
        ss.sayScores ||= {}; ss.sayScores[ss.i] = Math.max(ss.sayScores[ss.i] || 0, ss.score);
        sfx(ss.ok ? 'right' : 'wrong');
      } catch (err) { toast(t(err.message === 'not-allowed' ? 'Please allow the microphone for this app.' : 'Could not hear you. Please try again.'), 'info'); }
      ss.listening = false; return h.refresh();
    }
  });
  // spelling
  root.querySelector('[data-spell]')?.addEventListener('submit', (e) => {
    e.preventDefault(); const v = e.target.a.value; if (!v.trim()) return;
    ss.typed = v; ss.checked = true; ss.ok = norm(v) === norm(w().w); sfx(ss.ok ? 'right' : 'wrong'); if (ss.ok) speak(w().w, w().say); h.refresh();
  });
  const inp = root.querySelector('[data-spell] input:not([disabled])'); if (inp) setTimeout(() => inp.focus(), 60);
  // swipe gestures
  const card = root.querySelector('[data-card]');
  function fly(right) {
    const c = root.querySelector('[data-card]');
    sfx(right ? 'know' : 'later');
    if (!c) return step(right);
    c.style.transition = 'transform .28s ease-in, opacity .28s'; c.style.transform = `translateX(${right ? 140 : -140}%) rotate(${right ? 18 : -18}deg)`; c.style.opacity = '0';
    c.classList.add(right ? 'go-yes' : 'go-no');
    setTimeout(() => step(right), 230);
  }
  if (card) {
    let x0 = 0, y0 = 0, dx = 0, dy = 0, t0 = 0, down = false;
    card.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-sx]')) return; down = true; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; t0 = Date.now(); card.setPointerCapture(e.pointerId); card.style.transition = 'none'; });
    card.addEventListener('pointermove', (e) => {
      if (!down) return; dx = e.clientX - x0; dy = e.clientY - y0;
      card.style.transform = `translateX(${dx}px) translateY(${dy * 0.15}px) rotate(${dx / 18}deg)`;
      card.style.setProperty('--yes', Math.max(0, Math.min(1, dx / 110))); card.style.setProperty('--no', Math.max(0, Math.min(1, -dx / 110)));
    });
    const up = () => {
      if (!down) return; down = false;
      if (Math.abs(dx) > 95) return fly(dx > 0);
      card.style.transition = 'transform .2s'; card.style.transform = ''; card.style.setProperty('--yes', 0); card.style.setProperty('--no', 0);
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - t0 < 400) { ss.flipped = !ss.flipped; if (ss.flipped) speak(w().w, w().say); h.refresh(); }
    };
    card.addEventListener('pointerup', up); card.addEventListener('pointercancel', up);
    card.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') fly(true); if (e.key === 'ArrowLeft') fly(false); if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); ss.flipped = !ss.flipped; h.refresh(); } });
    setTimeout(() => card.focus({ preventScroll: true }), 50);
  }
}
export { MODE_NAME, num };
