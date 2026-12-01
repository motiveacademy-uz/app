-- =====================================================================
--  MOTIVE ACADEMY — REWARD SYSTEM (from "SchoolUp Reward System Guide")
--  Run ONCE in Supabase → SQL Editor → New query → paste all → Run.
--  Needs schema.sql to have been run before. Running it again is safe.
--
--  What it does
--  • Points are added automatically: lesson on time +20, active
--    participation +5, homework done fully +15, perfect week +50,
--    perfect month +150, monthly test 70%+ +70 (best in group +100),
--    referral +200, birthday +100, level passed +250, paying on the
--    1st–5th +50. Late or absent = 0.
--  • 100 points = 1 coin (automatic). Coins are spent in the shop.
--  • Points and coins students already have are kept exactly as they are.
--  • New prize shop from the guide, with the guard rails: 1 discount a
--    month, skip-homework once a month, manager approval where the guide
--    asks for it, and a 4 000 000 so'm monthly prize budget.
-- =====================================================================

-- ---------- settings ----------
create table if not exists app_settings (
  key text primary key,
  value numeric not null,
  label text
);
insert into app_settings (key, value, label) values
  ('points_per_coin', 100, 'Points for 1 coin'),
  ('prize_budget_month', 4000000, 'Monthly prize budget (so''m)'),
  ('coin_value', 2500, '1 coin in so''m')
on conflict (key) do nothing;
alter table app_settings enable row level security;
drop policy if exists read_app_settings on app_settings;
create policy read_app_settings on app_settings for select to authenticated using (is_active());
drop policy if exists admin_app_settings on app_settings;
create policy admin_app_settings on app_settings for all to authenticated using (is_admin()) with check (is_admin());

-- ---------- new columns ----------
alter table points_ledger add column if not exists converts boolean not null default true;
alter table profiles      add column if not exists birth_date date;
alter table profiles      add column if not exists referred_by uuid references profiles (id) on delete set null;
alter table profiles      add column if not exists vip boolean not null default false;
alter table attendance    add column if not exists participated boolean not null default false;
alter table homework_done add column if not exists status text not null default 'submitted';
alter table homework_done add column if not exists checked_by uuid references profiles (id);
alter table homework_done add column if not exists checked_at timestamptz;
alter table test_results  add column if not exists kind text not null default 'test';
alter table points_rules  add column if not exists sort int not null default 100;
alter table shop_items    add column if not exists cost_sums numeric(14, 0);
alter table shop_items    add column if not exists needs_approval boolean not null default false;
alter table shop_items    add column if not exists per_month int;
alter table shop_items    add column if not exists note text;
alter table shop_items    add column if not exists effect text;
alter table shop_items    add column if not exists sort int not null default 100;
alter table orders        add column if not exists cost_sums numeric(14, 0);
alter table orders        add column if not exists approved_by uuid references profiles (id);

-- Points & coins people already have stay exactly as they are: older rows already
-- carry their own coins, so they are NOT converted again (only once, on first install).
do $$ begin
  if not exists (select 1 from app_settings where key = 'rewards_v2_installed') then
    update points_ledger set converts = false;
    insert into app_settings (key, value, label) values ('rewards_v2_installed', 1, 'internal');
    -- rewards count from today on; old lessons and payments (e.g. imported from the CRM) give no new points
    insert into app_settings (key, value, label) values ('rewards_since', extract(epoch from now()), 'internal: start of the reward system')
    on conflict (key) do nothing;
  end if;
end $$;

-- allowed values
alter table homework_done drop constraint if exists homework_done_status_check;
alter table homework_done add constraint homework_done_status_check check (status in ('submitted', 'full', 'partial'));
alter table test_results drop constraint if exists test_results_kind_check;
alter table test_results add constraint test_results_kind_check check (kind in ('test', 'monthly'));
alter table shop_items drop constraint if exists shop_items_category_check;
alter table shop_items add constraint shop_items_category_check
  check (category in ('Snacks', 'Books', 'Merch', 'Gadgets', 'Discounts', 'Experiences', 'Study', 'Rewards'));
