create index if not exists idx_flashcards_user_mistake_review
  on public.flashcards (user_id, mistake_count desc, review_count desc)
  where mistake_count > 0;

create or replace function public.replace_flashcards(p_cards jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_inserted integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_cards is null or jsonb_typeof(p_cards) <> 'array' then
    raise exception 'Flashcards must be a JSON array';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_cards) as imported(
      review_count integer,
      mistake_count integer
    )
    where coalesce(imported.review_count, 0) < 0
      or coalesce(imported.mistake_count, 0) < 0
      or coalesce(imported.mistake_count, 0) > coalesce(imported.review_count, 0)
  ) then
    raise exception 'Invalid flashcard review counters';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  delete from public.flashcards
  where user_id = v_user_id;

  insert into public.flashcards (
    user_id,
    english_text,
    portuguese_text,
    focus_word,
    category,
    source,
    audio_info,
    level,
    next_review_at,
    review_count,
    mistake_count,
    last_reviewed_at
  )
  select
    v_user_id,
    imported.english_text,
    imported.portuguese_text,
    imported.focus_word,
    imported.category,
    imported.source,
    imported.audio_info,
    imported.level,
    coalesce(imported.next_review_at, now()),
    coalesce(imported.review_count, 0),
    coalesce(imported.mistake_count, 0),
    imported.last_reviewed_at
  from pg_catalog.jsonb_to_recordset(p_cards) as imported(
    english_text text,
    portuguese_text text,
    focus_word text,
    category text,
    source text,
    audio_info text,
    level text,
    next_review_at timestamptz,
    review_count integer,
    mistake_count integer,
    last_reviewed_at timestamptz
  );

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function public.replace_flashcards(jsonb) from public, anon;
grant execute on function public.replace_flashcards(jsonb) to authenticated;

create or replace function public.get_flashcard_learning_insights(p_timezone text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date;
  v_current_week_start date;
  v_first_week_start date;
  v_review_count bigint;
  v_mistake_count bigint;
  v_accuracy integer;
  v_difficult_cards jsonb;
  v_weekly_progress jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_timezone is null or not exists (
    select 1 from pg_catalog.pg_timezone_names where name = p_timezone
  ) then
    raise exception 'Invalid time zone';
  end if;

  v_today := (now() at time zone p_timezone)::date;
  v_current_week_start := v_today - (extract(isodow from v_today)::integer - 1);
  v_first_week_start := v_current_week_start - 49;

  select
    coalesce(sum(card.review_count), 0),
    coalesce(sum(card.mistake_count), 0)
  into v_review_count, v_mistake_count
  from public.flashcards as card
  where card.user_id = v_user_id;

  v_accuracy := case
    when v_review_count > 0 then round(
      greatest(0, v_review_count - v_mistake_count) * 100.0 / v_review_count
    )::integer
    else null
  end;

  select coalesce(
    jsonb_agg(to_jsonb(difficult_card) order by difficult_card.mistake_count desc,
      difficult_card.review_count desc, difficult_card.id),
    '[]'::jsonb
  )
  into v_difficult_cards
  from (
    select card.id, card.english_text, card.portuguese_text,
      card.mistake_count, card.review_count
    from public.flashcards as card
    where card.user_id = v_user_id
      and card.mistake_count > 0
    order by card.mistake_count desc, card.review_count desc, card.id
    limit 5
  ) as difficult_card;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'weekStart', to_char(week_series.week_start::date, 'YYYY-MM-DD'),
        'label', to_char(week_series.week_start::date, 'DD/MM'),
        'reviews', coalesce(review.reviews, 0),
        'accuracy', case
          when coalesce(review.reviews, 0) > 0 then round(
            review.correct * 100.0 / review.reviews
          )::integer
          else null
        end
      ) order by week_series.week_start
    ),
    '[]'::jsonb
  )
  into v_weekly_progress
  from pg_catalog.generate_series(
    v_first_week_start::timestamp,
    v_current_week_start::timestamp,
    interval '1 week'
  ) as week_series(week_start)
  left join (
    select
      (date_trunc('week', activity.occurred_at at time zone p_timezone))::date as week_start,
      count(*)::integer as reviews,
      count(*) filter (
        where activity.review_result in ('remembered', 'easy')
      )::integer as correct
    from public.flashcard_activity as activity
    where activity.user_id = v_user_id
      and activity.activity_type = 'card_reviewed'
      and activity.occurred_at >= (v_first_week_start::timestamp at time zone p_timezone)
      and activity.occurred_at < ((v_current_week_start + 7)::timestamp at time zone p_timezone)
    group by 1
  ) as review on review.week_start = week_series.week_start::date;

  return jsonb_build_object(
    'accuracy', v_accuracy,
    'reviewCount', v_review_count,
    'difficultCards', v_difficult_cards,
    'weeklyProgress', v_weekly_progress
  );
end;
$$;

revoke all on function public.get_flashcard_learning_insights(text) from public, anon;
grant execute on function public.get_flashcard_learning_insights(text) to authenticated;
