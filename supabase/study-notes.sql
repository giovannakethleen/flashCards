create table if not exists public.study_day_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  note_date date not null,
  content text not null default '' check (char_length(content) <= 30000),
  updated_at timestamptz not null default now(),
  unique (user_id, note_date)
);

create table if not exists public.study_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) <= 120),
  content text not null default '' check (char_length(content) <= 30000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.study_notes
  add column if not exists tags text[] not null default '{}';
alter table public.study_notes
  add column if not exists linked_date date;
alter table public.study_notes
  add column if not exists course_lesson_id uuid;

do $$
begin
  if to_regclass('public.course_lessons') is null then
    raise exception 'Execute course-progress.sql antes de study-notes.sql para vincular notas a lições.';
  end if;
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.study_notes'::regclass
      and conname = 'study_notes_course_lesson_id_fkey'
  ) then
    alter table public.study_notes
      add constraint study_notes_course_lesson_id_fkey
      foreign key (course_lesson_id)
      references public.course_lessons(id)
      on delete set null;
  end if;
end $$;

create index if not exists idx_study_notes_user_updated
  on public.study_notes (user_id, updated_at desc);
create index if not exists idx_study_notes_tags
  on public.study_notes using gin (tags);
create index if not exists idx_study_notes_course_lesson
  on public.study_notes (course_lesson_id)
  where course_lesson_id is not null;
create index if not exists idx_study_notes_linked_date
  on public.study_notes (user_id, linked_date)
  where linked_date is not null;

alter table public.study_day_notes enable row level security;
alter table public.study_notes enable row level security;

drop policy if exists "Usuários podem consultar suas anotações diárias"
  on public.study_day_notes;
create policy "Usuários podem consultar suas anotações diárias"
  on public.study_day_notes
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Usuários podem salvar suas anotações diárias"
  on public.study_day_notes;
create policy "Usuários podem salvar suas anotações diárias"
  on public.study_day_notes
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Usuários podem atualizar suas anotações diárias"
  on public.study_day_notes;
create policy "Usuários podem atualizar suas anotações diárias"
  on public.study_day_notes
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Usuários podem consultar suas notas"
  on public.study_notes;
create policy "Usuários podem consultar suas notas"
  on public.study_notes
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Usuários podem criar suas notas"
  on public.study_notes;
create policy "Usuários podem criar suas notas"
  on public.study_notes
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Usuários podem atualizar suas notas"
  on public.study_notes;
create policy "Usuários podem atualizar suas notas"
  on public.study_notes
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Usuários podem excluir suas notas"
  on public.study_notes;
create policy "Usuários podem excluir suas notas"
  on public.study_notes
  for delete
  to authenticated
  using (auth.uid() = user_id);

revoke all on public.study_day_notes, public.study_notes from anon, authenticated;
grant select, insert, update on public.study_day_notes to authenticated;
grant select, insert, update, delete on public.study_notes to authenticated;
