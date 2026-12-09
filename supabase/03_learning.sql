-- =====================================================================
--  MOTIVE ACADEMY STUDENT APP — update 3: learning tools, full rankings,
--  student progress pages and profile photos.
--  Run AFTER schema.sql and 02_rewards.sql. Safe to run more than once.
--
--  Adds:
--   • profile photos (Storage bucket "avatars")
--   • rankings of ALL students (whole center, branch, course, group)
--   • student_card(): the progress page that opens when you tap a student
--   • mock exams (questions + hidden answer keys + attempts, graded on the server)
--   • word builder (word sets + each student's spaced-repetition progress)
--   • library (files in the private Storage bucket "library", or links)
--   • AI tutor limits (the AI itself runs in the Edge Function "ai")
--   • "Daily practice" points (+5, once a day) for finishing a word session or a mock exam
-- =====================================================================

-- ---------- helpers ----------
create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_role()::text in ('teacher', 'admin', 'manager', 'kassir'), false)
$$;
create or replace function is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_role()::text in ('admin', 'manager'), false)
$$;
create or replace function today_tk() returns date
language sql stable as $$ select (now() at time zone 'Asia/Tashkent')::date $$;

-- ---------- profile photos ----------
alter table profiles add column if not exists avatar_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit)
values ('library', 'library', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- avatars: everyone can see photos (public bucket); you upload into your own folder "<your id>/…";
-- admins and managers can upload for anyone
drop policy if exists "avatars upload" on storage.objects;
create policy "avatars upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and public.is_active()
              and ((storage.foldername(name))[1] = auth.uid()::text or public.is_manager()));
drop policy if exists "avatars change" on storage.objects;
create policy "avatars change" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_manager()));
drop policy if exists "avatars delete" on storage.objects;
create policy "avatars delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_manager()));
drop policy if exists "avatars read" on storage.objects;
create policy "avatars read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars');

-- library files: every active user can read, staff upload and delete
drop policy if exists "library read" on storage.objects;
create policy "library read" on storage.objects for select to authenticated
  using (bucket_id = 'library' and public.is_active());
drop policy if exists "library upload" on storage.objects;
create policy "library upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'library' and public.is_staff());
drop policy if exists "library delete" on storage.objects;
create policy "library delete" on storage.objects for delete to authenticated
  using (bucket_id = 'library' and public.is_staff());

-- set a photo: yourself, or (admin/manager) anyone. Only photos from our own bucket are accepted.
create or replace function set_avatar(url text, who uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare target uuid := coalesce(who, auth.uid());
begin
  if not is_active() then raise exception 'Not allowed'; end if;
  if target <> auth.uid() and not is_manager() then raise exception 'Not allowed'; end if;
  if url is not null and url !~ '/storage/v1/object/public/avatars/' then raise exception 'Invalid photo'; end if;
  update profiles set avatar_url = url where id = target;
end $$;

-- ---------- points rule: daily practice ----------
insert into points_rules (key, points, coins, label, sort) values
  ('daily_practice', 5, 0, 'Daily practice (words or a mock exam)', 13)
on conflict (key) do nothing;

create or replace function practice_done(what text default 'practice') returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'student' then return false; end if;
  if exists (select 1 from points_ledger where ref_type = 'practice' and ref_id = today_tk()::text and student_id = auth.uid()) then
    return false;
  end if;
  perform award(auth.uid(), 'daily_practice', 'practice', today_tk()::text,
                case what when 'exam' then 'Daily practice: mock exam' when 'words' then 'Daily practice: words' else 'Daily practice' end);
  return true;
end $$;

-- ---------- rankings: every student, whole center too ----------
-- scope: 'all' (whole center) | 'branch' | 'course' | 'group'
-- who:   whose ranking (default = me; parents pass their child's id). Staff may leave it empty.
-- grp:   a specific group (optional) — also picks the course for scope 'course'
drop function if exists ranking(text, text, uuid);
drop function if exists ranking(text, text, uuid, uuid);
create function ranking(scope text, period text default 'month', who uuid default null, grp uuid default null)
returns table (place int, student_id uuid, full_name text, points int, is_me boolean, vip boolean, avatar_url text, group_name text)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := coalesce(who, auth.uid()); since timestamptz; staff boolean := is_staff(); br uuid;
begin
  if not is_active() then return; end if;
  if not staff and not can_see_student(me) then return; end if;
  if grp is not null and not staff and not exists (select 1 from group_members gm where gm.group_id = grp and gm.student_id = me) then
    grp := null;
  end if;
  since := case period when 'week' then now() - interval '7 days'
                       when 'month' then date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent'
                       else '-infinity'::timestamptz end;
  select branch_id into br from profiles where id = me;
  return query
  with pool as (
    select distinct p.id from profiles p
    where p.role = 'student' and p.active and (
      scope = 'all'
      or (scope = 'group' and grp is not null and p.id in (select m.student_id from group_members m where m.group_id = grp))
      or (scope = 'group' and grp is null and p.id in (select m2.student_id from group_members m1 join group_members m2 on m1.group_id = m2.group_id where m1.student_id = me))
      or (scope = 'branch' and (br is null or p.branch_id = br))
      or (scope = 'course' and p.id in (
            select m.student_id from group_members m join groups g on g.id = m.group_id
            where g.course_id in (
              select g2.course_id from groups g2
              where (grp is not null and g2.id = grp)
                 or (grp is null and g2.id in (select m2.group_id from group_members m2 where m2.student_id = me))))))
  ), totals as (
    -- points imported from the old CRM count only in "All time"
    select pool.id, coalesce(sum(l.points) filter (where l.created_at >= since and (period = 'all' or l.ref_type is distinct from 'crm')), 0)::int as pts
    from pool left join points_ledger l on l.student_id = pool.id
    group by pool.id
  )
  select (rank() over (order by t.pts desc))::int, t.id, pr.full_name, t.pts, t.id = me, pr.vip, pr.avatar_url,
         (select string_agg(g.name, ', ' order by g.name) from group_members m join groups g on g.id = m.group_id
          where m.student_id = t.id and g.active)
  from totals t join profiles pr on pr.id = t.id
  order by 1, pr.full_name
  limit 3000;
end $$;

-- ---------- student progress page ----------
-- Everyone in the center sees a student's photo, groups, points, rank, monthly progress and badges.
-- Attendance, homework, test scores and coins are shown only to the student, their parents, teachers and admins.
create or replace function student_card(s uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p profiles; see_all boolean; m0 timestamptz; r jsonb; pall int; pmon int; plc int; tot int;
begin
  if not is_active() then return null; end if;
  select * into p from profiles where id = s and role = 'student';
  if not found then return null; end if;
  see_all := can_see_student(s) or is_staff();
  m0 := date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';

  select coalesce(sum(points), 0), coalesce(sum(points) filter (where created_at >= m0 and ref_type is distinct from 'crm'), 0)
    into pall, pmon from points_ledger where student_id = s;
  with t as (
    select pr.id, coalesce(sum(l.points), 0) pts from profiles pr left join points_ledger l on l.student_id = pr.id
    where pr.role = 'student' and pr.active group by pr.id
  ) select (select count(*) + 1 from t where pts > pall), count(*) into plc, tot from t;

  r := jsonb_build_object(
    'id', p.id, 'full_name', p.full_name, 'avatar_url', p.avatar_url, 'vip', p.vip, 'active', p.active, 'full', see_all,
    'is_me', p.id = auth.uid(),
    'since', (select min(joined_on) from group_members where student_id = s),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'course', c.name, 'color', c.color, 'teacher', t.full_name) order by g.name), '[]')
               from group_members m join groups g on g.id = m.group_id left join courses c on c.id = g.course_id left join profiles t on t.id = g.teacher_id
               where m.student_id = s and g.active),
    'points_all', pall, 'points_month', pmon, 'place', plc, 'total', tot,
    'months', (select coalesce(jsonb_agg(jsonb_build_object('m', to_char(mm, 'YYYY-MM-DD'), 'pts', coalesce(x.pts, 0)) order by mm), '[]')
               from generate_series(date_trunc('month', today_tk()) - interval '5 months', date_trunc('month', today_tk()), interval '1 month') mm
               left join (select date_trunc('month', (created_at at time zone 'Asia/Tashkent'))::date d, sum(points) pts
                          from points_ledger where student_id = s and ref_type is distinct from 'crm' and points > 0 group by 1) x on x.d = mm::date),
    'badges', (select coalesce(jsonb_object_agg(k, n), '{}') from (
                 select ref_type k, count(*) n from points_ledger
                 where student_id = s and ref_type in ('perfect_week', 'perfect_month', 'level', 'referral', 'practice', 'early_payment') group by ref_type
                 union all select 'star_month', count(*) from monthly_awards where student_id = s having count(*) > 0
                 union all select 'test_top', count(*) from points_ledger where student_id = s and reason ilike '%best monthly test%' having count(*) > 0) b),
    'recent', (select coalesce(jsonb_agg(x order by x->>'at' desc), '[]') from (
                 select jsonb_build_object('reason', reason, 'points', points, 'at', created_at) x from points_ledger
                 where student_id = s and points > 0 and ref_type is distinct from 'crm'
                 order by created_at desc limit 8) y),
    'words', (select coalesce(sum(learned), 0) from vocab_progress where student_id = s),
    'exams_done', (select count(*) from exam_attempts where student_id = s and finished_at is not null)
  );
  if see_all then
    r := r || jsonb_build_object(
      'coins', coins_of(s),
      'attendance', (select jsonb_build_object('present', count(*) filter (where status = 'present'), 'late', count(*) filter (where status = 'late'),
                                               'absent', count(*) filter (where status = 'absent'), 'total', count(*))
                     from attendance where student_id = s and lesson_date >= today_tk() - 90),
      'homework', (select jsonb_build_object('given', count(*), 'full', count(*) filter (where d.status = 'full'),
                                             'partial', count(*) filter (where d.status = 'partial'), 'submitted', count(*) filter (where d.status = 'submitted'))
                   from homework h join group_members m on m.group_id = h.group_id and m.student_id = s
                   left join homework_done d on d.homework_id = h.id and d.student_id = s
                   where h.created_at >= now() - interval '90 days'),
      'tests', (select coalesce(jsonb_agg(x order by x->>'taken_on' desc), '[]') from (
                  select jsonb_build_object('title', title, 'score', score, 'max', max_score, 'taken_on', taken_on, 'kind', kind) x
                  from test_results where student_id = s order by taken_on desc limit 10) y)
    );
  end if;
  return r;