alter table orders drop constraint if exists orders_status_check;
alter table orders add constraint orders_status_check check (status in ('pending', 'new', 'handed', 'cancelled'));

-- ---------- the rules (points only; coins come from 100 points = 1 coin) ----------
insert into points_rules (key, points, coins, label, sort) values
  ('attendance_present', 20, 0, 'Attend a lesson on time', 1),
  ('participation',       5, 0, 'Active participation in the lesson', 2),
  ('homework_full',      15, 0, 'Homework completed fully', 3),
  ('perfect_week',       50, 0, 'Perfect week (no absences)', 4),
  ('perfect_month',     150, 0, 'Perfect month (all lessons and all homework)', 5),
  ('monthly_test',       70, 0, 'Monthly test 70% or higher', 6),
  ('monthly_test_top',  100, 0, 'Best monthly test score in the group (70%+)', 7),
  ('early_payment',      50, 0, 'Pay between the 1st and 5th of the month', 8),
  ('referral',          200, 0, 'Bring a friend who enrolls and pays', 9),
  ('birthday',          100, 0, 'Birthday bonus', 10),
  ('level_passed',      250, 0, 'Level passed', 11),
  ('event_attended',     20, 0, 'Take part in an event', 12),
  ('attendance_late',     0, 0, 'Late (after the lesson starts)', 20)
on conflict (key) do update set points = excluded.points, coins = excluded.coins, label = excluded.label, sort = excluded.sort;
delete from points_rules where key in ('homework_on_time', 'homework_late');

-- ---------- core helpers ----------
create or replace function setting(k text) returns numeric
language sql stable security definer set search_path = public as $$
  select value from app_settings where key = k
$$;

-- award / update one reward row. Rows from before this update are never rewritten.
create or replace function rewards_start() returns date
language sql stable security definer set search_path = public as $$
  select coalesce((to_timestamp(setting('rewards_since')) at time zone 'Asia/Tashkent')::date, current_date)
$$;

create or replace function award(s uuid, k text, rtype text, rid text, reason text, p_override int default null, c_override int default null)
returns void language plpgsql security definer set search_path = public as $$
declare r record; p int; c int;
begin
  select * into r from rule(k);
  p := coalesce(p_override, r.p); c := coalesce(c_override, r.c);
  if coalesce(p, 0) = 0 and coalesce(c, 0) = 0 then
    delete from points_ledger where ref_type = rtype and ref_id = rid and student_id = s and converts;
    return;
  end if;
  insert into points_ledger (student_id, points, coins, reason, ref_type, ref_id, converts)
  values (s, p, c, reason, rtype, rid, true)
  on conflict (ref_type, ref_id, student_id)
  do update set points = excluded.points, coins = excluded.coins, reason = excluded.reason
  where points_ledger.converts;
end $$;

create or replace function unaward(s uuid, rtype text, rid text) returns void
language sql security definer set search_path = public as $$
  delete from points_ledger where ref_type = rtype and ref_id = rid and student_id = s and converts
$$;

create or replace function coins_of(s uuid) returns int
language sql stable security definer set search_path = public as $$
  select (coalesce(sum(coins), 0)
        + floor(coalesce(sum(points) filter (where converts), 0) / coalesce(setting('points_per_coin'), 100)))::int
  from points_ledger where student_id = s
$$;

drop function if exists balance(uuid);
create function balance(s uuid default auth.uid())
returns table (points int, coins int, next_coin int)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.points), 0)::int,
         coins_of(s),
         (coalesce(setting('points_per_coin'), 100)
          - mod(coalesce(sum(l.points) filter (where l.converts), 0)::numeric, coalesce(setting('points_per_coin'), 100)))::int
  from points_ledger l
  where l.student_id = s and can_see_student(s)
$$;

