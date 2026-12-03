-- 0041_quiz_attempts.sql
--
-- Every quiz attempt, pass or fail, with its score.
--
-- The contract (čl. 2) requires the admin panel to show quiz results. Until
-- now `POST /api/modules/:moduleId/quiz/attempt` computed a score, returned it
-- to the student and discarded it: the only trace was `module_progress.
-- quiz_done = true`, and only on a pass. A failed attempt left nothing at all.
--
-- ## The row is immutable
--
-- An attempt is a record of what happened. Nothing updates one, so there is no
-- `updated_at` and no `set_updated_at()` trigger.
--
-- ## Nobody but the server writes, and that includes the student
--
-- One SELECT policy (own rows) and no INSERT/UPDATE/DELETE policy at all. A
-- score must never be writable by the student it describes; the attempt route
-- inserts through the service role after scoring server-side. Same reasoning as
-- `notifications` (0025).
--
-- Staff read attempts through `GET /api/admin/courses/:id/stats`, which runs on
-- the service role behind `assertCanAuthorCourse` — the same way they already
-- read `module_progress`, which grants staff nothing either.
--
-- ## `quiz_id` is SET NULL, `module_id` cascades
--
-- An admin may delete a quiz and build a new one on the same module; the history
-- of what a student scored should survive that. Deleting the module (or the
-- student) removes the context the attempt was about, so those cascade.
-- `passing_score` is snapshotted for the same reason: the threshold that decided
-- `passed` is the one that applied at the time, not whatever the quiz says now.
--
-- ## No backfill
--
-- Scores were never stored, so none can be recovered. A `module_progress` row
-- with `quiz_done = true` and no attempt here is a pass from before this
-- migration; the UI shows it as passed without a score.

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  quiz_id uuid references public.quizzes (id) on delete set null,
  student_id uuid not null references public.profiles (id) on delete cascade,
  score integer not null check (score between 0 and 100),
  correct_count integer not null check (correct_count >= 0),
  question_count integer not null check (question_count > 0),
  passing_score integer not null check (passing_score between 0 and 100),
  passed boolean not null,
  created_at timestamptz not null default now(),
  constraint quiz_attempts_correct_le_questions check (correct_count <= question_count)
);

comment on table public.quiz_attempts is
  'One row per quiz attempt (pass and fail). Written only by the attempt route via the service role.';
comment on column public.quiz_attempts.passing_score is
  'Snapshot of quizzes.passing_score at the time of the attempt.';

create index quiz_attempts_module_student_idx
  on public.quiz_attempts (module_id, student_id);

-- Grants open the door; RLS is the lock. Required since Supabase stopped
-- granting new tables automatically — see 0039.
grant select on public.quiz_attempts to anon;
grant select, insert, update, delete on public.quiz_attempts to authenticated, service_role;

alter table public.quiz_attempts enable row level security;

create policy "quiz_attempts_select_own"
  on public.quiz_attempts for select
  to authenticated
  using (student_id = (select auth.uid()));

-- No INSERT, UPDATE or DELETE policy, deliberately: see the header.
