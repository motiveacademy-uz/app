-- =====================================================================
--  MOTIVE ACADEMY STUDENT APP — database
--  Paste this whole file into Supabase → SQL Editor → New query → Run.
--  It is safe to run on a NEW, empty project.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- types ----------
do $$ begin
  create type user_role as enum ('student', 'parent', 'teacher', 'admin');
exception when duplicate_object then null; end $$;
do $$ begin
  create type att_status as enum ('present', 'late', 'absent');
exception when duplicate_object then null; end $$;

-- ---------- core tables ----------
create table if not exists branches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text
);

create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,                 -- e.g. "IELTS", "General English", "Russian", "Mathematics"
  color text default '#1E5EFF'
);

create table if not exists profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text unique,
  role user_role not null default 'student',
  active boolean not null default false,   -- new sign-ups see nothing until an admin activates them
  branch_id uuid references branches (id),
  lang text not null default 'uz',
  created_at timestamptz not null default now()
);

create table if not exists parent_links (
  parent_id uuid references profiles (id) on delete cascade,
  student_id uuid references profiles (id) on delete cascade,
  primary key (parent_id, student_id)
);

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,                 -- e.g. "IELTS B2"
  course_id uuid references courses (id),
  branch_id uuid references branches (id),
  teacher_id uuid references profiles (id),
  room text,
  monthly_fee numeric(12, 0),
  active boolean not null default true
);

create table if not exists group_members (
  group_id uuid references groups (id) on delete cascade,
  student_id uuid references profiles (id) on delete cascade,
  joined_on date not null default current_date,
  primary key (group_id, student_id)
);

create table if not exists schedule (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),   -- 1 = Monday
  start_time time not null,
  end_time time not null
);

create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  student_id uuid not null references profiles (id) on delete cascade,
  lesson_date date not null default current_date,
  status att_status not null,
  marked_by uuid references profiles (id),
  marked_at timestamptz not null default now(),
  unique (group_id, student_id, lesson_date)
);

create table if not exists homework (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  title text not null,
  description text,
  due_at timestamptz,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists homework_done (
  homework_id uuid references homework (id) on delete cascade,
  student_id uuid references profiles (id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (homework_id, student_id)
);

create table if not exists test_results (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles (id) on delete cascade,
  group_id uuid references groups (id) on delete set null,
  title text not null,                -- "IELTS mock #6", "Algebra quiz"
  score numeric(6, 2) not null,       -- IELTS: band (e.g. 6.5); others: points
  max_score numeric(6, 2) not null,   -- IELTS: 9; others: e.g. 100
  details jsonb,                      -- optional, e.g. {"L":7,"R":6.5,"W":6,"S":6.5}
  taken_on date not null default current_date,
  created_by uuid references profiles (id)
);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles (id) on delete cascade,
  group_id uuid references groups (id) on delete set null,
  month date not null,                -- first day of the month it pays for
  amount numeric(12, 0) not null,
  status text not null default 'due' check (status in ('due', 'paid')),
  due_on date,
  paid_at timestamptz,
  method text,                        -- cash, Click, Payme, card…
  unique (student_id, group_id, month)
);

-- points & coins: every change is one row; balances are sums
create table if not exists points_ledger (
  id bigserial primary key,
  student_id uuid not null references profiles (id) on delete cascade,
  points int not null default 0,
  coins int not null default 0,
  reason text not null,
  ref_type text,
  ref_id text,
  created_at timestamptz not null default now(),
  unique (ref_type, ref_id, student_id)
);

create table if not exists points_rules (
  key text primary key,
  points int not null,
  coins int not null,
  label text
);

create table if not exists shop_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'Merch' check (category in ('Merch', 'Study', 'Rewards')),
  price int not null check (price > 0),
  stock int,                          -- null = unlimited
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles (id) on delete cascade,
  item_id uuid not null references shop_items (id),
  price int not null,
  code text not null,
  status text not null default 'new' check (status in ('new', 'handed', 'cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('news', 'event')),
  title text not null,
  body text,
  event_at timestamptz,
  place text,
  points int not null default 0,      -- points for attending an event
  course_id uuid references courses (id),   -- null = everyone
  group_id uuid references groups (id),     -- null = everyone in the course / everyone
  pinned boolean not null default false,
  image_url text,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists event_joins (
  post_id uuid references posts (id) on delete cascade,
  student_id uuid references profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  attended boolean not null default false,
  primary key (post_id, student_id)
);

create index if not exists idx_att_student on attendance (student_id, lesson_date);
create index if not exists idx_ledger_student on points_ledger (student_id, created_at);
create index if not exists idx_members_student on group_members (student_id);
create index if not exists idx_hw_group on homework (group_id);

-- ---------- helper functions (used by security rules) ----------
create or replace function my_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from profiles where id = auth.uid()), false)
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_role() = 'admin', false)
$$;