-- rows written by anything else (e.g. points copied over by the CRM sync) already carry their
-- own coins, so they never turn into extra coins
create or replace function ledger_guard() returns trigger
language plpgsql as $$
begin
  if new.ref_type is null or new.ref_type not in ('attendance', 'participation', 'homework', 'monthly_test', 'early_payment',
     'referral', 'birthday', 'level', 'perfect_week', 'perfect_month', 'event', 'bonus') then
    new.converts := false;
  end if;
  return new;
end $$;
drop trigger if exists trg_ledger_guard on points_ledger;
create trigger trg_ledger_guard before insert on points_ledger
  for each row execute function ledger_guard();

-- ---------- automatic awards ----------
-- lessons: on time +20, participation +5 (late or absent: nothing)
create or replace function on_attendance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.lesson_date, old.lesson_date) < rewards_start() then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    perform unaward(old.student_id, 'attendance', old.id::text);
    perform unaward(old.student_id, 'participation', old.id::text);
    return old;
  end if;
  if new.status = 'present' then
    perform award(new.student_id, 'attendance_present', 'attendance', new.id::text, 'Lesson attended on time');
  elsif new.status = 'late' then
    perform award(new.student_id, 'attendance_late', 'attendance', new.id::text, 'Lesson attended (late)');
  else
    perform unaward(new.student_id, 'attendance', new.id::text);
  end if;
  if new.participated and new.status <> 'absent' then
    perform award(new.student_id, 'participation', 'participation', new.id::text, 'Active participation');
  else
    perform unaward(new.student_id, 'participation', new.id::text);
  end if;
  return new;
end $$;
drop trigger if exists trg_attendance on attendance;
create trigger trg_attendance after insert or update or delete on attendance
  for each row execute function on_attendance();

-- homework: +15 only when the teacher marks it "done fully"
create or replace function on_homework_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform unaward(old.student_id, 'homework', old.homework_id::text);
    return old;
  end if;
  if new.status = 'full' then
    perform award(new.student_id, 'homework_full', 'homework', new.homework_id::text, 'Homework completed fully');
  else
    perform unaward(new.student_id, 'homework', new.homework_id::text);
  end if;
  return new;
end $$;
drop trigger if exists trg_homework_done on homework_done;
create trigger trg_homework_done after insert or update or delete on homework_done
  for each row execute function on_homework_done();

-- monthly test: 70%+ → +70, best score in the group (and 70%+) → +100
create or replace function recompute_monthly_test(g uuid, ttl text) returns void
language plpgsql security definer set search_path = public as $$
declare rid text := coalesce(g::text, '-') || '|' || ttl;
begin
  delete from points_ledger where ref_type = 'monthly_test' and ref_id = rid and converts;
  with r as (
    select student_id, max(score / nullif(max_score, 0)) as pct
    from test_results where group_id is not distinct from g and title = ttl and kind = 'monthly'
      and taken_on >= rewards_start()
    group by student_id
  ), top as (select max(pct) as m from r)
  insert into points_ledger (student_id, points, coins, reason, ref_type, ref_id, converts)
  select r.student_id,
         case when r.pct >= top.m then (select points from points_rules where key = 'monthly_test_top')
              else (select points from points_rules where key = 'monthly_test') end,
         0,
         case when r.pct >= top.m then 'Best monthly test score: ' else 'Monthly test 70%+: ' end || ttl,
         'monthly_test', rid, true
  from r, top where r.pct >= 0.7
  on conflict (ref_type, ref_id, student_id) do nothing;
end $$;

create or replace function on_test_result() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.kind = 'monthly' then perform recompute_monthly_test(old.group_id, old.title); end if;
  if tg_op in ('INSERT', 'UPDATE') and new.kind = 'monthly' then perform recompute_monthly_test(new.group_id, new.title); end if;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_test_result on test_results;
create trigger trg_test_result after insert or update or delete on test_results
  for each row execute function on_test_result();

