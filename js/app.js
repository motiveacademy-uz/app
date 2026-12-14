import { store } from './store.js';
// App start-up, login and navigation
import { api, loadApi, DEMO } from './api.js';
import { t, lang, setLang, LANGS } from './i18n.js';
import { esc, icon, toast, loading } from './ui.js';
import { CENTER } from './config.js';
import * as S from './screens-student.js';
import * as A from './screens-staff.js';
import * as L from './screens-learn.js';
import * as P from './screens-progress.js';

const LEARN = { exams: L.exams, words: L.words, translate: L.translate, library: L.library, tutor: L.tutor, student: L.student, rank: L.rank, skills: P.skills };
const ROUTES = {
  student: { home: S.home, schedule: S.schedule, homework: S.homework, results: S.results, payments: S.payments, shop: S.shop, news: S.news, me: S.me, ...LEARN },
  parent: { skills: P.skills, home: S.home, schedule: S.schedule, homework: S.homework, results: S.results, payments: S.payments, rank: L.rank, shop: S.shop, news: S.news, me: S.me, student: L.student, library: L.library },
  teacher: { 't/home': A.tHome, 't/g': A.tGroup, news: S.news, me: S.me, learn: L.learn, ...LEARN },
  admin: { 'a/home': A.aHome, 'a/posts': A.aPosts, 'a/people': A.aPeople, 'a/groups': A.aGroups, 'a/pay': A.aPay, 'a/shop': A.aShop, 't/home': A.tHome, 't/g': A.tGroup, news: S.news, me: S.me, learn: L.learn, ...LEARN },
};
const NAV = {
  student: [['home', 'Home', 'home'], ['schedule', 'Schedule', 'calendar'], ['skills', 'Progress', 'chart'], ['rank', 'Ranking', 'trophy'], ['shop', 'Shop', 'bag'], ['news', 'News', 'news']],
  parent: [['home', 'Home', 'home'], ['schedule', 'Schedule', 'calendar'], ['skills', 'Progress', 'chart'], ['payments', 'Payments', 'wallet'], ['news', 'News', 'news']],
  teacher: [['t/home', 'Groups', 'users'], ['learn', 'Learning', 'book'], ['rank', 'Ranking', 'trophy'], ['news', 'News', 'news'], ['me', 'Profile', 'user']],
  admin: [['a/home', 'Dashboard', 'grid'], ['a/posts', 'Posts', 'news'], ['a/people', 'People', 'users'], ['a/pay', 'Payments', 'money'], ['a/shop', 'Shop', 'bag']],
};
// every menu tab has its own colour
const NAV_COLOR = { skills: '#14B8A6', home: '#4F6BFF', schedule: '#F97316', rank: '#EAB308', shop: '#EC4899', news: '#10B981', me: '#0EA5E9', learn: '#8B5CF6', 't/home': '#4F6BFF', 'a/home': '#4F6BFF', 'a/posts': '#10B981', 'a/people': '#8B5CF6', 'a/pay': '#EF4444', 'a/shop': '#EC4899', results: '#0EA5E9', payments: '#EF4444' };
const HOME = { student: 'home', parent: 'home', teacher: 't/home', admin: 'a/home', manager: 'learn', kassir: 'learn' };
// CRM staff roles (manager, cashier) get the learning tools and rankings in the app
ROUTES.manager = ROUTES.kassir = { learn: L.learn, news: S.news, me: S.me, ...LEARN };
NAV.manager = NAV.kassir = [['learn', 'Learning', 'book'], ['rank', 'Ranking', 'trophy'], ['news', 'News', 'news'], ['me', 'Profile', 'user']];
// pages reached from somewhere else get a back button
const EXTRA_NAV = { admin: { 'a/groups': 'a/people', 't/home': 'a/home', learn: 'a/home' } };

const app = document.getElementById('app');
let me = null, children = [], childId = null;
const states = {};
let renderToken = 0;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { path: path || '', query };
}

function resolve(path) {
  const routes = ROUTES[me.role];
  if (routes[path]) return { key: path, screen: routes[path], params: [] };
  const parts = path.split('/');
  for (let i = parts.length - 1; i > 0; i--) {
    const k = parts.slice(0, i).join('/');
    if (routes[k]) return { key: k, screen: routes[k], params: parts.slice(i) };
  }
  return null;
}

