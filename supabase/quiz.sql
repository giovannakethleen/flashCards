create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scope text not null,
  total_questions integer not null check (total_questions > 0),
  correct_count integer not null check (correct_count between 0 and total_questions),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  finished_at timestamptz not null default now(),
  retake_of uuid references public.quizzes(id) on delete set null
);
create index if not exists idx_quizzes_user_finished on public.quizzes(user_id, finished_at desc);
alter table public.quizzes enable row level security;
drop policy if exists "Usuários gerenciam suas provas" on public.quizzes;
create policy "Usuários gerenciam suas provas" on public.quizzes for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.quizzes from anon, authenticated;
grant select on public.quizzes to authenticated;

create table if not exists public.quiz_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  card_id uuid references public.flashcards(id) on delete set null,
  question_type text not null check (question_type in ('multiple_pt_en','multiple_en_pt','typed')),
  user_answer text not null,
  is_correct boolean not null
);
create index if not exists idx_quiz_answers_user_quiz on public.quiz_answers(user_id, quiz_id);
alter table public.quiz_answers enable row level security;
drop policy if exists "Usuários gerenciam respostas das próprias provas" on public.quiz_answers;
create policy "Usuários gerenciam respostas das próprias provas" on public.quiz_answers for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.quiz_answers from anon, authenticated;
grant select on public.quiz_answers to authenticated;

alter table public.flashcard_activity alter column card_id drop not null;
alter table public.flashcard_activity drop constraint if exists flashcard_activity_activity_type_check;
alter table public.flashcard_activity add constraint flashcard_activity_activity_type_check check (activity_type in ('card_added','card_reviewed','quiz'));
alter table public.flashcard_activity drop constraint if exists flashcard_activity_review_consistency_check;
alter table public.flashcard_activity add constraint flashcard_activity_review_consistency_check check (
  (activity_type = 'card_reviewed' and review_result is not null and card_id is not null)
  or (activity_type in ('card_added','quiz') and review_result is null)
);