-- payments: paid by the 5th → +50 (once a month); referred friend's first payment → +200 to the friend who referred
create or replace function on_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare key text; ok boolean; ref uuid;
begin
  if tg_op = 'DELETE' then return old; end if;
  if new.month < date_trunc('month', rewards_start()) then return new; end if;
  key := to_char(new.month, 'YYYY-MM');
  select exists (
    select 1 from payments p
    where p.student_id = new.student_id and p.month = new.month and p.status = 'paid' and p.paid_at is not null
      and (p.paid_at at time zone 'Asia/Tashkent')::date <= (date_trunc('month', p.month) + interval '4 days')::date
  ) into ok;
  if ok then perform award(new.student_id, 'early_payment', 'early_payment', key, 'Paid on time (1st–5th)');
  else perform unaward(new.student_id, 'early_payment', key); end if;

  if new.status = 'paid' then
    select referred_by into ref from profiles where id = new.student_id;
    if ref is not null then
      perform award(ref, 'referral', 'referral', new.student_id::text,
                    'Friend joined: ' || coalesce((select full_name from profiles where id = new.student_id), ''));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_payment on payments;
create trigger trg_payment after insert or update on payments
  for each row execute function on_payment();

-- level passed (+250): the student's teacher or an admin confirms
create or replace function award_level(s uuid, level text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (teaches_student(s) or is_admin()) then raise exception 'Not allowed'; end if;
  perform award(s, 'level_passed', 'level', lower(trim(level)), 'Level passed: ' || trim(level));
end $$;

-- ---------- daily jobs: birthdays, perfect week, perfect month ----------
create or replace function run_reward_jobs() returns text
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Tashkent')::date;
        m0 date; m1 date; nb int := 0; nw int := 0; nm int := 0;
begin
  -- birthdays (29 Feb → 28 Feb in other years)
  with b as (
    select id from profiles
    where role = 'student' and active and birth_date is not null
      and (to_char(birth_date, 'MM-DD') = to_char(today, 'MM-DD')
           or (to_char(birth_date, 'MM-DD') = '02-29' and to_char(today, 'MM-DD') = '02-28'
               and not (extract(year from today)::int % 4 = 0)))
  ), ins as (
    insert into points_ledger (student_id, points, coins, reason, ref_type, ref_id, converts)
    select b.id, (select points from points_rules where key = 'birthday'), 0, 'Happy birthday!', 'birthday', extract(year from today)::text, true
    from b where (select points from points_rules where key = 'birthday') > 0
    on conflict (ref_type, ref_id, student_id) do nothing returning 1
  ) select count(*) into nb from ins;

  -- perfect weeks: the last three finished weeks (Mon–Sun)
  create temp table if not exists _pw (student_id uuid, wk date, ok boolean) on commit drop;
  delete from _pw;
  insert into _pw
  with weeks as (
    select g::date as wk
    from generate_series(date_trunc('week', today) - interval '21 days', date_trunc('week', today) - interval '7 days', interval '7 days') g
    where g::date >= rewards_start()
  ), sess as (
    select distinct m.student_id, w.wk, a.group_id, a.lesson_date
    from weeks w
    join attendance a on a.lesson_date >= w.wk and a.lesson_date < w.wk + 7
    join group_members m on m.group_id = a.group_id and a.lesson_date >= m.joined_on
    join profiles p on p.id = m.student_id and p.active and p.role = 'student'
  )
  select s.student_id, s.wk,
         bool_and(exists (select 1 from attendance x where x.group_id = s.group_id and x.student_id = s.student_id
                          and x.lesson_date = s.lesson_date and x.status <> 'absent'))
  from sess s group by s.student_id, s.wk;

  delete from points_ledger l using _pw
  where l.ref_type = 'perfect_week' and l.ref_id = _pw.wk::text and l.student_id = _pw.student_id and not _pw.ok and l.converts;
  with ins as (
    insert into points_ledger (student_id, points, coins, reason, ref_type, ref_id, converts)
    select student_id, (select points from points_rules where key = 'perfect_week'), 0,
           'Perfect week from ' || to_char(wk, 'DD.MM'), 'perfect_week', wk::text, true
    from _pw where ok and (select points from points_rules where key = 'perfect_week') > 0
    on conflict (ref_type, ref_id, student_id) do nothing returning 1
  ) select count(*) into nw from ins;

  -- perfect month: last month — every lesson attended and every homework done fully
  m0 := (date_trunc('month', today) - interval '1 month')::date;
  m1 := date_trunc('month', today)::date;
  if m0 < rewards_start() then m0 := m1; end if;   -- only whole months inside the reward system
  create temp table if not exists _pm (student_id uuid, ok boolean) on commit drop;
  delete from _pm;
  insert into _pm
  with sess as (
    select distinct m.student_id, a.group_id, a.lesson_date
    from attendance a
    join group_members m on m.group_id = a.group_id and a.lesson_date >= m.joined_on
    join profiles p on p.id = m.student_id and p.active and p.role = 'student'
    where a.lesson_date >= m0 and a.lesson_date < m1
  ), att as (
    select s.student_id,
           bool_and(exists (select 1 from attendance x where x.group_id = s.group_id and x.student_id = s.student_id
                            and x.lesson_date = s.lesson_date and x.status <> 'absent')) as ok
    from sess s group by s.student_id
  ), hw as (
    select m.student_id,
           bool_and(exists (select 1 from homework_done d where d.homework_id = h.id and d.student_id = m.student_id and d.status = 'full')) as ok
    from homework h join group_members m on m.group_id = h.group_id
    where h.due_at >= m0 and h.due_at < m1
    group by m.student_id
  )
  select att.student_id, att.ok and coalesce(hw.ok, true) from att left join hw using (student_id);

  delete from points_ledger l using _pm
  where l.ref_type = 'perfect_month' and l.ref_id = to_char(m0, 'YYYY-MM') and l.student_id = _pm.student_id and not _pm.ok and l.converts;
  with ins as (
    insert into points_ledger (student_id, points, coins, reason, ref_type, ref_id, converts)
    select student_id, (select points from points_rules where key = 'perfect_month'), 0,
           'Perfect month: ' || to_char(m0, 'MM.YYYY'), 'perfect_month', to_char(m0, 'YYYY-MM'), true
    from _pm where ok and (select points from points_rules where key = 'perfect_month') > 0
    on conflict (ref_type, ref_id, student_id) do nothing returning 1
  ) select count(*) into nm from ins;

  return format('birthdays %s, perfect weeks %s, perfect months %s', nb, nw, nm);
end $$;

-- ---------- shop ----------
create or replace function buy_item(item uuid)
returns orders
language plpgsql security definer set search_path = public as $$
declare it shop_items; have int; o orders; m0 timestamptz; spent numeric; cost numeric;
begin
  if my_role() is distinct from 'student' then raise exception 'Only students can buy'; end if;
  perform 1 from profiles where id = auth.uid() for update;           -- one purchase at a time per student
  select * into it from shop_items where id = item and active for update;
  if not found then raise exception 'Item not available'; end if;
  if it.stock is not null and it.stock <= 0 then raise exception 'Out of stock'; end if;
  have := coins_of(auth.uid());
  if have < it.price then raise exception 'Not enough coins'; end if;
  m0 := date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent';
  if it.per_month is not null and (select count(*) from orders where student_id = auth.uid() and item_id = it.id
                                   and status <> 'cancelled' and created_at >= m0) >= it.per_month then
    raise exception 'Monthly limit for this item reached';
  end if;
  if it.category = 'Discounts' and exists (select 1 from orders o2 join shop_items i on i.id = o2.item_id
      where o2.student_id = auth.uid() and i.category = 'Discounts' and o2.status <> 'cancelled' and o2.created_at >= m0) then
    raise exception 'Only one discount per month';
  end if;
  cost := it.cost_sums;
  if cost is not null and not it.needs_approval then
    select coalesce(sum(cost_sums), 0) into spent from orders where status <> 'cancelled' and created_at >= m0;
    if spent + cost > coalesce(setting('prize_budget_month'), 4000000) then
      raise exception 'The prize budget for this month is used up. Please try again next month.';
    end if;
  end if;
  insert into orders (student_id, item_id, price, code, status, cost_sums)
  values (auth.uid(), it.id, it.price, 'MA-' || upper(substr(md5(random()::text), 1, 5)),
          case when it.needs_approval then 'pending' else 'new' end, cost)
  returning * into o;
  insert into points_ledger (student_id, points, coins, reason, ref_type, ref_id, converts)
  values (auth.uid(), 0, -it.price, 'Shop: ' || it.name, 'order', o.id::text, false);
  if it.stock is not null then update shop_items set stock = stock - 1 where id = it.id; end if;
  if it.effect = 'vip' and o.status = 'new' then update profiles set vip = true where id = auth.uid(); end if;
  return o;
end $$;

create or replace function on_order_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare eff text;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    delete from points_ledger where ref_type = 'order' and ref_id = new.id::text;
    update shop_items set stock = stock + 1 where id = new.item_id and stock is not null;
  end if;
  if old.status = 'pending' and new.status in ('new', 'handed') then
    select effect into eff from shop_items where id = new.item_id;
    if eff = 'vip' then update profiles set vip = true where id = new.student_id; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_order_update on orders;
create trigger trg_order_update after update on orders
  for each row execute function on_order_update();

-- prize budget used this month (for the admin dashboard)
create or replace function prize_budget() returns table (used numeric, budget numeric)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(cost_sums), 0), coalesce(setting('prize_budget_month'), 4000000)
  from orders where status <> 'cancelled'
    and created_at >= date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent'
    and is_admin()