async function render(soft = false) {
  const token = ++renderToken;
  const { path, query } = parseHash();
  const r = resolve(path);
  if (!r) { location.replace('#/' + HOME[me.role]); return; }
  const nav = NAV[me.role];
  const inNav = nav.some((n) => n[0] === r.key);
  const st = (states[r.key + r.params.join('/')] ||= {});
  const title = r.screen.title ? t(r.screen.title) : '';
  const showBack = r.screen.back || (!inNav && r.key !== HOME[me.role]);
  const isHome = r.key === 'home';
  const scrollY = soft ? (document.querySelector('.view')?.scrollTop || 0) : 0;
  if (!soft) {
    app.innerHTML = `
      ${DEMO ? `<div class="demo-bar">${t('Demo mode — sample data')} <button data-reset>${t('Reset')}</button></div>` : ''}
      ${isHome ? '' : `<header class="top">${showBack ? `<button class="icon-btn" data-back aria-label="${esc(t('Back'))}">${icon('back')}</button>` : ''}<h1 id="ttl">${esc(title)}</h1></header>`}
      <main class="view ${isHome ? 'no-top' : ''}" id="view" tabindex="-1">${loading()}</main>
      <nav class="tabbar n${nav.length}" aria-label="${esc(t('Main menu'))}">${nav.map(([k, label, ic]) => `<a href="#/${k}" style="--c:${NAV_COLOR[k] || '#4F6BFF'}" class="${k === r.key || (EXTRA_NAV[me.role]?.[r.key] === k) ? 'on' : ''}" aria-label="${esc(t(label))}" ${k === r.key ? 'aria-current="page"' : ''}>${icon(ic)}<span>${esc(t(label))}</span></a>`).join('')}</nav>`;
    app.querySelector('[data-back]')?.addEventListener('click', () => (history.length > 1 ? history.back() : (location.hash = '#/' + HOME[me.role])));
    app.querySelector('[data-reset]')?.addEventListener('click', async () => { api.resetDemo(); toast(t('Demo data reset')); render(); });
  }
  const view = document.getElementById('view');
  const ctx = {
    me, children, sid: me.role === 'parent' ? childId : me.role === 'student' ? me.id : null, params: r.params, query, state: st,
    refresh: (s) => render(s === true), rerenderAll: () => { document.documentElement.lang = lang(); render(); },
    setTitle: (x) => { const el = document.getElementById('ttl'); if (el) el.textContent = x; },
    setChild: (id) => { childId = id; store.set('motive-child', id); render(); },
  };
  if (me.role === 'parent' && !childId) {
    view.innerHTML = `<div class="page">${`<div class="empty">${esc(t('No children are linked to your account yet. Please contact the admin.'))}</div>`}</div>`;
    return;
  }
  try {
    const html = await r.screen.render(ctx);
    if (token !== renderToken) return;
    const fresh = view.cloneNode(false);
    fresh.innerHTML = html;
    view.replaceWith(fresh);
    r.screen.bind?.(fresh, ctx);
    fresh.scrollTop = scrollY;
    if (!soft) fresh.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    if (token !== renderToken) return;
    view.innerHTML = `<div class="page"><div class="card error"><b>${esc(t('Something went wrong'))}</b><small>${esc(t(e.message))}</small><button class="btn sm" data-retry>${esc(t('Try again'))}</button></div></div>`;
    view.querySelector('[data-retry]').onclick = () => render();
  }
}

function loginScreen(errorMsg = '') {
  const demo = DEMO ? api.demoAccounts() : [];
  app.innerHTML = `
  <div class="login">
    <div class="login-top">
      <div class="langs" role="group" aria-label="${esc(t('Language'))}">${LANGS.map(([k, l]) => `<button class="${k === lang() ? 'on' : ''}" data-l="${k}">${k.toUpperCase()}</button>`).join('')}</div>
      <img src="assets/logo.png" alt="Motive Academy — Where Leaders Learn." class="login-logo">
    </div>
    <form class="login-card" novalidate>
      <h1>${esc(t('Log in'))}</h1>
      <label class="lbl" for="ph">${esc(t('Phone number'))}</label>
      <div class="phone-inp"><span>+998</span><input id="ph" name="phone" class="inp" inputmode="tel" autocomplete="username" placeholder="90 123 45 67" required></div>
      <label class="lbl" for="pw">${esc(t('Password'))}</label>
      <input id="pw" name="password" type="password" class="inp" autocomplete="current-password" required>
      ${errorMsg ? `<p class="form-err" role="alert">${esc(t(errorMsg))}</p>` : ''}
      <button class="btn full big">${esc(t('Log in'))}</button>
      ${matchMedia('(display-mode: standalone)').matches || navigator.standalone ? '' : `<a class="btn ghost full" href="install.html">${esc(t('Install the app on your phone'))}</a>`}
      <p class="muted small center">${esc(t('Forgot your password? Ask the admin'))} <a href="${esc(CENTER.telegram)}" target="_blank" rel="noopener">Telegram</a></p>
      ${demo.length ? `<div class="demo-box"><b>${esc(t('Try the demo'))}</b><small>${esc(t('Password for all demo accounts: demo123'))}</small>
        <div class="demo-grid">${demo.map((d) => `<button type="button" class="btn ghost sm" data-demo="${d.phone}">${esc(t(d.role.charAt(0).toUpperCase() + d.role.slice(1)))}<small>${esc(d.name)}</small></button>`).join('')}</div></div>` : ''}
    </form>
  </div>`;
  app.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { setLang(b.dataset.l); loginScreen(); }));
  app.querySelectorAll('[data-demo]').forEach((b) => (b.onclick = () => { app.querySelector('#ph').value = b.dataset.demo; app.querySelector('#pw').value = 'demo123'; app.querySelector('form').requestSubmit(); }));
  app.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('.btn.big'); btn.disabled = true; btn.textContent = t('Logging in…');
    try { me = await api.login(e.target.phone.value, e.target.password.value); await afterLogin(); }
    catch (err) { loginScreen(err.message); }
  });
}

async function afterLogin() {
  if (me.role === 'parent') {
    children = await api.children();
    const saved = store.get('motive-child');
    childId = children.find((c) => c.id === saved)?.id || children[0]?.id || null;
  }
  // daily rewards (birthdays, perfect week / month) — the server also runs them every night
  const today = new Date().toDateString();
  if (store.get('motive-rewards-run') !== today) { store.set('motive-rewards-run', today); api.runRewards?.().catch?.(() => {}); }
  if (!location.hash || location.hash === '#/' || !resolve(parseHash().path)) location.replace('#/' + HOME[me.role]);
  render();
}

async function start() {
  document.documentElement.lang = lang();
  try {
    await loadApi();
    me = await api.me();
  } catch (e) { me = null; if (e.message) return loginScreen(e.message); }
  if (!me) return loginScreen();
  afterLogin();
}

window.addEventListener('hashchange', () => me && render());
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
start();