create or replace function teaches_group(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from groups where id = g and teacher_id = auth.uid()) and is_active()
$$;

create or replace function teaches_student(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from group_members m join groups g on g.id = m.group_id
    where m.student_id = s and g.teacher_id = auth.uid()
  ) and is_active()
$$;

create or replace function in_group(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and student_id = auth.uid()) and is_active()
$$;

create or replace function parent_of(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from parent_links where parent_id = auth.uid() and student_id = s) and is_active()
$$;

create or replace function child_in_group(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from parent_links p join group_members m on m.student_id = p.student_id
    where p.parent_id = auth.uid() and m.group_id = g
  ) and is_active()
$$;

-- can the current user see this student's private data?
create or replace function can_see_student(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (s = auth.uid() and is_active()) or parent_of(s) or teaches_student(s) or is_admin()
$$;

-- ---------- new account → profile ----------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- points automation ----------
create or replace function rule(k text, out p int, out c int)
language sql stable as $$
  select coalesce((select points from points_rules where key = k), 0),
         coalesce((select coins from points_rules where key = k), 0)
$$;

create or replace function award(s uuid, k text, rtype text, rid text, reason text, p_override int default null, c_override int default null)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from rule(k);
  insert into points_ledger (student_id, points, coins, reason, ref_type, ref_id)
  values (s, coalesce(p_override, r.p), coalesce(c_override, r.c), reason, rtype, rid)
  on conflict (ref_type, ref_id, student_id)
  do update set points = excluded.points, coins = excluded.coins, reason = excluded.reason;
end $$;

create or replace function on_attendance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from points_ledger where ref_type = 'attendance' and ref_id = old.id::text;
    return old;
  end if;
  if new.status = 'present' then
    perform award(new.student_id, 'attendance_present', 'attendance', new.id::text, 'Lesson attended');
  elsif new.status = 'late' then
    perform award(new.student_id, 'attendance_late', 'attendance', new.id::text, 'Lesson attended (late)');
  else
    delete from points_ledger where ref_type = 'attendance' and ref_id = new.id::text;
  end if;
  return new;
end $$;
drop trigger if exists trg_attendance on attendance;
create trigger trg_attendance after insert or update or delete on attendance
  for each row execute function on_attendance();

create or replace function on_homework_done() returns trigger
language plpgsql security definer set search_path = public as $$
declare due timestamptz;
begin
  if tg_op = 'DELETE' then
    delete from points_ledger where ref_type = 'homework' and ref_id = old.homework_id::text and student_id = old.student_id;
    return old;
  end if;
  select due_at into due from homework where id = new.homework_id;
  if due is null or new.done_at <= due then
    perform award(new.student_id, 'homework_on_time', 'homework', new.homework_id::text, 'Homework on time');
  else
    perform award(new.student_id, 'homework_late', 'homework', new.homework_id::text, 'Homework (late)');
  end if;
  return new;
end $$;
drop trigger if exists trg_homework_done on homework_done;
create trigger trg_homework_done after insert or delete on homework_done
  for each row execute function on_homework_done();

create or replace function on_event_join() returns trigger
language plpgsql security definer set search_path = public as $$
declare pts int;
begin
  if tg_op = 'UPDATE' and new.attended and not old.attended then
    select points into pts from posts where id = new.post_id;
    perform award(new.student_id, 'event_attended', 'event', new.post_id::text, 'Event attended',
                  nullif(pts, 0), null);
  elsif tg_op = 'UPDATE' and not new.attended and old.attended then
    delete from points_ledger where ref_type = 'event' and ref_id = new.post_id::text and student_id = new.student_id;
  end if;
  return new;
end $$;
drop trigger if exists trg_event_join on event_joins;
create trigger trg_event_join after update on event_joins
  for each row execute function on_event_join();

-- ---------- balances, shop, rankings ----------
create or replace function balance(s uuid default auth.uid())
returns table (points int, coins int)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.points), 0)::int, coalesce(sum(l.coins), 0)::int
  from points_ledger l
  where l.student_id = s and can_see_student(s)
