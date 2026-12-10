-- Execute after study-plan.sql, course-progress.sql, and study-plan-course-completion.sql.
-- Links quick conversation records to their study-plan activity so edits and deletes
-- stay synchronized with progress.
alter table public.speaking_sessions
  add column if not exists study_plan_activity_id uuid
  references public.study_plan_activities(id) on delete cascade;

create unique index if not exists idx_speaking_sessions_study_plan_activity
  on public.speaking_sessions (study_plan_activity_id);

notify pgrst, 'reload schema';
