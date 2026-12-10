-- Execute after speaking-history.sql.
-- Optional diagnostics for the AI speaking tutor. Stores timing and success only;
-- never stores transcript text or audio.
create table if not exists public.speaking_session_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id uuid references public.speaking_sessions(id) on delete set null,
  event_type text not null check (event_type in (
    'reply', 'reply_retry', 'evaluation', 'evaluation_retry', 'session_start'
  )),
  duration_ms integer not null check (duration_ms between 0 and 120000),
  succeeded boolean not null,
  failure_code text check (failure_code is null or char_length(failure_code) <= 80),
  created_at timestamptz not null default now()
);

alter table public.speaking_session_events
  add column if not exists failure_code text;

alter table public.speaking_session_events enable row level security;
drop policy if exists speaking_session_events_owner_access on public.speaking_session_events;
drop policy if exists speaking_session_events_owner_select on public.speaking_session_events;
drop policy if exists speaking_session_events_owner_insert on public.speaking_session_events;
create policy speaking_session_events_owner_select on public.speaking_session_events
  for select to authenticated
  using (auth.uid() = user_id);
create policy speaking_session_events_owner_insert on public.speaking_session_events
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and (session_id is null or exists (
      select 1 from public.speaking_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    ))
  );

grant select, insert on public.speaking_session_events to authenticated;
create index if not exists speaking_session_events_owner_created
  on public.speaking_session_events(user_id, created_at desc);

notify pgrst, 'reload schema';