$$;

create or replace function buy_item(item uuid)
returns orders
language plpgsql security definer set search_path = public as $$
declare it shop_items; have int; o orders;
begin
  if my_role() is distinct from 'student' then raise exception 'Only students can buy'; end if;
  select * into it from shop_items where id = item and active for update;
  if not found then raise exception 'Item not available'; end if;
  if it.stock is not null and it.stock <= 0 then raise exception 'Out of stock'; end if;
  select coalesce(sum(coins), 0) into have from points_ledger where student_id = auth.uid();
  if have < it.price then raise exception 'Not enough coins'; end if;
  insert into orders (student_id, item_id, price, code)
  values (auth.uid(), it.id, it.price, 'MA-' || upper(substr(md5(random()::text), 1, 5)))
  returning * into o;
  insert into points_ledger (student_id, points, coins, reason, ref_type, ref_id)
  values (auth.uid(), 0, -it.price, 'Shop: ' || it.name, 'order', o.id::text);
  if it.stock is not null then update shop_items set stock = stock - 1 where id = it.id; end if;
  return o;
end $$;

-- cancelling an order gives the coins back
create or replace function on_order_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    delete from points_ledger where ref_type = 'order' and ref_id = new.id::text;
    update shop_items set stock = stock + 1 where id = new.item_id and stock is not null;
  end if;
  return new;
end $$;
drop trigger if exists trg_order_update on orders;
create trigger trg_order_update after update on orders
  for each row execute function on_order_update();

