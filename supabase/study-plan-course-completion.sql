-- Execute no SQL Editor do Supabase após study-plan.sql e course-progress.sql.
alter table public.study_plan_activities
  add column if not exists course_lesson_id uuid
  references public.course_lessons(id) on delete set null;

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
      returning coalesce(actual_duration_minutes, duration_minutes) as minutes, title
  loop
    if v_activity.minutes between 1 and 1440 then
      insert into public.study_time_logs(user_id, log_date, category, minutes, note)
      values (v_user_id, (now() at time zone 'America/Sao_Paulo')::date, 'lesson',
        v_activity.minutes, v_activity.title);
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

revoke all on function public.complete_lesson(uuid) from public, anon;
revoke all on function public.uncomplete_lesson(uuid) from public, anon;
grant execute on function public.complete_lesson(uuid) to authenticated;
grant execute on function public.uncomplete_lesson(uuid) to authenticated;
notify pgrst, 'reload schema';
