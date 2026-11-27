// Safe wrapper around browser storage (some browsers block it, e.g. private mode)
const mem = {};
const ls = (() => { try { const k = '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { return null; } })();
export const store = {
  get: (k) => { try { return ls ? ls.getItem(k) : (mem[k] ?? null); } catch { return mem[k] ?? null; } },
  set: (k, v) => { try { ls ? ls.setItem(k, v) : (mem[k] = v); } catch { mem[k] = v; } },
  remove: (k) => { try { ls ? ls.removeItem(k) : delete mem[k]; } catch { delete mem[k]; } },
};
