-- Execute no SQL Editor do Supabase. Pode ser aplicado mais de uma vez.
-- Armazena as sessões do professor de conversação e suas transcrições, sem áudio.

create table if not exists public.speaking_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_date date not null default (now() at time zone 'America/Sao_Paulo')::date,
  kind text not null check (kind in ('group', 'individual', 'ai')),
  source text not null default 'study_log' check (source in ('study_log', 'tutor')),
  minutes int check (minutes between 1 and 1440),
  notes text,
  topic text,
  cefr_level text,
  summary text,
  evaluation jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.speaking_sessions alter column minutes drop not null;
alter table public.speaking_sessions add column if not exists topic text;
alter table public.speaking_sessions add column if not exists cefr_level text;
alter table public.speaking_sessions add column if not exists summary text;
alter table public.speaking_sessions add column if not exists evaluation jsonb;
alter table public.speaking_sessions add column if not exists started_at timestamptz not null default now();
alter table public.speaking_sessions add column if not exists finished_at timestamptz;
alter table public.speaking_sessions add column if not exists source text not null default 'study_log';

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'speaking_sessions_cefr_level_check'
      and conrelid = 'public.speaking_sessions'::regclass
  ) then
    alter table public.speaking_sessions
      add constraint speaking_sessions_cefr_level_check
      check (cefr_level is null or cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));
  end if;
end $$;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'speaking_sessions_source_check'
      and conrelid = 'public.speaking_sessions'::regclass
  ) then
    alter table public.speaking_sessions
      add constraint speaking_sessions_source_check
      check (source in ('study_log', 'tutor'));
  end if;
end $$;

create table if not exists public.speaking_session_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.speaking_sessions(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sequence_number int not null check (sequence_number > 0),
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 6000),
  created_at timestamptz not null default now(),
  unique (session_id, sequence_number)
);

alter table public.speaking_sessions enable row level security;
alter table public.speaking_session_messages enable row level security;

drop policy if exists speaking_sessions_owner_access on public.speaking_sessions;
create policy speaking_sessions_owner_access on public.speaking_sessions
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists speaking_messages_owner_access on public.speaking_session_messages;
create policy speaking_messages_owner_access on public.speaking_session_messages
  for all to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.speaking_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.speaking_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );

create index if not exists speaking_sessions_owner_started
  on public.speaking_sessions(user_id, started_at desc);
create index if not exists speaking_session_messages_session_order
  on public.speaking_session_messages(session_id, sequence_number);

grant select, insert, update, delete on public.speaking_sessions to authenticated;
grant select, insert, update, delete on public.speaking_session_messages to authenticated;
notify pgrst, 'reload schema';
