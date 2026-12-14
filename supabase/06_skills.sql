-- =====================================================================
-- 06_skills.sql — skill scores for the "Progress" tab
-- Run once in Supabase → SQL Editor → New query → paste → Run. Safe to run again.
-- (Needs schema.sql, 02_rewards.sql and 03_learning.sql first.)
--
-- 1) skill_marks: scores 0–100 for listening, reading, writing, speaking, vocabulary,
--    grammar, pronunciation. Teachers add them from a student's Progress page;
--    the app adds them automatically after word practice and "Say it".
-- 2) Mock exams now remember the score of every section (Reading, Listening, Grammar…),
--    so each section feeds the matching skill.
-- =====================================================================

create table if not exists skill_marks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles (id) on delete cascade,
  skill text not null check (skill in ('listening', 'reading', 'writing', 'speaking', 'vocabulary', 'grammar', 'pronunciation')),
  score numeric(5, 1) not null check (score between 0 and 100),
  source text not null default 'practice',      -- teacher | words | practice | test
  title text,
  taken_on date not null default current_date,
  created_by uuid references profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists skill_marks_student on skill_marks (student_id, created_at desc);
alter table skill_marks enable row level security;

drop policy if exists skill_read on skill_marks;
create policy skill_read on skill_marks for select to authenticated using (can_see_student(student_id) or is_staff());
drop policy if exists skill_add on skill_marks;
create policy skill_add on skill_marks for insert to authenticated
  with check ((student_id = auth.uid() and source <> 'teacher' and is_active()) or is_staff());
drop policy if exists skill_staff on skill_marks;
create policy skill_staff on skill_marks for delete to authenticated using (is_staff());

-- mock exams: same grading as before, plus a score for every section
create or replace function submit_exam(e uuid, ans jsonb, started timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ex exams; k jsonb; sec jsonb; qq jsonb; ok boolean; sc int := 0; mx int := 0; res jsonb := '{}'; a exam_attempts; pct int;
        secs jsonb := '{}'; ss int; sm int; n int := 0; nm text;
begin
  if my_role() is distinct from 'student' then raise exception 'Only students can take exams'; end if;
  select * into ex from exams where id = e and published and (group_id is null or in_group(group_id));
  if not found then raise exception 'Exam not available'; end if;
  select answers into k from exam_keys where exam_id = e;
  for sec in select * from jsonb_array_elements(ex.content->'sections') loop
    n := n + 1; ss := 0; sm := 0;
    for qq in select * from jsonb_array_elements(coalesce(sec->'questions', '[]')) loop
      mx := mx + 1; sm := sm + 1;
      ok := exists (select 1 from jsonb_array_elements_text(coalesce(k->(qq->>'id'), '[]')) v where norm_answer(v) = norm_answer(ans->>(qq->>'id')));
      if ok then sc := sc + 1; ss := ss + 1; end if;
      res := res || jsonb_build_object(qq->>'id', ok);
    end loop;
    nm := coalesce(nullif(btrim(sec->>'title'), ''), 'Part ' || n);
    if sm > 0 then secs := secs || jsonb_build_object(nm, jsonb_build_object('s', ss, 'm', sm)); end if;
  end loop;
  insert into exam_attempts (exam_id, student_id, answers, score, max_score, started_at, finished_at)
  values (e, auth.uid(), coalesce(ans, '{}'), sc, mx, coalesce(started, now()), now()) returning * into a;
  pct := case when mx > 0 then round(100.0 * sc / mx) else 0 end;
  insert into test_results (student_id, group_id, title, score, max_score, taken_on, kind, details)
  values (auth.uid(), ex.group_id, 'Mock: ' || ex.title, sc, mx, today_tk(), 'mock',
          jsonb_build_object('attempt', a.id, 'percent', pct, 'subject', ex.subject, 'sections', secs));
  perform practice_done('exam');
  return jsonb_build_object('attempt', a.id, 'score', sc, 'max', mx, 'percent', pct, 'results', res,
                            'key', case when ex.show_answers then k else null end);
end $$;

select 'skills ready' as status, (select count(*) from skill_marks) as skill_marks;
