// Chooses the data source: Supabase when configured, otherwise demo data.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const DEMO = !(SUPABASE_URL && SUPABASE_ANON_KEY);
let impl;
export async function loadApi() {
  impl = DEMO ? (await import('./api-demo.js')).default : (await import('./api-supabase.js')).default;
  await impl.init?.();
  return impl;
}
export const api = new Proxy({}, { get: (_, k) => (...a) => impl[k](...a) });