create or replace function public.normalize_quiz_answer(p_text text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text text := lower(replace(coalesce(p_text, ''), '’', ''''));
begin
  v_text := regexp_replace(v_text, '\m(can)''t\M', 'cannot', 'g');
  v_text := regexp_replace(v_text, '\m(don|doesn|didn|isn|aren|wasn|weren|hasn|haven|hadn|wouldn|couldn|shouldn|mustn)''t\M', '\1 not', 'g');
  v_text := regexp_replace(v_text, '\m(i|you|we|they|he|she|it|that|there|what|who|where|when|how|here)''m\M', '\1 am', 'g');
  v_text := regexp_replace(v_text, '\m(you|we|they|i)''re\M', '\1 are', 'g');
  v_text := regexp_replace(v_text, '\m(he|she|it|that|there|what|who|where|when|how|here)''s\M', '\1 is', 'g');
  v_text := regexp_replace(v_text, '\m(you|we|they|i)''ve\M', '\1 have', 'g');
  v_text := regexp_replace(v_text, '\mwon''t\M', 'will not', 'g');
  v_text := regexp_replace(v_text, '\mshan''t\M', 'shall not', 'g');
  v_text := regexp_replace(v_text, '[[:punct:]]+', ' ', 'g');
  return btrim(regexp_replace(v_text, '\s+', ' ', 'g'));
end;
$$;
revoke all on function public.normalize_quiz_answer(text) from public, anon, authenticated;

create or replace function public.quiz_answers_close_enough(p_answer text, p_expected text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_answer text := public.normalize_quiz_answer(p_answer);
  v_expected text := public.normalize_quiz_answer(p_expected);
  v_answer_length integer := char_length(v_answer);
  v_expected_length integer := char_length(v_expected);
  v_previous integer[];
  v_current integer[];
  v_cost integer;
  i integer;
  j integer;
begin
  if v_answer = v_expected then return true; end if;
  if abs(v_answer_length - v_expected_length) > 2
    or greatest(v_answer_length, v_expected_length) > 500
  then return false; end if;

  select array_agg(sequence.value order by sequence.value)
    into v_previous from generate_series(0, v_expected_length) as sequence(value);
  v_current := array_fill(0, array[v_expected_length + 1]);
  for i in 1..v_answer_length loop
    v_current[1] := i;
    for j in 1..v_expected_length loop
      v_cost := case when substr(v_answer, i, 1) = substr(v_expected, j, 1) then 0 else 1 end;
      v_current[j + 1] := least(v_previous[j + 1] + 1, v_current[j] + 1, v_previous[j] + v_cost);
    end loop;
    v_previous := v_current;
  end loop;
  return v_previous[v_expected_length + 1] <= 2;
end;
$$;
revoke all on function public.quiz_answers_close_enough(text, text) from public, anon, authenticated;

create or replace function public.finish_flashcard_quiz(
  p_scope text, p_total_questions integer, p_correct_count integer, p_duration_seconds integer,
  p_answers jsonb, p_retake_of uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_quiz uuid;
  v_answer jsonb;
  v_card uuid;
  v_correct boolean;
  v_correct_count integer := 0;
  v_question_type text;
  v_user_answer text;
  v_expected_answer text;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> p_total_questions then raise exception 'Invalid answers'; end if;
  if p_total_questions < 1 or p_duration_seconds < 0 then raise exception 'Invalid quiz totals'; end if;
  if p_retake_of is not null and not exists(select 1 from public.quizzes where id=p_retake_of and user_id=v_user) then raise exception 'Invalid original quiz'; end if;
  insert into public.quizzes(user_id,scope,total_questions,correct_count,duration_seconds,retake_of)
  values(v_user,coalesce(nullif(trim(p_scope),''),'Prova'),p_total_questions,0,p_duration_seconds,p_retake_of) returning id into v_quiz;
  for v_answer in select value from jsonb_array_elements(p_answers) loop
    if jsonb_typeof(v_answer) <> 'object'
      or coalesce(v_answer->>'question_type', '') not in ('multiple_pt_en','multiple_en_pt','typed')
      or coalesce(jsonb_typeof(v_answer->'user_answer'), '') <> 'string'
    then raise exception 'Invalid quiz answer'; end if;
    v_card := nullif(v_answer->>'card_id','')::uuid;
    v_question_type := v_answer->>'question_type';
    v_user_answer := v_answer->>'user_answer';
    select case when v_question_type = 'multiple_en_pt' then portuguese_text else english_text end
      into v_expected_answer
      from public.flashcards where id=v_card and user_id=v_user;
    if not found then raise exception 'Invalid card'; end if;
    v_correct := public.normalize_quiz_answer(v_user_answer) = public.normalize_quiz_answer(v_expected_answer);
    if not v_correct
      and v_question_type = 'typed'
      and btrim(v_user_answer) <> ''
      and jsonb_typeof(v_answer->'is_correct') = 'boolean'
      and coalesce((v_answer->>'is_correct')::boolean, false)
      and public.quiz_answers_close_enough(v_user_answer, v_expected_answer)
    then
      v_correct := true;
    end if;
    if v_correct then v_correct_count := v_correct_count + 1; end if;
    insert into public.quiz_answers(user_id,quiz_id,card_id,question_type,user_answer,is_correct)
    values(v_user,v_quiz,v_card,v_question_type,v_user_answer,v_correct);
    insert into public.flashcard_activity(user_id,card_id,activity_type,occurred_at)
    values(v_user,v_card,'quiz',now());
    if not v_correct then
      update public.flashcards set mistake_count=coalesce(mistake_count,0)+1,
        next_review_at=least(next_review_at,now()+interval '1 hour')
      where id=v_card and user_id=v_user;
    end if;
  end loop;
  update public.quizzes set correct_count = v_correct_count where id = v_quiz and user_id = v_user;
  return v_quiz;
end; $$;
revoke all on function public.finish_flashcard_quiz(text,integer,integer,integer,jsonb,uuid) from public, anon;
grant execute on function public.finish_flashcard_quiz(text,integer,integer,integer,jsonb,uuid) to authenticated;

create or replace function public.get_flashcard_activity(p_start_date date,p_end_date date,p_timezone text)
returns table(activity_date date,cards_added bigint,cards_studied bigint,reviews bigint)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_start_date is null or p_end_date is null or p_end_date < p_start_date or p_end_date-p_start_date>400 then raise exception 'Invalid activity date range'; end if;
  if p_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then raise exception 'Invalid time zone'; end if;
  return query with days as(select generated.day_value::date activity_date from pg_catalog.generate_series(p_start_date::timestamp,p_end_date::timestamp,interval '1 day') as generated(day_value)), daily as(
    select (a.occurred_at at time zone p_timezone)::date activity_date,
      count(*) filter(where a.activity_type='card_added') cards_added,
      count(distinct a.card_id) filter(where a.activity_type in ('card_reviewed','quiz')) cards_studied,
      count(*) filter(where a.activity_type in ('card_reviewed','quiz')) reviews
    from public.flashcard_activity a where a.user_id=auth.uid() and (a.occurred_at at time zone p_timezone)::date between p_start_date and p_end_date group by 1)
  select d.activity_date,coalesce(x.cards_added,0),coalesce(x.cards_studied,0),coalesce(x.reviews,0) from days d left join daily x using(activity_date) order by d.activity_date;
end; $$;
revoke all on function public.get_flashcard_activity(date,date,text) from public,anon;
grant execute on function public.get_flashcard_activity(date,date,text) to authenticated;
notify pgrst, 'reload schema';
