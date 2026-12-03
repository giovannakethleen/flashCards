-- Rebuilds pending activities around the official 20-hour weekly routine.
-- Run in the Supabase SQL Editor after course-progress.sql,
-- study-plan.sql, and study-plan-course-completion.sql.
-- Completed calendar entries and study-time logs are preserved.

begin;

alter table public.study_plan_activities
  drop constraint if exists study_plan_activities_activity_type_check;

alter table public.study_plan_activities
  add constraint study_plan_activities_activity_type_check
  check (activity_type in (
    'study_lesson', 'flashcard_review', 'watch_video', 'write_english',
    'conversation_class', 'ef_review'
  ));

do $$
declare
  v_user_id uuid;
  v_start_date date := (now() at time zone 'America/Sao_Paulo')::date;
  v_end_date date;
  v_pending_tasks integer;
  v_available_weekdays integer;
  v_inserted integer;
begin
  -- Prefer the owner of the imported A1 plan; otherwise require one unambiguous course goal.
  begin
    select user_id into strict v_user_id
      from public.study_plan_activities
      where plan_name like 'A1%Level 2'
      group by user_id;
  exception when no_data_found then
    select user_id into strict v_user_id
      from public.goals
      where name = 'Curso EF: níveis 2 a 6';
  end;

  select departure_date into strict v_end_date
    from public.goals
    where user_id = v_user_id
      and name = 'Curso EF: níveis 2 a 6';

  if v_end_date < v_start_date then
    raise exception 'A data de embarque (%) já passou; atualize a meta antes de gerar o calendário.', v_end_date;
  end if;

  select count(*) into v_pending_tasks
    from public.course_lessons
    where user_id = v_user_id
      and level between 2 and 6
      and completed_at is null;

  select count(*) into v_available_weekdays
    from generate_series(v_start_date, v_end_date, interval '1 day') as d(day_date)
    where extract(isodow from d.day_date) between 1 and 5;

  if v_pending_tasks > v_available_weekdays then
    raise exception 'Há % tarefas EF pendentes, mas só % dias úteis até o embarque. Ajuste o prazo ou a frequência antes de substituir o calendário.', v_pending_tasks, v_available_weekdays;
  end if;

  -- Remove all unfinished activities, including old imported A1 rows and stale EF rows.
  -- Completed entries and study-time logs remain as history.
  delete from public.study_plan_activities
    where user_id = v_user_id
      and status <> 'completed';

  -- Five EF sessions per Monday-Friday. Each 120-minute block is a 45-minute
  -- lesson plus 75 minutes of practice. Progress tests count as EF sessions too.
  with pending_tasks as (
    select l.*,
      row_number() over (
        order by l.level,
          case when l.kind = 'progress_test' then 1 else 0 end,
          l.unit, l.lesson
      ) as task_number
    from public.course_lessons l
    where l.user_id = v_user_id
      and l.level between 2 and 6
      and l.completed_at is null
  ), weekdays as (
    select d.day_date::date as activity_date,
      row_number() over (order by d.day_date) as task_number
    from generate_series(v_start_date, v_end_date, interval '1 day') as d(day_date)
    where extract(isodow from d.day_date) between 1 and 5
  )
  insert into public.study_plan_activities (
    user_id, title, activity_type, starts_on, start_time,
    duration_minutes, actual_duration_minutes, lesson_reference,
    plan_name, status, course_lesson_id
  )
  select v_user_id,
    case when t.kind = 'progress_test'
      then format('Teste de progresso — Nível %s', t.level)
      else format('Nível %s · Unidade %s · Lição %s', t.level, t.unit, t.lesson)
    end,
    'study_lesson', w.activity_date, null, 120, null,
    case when t.kind = 'progress_test'
      then format('Teste do nível %s · bloco de 2 h', t.level)
      else format('EF %s.%s.%s · aula 45 min + prática 75 min', t.level, t.unit, t.lesson)
    end,
    'Plano oficial 20h/semana', 'planned', t.id
  from pending_tasks t
  join weekdays w using (task_number)
  on conflict (user_id, plan_name, starts_on, title)
    where plan_name is not null do nothing;

  get diagnostics v_inserted = row_count;
  raise notice 'Sessões EF adicionadas: %', v_inserted;

  -- Recurring activities: conversations Mon/Wed/Fri/Sat; video+report Tue/Thu/Sat;
  -- cards Mon-Sat; active EF review Mon-Fri. No fixed times are imposed.
  with days as (
    select d.day_date::date as activity_date,
      extract(isodow from d.day_date)::integer as weekday
    from generate_series(v_start_date, v_end_date, interval '1 day') as d(day_date)
  ), rules(weekday, activity_type, title, duration_minutes) as (
    values
      (1, 'conversation_class', 'Conversação em inglês', 45),
      (3, 'conversation_class', 'Conversação em inglês', 45),
      (5, 'conversation_class', 'Conversação em inglês', 45),
      (6, 'conversation_class', 'Conversação em inglês', 45),
      (2, 'watch_video', 'Vídeo em inglês', 30),
      (2, 'write_english', 'Relato do vídeo em inglês', 30),
      (4, 'watch_video', 'Vídeo em inglês', 30),
      (4, 'write_english', 'Relato do vídeo em inglês', 30),
      (6, 'watch_video', 'Vídeo em inglês', 30),
      (6, 'write_english', 'Relato do vídeo em inglês', 30),
      (1, 'flashcard_review', 'Revisar cards vencidos', 20),
      (2, 'flashcard_review', 'Revisar cards vencidos', 20),
      (3, 'flashcard_review', 'Revisar cards vencidos', 20),
      (4, 'flashcard_review', 'Revisar cards vencidos', 20),
      (5, 'flashcard_review', 'Revisar cards vencidos', 20),
      (6, 'flashcard_review', 'Revisar cards vencidos', 20),
      (1, 'ef_review', 'Revisão ativa do conteúdo EF', 24),
      (2, 'ef_review', 'Revisão ativa do conteúdo EF', 24),
      (3, 'ef_review', 'Revisão ativa do conteúdo EF', 24),
      (4, 'ef_review', 'Revisão ativa do conteúdo EF', 24),
      (5, 'ef_review', 'Revisão ativa do conteúdo EF', 24)
  )
  insert into public.study_plan_activities (
    user_id, title, activity_type, starts_on, start_time,
    duration_minutes, actual_duration_minutes, lesson_reference,
    plan_name, status
  )
  select v_user_id, r.title, r.activity_type, d.activity_date, null,
    r.duration_minutes, null, null, 'Plano oficial 20h/semana', 'planned'
  from days d
  join rules r on r.weekday = d.weekday
  on conflict (user_id, plan_name, starts_on, title)
    where plan_name is not null do nothing;

  get diagnostics v_inserted = row_count;
  raise notice 'Atividades recorrentes adicionadas: %', v_inserted;
end;
$$;

commit;

notify pgrst, 'reload schema';
