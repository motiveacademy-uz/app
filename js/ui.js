// Small UI helpers shared by all screens
import { t, lang } from './i18n.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const P = {
  home: 'M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  news: 'M5 4h12v16H7a2 2 0 0 1-2-2zM17 8h2v10a2 2 0 0 1-2 2M8 8h6M8 12h6M8 16h4',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  chart: 'M5 20V11M12 20V4M19 20v-7',
  wallet: 'M5 6h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM3 10h18M16 15h2',
  bell: 'M6 16v-5a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0',
  users: 'M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M18 14a6 6 0 0 1 4 7',
  back: 'M15 18l-6-6 6-6',
  chev: 'M9 6l6 6-6 6',
  arrow: 'M7 17L17 7M9 7h8v8',
  check: 'M5 12l5 5 9-10',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6L6 18',
  clip: 'M6 4h12v17H6zM9 3h6v3H9zM9 11h6M9 15h4',
  cards: 'M3 7h14v13H3zM7 4h12a2 2 0 0 1 2 2v11',
  translate: 'M4 5h9M8.5 3v2M11 5c0 4-3 8-7 9M6 8c1 3 3 5 6 6M13 21l4-9 4 9M14.5 18h5',
  library: 'M4 20V4h4v16M10 20V4h4v16M16 5l3.5-1 3 15.5-3.5 1z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  film: 'M4 8h16v12H4zM4 8l3-4h13l-3 4M9 12l5 2.5L9 17z',
  pin: 'M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12zM12 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  fire: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z',
  edit: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  trash: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  money: 'M3 7h18v10H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 10v4M18 10v4',
  cup: 'M7 9h10l-1.2 11H8.2zM6 9h12M12 9l1.5-6H17',
  phone: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  percent: 'M19 5L5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  volume: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  send: 'M4 12l16-8-6 16-2-7z',
  swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  upload: 'M12 16V4M7 9l5-5 5 5M4 17v3h16v-3',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  play: 'M7 4l13 8-13 8z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v6H4zM17 15h3v6h-3z',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  medal: 'M8 3h8l-2 6h-4zM12 9a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM12 12l1 2h2l-1.5 1.3.6 2.2-2.1-1.3-2.1 1.3.6-2.2L9 14h2z',
};
export const icon = (name, size = 22, sw = 2) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || ''}"/></svg>`;

export const starSvg = (s = 28) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" fill="#F5B301" stroke="#D99A00" stroke-width="1"/></svg>`;
export const coinSvg = (s = 28) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#F5B301" stroke="#D99A00" stroke-width="1"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#FFE08A" stroke-width="1.5"/><path d="M9.5 14.5V9.5l2.5 3 2.5-3v5" fill="none" stroke="#8A5A00" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const LOCALE = { en: 'en-GB', ru: 'ru-RU', uz: 'uz-Latn-UZ' };
const loc = () => LOCALE[lang()] || 'en-GB';
export const num = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
export const money = (n) => `${num(n)} ${t("so'm")}`;
const UZ_M = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const UZ_MS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const UZ_W = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
export function fmtDate(d, opts = { day: 'numeric', month: 'short' }) {
  if (!d) return '';
  const x = typeof d === 'string' && d.length === 10 ? new Date(d + 'T00:00:00') : new Date(d);
  if (lang() === 'uz') { // browsers lack good Uzbek month names
    const parts = [];
    if (opts.weekday) parts.push(UZ_W[x.getDay()] + ',');
    if (opts.day) parts.push(x.getDate());
    if (opts.month) parts.push(opts.month === 'long' ? UZ_M[x.getMonth()] : UZ_MS[x.getMonth()]);
    if (opts.year) parts.push(x.getFullYear());
    return parts.join(' ');
  }
  try { return x.toLocaleDateString(loc(), opts); } catch { return x.toDateString(); }
}
export const fmtDateTime = (d) => fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + fmtTime(d);
export function fmtTime(d) {
  if (!d) return '';
  if (typeof d === 'string' && /^\d\d:\d\d/.test(d)) return d.slice(0, 5);
  const x = new Date(d);
  return String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0');
}
export const monthName = (d) => fmtDate(d, { month: 'long', year: 'numeric' });
export const WEEKDAYS = () => [t('Mon'), t('Tue'), t('Wed'), t('Thu'), t('Fri'), t('Sat'), t('Sun')];
// photo if there is one, otherwise initials
export const avatar = (name, url, cls = '') => (url
  ? `<img class="avatar ${cls}" src="${esc(url)}" alt="" loading="lazy">`
  : `<span class="avatar ${cls}" aria-hidden="true">${esc(initials(name))}</span>`);
export const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
export const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

export function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); }, 3200);
}

// Bottom sheet / dialog. body is HTML; onMount(el, close) wires events.
export function sheet(title, body, onMount) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="${esc(t('Close'))}">${icon('x')}</button></div>
    <div class="sheet-body">${body}</div></div>`;
  document.body.appendChild(wrap);
  const close = () => { wrap.classList.remove('in'); setTimeout(() => wrap.remove(), 250); };
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  requestAnimationFrame(() => wrap.classList.add('in'));
  onMount && onMount(wrap.querySelector('.sheet'), close);
  const first = wrap.querySelector('input, select, textarea, button:not([data-close])');
  first && setTimeout(() => first.focus(), 260);
  return close;
}

export function confirmBox(text, okLabel) {
  return new Promise((res) => {
    const close = sheet(t('Please confirm'), `<p class="muted" style="margin:0 0 16px">${esc(text)}</p>
      <div class="row2"><button class="btn ghost" data-no>${esc(t('Cancel'))}</button><button class="btn" data-yes>${esc(okLabel || t('Yes'))}</button></div>`,
      (el, c) => {
        el.querySelector('[data-yes]').onclick = () => { c(); res(true); };
        el.querySelector('[data-no]').onclick = () => { c(); res(false); };
      });
  });
}

export const emptyState = (text) => `<div class="empty">${esc(text)}</div>`;
export const loading = () => `<div class="loading" aria-busy="true"><span></span><span></span><span></span></div>`;

export function formData(form) {
  const o = {};
  new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; });
  return o;
}