end $$;

-- ---------- mock exams ----------
-- test results from mock exams get the kind "mock" (keeps any kinds the CRM sync added)
do $$ declare d text; kinds text[];
begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conname = 'test_results_kind_check';
  if d is null or d like '%''mock''%' then return; end if;
  select array_agg(distinct m[1]) into kinds from regexp_matches(d, '''([^'']+)''', 'g') m;
  kinds := array_append(kinds, 'mock');
  alter table test_results drop constraint test_results_kind_check;
  execute format('alter table test_results add constraint test_results_kind_check check (kind = any (%L::text[]))', kinds);
end $$;
create table if not exists exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null default 'English',        -- English · IELTS · Russian · Math · …
  level text,
  description text,
  duration_min int not null default 30,
  content jsonb not null,                         -- sections and questions, WITHOUT answers
  group_id uuid references groups (id) on delete set null,   -- null = for everyone
  show_answers boolean not null default true,     -- show the correct answers after finishing
  published boolean not null default true,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);
create table if not exists exam_keys (            -- answers: only staff can read this table
  exam_id uuid primary key references exams (id) on delete cascade,
  answers jsonb not null                          -- {"q1": ["b"], "q2": ["paris", "Paris"]}
);
create table if not exists exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams (id) on delete cascade,
  student_id uuid not null references profiles (id) on delete cascade,
  answers jsonb not null default '{}',
  score int, max_score int,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists idx_attempts_student on exam_attempts (student_id, finished_at);
create index if not exists idx_attempts_exam on exam_attempts (exam_id);

alter table exams enable row level security;
alter table exam_keys enable row level security;
alter table exam_attempts enable row level security;
drop policy if exists exams_read on exams;
create policy exams_read on exams for select to authenticated
  using (is_staff() or (is_active() and published and (group_id is null or in_group(group_id) or child_in_group(group_id))));
drop policy if exists exams_write on exams;
create policy exams_write on exams for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists keys_staff on exam_keys;
create policy keys_staff on exam_keys for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists attempts_read on exam_attempts;
create policy attempts_read on exam_attempts for select to authenticated using (can_see_student(student_id) or is_staff());
drop policy if exists attempts_staff on exam_attempts;
create policy attempts_staff on exam_attempts for delete to authenticated using (is_staff());

