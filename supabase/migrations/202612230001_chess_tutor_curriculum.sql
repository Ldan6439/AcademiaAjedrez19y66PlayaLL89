-- Chess Tutor curriculum import and protected topic assessments
alter table public.levels add column if not exists source_step text, add column if not exists source_folder text;
alter table public.lessons add column if not exists source_section text, add column if not exists source_category text, add column if not exists source_folder text;
alter table public.exercises add column if not exists source_id text, add column if not exists source_file text, add column if not exists source_number integer;
alter table public.exercises drop constraint if exists exercises_exercise_type_check;
alter table public.exercises add constraint exercises_exercise_type_check check (exercise_type = any (array['text','piece-name','square-name','multiple-choice','single-square','smart-square','select-squares','move','play-move','sequence','setup-position','arrows','markers','game']));
create table if not exists public.theory_slides (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  source_id text not null unique,
  source_file text,
  title text not null,
  position_fen text,
  content text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.theory_slides enable row level security;
grant select, insert, update, delete on public.theory_slides to authenticated;
create policy "admins manage theory slides" on public.theory_slides for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "published theory slides visible to learners" on public.theory_slides for select to authenticated using ((select private.is_admin()) or exists (select 1 from public.lessons le join public.levels lv on lv.id=le.level_id join public.courses c on c.id=lv.course_id where le.id=theory_slides.lesson_id and le.is_published and lv.is_published and c.is_published));
create index if not exists theory_slides_lesson_order_idx on public.theory_slides(lesson_id,sort_order);
create index if not exists exercises_lesson_order_idx on public.exercises(lesson_id,sort_order);
create unique index if not exists levels_source_path_uidx on public.levels(course_id,source_step,source_folder) where source_step is not null and source_folder is not null;
create unique index if not exists lessons_source_path_uidx on public.lessons(level_id,source_section) where source_section is not null;
create unique index if not exists exercises_source_id_uidx on public.exercises(source_id) where source_id is not null;
alter table public.topic_evaluations add constraint topic_evaluations_pass_threshold_check check (passed=(percentage>=70));
alter table public.topic_evaluations add column if not exists status text not null default 'completed';
alter table public.topic_evaluations drop constraint if exists topic_evaluations_status_check;
alter table public.topic_evaluations add constraint topic_evaluations_status_check check (status in ('in_progress','completed'));
alter table public.topic_evaluations alter column completed_at drop not null, alter column completed_at drop default;
alter table public.exercise_attempts add column if not exists topic_evaluation_id uuid references public.topic_evaluations(id) on delete cascade;
create index if not exists exercise_attempts_topic_eval_idx on public.exercise_attempts(topic_evaluation_id,exercise_id);
drop policy if exists "Students create own topic evaluations" on public.topic_evaluations;
drop policy if exists "learners submit own attempts" on public.exercise_attempts;
create policy "admins manage topic evaluations" on public.topic_evaluations for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create unique index if not exists exercise_attempts_one_per_topic_exercise_uidx on public.exercise_attempts(topic_evaluation_id,exercise_id) where topic_evaluation_id is not null;
