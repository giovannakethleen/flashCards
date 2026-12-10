-- Execute after study-plan.sql, course-progress.sql, and
-- study-plan-course-completion.sql.
create or replace function public.replace_future_weekly_template(
  p_start_date date,
  p_end_date date,
  p_activities jsonb
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_deleted integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_start_date is null or p_end_date is null or p_start_date > p_end_date then
    raise exception 'Invalid replacement date range';
  end if;
  if coalesce(jsonb_typeof(p_activities), '') <> 'array' then
    raise exception 'Activities must be a JSON array';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_activities) as activity(
      starts_on date,
      course_lesson_id uuid
    )
    where activity.starts_on < p_start_date
       or activity.starts_on > p_end_date
       or (
         activity.course_lesson_id is not null
         and not exists (
           select 1
           from public.course_lessons lesson
           where lesson.id = activity.course_lesson_id
             and lesson.user_id = v_user_id
         )
       )
  ) then
    raise exception 'Invalid activity date or lesson ownership';
  end if;

  delete from public.study_plan_activities
  where user_id = v_user_id
    and plan_name = 'Rotina semanal'
    and starts_on >= p_start_date
    and starts_on <= p_end_date
    and status <> 'completed';
  get diagnostics v_deleted = row_count;

  insert into public.study_plan_activities (
    user_id,
    title,
    activity_type,
    starts_on,
    start_time,
    duration_minutes,
    actual_duration_minutes,
    lesson_reference,
    course_lesson_id,
    plan_name,
    status,
    updated_at
  )
  select
    v_user_id,
    activity.title,
    activity.activity_type,
    activity.starts_on,
    activity.start_time,
    activity.duration_minutes,
    activity.actual_duration_minutes,
    activity.lesson_reference,
    activity.course_lesson_id,
    'Rotina semanal',
    activity.status,
    now()
  from jsonb_to_recordset(p_activities) as activity(
    title text,
    activity_type text,
    starts_on date,
    start_time time,
    duration_minutes integer,
    actual_duration_minutes integer,
    lesson_reference text,
    course_lesson_id uuid,
    status text
  );

  return v_deleted;
end;
$$;

revoke all on function public.replace_future_weekly_template(date, date, jsonb) from public, anon;
grant execute on function public.replace_future_weekly_template(date, date, jsonb) to authenticated;

notify pgrst, 'reload schema';