create or replace function norm_answer(x text) returns text
language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(lower(replace(coalesce(x, ''), '’', '''')), '[.,!?;:"«»]+$', ''), '\s+', ' ', 'g'))
$$;

-- grade on the server so the answers never reach the student's phone before they finish
create or replace function submit_exam(e uuid, ans jsonb, started timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ex exams; k jsonb; q record; ok boolean; sc int := 0; mx int := 0; res jsonb := '{}'; a exam_attempts; pct int;
begin
  if my_role() is distinct from 'student' then raise exception 'Only students can take exams'; end if;
  select * into ex from exams where id = e and published and (group_id is null or in_group(group_id));
  if not found then raise exception 'Exam not available'; end if;
  select answers into k from exam_keys where exam_id = e;
  for q in select qq->>'id' id from jsonb_array_elements(ex.content->'sections') s, jsonb_array_elements(s->'questions') qq loop
    mx := mx + 1;
    ok := exists (select 1 from jsonb_array_elements_text(coalesce(k->q.id, '[]')) v where norm_answer(v) = norm_answer(ans->>q.id));
    if ok then sc := sc + 1; end if;
    res := res || jsonb_build_object(q.id, ok);
  end loop;
  insert into exam_attempts (exam_id, student_id, answers, score, max_score, started_at, finished_at)
  values (e, auth.uid(), coalesce(ans, '{}'), sc, mx, coalesce(started, now()), now()) returning * into a;
  pct := case when mx > 0 then round(100.0 * sc / mx) else 0 end;
  insert into test_results (student_id, group_id, title, score, max_score, taken_on, kind, details)
  values (auth.uid(), ex.group_id, 'Mock: ' || ex.title, sc, mx, today_tk(), 'mock', jsonb_build_object('attempt', a.id, 'percent', pct));
  perform practice_done('exam');
  return jsonb_build_object('attempt', a.id, 'score', sc, 'max', mx, 'percent', pct, 'results', res,
                            'key', case when ex.show_answers then k else null end);
end $$;

-- review an earlier attempt (answers are shown only if the exam allows it)
create or replace function exam_review(att uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a exam_attempts; ex exams; k jsonb;
begin
  select * into a from exam_attempts where id = att;
  if not found or not (can_see_student(a.student_id) or is_staff()) then return null; end if;
  select * into ex from exams where id = a.exam_id;
  select answers into k from exam_keys where exam_id = a.exam_id;
  return jsonb_build_object('exam', to_jsonb(ex), 'answers', a.answers, 'score', a.score, 'max', a.max_score, 'finished_at', a.finished_at,
                            'key', case when ex.show_answers or is_staff() then k else null end);
end $$;

-- staff: save an exam together with its answer key in one step
create or replace function save_exam(ex jsonb, k jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare i uuid := nullif(ex->>'id', '')::uuid;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  if i is null then
    insert into exams (title, subject, level, description, duration_min, content, group_id, show_answers, published, created_by)
    values (ex->>'title', coalesce(ex->>'subject', 'English'), ex->>'level', ex->>'description', coalesce((ex->>'duration_min')::int, 30),
            ex->'content', nullif(ex->>'group_id', '')::uuid, coalesce((ex->>'show_answers')::boolean, true), coalesce((ex->>'published')::boolean, true), auth.uid())
    returning id into i;
  else
    update exams set title = ex->>'title', subject = coalesce(ex->>'subject', 'English'), level = ex->>'level', description = ex->>'description',
      duration_min = coalesce((ex->>'duration_min')::int, 30), content = ex->'content', group_id = nullif(ex->>'group_id', '')::uuid,
      show_answers = coalesce((ex->>'show_answers')::boolean, true), published = coalesce((ex->>'published')::boolean, true)
    where id = i;
  end if;
  insert into exam_keys (exam_id, answers) values (i, k) on conflict (exam_id) do update set answers = excluded.answers;
  return i;
end $$;

-- ---------- word builder ----------
create table if not exists vocab_sets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null default 'English',
  level text,
  words jsonb not null default '[]',              -- [{"w":"family","uz":"oila","ru":"семья","ex":"I live with my family."}]
  owner_id uuid references profiles (id) on delete cascade,   -- null = center set, otherwise a student's own "My words"
  group_id uuid references groups (id) on delete set null,
  published boolean not null default true,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);
create table if not exists vocab_progress (
  student_id uuid references profiles (id) on delete cascade,
  set_id uuid references vocab_sets (id) on delete cascade,
  data jsonb not null default '{}',               -- {"family": {"b": 2, "d": "2026-12-10", "c": 3, "x": 1}}
  learned int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (student_id, set_id)
);
alter table vocab_sets enable row level security;
alter table vocab_progress enable row level security;
drop policy if exists vocab_read on vocab_sets;
create policy vocab_read on vocab_sets for select to authenticated
  using (owner_id = auth.uid() or is_staff()
         or (owner_id is null and is_active() and published and (group_id is null or in_group(group_id) or child_in_group(group_id))));
drop policy if exists vocab_own on vocab_sets;
create policy vocab_own on vocab_sets for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and is_active());
drop policy if exists vocab_staff on vocab_sets;
create policy vocab_staff on vocab_sets for all to authenticated
  using (owner_id is null and is_staff()) with check (owner_id is null and is_staff());
drop policy if exists vprog_own on vocab_progress;
create policy vprog_own on vocab_progress for all to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid() and is_active());
drop policy if exists vprog_read on vocab_progress;
create policy vprog_read on vocab_progress for select to authenticated using (can_see_student(student_id) or is_staff());

-- ---------- library ----------
create table if not exists library_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text,
  kind text not null default 'pdf' check (kind in ('pdf', 'audio', 'video', 'link', 'doc', 'image')),
  subject text, level text, lang text,
  description text,
  file_path text,                                 -- path in the "library" bucket
  url text,                                       -- or a web link
  size bigint,
  group_id uuid references groups (id) on delete set null,
  published boolean not null default true,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);
alter table library_items enable row level security;
drop policy if exists lib_read on library_items;
create policy lib_read on library_items for select to authenticated
  using (is_staff() or (is_active() and published and (group_id is null or in_group(group_id) or child_in_group(group_id))));
drop policy if exists lib_write on library_items;
create policy lib_write on library_items for all to authenticated using (is_staff()) with check (is_staff());

-- ---------- AI tutor: daily limit ----------
insert into app_settings (key, value, label) values
  ('ai_daily_limit', 40, 'AI tutor: messages per student per day'),
  ('ai_staff_limit', 200, 'AI tutor: messages per teacher/admin per day')
on conflict (key) do nothing;
create table if not exists ai_usage (
  user_id uuid references profiles (id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);
alter table ai_usage enable row level security;
drop policy if exists ai_usage_read on ai_usage;
create policy ai_usage_read on ai_usage for select to authenticated using (user_id = auth.uid() or is_admin());

-- the Edge Function calls this with the user's login before every AI answer
create or replace function ai_take() returns jsonb
language plpgsql security definer set search_path = public as $$
declare lim int; used int; r text := my_role()::text;
begin
  if not is_active() then return jsonb_build_object('allowed', false, 'reason', 'inactive'); end if;
  lim := case when is_staff() then coalesce(setting('ai_staff_limit'), 200) else coalesce(setting('ai_daily_limit'), 40) end;
  insert into ai_usage (user_id, day, count) values (auth.uid(), today_tk(), 1)
  on conflict (user_id, day) do update set count = ai_usage.count + 1
  returning count into used;
  if used > lim then
    update ai_usage set count = count - 1 where user_id = auth.uid() and day = today_tk();
    return jsonb_build_object('allowed', false, 'reason', 'limit', 'limit', lim);
  end if;
  return jsonb_build_object('allowed', true, 'left', lim - used, 'role', r,
    'name', (select full_name from profiles where id = auth.uid()),
    'groups', (select string_agg(g.name || coalesce(' (' || c.name || ')', ''), ', ') from group_members m join groups g on g.id = m.group_id
               left join courses c on c.id = g.course_id where m.student_id = auth.uid()));
end $$;

-- ---------- permissions ----------
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function ranking(text, text, uuid, uuid), student_card(uuid), submit_exam(uuid, jsonb, timestamptz), exam_review(uuid),
  save_exam(jsonb, jsonb), practice_done(text), set_avatar(text, uuid), ai_take(), is_staff(), is_manager() to authenticated;
revoke execute on function ranking(text, text, uuid, uuid), student_card(uuid), submit_exam(uuid, jsonb, timestamptz), exam_review(uuid),
  save_exam(jsonb, jsonb), practice_done(text), set_avatar(text, uuid), ai_take() from anon;

-- ---------- starter content (original material; added only once, by title) ----------
with x as (
  insert into exams (title, subject, level, description, duration_min, content)
  select 'English Grammar Check (A1–A2)', 'English', 'A1–A2', '20 questions on the grammar of everyday English.', 20, '{"sections":[{"title":"Choose the correct answer","passage":"","audio":null,"questions":[{"id":"q1","n":1,"text":"My sister ___ a doctor.","options":[{"k":"a","t":"am"},{"k":"b","t":"is"},{"k":"c","t":"are"}],"type":"mcq"},{"id":"q2","n":2,"text":"___ you like coffee?","options":[{"k":"a","t":"Do"},{"k":"b","t":"Does"},{"k":"c","t":"Are"}],"type":"mcq"},{"id":"q3","n":3,"text":"There ___ two books on the table.","options":[{"k":"a","t":"is"},{"k":"b","t":"be"},{"k":"c","t":"are"}],"type":"mcq"},{"id":"q4","n":4,"text":"He ___ football every Saturday.","options":[{"k":"a","t":"play"},{"k":"b","t":"plays"},{"k":"c","t":"playing"}],"type":"mcq"},{"id":"q5","n":5,"text":"I ___ to the cinema yesterday.","options":[{"k":"a","t":"go"},{"k":"b","t":"goes"},{"k":"c","t":"went"}],"type":"mcq"},{"id":"q6","n":6,"text":"Look! The children ___ in the garden.","options":[{"k":"a","t":"are playing"},{"k":"b","t":"play"},{"k":"c","t":"plays"}],"type":"mcq"},{"id":"q7","n":7,"text":"This is ___ umbrella.","options":[{"k":"a","t":"a"},{"k":"b","t":"an"},{"k":"c","t":"the a"}],"type":"mcq"},{"id":"q8","n":8,"text":"She can ___ three languages.","options":[{"k":"a","t":"speaks"},{"k":"b","t":"speak"},{"k":"c","t":"speaking"}],"type":"mcq"},{"id":"q9","n":9,"text":"We didn''t ___ the film.","options":[{"k":"a","t":"like"},{"k":"b","t":"liked"},{"k":"c","t":"likes"}],"type":"mcq"},{"id":"q10","n":10,"text":"Where ___ your parents live?","options":[{"k":"a","t":"does"},{"k":"b","t":"is"},{"k":"c","t":"do"}],"type":"mcq"},{"id":"q11","n":11,"text":"My brother is ___ than me.","options":[{"k":"a","t":"tall"},{"k":"b","t":"taller"},{"k":"c","t":"more tall"}],"type":"mcq"},{"id":"q12","n":12,"text":"This is the ___ day of my life!","options":[{"k":"a","t":"happyest"},{"k":"b","t":"most happy"},{"k":"c","t":"happiest"}],"type":"mcq"},{"id":"q13","n":13,"text":"I have ___ apples. Do you want one?","options":[{"k":"a","t":"some"},{"k":"b","t":"any"},{"k":"c","t":"a"}],"type":"mcq"},{"id":"q14","n":14,"text":"Is there ___ milk in the fridge?","options":[{"k":"a","t":"some"},{"k":"b","t":"any"},{"k":"c","t":"many"}],"type":"mcq"},{"id":"q15","n":15,"text":"They ___ in Tashkent since 2020.","options":[{"k":"a","t":"live"},{"k":"b","t":"are living"},{"k":"c","t":"have lived"}],"type":"mcq"},{"id":"q16","n":16,"text":"I''m going ___ visit my grandmother tomorrow.","options":[{"k":"a","t":"to"},{"k":"b","t":"for"},{"k":"c","t":"at"}],"type":"mcq"},{"id":"q17","n":17,"text":"How ___ money do you have?","options":[{"k":"a","t":"many"},{"k":"b","t":"much"},{"k":"c","t":"lot"}],"type":"mcq"},{"id":"q18","n":18,"text":"The lesson starts ___ 9 o''clock.","options":[{"k":"a","t":"on"},{"k":"b","t":"in"},{"k":"c","t":"at"}],"type":"mcq"},{"id":"q19","n":19,"text":"You ___ smoke here. It''s not allowed.","options":[{"k":"a","t":"mustn''t"},{"k":"b","t":"don''t have to"},{"k":"c","t":"needn''t"}],"type":"mcq"},{"id":"q20","n":20,"text":"If it rains, we ___ at home.","options":[{"k":"a","t":"stay"},{"k":"b","t":"will stay"},{"k":"c","t":"would stay"}],"type":"mcq"}]}]}'::jsonb
  where not exists (select 1 from exams where title = 'English Grammar Check (A1–A2)') returning id
) insert into exam_keys (exam_id, answers) select id, '{"q1":["b"],"q2":["a"],"q3":["c"],"q4":["b"],"q5":["c"],"q6":["a"],"q7":["b"],"q8":["b"],"q9":["a"],"q10":["c"],"q11":["b"],"q12":["c"],"q13":["a"],"q14":["b"],"q15":["c"],"q16":["a"],"q17":["b"],"q18":["c"],"q19":["a"],"q20":["b"]}'::jsonb from x;
with x as (
  insert into exams (title, subject, level, description, duration_min, content)
  select 'English Grammar & Vocabulary (B1–B2)', 'English', 'B1–B2', '20 questions: tenses, conditionals, passive voice and word choice.', 25, '{"sections":[{"title":"Part 1 — Choose the correct answer","passage":"","audio":null,"questions":[{"id":"q1","n":1,"text":"By the time we arrived, the film ___.","options":[{"k":"a","t":"already started"},{"k":"b","t":"had already started"},{"k":"c","t":"has already started"}],"type":"mcq"},{"id":"q2","n":2,"text":"If I ___ more time, I would learn to play the piano.","options":[{"k":"a","t":"have"},{"k":"b","t":"had"},{"k":"c","t":"would have"}],"type":"mcq"},{"id":"q3","n":3,"text":"The bridge ___ in 1998.","options":[{"k":"a","t":"was built"},{"k":"b","t":"built"},{"k":"c","t":"has been built"}],"type":"mcq"},{"id":"q4","n":4,"text":"She asked me where ___.","options":[{"k":"a","t":"did I live"},{"k":"b","t":"I lived"},{"k":"c","t":"do I live"}],"type":"mcq"},{"id":"q5","n":5,"text":"I wish I ___ so much yesterday.","options":[{"k":"a","t":"didn''t eat"},{"k":"b","t":"hadn''t eaten"},{"k":"c","t":"wouldn''t eat"}],"type":"mcq"},{"id":"q6","n":6,"text":"He''s used to ___ up early.","options":[{"k":"a","t":"get"},{"k":"b","t":"getting"},{"k":"c","t":"got"}],"type":"mcq"},{"id":"q7","n":7,"text":"You ___ have told me! I would have helped you.","options":[{"k":"a","t":"should"},{"k":"b","t":"must"},{"k":"c","t":"can"}],"type":"mcq"},{"id":"q8","n":8,"text":"This time next week, I ___ on a beach in Antalya.","options":[{"k":"a","t":"will lie"},{"k":"b","t":"will be lying"},{"k":"c","t":"am lying"}],"type":"mcq"},{"id":"q9","n":9,"text":"The man ___ car was stolen called the police.","options":[{"k":"a","t":"who"},{"k":"b","t":"whose"},{"k":"c","t":"which"}],"type":"mcq"},{"id":"q10","n":10,"text":"Despite ___ tired, she finished the report.","options":[{"k":"a","t":"being"},{"k":"b","t":"she was"},{"k":"c","t":"of being"}],"type":"mcq"}]},{"title":"Part 2 — Vocabulary","passage":"","audio":null,"questions":[{"id":"q11","n":11,"text":"Can you ___ me a favour?","options":[{"k":"a","t":"make"},{"k":"b","t":"do"},{"k":"c","t":"give"}],"type":"mcq"},{"id":"q12","n":12,"text":"The company had to ___ 50 workers because of the crisis.","options":[{"k":"a","t":"lay off"},{"k":"b","t":"lay out"},{"k":"c","t":"lay down"}],"type":"mcq"},{"id":"q13","n":13,"text":"Smoking is ___ for your health.","options":[{"k":"a","t":"harmful"},{"k":"b","t":"harmless"},{"k":"c","t":"harming"}],"type":"mcq"},{"id":"q14","n":14,"text":"We need to ___ a decision before Friday.","options":[{"k":"a","t":"do"},{"k":"b","t":"take"},{"k":"c","t":"make"}],"type":"mcq"},{"id":"q15","n":15,"text":"She is very ___ — she always tells the truth.","options":[{"k":"a","t":"honest"},{"k":"b","t":"honesty"},{"k":"c","t":"honestly"}],"type":"mcq"}]},{"title":"Part 3 — Write one word","passage":"","audio":null,"questions":[{"id":"q16","n":16,"text":"I have lived here ___ five years. (one word)","options":[],"type":"gap"},{"id":"q17","n":17,"text":"She is interested ___ modern art. (one word)","options":[],"type":"gap"},{"id":"q18","n":18,"text":"If you heat ice, it ___. (one word, present simple)","options":[],"type":"gap"},{"id":"q19","n":19,"text":"This is the ___ (good) book I have ever read.","options":[],"type":"gap"},{"id":"q20","n":20,"text":"The opposite of \"expensive\" is ___.","options":[],"type":"gap"}]}]}'::jsonb
  where not exists (select 1 from exams where title = 'English Grammar & Vocabulary (B1–B2)') returning id
) insert into exam_keys (exam_id, answers) select id, '{"q1":["b"],"q2":["b"],"q3":["a"],"q4":["b"],"q5":["b"],"q6":["b"],"q7":["a"],"q8":["b"],"q9":["b"],"q10":["a"],"q11":["b"],"q12":["a"],"q13":["a"],"q14":["c"],"q15":["a"],"q16":["for"],"q17":["in"],"q18":["melts"],"q19":["best"],"q20":["cheap","inexpensive"]}'::jsonb from x;
with x as (
  insert into exams (title, subject, level, description, duration_min, content)
  select 'IELTS Reading Practice — The Silk Road Cities', 'IELTS', 'Band 5–7', 'One academic-style passage with 13 questions (True/False/Not Given, multiple choice, sentence completion).', 20, '{"sections":[{"title":"Reading Passage 1","passage":"For more than fifteen centuries, the trade routes known today as the Silk Road connected China with the Mediterranean world. The name itself is modern: it was first used in 1877 by the German geographer Ferdinand von Richthofen. The merchants who travelled these routes would not have recognised it, and silk was only one of many goods they carried, alongside spices, glass, paper, horses and precious metals.\nFew traders ever made the whole journey. Instead, goods moved in stages, passing from one merchant to another in a chain of cities and oases. Each city added its own value, and many grew rich by taxing, storing and reselling what passed through their markets. Samarkand, Bukhara and Merv became some of the largest and most sophisticated cities of their time.\nSamarkand''s location made it especially important. Lying in the fertile valley of the Zarafshan River, it could feed a large population and supply caravans with fresh food and water before the long desert crossings. By the eighth century, the city was also known for paper-making, a technique that had come from China. Paper from Samarkand was praised for its quality and was traded as far as the Middle East.\nThe routes carried ideas as well as goods. Religions, languages, scientific knowledge and artistic styles spread along them. Musical instruments, for example, travelled in both directions, and astronomical tables prepared by scholars in Central Asia were later studied in Europe. In the fifteenth century, the ruler Ulugh Beg built an observatory in Samarkand whose star catalogue was one of the most accurate of its time.\nThe importance of the overland routes declined after the fifteenth century. Sea routes became cheaper and safer for carrying large amounts of goods, and political changes made some land routes dangerous. However, many of the cities survived, and today their mosques, madrasas and markets attract visitors from all over the world. In 2014, part of the network was added to UNESCO''s World Heritage List.","audio":null,"questions":[]},{"title":"Questions 1–6: TRUE, FALSE or NOT GIVEN","passage":"","audio":null,"questions":[{"id":"q1","n":1,"text":"The term \"Silk Road\" was used by the merchants who travelled the routes.","options":[{"k":"a","t":"TRUE"},{"k":"b","t":"FALSE"},{"k":"c","t":"NOT GIVEN"}],"type":"mcq"},{"id":"q2","n":2,"text":"Silk was the most valuable product carried along the routes.","options":[{"k":"a","t":"TRUE"},{"k":"b","t":"FALSE"},{"k":"c","t":"NOT GIVEN"}],"type":"mcq"},{"id":"q3","n":3,"text":"Most goods were carried from one end of the route to the other by the same traders.","options":[{"k":"a","t":"TRUE"},{"k":"b","t":"FALSE"},{"k":"c","t":"NOT GIVEN"}],"type":"mcq"},{"id":"q4","n":4,"text":"Samarkand could provide caravans with supplies before they crossed the desert.","options":[{"k":"a","t":"TRUE"},{"k":"b","t":"FALSE"},{"k":"c","t":"NOT GIVEN"}],"type":"mcq"},{"id":"q5","n":5,"text":"The method of making paper reached Samarkand from China.","options":[{"k":"a","t":"TRUE"},{"k":"b","t":"FALSE"},{"k":"c","t":"NOT GIVEN"}],"type":"mcq"},{"id":"q6","n":6,"text":"Ulugh Beg''s observatory was destroyed soon after his death.","options":[{"k":"a","t":"TRUE"},{"k":"b","t":"FALSE"},{"k":"c","t":"NOT GIVEN"}],"type":"mcq"}]},{"title":"Questions 7–10: Choose the correct letter","passage":"","audio":null,"questions":[{"id":"q7","n":7,"text":"According to the passage, cities along the routes became wealthy mainly by","options":[{"k":"a","t":"producing silk for export"},{"k":"b","t":"taxing, storing and reselling goods"},{"k":"c","t":"sending their own merchants to China"}],"type":"mcq"},{"id":"q8","n":8,"text":"What does the writer say about ideas on the Silk Road?","options":[{"k":"a","t":"They mostly travelled from west to east."},{"k":"b","t":"They spread only through religion."},{"k":"c","t":"They travelled along with goods."}],"type":"mcq"},{"id":"q9","n":9,"text":"Why did the overland routes become less important?","options":[{"k":"a","t":"Sea transport became cheaper and safer."},{"k":"b","t":"The cities along them were abandoned."},{"k":"c","t":"Silk was no longer fashionable in Europe."}],"type":"mcq"},{"id":"q10","n":10,"text":"What is the main purpose of the passage?","options":[{"k":"a","t":"to compare Samarkand with Bukhara and Merv"},{"k":"b","t":"to describe the history and importance of the Silk Road"},{"k":"c","t":"to explain how paper was made"}],"type":"mcq"}]},{"title":"Questions 11–13: Complete the sentences. Write ONE WORD ONLY from the passage.","passage":"","audio":null,"questions":[{"id":"q11","n":11,"text":"Samarkand lies in the valley of the ___ River.","options":[],"type":"gap"},{"id":"q12","n":12,"text":"Paper from Samarkand was famous for its ___.","options":[],"type":"gap"},{"id":"q13","n":13,"text":"Part of the route network joined UNESCO''s World Heritage List in ___.","options":[],"type":"gap"}]}]}'::jsonb
  where not exists (select 1 from exams where title = 'IELTS Reading Practice — The Silk Road Cities') returning id
) insert into exam_keys (exam_id, answers) select id, '{"q1":["b"],"q2":["c"],"q3":["b"],"q4":["a"],"q5":["a"],"q6":["c"],"q7":["b"],"q8":["c"],"q9":["a"],"q10":["b"],"q11":["Zarafshan"],"q12":["quality"],"q13":["2014"]}'::jsonb from x;
with x as (
  insert into exams (title, subject, level, description, duration_min, content)
  select 'Русский язык — тест A1', 'Russian', 'A1', '15 вопросов: падежи, глаголы, числа и вежливые фразы.', 15, '{"sections":[{"title":"Выберите правильный ответ","passage":"","audio":null,"questions":[{"id":"q1","n":1,"text":"Как ___ зовут?","options":[{"k":"a","t":"тебя"},{"k":"b","t":"ты"},{"k":"c","t":"тебе"}],"type":"mcq"},{"id":"q2","n":2,"text":"Я ___ в Самарканде.","options":[{"k":"a","t":"живу"},{"k":"b","t":"живёт"},{"k":"c","t":"живём"}],"type":"mcq"},{"id":"q3","n":3,"text":"Это ___ книга.","options":[{"k":"a","t":"мой"},{"k":"b","t":"моя"},{"k":"c","t":"моё"}],"type":"mcq"},{"id":"q4","n":4,"text":"Мы ___ по-русски.","options":[{"k":"a","t":"говорю"},{"k":"b","t":"говорит"},{"k":"c","t":"говорим"}],"type":"mcq"},{"id":"q5","n":5,"text":"У меня есть ___.","options":[{"k":"a","t":"брат"},{"k":"b","t":"брата"},{"k":"c","t":"брату"}],"type":"mcq"},{"id":"q6","n":6,"text":"Я иду ___ школу.","options":[{"k":"a","t":"на"},{"k":"b","t":"в"},{"k":"c","t":"к"}],"type":"mcq"},{"id":"q7","n":7,"text":"Сколько ___ лет?","options":[{"k":"a","t":"тебе"},{"k":"b","t":"тебя"},{"k":"c","t":"ты"}],"type":"mcq"},{"id":"q8","n":8,"text":"Вчера я ___ в кино.","options":[{"k":"a","t":"хожу"},{"k":"b","t":"ходил"},{"k":"c","t":"пойду"}],"type":"mcq"},{"id":"q9","n":9,"text":"Завтра мы ___ в парк.","options":[{"k":"a","t":"пошли"},{"k":"b","t":"ходили"},{"k":"c","t":"пойдём"}],"type":"mcq"},{"id":"q10","n":10,"text":"Я люблю ___.","options":[{"k":"a","t":"чай"},{"k":"b","t":"чаю"},{"k":"c","t":"чаем"}],"type":"mcq"},{"id":"q11","n":11,"text":"Он читает ___.","options":[{"k":"a","t":"газета"},{"k":"b","t":"газету"},{"k":"c","t":"газетой"}],"type":"mcq"},{"id":"q12","n":12,"text":"Это мой друг. ___ зовут Али.","options":[{"k":"a","t":"Его"},{"k":"b","t":"Ему"},{"k":"c","t":"Он"}],"type":"mcq"},{"id":"q13","n":13,"text":"Двадцать плюс пять — это ___.","options":[{"k":"a","t":"пятнадцать"},{"k":"b","t":"двадцать пять"},{"k":"c","t":"двести пять"}],"type":"mcq"},{"id":"q14","n":14,"text":"Как сказать «Rahmat» по-русски?","options":[{"k":"a","t":"Пожалуйста"},{"k":"b","t":"Спасибо"},{"k":"c","t":"Здравствуйте"}],"type":"mcq"},{"id":"q15","n":15,"text":"Мама ___ на кухне.","options":[{"k":"a","t":"готовит"},{"k":"b","t":"готовлю"},{"k":"c","t":"готовим"}],"type":"mcq"}]}]}'::jsonb
  where not exists (select 1 from exams where title = 'Русский язык — тест A1') returning id
) insert into exam_keys (exam_id, answers) select id, '{"q1":["a"],"q2":["a"],"q3":["b"],"q4":["c"],"q5":["a"],"q6":["b"],"q7":["a"],"q8":["b"],"q9":["c"],"q10":["a"],"q11":["b"],"q12":["a"],"q13":["b"],"q14":["b"],"q15":["a"]}'::jsonb from x;
with x as (
  insert into exams (title, subject, level, description, duration_min, content)
  select 'Matematika — 5–6-sinf', 'Math', '5–6-sinf', '15 ta savol: kasrlar, foizlar, tenglamalar va yuzalar.', 20, '{"sections":[{"title":"Hisoblang","passage":"","audio":null,"questions":[{"id":"q1","n":1,"text":"125 + 378 = ?","options":[],"type":"gap"},{"id":"q2","n":2,"text":"1000 − 457 = ?","options":[],"type":"gap"},{"id":"q3","n":3,"text":"24 × 15 = ?","options":[],"type":"gap"},{"id":"q4","n":4,"text":"144 : 12 = ?","options":[],"type":"gap"},{"id":"q5","n":5,"text":"3/4 + 1/4 = ?","options":[{"k":"a","t":"4/8"},{"k":"b","t":"1"},{"k":"c","t":"3/16"}],"type":"mcq"},{"id":"q6","n":6,"text":"0,5 + 0,25 = ?","options":[{"k":"a","t":"0,75"},{"k":"b","t":"0,30"},{"k":"c","t":"0,525"}],"type":"mcq"},{"id":"q7","n":7,"text":"200 ning 15 foizi nechaga teng?","options":[],"type":"gap"}]},{"title":"Tenglama va masalalar","passage":"","audio":null,"questions":[{"id":"q8","n":8,"text":"x + 17 = 45. x = ?","options":[],"type":"gap"},{"id":"q9","n":9,"text":"3x = 51. x = ?","options":[],"type":"gap"},{"id":"q10","n":10,"text":"Tomoni 7 sm bo''lgan kvadratning yuzi necha kvadrat santimetr?","options":[],"type":"gap"},{"id":"q11","n":11,"text":"To''g''ri to''rtburchakning bo''yi 8 sm, eni 5 sm. Perimetri necha santimetr?","options":[],"type":"gap"},{"id":"q12","n":12,"text":"Poyezd 3 soatda 240 km yo''l bosdi. Uning tezligi soatiga necha km?","options":[],"type":"gap"},{"id":"q13","n":13,"text":"Qaysi son eng katta?","options":[{"k":"a","t":"0,7"},{"k":"b","t":"0,65"},{"k":"c","t":"0,705"}],"type":"mcq"},{"id":"q14","n":14,"text":"Uchburchak burchaklari yig''indisi necha gradus?","options":[{"k":"a","t":"90"},{"k":"b","t":"180"},{"k":"c","t":"360"}],"type":"mcq"},{"id":"q15","n":15,"text":"2, 4, 8, 16, ... Keyingi son qaysi?","options":[],"type":"gap"}]}]}'::jsonb
  where not exists (select 1 from exams where title = 'Matematika — 5–6-sinf') returning id
) insert into exam_keys (exam_id, answers) select id, '{"q1":["503"],"q2":["543"],"q3":["360"],"q4":["12"],"q5":["b"],"q6":["a"],"q7":["30"],"q8":["28"],"q9":["17"],"q10":["49"],"q11":["26"],"q12":["80"],"q13":["c"],"q14":["b"],"q15":["32"]}'::jsonb from x;
insert into vocab_sets (title, subject, level, words)
select 'Everyday English — A1', 'English', 'A1', '[{"w":"family","uz":"oila","ru":"семья","ex":"I live with my family."},{"w":"friend","uz":"do''st","ru":"друг","ex":"She is my best friend."},{"w":"house","uz":"uy","ru":"дом","ex":"Our house is near the park."},{"w":"school","uz":"maktab","ru":"школа","ex":"I go to school by bus."},{"w":"teacher","uz":"o''qituvchi","ru":"учитель","ex":"Our teacher is very kind."},{"w":"book","uz":"kitob","ru":"книга","ex":"This book is interesting."},{"w":"water","uz":"suv","ru":"вода","ex":"Can I have some water, please?"},{"w":"bread","uz":"non","ru":"хлеб","ex":"We buy fresh bread every morning."},{"w":"apple","uz":"olma","ru":"яблоко","ex":"An apple a day keeps the doctor away."},{"w":"morning","uz":"ertalab","ru":"утро","ex":"I drink tea in the morning."},{"w":"evening","uz":"kechqurun","ru":"вечер","ex":"We watch TV in the evening."},{"w":"today","uz":"bugun","ru":"сегодня","ex":"Today is Monday."},{"w":"tomorrow","uz":"ertaga","ru":"завтра","ex":"See you tomorrow!"},{"w":"yesterday","uz":"kecha","ru":"вчера","ex":"I was at home yesterday."},{"w":"big","uz":"katta","ru":"большой","ex":"They have a big garden."},{"w":"small","uz":"kichik","ru":"маленький","ex":"My room is small but cosy."},{"w":"happy","uz":"baxtli","ru":"счастливый","ex":"I am happy to see you."},{"w":"hungry","uz":"och","ru":"голодный","ex":"I''m hungry. Let''s eat!"},{"w":"tired","uz":"charchagan","ru":"уставший","ex":"He is tired after work."},{"w":"beautiful","uz":"chiroyli","ru":"красивый","ex":"Samarkand is a beautiful city."},{"w":"to eat","uz":"yemoq","ru":"есть","ex":"We eat lunch at one o’clock."},{"w":"to drink","uz":"ichmoq","ru":"пить","ex":"Do you drink coffee?"},{"w":"to read","uz":"o''qimoq","ru":"читать","ex":"I like to read before bed."},{"w":"to write","uz":"yozmoq","ru":"писать","ex":"Please write your name here."},{"w":"to speak","uz":"gapirmoq","ru":"говорить","ex":"She can speak three languages."},{"w":"to buy","uz":"sotib olmoq","ru":"покупать","ex":"I want to buy a new phone."},{"w":"to help","uz":"yordam bermoq","ru":"помогать","ex":"Can you help me, please?"},{"w":"to open","uz":"ochmoq","ru":"открывать","ex":"Open your books, please."},{"w":"street","uz":"ko''cha","ru":"улица","ex":"The shop is on this street."},{"w":"money","uz":"pul","ru":"деньги","ex":"I don''t have much money."}]'::jsonb
where not exists (select 1 from vocab_sets where title = 'Everyday English — A1' and owner_id is null);
insert into vocab_sets (title, subject, level, words)
select 'Travel & City — A2', 'English', 'A2', '[{"w":"ticket","uz":"chipta","ru":"билет","ex":"I bought a train ticket to Tashkent."},{"w":"passport","uz":"pasport","ru":"паспорт","ex":"Don''t forget your passport!"},{"w":"luggage","uz":"yuk","ru":"багаж","ex":"My luggage is too heavy."},{"w":"airport","uz":"aeroport","ru":"аэропорт","ex":"We arrived at the airport early."},{"w":"station","uz":"bekat","ru":"вокзал","ex":"The station is ten minutes away."},{"w":"journey","uz":"sayohat","ru":"поездка","ex":"The journey took five hours."},{"w":"to book","uz":"band qilmoq","ru":"бронировать","ex":"I booked a hotel room online."},{"w":"to arrive","uz":"yetib kelmoq","ru":"прибывать","ex":"The bus arrives at 6 pm."},{"w":"to leave","uz":"jo''nab ketmoq","ru":"уезжать","ex":"Our train leaves at noon."},{"w":"delay","uz":"kechikish","ru":"задержка","ex":"There was a two-hour delay."},{"w":"map","uz":"xarita","ru":"карта","ex":"Can you show me on the map?"},{"w":"crossroads","uz":"chorraha","ru":"перекрёсток","ex":"Turn left at the crossroads."},{"w":"traffic","uz":"transport harakati","ru":"движение","ex":"The traffic is terrible today."},{"w":"to rent","uz":"ijaraga olmoq","ru":"арендовать","ex":"We rented a car for a week."},{"w":"receipt","uz":"chek","ru":"чек","ex":"Can I have a receipt, please?"},{"w":"change","uz":"qaytim","ru":"сдача","ex":"Keep the change."},{"w":"museum","uz":"muzey","ru":"музей","ex":"The museum is closed on Mondays."},{"w":"sightseeing","uz":"diqqatga sazovor joylarni ko‘rish","ru":"осмотр достопримечательностей","ex":"We went sightseeing in Bukhara."},{"w":"guide","uz":"gid","ru":"гид","ex":"Our guide spoke excellent English."},{"w":"souvenir","uz":"esdalik sovg‘a","ru":"сувенир","ex":"I bought a souvenir for my mum."},{"w":"crowded","uz":"gavjum","ru":"многолюдный","ex":"The bazaar is always crowded."},{"w":"quiet","uz":"tinch","ru":"тихий","ex":"The hotel is in a quiet street."},{"w":"expensive","uz":"qimmat","ru":"дорогой","ex":"Taxis are expensive here."},{"w":"cheap","uz":"arzon","ru":"дешёвый","ex":"The food was cheap and delicious."},{"w":"to get lost","uz":"adashib qolmoq","ru":"заблудиться","ex":"We got lost in the old town."},{"w":"directions","uz":"yo''l-yo''riq","ru":"указания (как пройти)","ex":"Could you give me directions?"},{"w":"abroad","uz":"chet elda","ru":"за границей","ex":"Have you ever been abroad?"},{"w":"weather forecast","uz":"ob-havo ma’lumoti","ru":"прогноз погоды","ex":"The forecast says it will rain."},{"w":"to pack","uz":"yig''ishtirmoq (jomadon)","ru":"собирать (чемодан)","ex":"I packed my bag last night."},{"w":"reservation","uz":"bron","ru":"бронь","ex":"I have a reservation for two nights."}]'::jsonb
where not exists (select 1 from vocab_sets where title = 'Travel & City — A2' and owner_id is null);
insert into vocab_sets (title, subject, level, words)
select 'IELTS Academic Words — Set 1', 'IELTS', 'B2–C1', '[{"w":"significant","uz":"muhim, sezilarli","ru":"значительный","ex":"There was a significant rise in prices."},{"w":"approach","uz":"yondashuv","ru":"подход","ex":"We need a new approach to this problem."},{"w":"benefit","uz":"foyda","ru":"польза, выгода","ex":"Exercise has many health benefits."},{"w":"consequence","uz":"oqibat","ru":"последствие","ex":"Pollution has serious consequences."},{"w":"contribute","uz":"hissa qo‘shmoq","ru":"вносить вклад","ex":"Tourism contributes to the economy."},{"w":"decline","uz":"kamaymoq","ru":"снижаться","ex":"The number of visitors declined in 2020."},{"w":"emphasis","uz":"urg‘u","ru":"акцент","ex":"The school puts emphasis on speaking."},{"w":"evidence","uz":"dalil","ru":"доказательство","ex":"There is no evidence for this claim."},{"w":"factor","uz":"omil","ru":"фактор","ex":"Cost is an important factor."},{"w":"fluctuate","uz":"o''zgarib turmoq","ru":"колебаться","ex":"Prices fluctuated throughout the year."},{"w":"impact","uz":"ta’sir","ru":"влияние","ex":"Technology has a huge impact on education."},{"w":"indicate","uz":"ko''rsatmoq","ru":"указывать","ex":"The figures indicate a steady increase."},{"w":"issue","uz":"muammo, masala","ru":"проблема, вопрос","ex":"Climate change is a global issue."},{"w":"maintain","uz":"saqlab qolmoq","ru":"поддерживать","ex":"It is hard to maintain a healthy diet."},{"w":"majority","uz":"ko''pchilik","ru":"большинство","ex":"The majority of students agreed."},{"w":"obtain","uz":"olmoq, erishmoq","ru":"получать","ex":"You must obtain a visa first."},{"w":"proportion","uz":"ulush","ru":"доля","ex":"A large proportion of people live in cities."},{"w":"rapid","uz":"tez","ru":"быстрый","ex":"The city saw rapid growth."},{"w":"reliable","uz":"ishonchli","ru":"надёжный","ex":"We need reliable data."},{"w":"require","uz":"talab qilmoq","ru":"требовать","ex":"This job requires good English."},{"w":"resource","uz":"resurs, manba","ru":"ресурс","ex":"Water is a precious resource."},{"w":"steady","uz":"barqaror","ru":"устойчивый","ex":"There was a steady increase in sales."},{"w":"substantial","uz":"katta, salmoqli","ru":"существенный","ex":"They received a substantial amount of money."},{"w":"sustainable","uz":"barqaror (uzoq muddatli)","ru":"устойчивый (экологичный)","ex":"We need sustainable sources of energy."},{"w":"trend","uz":"tendensiya","ru":"тенденция","ex":"The graph shows an upward trend."},{"w":"urban","uz":"shahar (shaharga oid)","ru":"городской","ex":"Urban areas are growing fast."},{"w":"whereas","uz":"holbuki","ru":"тогда как","ex":"Some people prefer cities, whereas others like villages."},{"w":"furthermore","uz":"bundan tashqari","ru":"кроме того","ex":"Furthermore, the plan is too expensive."},{"w":"however","uz":"biroq","ru":"однако","ex":"However, not everyone agrees."},{"w":"to sum up","uz":"xulosa qilib aytganda","ru":"подводя итог","ex":"To sum up, both sides have good arguments."}]'::jsonb
where not exists (select 1 from vocab_sets where title = 'IELTS Academic Words — Set 1' and owner_id is null);
insert into vocab_sets (title, subject, level, words)
select 'Русский — первые слова (A1)', 'Russian', 'A1', '[{"w":"здравствуйте","uz":"assalomu alaykum","en":"hello (formal)","ex":"Здравствуйте! Как дела?"},{"w":"спасибо","uz":"rahmat","en":"thank you","ex":"Спасибо за помощь!"},{"w":"пожалуйста","uz":"iltimos / marhamat","en":"please / you are welcome","ex":"Дайте, пожалуйста, воду."},{"w":"извините","uz":"kechirasiz","en":"excuse me / sorry","ex":"Извините, где метро?"},{"w":"да","uz":"ha","en":"yes","ex":"Да, я понимаю."},{"w":"нет","uz":"yo''q","en":"no","ex":"Нет, спасибо."},{"w":"мама","uz":"ona","en":"mother","ex":"Моя мама — врач."},{"w":"папа","uz":"ota","en":"father","ex":"Папа работает в банке."},{"w":"брат","uz":"aka / uka","en":"brother","ex":"У меня есть брат."},{"w":"сестра","uz":"opa / singil","en":"sister","ex":"Моя сестра учится в школе."},{"w":"друг","uz":"do''st","en":"friend","ex":"Это мой друг Азиз."},{"w":"дом","uz":"uy","en":"house","ex":"Наш дом большой."},{"w":"работа","uz":"ish","en":"work","ex":"Я иду на работу."},{"w":"учёба","uz":"o''qish","en":"study","ex":"Учёба — это важно."},{"w":"вода","uz":"suv","en":"water","ex":"Я пью воду."},{"w":"хлеб","uz":"non","en":"bread","ex":"Купи хлеб, пожалуйста."},{"w":"чай","uz":"choy","en":"tea","ex":"Хотите чай?"},{"w":"сегодня","uz":"bugun","en":"today","ex":"Сегодня понедельник."},{"w":"завтра","uz":"ertaga","en":"tomorrow","ex":"До завтра!"},{"w":"вчера","uz":"kecha","en":"yesterday","ex":"Вчера было холодно."},{"w":"хорошо","uz":"yaxshi","en":"good / well","ex":"Всё хорошо."},{"w":"плохо","uz":"yomon","en":"bad / badly","ex":"Мне плохо."},{"w":"большой","uz":"katta","en":"big","ex":"Это большой город."},{"w":"маленький","uz":"kichik","en":"small","ex":"У меня маленькая комната."},{"w":"говорить","uz":"gapirmoq","en":"to speak","ex":"Я говорю по-русски."},{"w":"понимать","uz":"tushunmoq","en":"to understand","ex":"Я не понимаю."},{"w":"читать","uz":"o''qimoq","en":"to read","ex":"Я люблю читать."},{"w":"писать","uz":"yozmoq","en":"to write","ex":"Напишите ваше имя."},{"w":"знать","uz":"bilmoq","en":"to know","ex":"Я знаю этот адрес."},{"w":"хотеть","uz":"xohlamoq","en":"to want","ex":"Я хочу кофе."}]'::jsonb
where not exists (select 1 from vocab_sets where title = 'Русский — первые слова (A1)' and owner_id is null);
insert into library_items (title, kind, subject, level, lang, url, description)
select 'BBC Learning English — 6 Minute English', 'link', 'English', 'B1–C1', 'en', 'https://www.bbc.co.uk/learningenglish/english/features/6-minute-english', 'Short podcasts with transcripts and new vocabulary.'
where not exists (select 1 from library_items where title = 'BBC Learning English — 6 Minute English');
insert into library_items (title, kind, subject, level, lang, url, description)
select 'British Council — LearnEnglish', 'link', 'English', 'A1–C1', 'en', 'https://learnenglish.britishcouncil.org/', 'Free grammar, vocabulary, listening and reading practice.'
where not exists (select 1 from library_items where title = 'British Council — LearnEnglish');
insert into library_items (title, kind, subject, level, lang, url, description)
select 'IELTS — official sample test questions', 'link', 'IELTS', 'Band 5–9', 'en', 'https://www.ielts.org/for-test-takers/sample-test-questions', 'Sample questions for all four parts of the IELTS test.'
where not exists (select 1 from library_items where title = 'IELTS — official sample test questions');
insert into library_items (title, kind, subject, level, lang, url, description)
select 'Khan Academy — Math', 'link', 'Math', '5–11-sinf', 'en', 'https://www.khanacademy.org/math', 'Free video lessons and exercises for school mathematics.'
where not exists (select 1 from library_items where title = 'Khan Academy — Math');

-- ---------- check ----------
select (select count(*) from exams) as exams, (select count(*) from vocab_sets where owner_id is null) as word_sets,
       (select count(*) from library_items) as library_items,
       (select count(*) from profiles where role = 'student' and active) as active_students;