-- scope: 'group' | 'branch' | 'course'; period: 'week' | 'month' | 'all'
-- who: whose ranking (default = me; parents pass their child's id)
create or replace function ranking(scope text, period text default 'month', who uuid default null)
returns table (place int, student_id uuid, full_name text, points int, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := coalesce(who, auth.uid()); since timestamptz;
begin
  if not can_see_student(me) then return; end if;
  since := case period when 'week' then now() - interval '7 days'
                       when 'month' then date_trunc('month', now())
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
  select (rank() over (order by t.pts desc))::int, t.id, pr.full_name, t.pts, t.id = me
  from totals t join profiles pr on pr.id = t.id
  order by 1, pr.full_name
  limit 100;
end $$;

-- ---------- security rules (Row Level Security) ----------
alter table branches enable row level security;
alter table courses enable row level security;
alter table profiles enable row level security;
alter table parent_links enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table schedule enable row level security;
alter table attendance enable row level security;
alter table homework enable row level security;
alter table homework_done enable row level security;
alter table test_results enable row level security;
alter table payments enable row level security;
alter table points_ledger enable row level security;
alter table points_rules enable row level security;
alter table shop_items enable row level security;
alter table orders enable row level security;
alter table posts enable row level security;
alter table event_joins enable row level security;

-- reference data: every active user reads, admins write
do $$ declare t text; begin
  foreach t in array array['branches', 'courses', 'groups', 'group_members', 'schedule', 'points_rules', 'shop_items', 'posts'] loop
    execute format('drop policy if exists read_%1$s on %1$s', t);
    execute format('create policy read_%1$s on %1$s for select to authenticated using (is_active())', t);
    execute format('drop policy if exists admin_%1$s on %1$s', t);
    execute format('create policy admin_%1$s on %1$s for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- profiles
drop policy if exists profiles_read on profiles;
create policy profiles_read on profiles for select to authenticated
  using (id = auth.uid() or can_see_student(id));
drop policy if exists profiles_staff on profiles;
create policy profiles_staff on profiles for select to authenticated
  using (is_active() and role in ('teacher', 'admin'));
drop policy if exists profiles_admin on profiles;
create policy profiles_admin on profiles for all to authenticated using (is_admin()) with check (is_admin());

-- parent links
drop policy if exists links_read on parent_links;
create policy links_read on parent_links for select to authenticated
  using (parent_id = auth.uid() or student_id = auth.uid() or is_admin());
drop policy if exists links_admin on parent_links;
create policy links_admin on parent_links for all to authenticated using (is_admin()) with check (is_admin());

-- attendance: read own/child/teacher/admin; teacher of the group or admin writes
drop policy if exists att_read on attendance;
create policy att_read on attendance for select to authenticated using (can_see_student(student_id));
drop policy if exists att_write on attendance;
create policy att_write on attendance for all to authenticated
  using (teaches_group(group_id) or is_admin()) with check (teaches_group(group_id) or is_admin());

-- homework
drop policy if exists hw_read on homework;
create policy hw_read on homework for select to authenticated
  using (in_group(group_id) or child_in_group(group_id) or teaches_group(group_id) or is_admin());
drop policy if exists hw_write on homework;
create policy hw_write on homework for all to authenticated
  using (teaches_group(group_id) or is_admin()) with check (teaches_group(group_id) or is_admin());

drop policy if exists hwd_read on homework_done;
create policy hwd_read on homework_done for select to authenticated using (can_see_student(student_id));
drop policy if exists hwd_insert on homework_done;
create policy hwd_insert on homework_done for insert to authenticated
  with check (student_id = auth.uid() and is_active()
              and exists (select 1 from homework h where h.id = homework_id and in_group(h.group_id)));
drop policy if exists hwd_delete on homework_done;
create policy hwd_delete on homework_done for delete to authenticated using (student_id = auth.uid() or is_admin());

-- test results
drop policy if exists tr_read on test_results;
create policy tr_read on test_results for select to authenticated using (can_see_student(student_id));
drop policy if exists tr_write on test_results;
create policy tr_write on test_results for all to authenticated
  using (teaches_student(student_id) or is_admin()) with check (teaches_student(student_id) or is_admin());

-- payments: student/parent read, admin writes
drop policy if exists pay_read on payments;
create policy pay_read on payments for select to authenticated
  using ((student_id = auth.uid() and is_active()) or parent_of(student_id) or is_admin());
drop policy if exists pay_admin on payments;
create policy pay_admin on payments for all to authenticated using (is_admin()) with check (is_admin());

-- ledger: read own/child/admin; only admins add manual bonuses (automatic rows come from triggers)
drop policy if exists led_read on points_ledger;
create policy led_read on points_ledger for select to authenticated
  using ((student_id = auth.uid() and is_active()) or parent_of(student_id) or is_admin());
drop policy if exists led_admin on points_ledger;
create policy led_admin on points_ledger for all to authenticated using (is_admin()) with check (is_admin());

-- orders: created only through buy_item(); admins update status
drop policy if exists ord_read on orders;
create policy ord_read on orders for select to authenticated
  using ((student_id = auth.uid() and is_active()) or parent_of(student_id) or is_admin());
drop policy if exists ord_admin on orders;
create policy ord_admin on orders for update to authenticated using (is_admin()) with check (is_admin());

-- event joins
drop policy if exists ej_read on event_joins;
create policy ej_read on event_joins for select to authenticated using (can_see_student(student_id));
drop policy if exists ej_insert on event_joins;
create policy ej_insert on event_joins for insert to authenticated
  with check (student_id = auth.uid() and my_role() = 'student' and attended = false);
drop policy if exists ej_delete on event_joins;
create policy ej_delete on event_joins for delete to authenticated using ((student_id = auth.uid() and not attended) or is_admin());
drop policy if exists ej_admin on event_joins;
create policy ej_admin on event_joins for update to authenticated using (is_admin()) with check (is_admin());

-- ---------- permissions ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function award(uuid, text, text, text, text, int, int) from public, anon, authenticated;

-- ---------- starting data ----------
insert into points_rules (key, points, coins, label) values
  ('attendance_present', 10, 5, 'Attend a lesson on time'),
  ('attendance_late', 5, 2, 'Attend a lesson (late)'),
  ('homework_on_time', 15, 10, 'Homework before the deadline'),
  ('homework_late', 5, 0, 'Homework after the deadline'),
  ('event_attended', 20, 15, 'Take part in an event')
on conflict (key) do nothing;

insert into branches (name, address)
select 'Samarkand', 'Shukhrat st. 27'
where not exists (select 1 from branches);

insert into courses (name, color)
select * from (values ('IELTS', '#1E5EFF'), ('General English', '#15803D'), ('Russian', '#B45309'), ('Mathematics', '#0B1F4B')) v(name, color)
where not exists (select 1 from courses);