$$;

-- ---------- Student of the Month (wall of fame) ----------
create table if not exists monthly_awards (
  id uuid primary key default gen_random_uuid(),
  month date not null,
  student_id uuid not null references profiles (id) on delete cascade,
  group_id uuid references groups (id) on delete cascade,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  unique (month, group_id)
);
alter table monthly_awards enable row level security;
drop policy if exists ma_read on monthly_awards;
create policy ma_read on monthly_awards for select to authenticated using (is_active());
drop policy if exists ma_write on monthly_awards;
create policy ma_write on monthly_awards for all to authenticated
  using (teaches_group(group_id) or is_admin()) with check (teaches_group(group_id) or is_admin());

create or replace function wall_of_fame(m date default null)
returns table (month date, student_id uuid, full_name text, group_name text)
language sql stable security definer set search_path = public as $$
  select a.month, a.student_id, p.full_name, g.name
  from monthly_awards a join profiles p on p.id = a.student_id left join groups g on g.id = a.group_id
  where is_active() and a.month = coalesce(m, date_trunc('month', now() at time zone 'Asia/Tashkent')::date)
  order by g.name
$$;

-- ---------- rankings now also show the VIP badge ----------
drop function if exists ranking(text, text, uuid);
create function ranking(scope text, period text default 'month', who uuid default null)
returns table (place int, student_id uuid, full_name text, points int, is_me boolean, vip boolean)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := coalesce(who, auth.uid()); since timestamptz;
begin
  if not can_see_student(me) then return; end if;
  since := case period when 'week' then now() - interval '7 days'
                       when 'month' then date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent'
                       else '-infinity'::timestamptz end;
  return query
  with pool as (
    select distinct p.id from profiles p
    where p.role = 'student' and p.active and (
      (scope = 'group' and p.id in (select m2.student_id from group_members m1 join group_members m2 on m1.group_id = m2.group_id where m1.student_id = me))
      or (scope = 'branch' and p.branch_id = (select branch_id from profiles where id = me))
      or (scope = 'course' and p.id in (
            select m.student_id from group_members m join groups g on g.id = m.group_id
            where g.course_id in (select g2.course_id from group_members m2 join groups g2 on g2.id = m2.group_id where m2.student_id = me)))
    )
  ), totals as (
    select pool.id, coalesce(sum(l.points) filter (where l.created_at >= since), 0)::int as pts
    from pool left join points_ledger l on l.student_id = pool.id
    group by pool.id
  )
  select (rank() over (order by t.pts desc))::int, t.id, pr.full_name, t.pts, t.id = me, pr.vip
  from totals t join profiles pr on pr.id = t.id
  order by 1, pr.full_name
  limit 100;
