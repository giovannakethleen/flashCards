-- Apply in the Supabase SQL Editor. Enforces per-user rolling 24-hour AI quotas.
create table if not exists public.ai_usage_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null check (feature in ('generation', 'translation')),
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, feature)
);

alter table public.ai_usage_limits enable row level security;
revoke all on public.ai_usage_limits from anon, authenticated;

create or replace function public.consume_ai_request(p_feature text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_max_requests integer;
  v_allowed boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  v_max_requests := case p_feature
    when 'generation' then 20
    when 'translation' then 60
    else null
  end;
  if v_max_requests is null then
    raise exception 'Invalid AI feature';
  end if;

  insert into public.ai_usage_limits as existing_usage (
    user_id, feature, window_started_at, request_count
  ) values (
    v_user_id, p_feature, now(), 1
  )
  on conflict (user_id, feature) do update
  set window_started_at = case
        when existing_usage.window_started_at <= now() - interval '24 hours' then now()
        else existing_usage.window_started_at
      end,
      request_count = case
        when existing_usage.window_started_at <= now() - interval '24 hours' then 1
        else existing_usage.request_count + 1
      end
  where existing_usage.window_started_at <= now() - interval '24 hours'
     or existing_usage.request_count < v_max_requests
  returning true into v_allowed;

  return coalesce(v_allowed, false);
end;
$$;

revoke all on function public.consume_ai_request(text) from public, anon;
grant execute on function public.consume_ai_request(text) to authenticated;

notify pgrst, 'reload schema';
