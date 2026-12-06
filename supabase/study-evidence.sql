-- Execute no SQL Editor do Supabase depois das migrações do plano e do curso.
create table if not exists public.weekly_learning_evidence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null,
  evidence_kind text not null check (evidence_kind in ('short_text', 'travel_scenario')),
  content text not null check (char_length(trim(content)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

create table if not exists public.travel_mission_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mission_key text not null check (
    mission_key in ('airport', 'lodging', 'restaurant', 'directions')
  ),
  response text not null check (char_length(trim(response)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists idx_weekly_learning_evidence_user_week
  on public.weekly_learning_evidence (user_id, week_start desc);
create index if not exists idx_travel_mission_attempts_user_mission_date
  on public.travel_mission_attempts (user_id, mission_key, created_at desc);

alter table public.weekly_learning_evidence enable row level security;
alter table public.travel_mission_attempts enable row level security;

drop policy if exists owner_access on public.weekly_learning_evidence;
create policy owner_access on public.weekly_learning_evidence
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists owner_access on public.travel_mission_attempts;
create policy owner_access on public.travel_mission_attempts
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.weekly_learning_evidence, public.travel_mission_attempts
  from anon, authenticated;
grant select, insert, update, delete
  on public.weekly_learning_evidence, public.travel_mission_attempts
  to authenticated;

notify pgrst, 'reload schema';