end $$;

-- ---------- security rules for the new teacher actions ----------
-- students mark homework as "submitted"; teachers/admins check it (full / partial)
drop policy if exists hwd_insert on homework_done;
create policy hwd_insert on homework_done for insert to authenticated
  with check (student_id = auth.uid() and is_active() and status = 'submitted'
              and exists (select 1 from homework h where h.id = homework_id and in_group(h.group_id)));
drop policy if exists hwd_delete on homework_done;
create policy hwd_delete on homework_done for delete to authenticated
  using ((student_id = auth.uid() and status = 'submitted') or is_admin());
drop policy if exists hwd_teacher on homework_done;
create policy hwd_teacher on homework_done for all to authenticated
  using (exists (select 1 from homework h where h.id = homework_id and (teaches_group(h.group_id) or is_admin())))
  with check (exists (select 1 from homework h where h.id = homework_id and (teaches_group(h.group_id) or is_admin())));

grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function balance(uuid), ranking(text, text, uuid), buy_item(uuid), award_level(uuid, text),
  run_reward_jobs(), prize_budget(), wall_of_fame(date) to authenticated;
revoke execute on function run_reward_jobs() from anon;
revoke execute on function award(uuid, text, text, text, text, int, int) from public, anon, authenticated;
revoke execute on function unaward(uuid, text, text) from public, anon, authenticated;
revoke execute on function coins_of(uuid) from public, anon, authenticated;
revoke execute on function recompute_monthly_test(uuid, text) from public, anon, authenticated;

