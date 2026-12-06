-- Execute no SQL Editor do Supabase; idempotente para permitir reexecução.
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, target_date date not null default '2027-04-01', departure_date date not null default '2027-04-01',
  weekly_minutes_goal integer not null default 420,
  daily_minutes_goal integer not null default 90,
  weekly_lesson_goal integer not null default 7,
  weekly_conversation_goal integer not null default 3,
  departure_date_confirmed boolean not null default false,
  created_at timestamptz not null default now(), unique(user_id, name)
);
alter table public.goals
  add column if not exists departure_date_confirmed boolean not null default false;
alter table public.goals
  add column if not exists weekly_minutes_goal integer not null default 420;
alter table public.goals
  add column if not exists daily_minutes_goal integer not null default 90;
alter table public.goals
  add column if not exists weekly_lesson_goal integer not null default 7;
alter table public.goals
  add column if not exists weekly_conversation_goal integer not null default 3;
alter table public.goals
  drop constraint if exists goals_weekly_minutes_goal_check;
alter table public.goals
  add constraint goals_weekly_minutes_goal_check
  check (weekly_minutes_goal between 60 and 1680);
alter table public.goals
  drop constraint if exists goals_daily_minutes_goal_check;
alter table public.goals
  add constraint goals_daily_minutes_goal_check
  check (daily_minutes_goal between 15 and 1440);
alter table public.goals
  drop constraint if exists goals_weekly_lesson_goal_check;
alter table public.goals
  add constraint goals_weekly_lesson_goal_check
  check (weekly_lesson_goal between 0 and 50);
alter table public.goals
  drop constraint if exists goals_weekly_conversation_goal_check;
alter table public.goals
  add constraint goals_weekly_conversation_goal_check
  check (weekly_conversation_goal between 0 and 14);
create table if not exists public.course_lessons (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  level int not null check(level between 2 and 7), unit int not null check(unit between 1 and 6), lesson int not null check(lesson between 1 and 4),
  kind text not null check(kind in ('lesson','progress_test')), completed_at timestamptz null,
  unique(user_id, level, unit, lesson, kind)
);
create table if not exists public.speaking_sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_date date not null default (now() at time zone 'America/Sao_Paulo')::date,
  kind text not null check(kind in ('group','individual','ai')), minutes int not null check(minutes between 1 and 1440), notes text
);
create table if not exists public.study_time_logs (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date date not null default (now() at time zone 'America/Sao_Paulo')::date,
  category text not null check(category in ('lesson','flashcards','listening','speaking','reading','writing','notes','class')),
  minutes int not null check(minutes between 1 and 1440), note text
);
alter table public.study_time_logs
  drop constraint if exists study_time_logs_category_check;
alter table public.study_time_logs
  add constraint study_time_logs_category_check
  check (category in ('lesson','flashcards','listening','speaking','reading','writing','notes','class','minimum_day'));
do $$ declare t text; begin
  foreach t in array array['goals','course_lessons','speaking_sessions','study_time_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_access on public.%I', t);
    execute format('create policy owner_access on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
end $$;
create index if not exists course_lessons_user_level on public.course_lessons(user_id, level, unit);
create index if not exists study_time_logs_user_date on public.study_time_logs(user_id, log_date);
create index if not exists speaking_sessions_user_date on public.speaking_sessions(user_id, session_date);
-- The seeded departure date is only a placeholder; calculations stay disabled until it is confirmed.
insert into public.goals(user_id, name, target_date, departure_date)
select id, 'Curso EF: níveis 2 a 6', '2027-04-01', '2027-04-01' from auth.users
on conflict (user_id, name) do nothing;
insert into public.course_lessons(user_id, level, unit, lesson, kind)
select u.id, l.level, un.unit, le.lesson, 'lesson'
from auth.users u cross join generate_series(2,7) l(level) cross join generate_series(1,6) un(unit) cross join generate_series(1,4) le(lesson)
on conflict (user_id, level, unit, lesson, kind) do nothing;
insert into public.course_lessons(user_id, level, unit, lesson, kind)
select u.id, l.level, 6, 4, 'progress_test' from auth.users u cross join generate_series(2,7) l(level)
on conflict (user_id, level, unit, lesson, kind) do nothing;
grant select, insert, update, delete on public.goals, public.course_lessons, public.speaking_sessions, public.study_time_logs to authenticated;
notify pgrst, 'reload schema';
