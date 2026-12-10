-- Execute no SQL Editor do Supabase após study-plan.sql e course-progress.sql.
alter table public.study_plan_activities
  add column if not exists course_lesson_id uuid
  references public.course_lessons(id) on delete set null;

alter table public.study_time_logs
  add column if not exists study_plan_activity_id uuid
  references public.study_plan_activities(id) on delete set null;

create unique index if not exists idx_study_time_logs_study_plan_activity
  on public.study_time_logs (study_plan_activity_id)
  where study_plan_activity_id is not null;

create index if not exists idx_study_plan_activities_course_lesson
  on public.study_plan_activities (course_lesson_id)
  where course_lesson_id is not null;

-- Backfill older EF lesson activities when their reference uses the existing EF L.U.L format.
update public.study_plan_activities a
set course_lesson_id = l.id,
    status = case when l.completed_at is not null then 'completed' else a.status end
from public.course_lessons l
where a.user_id = l.user_id
  and a.activity_type = 'study_lesson'
  and a.course_lesson_id is null
  and a.lesson_reference = format('EF %s.%s.%s', l.level, l.unit, l.lesson);

create or replace function public.complete_lesson(p_lesson_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_activity record;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  update public.course_lessons
    set completed_at = coalesce(completed_at, now())
    where id = p_lesson_id and user_id = v_user_id;
  if not found then raise exception 'Lesson not found or not owned by current user'; end if;

  for v_activity in
    update public.study_plan_activities
      set status = 'completed', updated_at = now()
      where course_lesson_id = p_lesson_id and user_id = v_user_id
      returning id, actual_duration_minutes as minutes, title
  loop
    if v_activity.minutes between 1 and 1440 then
      insert into public.study_time_logs(
        user_id, log_date, category, minutes, note, study_plan_activity_id
      ) values (
        v_user_id, (now() at time zone 'America/Sao_Paulo')::date, 'lesson',
        v_activity.minutes, v_activity.title, v_activity.id
      ) on conflict (study_plan_activity_id) where study_plan_activity_id is not null
      do update set
        log_date = excluded.log_date,
        category = excluded.category,
        minutes = excluded.minutes,
        note = excluded.note;
    end if;
  end loop;
end;
$$;

create or replace function public.uncomplete_lesson(p_lesson_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  update public.course_lessons set completed_at = null
    where id = p_lesson_id and user_id = v_user_id;
  if not found then raise exception 'Lesson not found or not owned by current user'; end if;
  update public.study_plan_activities
    set status = 'planned', updated_at = now()
    where course_lesson_id = p_lesson_id and user_id = v_user_id;
end;
$$;

create or replace function public.complete_study_plan_activity(
  p_activity_id uuid,
  p_actual_minutes integer,
  p_note text
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_activity public.study_plan_activities%rowtype;
  v_category text;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_actual_minutes is not null and p_actual_minutes not between 1 and 1440 then
    raise exception 'Actual duration must be between 1 and 1440 minutes';
  end if;
  if char_length(coalesce(p_note, '')) > 5000 then
    raise exception 'Completion note must be at most 5000 characters';
  end if;

  select * into v_activity
    from public.study_plan_activities
    where id = p_activity_id and user_id = v_user_id
    for update;
  if not found then raise exception 'Activity not found or not owned by current user'; end if;
  if v_activity.status = 'completed' then raise exception 'Activity is already completed'; end if;
  if v_activity.activity_type = 'study_lesson' and v_activity.course_lesson_id is null then
    raise exception 'Link this activity to a course lesson before completing it';
  end if;

  if v_activity.course_lesson_id is not null then
    update public.course_lessons
      set completed_at = coalesce(completed_at, now())
      where id = v_activity.course_lesson_id and user_id = v_user_id;
    if not found then raise exception 'Course lesson not found or not owned by current user'; end if;
  end if;

  update public.study_plan_activities
    set status = 'completed',
        actual_duration_minutes = p_actual_minutes,
        completion_note = nullif(trim(coalesce(p_note, '')), ''),
        updated_at = now()
    where id = p_activity_id and user_id = v_user_id;

  if p_actual_minutes is not null then
    v_category := case v_activity.activity_type
      when 'study_lesson' then 'lesson'
      when 'flashcard_review' then 'flashcards'
      when 'watch_video' then 'listening'
      when 'write_english' then 'writing'
      when 'conversation_class' then 'class'
      when 'ef_review' then 'lesson'
    end;
    insert into public.study_time_logs(
      user_id, log_date, category, minutes, note, study_plan_activity_id
    )
    values (
      v_user_id,
      (now() at time zone 'America/Sao_Paulo')::date,
      v_category,
      p_actual_minutes,
      coalesce(nullif(trim(coalesce(p_note, '')), ''), v_activity.title),
      v_activity.id
    ) on conflict (study_plan_activity_id) where study_plan_activity_id is not null
    do update set
      log_date = excluded.log_date,
      category = excluded.category,
      minutes = excluded.minutes,
      note = excluded.note;
  end if;
end;
$$;

revoke all on function public.complete_lesson(uuid) from public, anon;
revoke all on function public.uncomplete_lesson(uuid) from public, anon;
revoke all on function public.complete_study_plan_activity(uuid, integer, text) from public, anon;
grant execute on function public.complete_lesson(uuid) to authenticated;
grant execute on function public.uncomplete_lesson(uuid) to authenticated;
grant execute on function public.complete_study_plan_activity(uuid, integer, text) to authenticated;
notify pgrst, 'reload schema';