-- ---------- prize shop from the guide ----------
-- the old sample items are hidden (kept for past orders)
update shop_items set active = false
where name in ('Motive Academy notebook', 'Pen & highlighter set', 'Free IELTS mock exam', 'Extra speaking session',
               'Water bottle', 'Motive Academy T-shirt', 'Motive Academy hoodie', '10% off next month');

insert into shop_items (name, category, price, cost_sums, needs_approval, per_month, note, effect, sort)
select v.* from (values
  ('Gummy bears / candy pack', 'Snacks', 2, 5000, false, null::int, null, null, 1),
  ('Popcorn pack', 'Snacks', 2, 5000, false, null, null, null, 2),
  ('Croissant or pastry', 'Snacks', 2, 7000, false, null, null, null, 3),
  ('Pepsi / Coca-Cola 0.5 l', 'Snacks', 3, 8000, false, null, null, null, 4),
  ('Chocolate bar (KitKat, Snickers…)', 'Snacks', 3, 8000, false, null, null, null, 5),
  ('Chips (Lay''s small)', 'Snacks', 3, 8000, false, null, null, null, 6),
  ('Ice cream', 'Snacks', 4, 10000, false, null, null, null, 7),
  ('Energy drink (Burn / Adrenaline Rush)', 'Snacks', 6, 15000, false, null, null, null, 8),
  ('Oreo 100 g', 'Snacks', 6, 14000, false, null, null, null, 9),
  ('Alpen Gold', 'Snacks', 6, 15000, false, null, null, null, 10),
  ('Milkshake or smoothie', 'Snacks', 8, 20000, false, null, null, null, 11),
  ('Essential 2,500 words', 'Books', 7, 15000, false, null, null, null, 20),
  ('1984 — George Orwell', 'Books', 10, 20000, false, null, null, null, 21),
  ('Animal Farm — George Orwell', 'Books', 10, 20000, false, null, null, null, 22),
  ('Atomic Habits — James Clear', 'Books', 10, 20000, false, null, null, null, 23),
  ('Grammar in Use — Murphy', 'Books', 15, 30000, false, null, null, null, 24),
  ('The Alchemist — Paulo Coelho', 'Books', 15, 30000, false, null, null, null, 25),
  ('The Little Prince', 'Books', 15, 30000, false, null, null, null, 26),
  ('Navigate (A1–B2 level)', 'Books', 30, 60000, false, null, null, null, 27),
  ('Surrounded by Idiots — Thomas Erikson', 'Books', 30, 60000, false, null, null, null, 28),
  ('Harry Potter (any book)', 'Books', 30, 60000, false, null, null, null, 29),
  ('Rich Dad Poor Dad — Kiyosaki', 'Books', 30, 60000, false, null, null, null, 30),
  ('Branded pen', 'Merch', 3, 5000, false, null, null, null, 40),
  ('Sticker pack (logo + English phrases)', 'Merch', 3, 7500, false, null, null, null, 41),
  ('Lanyard with card holder', 'Merch', 5, 12500, false, null, null, null, 42),
  ('Branded mug', 'Merch', 15, 40000, false, null, null, null, 43),
  ('Branded water bottle', 'Merch', 18, 45000, false, null, null, null, 44),
  ('Branded notebook / planner', 'Merch', 20, 50000, false, null, null, null, 45),
  ('Tote bag with center logo', 'Merch', 20, 50000, false, null, null, null, 46),
  ('Cap / snapback with logo', 'Merch', 20, 35000, false, null, null, null, 47),
  ('Center T-shirt', 'Merch', 35, 85000, false, null, null, null, 48),
  ('Center hoodie', 'Merch', 45, 100000, false, null, null, null, 49),
  ('Phone stand / ring holder', 'Gadgets', 5, 10000, false, null, null, null, 60),
  ('Wired earphones', 'Gadgets', 30, 60000, false, null, null, null, 61),
  ('Smart watch', 'Gadgets', 40, 150000, false, null, null, null, 62),
  ('Power bank (20,000 mAh)', 'Gadgets', 50, 130000, false, null, null, null, 63),
  ('Bluetooth mini speaker', 'Gadgets', 65, 162500, false, null, null, null, 64),
  ('Wireless earbuds (basic)', 'Gadgets', 70, 150000, false, null, null, null, 65),
  ('Samsung Galaxy Tab', 'Gadgets', 350, 2000000, true, null, 'Manager approval', null, 66),
  ('Samsung Galaxy A56', 'Gadgets', 500, 4800000, true, null, 'Manager approval', null, 67),
  ('iPhone 17 Pro Max', 'Gadgets', 1200, 20000000, true, null, 'Manager approval', null, 68),
  ('25% off next month''s fee', 'Discounts', 25, null, false, null, '1 discount per month', null, 80),
  ('50% off next month''s fee', 'Discounts', 50, null, false, null, '1 discount per month', null, 81),
  ('Free month (100% off)', 'Discounts', 80, null, true, null, 'Needs 6+ months of study · manager approval', null, 82),
  ('English game tournament entry', 'Experiences', 5, null, false, null, 'Monthly event', null, 90),
  ('Skip one homework', 'Experiences', 5, null, true, 1, 'Once a month · teacher approval', null, 91),
  ('Movie / English lesson (group vote)', 'Experiences', 7, null, true, null, 'Starts when half of the group votes', null, 92),
  ('Choose the lesson topic for one class', 'Experiences', 10, null, true, null, 'Teacher approval', null, 93),
  ('1-on-1 session with a teacher (20 min)', 'Experiences', 20, null, true, null, 'Booked in advance', null, 94),
  ('VIP Student badge in the app', 'Experiences', 30, null, false, null, 'Shown to everyone in the rankings', 'vip', 95)
) as v(name, category, price, cost_sums, needs_approval, per_month, note, effect, sort)
where not exists (select 1 from shop_items s where s.name = v.name);

-- ---------- run the daily job every night at 00:30 Tashkent (if Supabase Cron is available) ----------
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('motive-rewards', '30 19 * * *', 'select public.run_reward_jobs()');
exception when others then
  raise notice 'Cron is not available (%). The app runs the daily rewards itself when people open it.', sqlerrm;
end $$;

select public.run_reward_jobs() as first_run;

-- ---------- check: what is in the points ledger now ----------
select coalesce(ref_type, '(imported)') as source, count(*) as rows, sum(points) as points, sum(coins) as coins,
       min(created_at)::date as first, max(created_at)::date as last
from points_ledger group by 1 order by 2 desc;
