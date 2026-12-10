-- Execute no SQL Editor do Supabase para corrigir políticas antigas do histórico.
-- Cada operação fica limitada às mensagens de sessões pertencentes ao usuário autenticado.

alter table public.speaking_session_messages enable row level security;

drop policy if exists speaking_messages_owner_access on public.speaking_session_messages;
drop policy if exists speaking_session_messages_owner_access on public.speaking_session_messages;
drop policy if exists speaking_session_messages_owner_select on public.speaking_session_messages;
drop policy if exists speaking_session_messages_owner_insert on public.speaking_session_messages;
drop policy if exists speaking_session_messages_owner_update on public.speaking_session_messages;
drop policy if exists speaking_session_messages_owner_delete on public.speaking_session_messages;
drop policy if exists owner_access on public.speaking_session_messages;

create policy speaking_session_messages_owner_select on public.speaking_session_messages
  for select to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.speaking_sessions s
      where s.id = speaking_session_messages.session_id
        and s.user_id = auth.uid()
    )
  );

create policy speaking_session_messages_owner_insert on public.speaking_session_messages
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.speaking_sessions s
      where s.id = speaking_session_messages.session_id
        and s.user_id = auth.uid()
    )
  );

create policy speaking_session_messages_owner_update on public.speaking_session_messages
  for update to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.speaking_sessions s
      where s.id = speaking_session_messages.session_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.speaking_sessions s
      where s.id = speaking_session_messages.session_id
        and s.user_id = auth.uid()
    )
  );

create policy speaking_session_messages_owner_delete on public.speaking_session_messages
  for delete to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.speaking_sessions s
      where s.id = speaking_session_messages.session_id
        and s.user_id = auth.uid()
    )
  );

grant select, insert, update, delete on public.speaking_session_messages to authenticated;
notify pgrst, 'reload schema';
