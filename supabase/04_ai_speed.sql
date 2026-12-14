-- =====================================================================
--  MOTIVE ACADEMY STUDENT APP — update 4: instant repeated translations
--  Run once in Supabase → SQL Editor (after 03_learning.sql). Safe to run again.
-- =====================================================================
-- Every translation the AI makes is saved here, so the same word or sentence
-- comes back instantly the next time anyone in the center translates it.
create table if not exists ai_cache (
  key text primary key,                 -- "uz>en:olma"
  reply text not null,
  created_at timestamptz not null default now()
);
alter table ai_cache enable row level security;
drop policy if exists ai_cache_read on ai_cache;
create policy ai_cache_read on ai_cache for select to authenticated using (is_active());
drop policy if exists ai_cache_write on ai_cache;
create policy ai_cache_write on ai_cache for insert to authenticated with check (is_active());
drop policy if exists ai_cache_fix on ai_cache;
create policy ai_cache_fix on ai_cache for update to authenticated using (is_active()) with check (is_active());
drop policy if exists ai_cache_admin on ai_cache;
create policy ai_cache_admin on ai_cache for delete to authenticated using (is_admin());
grant select, insert, update, delete on ai_cache to authenticated;
select 'ai_cache ready' as result;
