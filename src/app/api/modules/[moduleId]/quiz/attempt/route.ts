import { NextResponse } from 'next/server';
import {
  badRequest,
  conflict,
  forbidden,
  parseBody,
  unwrapMany,
  unwrapMaybe,
  unwrapOne,
  withRoute,
} from '@/lib/api/errors';
import { requireUser } from '@/lib/auth/guards';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { uuidSchema } from '@/lib/schemas/common.schema';
import { quizAttemptSchema } from '@/lib/schemas/quizzes.schema';
import { applyModuleProgress, maybeIssueCertificate } from '@/lib/services/progress';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ moduleId: string }> };

/**
 * POST /api/modules/:moduleId/quiz/attempt — score an attempt server-side.
 *
 * Uses the service-role client for two things RLS deliberately forbids the
 * student: reading `answer_keys`, and writing `module_progress`. Because that
 * client bypasses RLS entirely, the purchase check below is the only thing
 * enforcing access — it is not redundant with RLS here, it replaces it.
 */
export const POST = withRoute(async (req, ctx: Ctx) => {
  const { userId } = await requireUser();
  const moduleId = uuidSchema.parse((await ctx.params).moduleId);
  const body = await parseBody(req, quizAttemptSchema);

  const supabase = await createClient();

  const mod = unwrapOne(
    await supabase.from('modules').select('id, course_id').eq('id', moduleId).maybeSingle(),
  );

  const purchase = unwrapMaybe(
    await supabase
      .from('purchases')
      .select('id')
      .eq('course_id', mod.course_id)
      .eq('student_id', userId)
      .eq('status', 'approved')
      .maybeSingle(),
  );
  if (!purchase) throw forbidden('An approved purchase is required for this course');

  // A passed quiz is final: no retaking it.
  //
  // The UI hides the quiz once it is done, but that is presentation — this is
  // what actually prevents a second attempt, because the endpoint is reachable
  // directly. Read with the request-scoped client: students may SELECT their own
  // progress under RLS, so no elevated access is needed to answer the question.
  //
  // Only a *pass* locks. A failed attempt leaves `quiz_done` false and may be
  // retried, which is the point of a passing score rather than one shot.
  const existing = unwrapMaybe(
    await supabase
      .from('module_progress')
      .select('quiz_done')
      .eq('module_id', moduleId)
      .eq('student_id', userId)
      .maybeSingle(),
  );
  if (existing?.quiz_done) throw conflict('You have already passed this quiz');

  const svc = createServiceRoleClient();

  const quiz = unwrapOne(
    await svc.from('quizzes').select('id, passing_score').eq('module_id', moduleId).maybeSingle(),
  );

  const questions = unwrapMany(await svc.from('questions').select('id').eq('quiz_id', quiz.id));
  if (questions.length === 0) throw badRequest('Quiz has no questions');

  const questionIds = new Set(questions.map((q) => q.id));

  // The correct answer per question, read with the service role.
  const keys = unwrapMany(
    await svc
      .from('answer_keys')
      .select('answer_id, question_id')
      .eq('is_correct', true)
      .in('question_id', [...questionIds]),
  );
  const correctByQuestion = new Map(keys.map((k) => [k.question_id, k.answer_id]));

  // Ignore submitted answers for questions outside this quiz, and count only
  // one response per question, so a padded payload cannot inflate the score.
  const seen = new Set<string>();
  let correctCount = 0;
  for (const submitted of body.answers) {
    if (!questionIds.has(submitted.question_id)) continue;
    if (seen.has(submitted.question_id)) continue;
    seen.add(submitted.question_id);
    if (correctByQuestion.get(submitted.question_id) === submitted.answer_id) correctCount += 1;
  }

  const score = Math.round((correctCount / questions.length) * 100);
  const passed = score >= quiz.passing_score;

  // Record the attempt — pass *and* fail — before anything else is written.
  // Staff see these as quiz results (the contract requires them), so the record
  // is the point of the request: if it cannot be stored, the request fails
  // rather than handing the student a score nobody else will ever see.
  //
  // Service role, because `quiz_attempts` has no INSERT policy: a score must
  // never be writable by the student it describes (migration 0041).
  unwrapOne(
    await svc
      .from('quiz_attempts')
      .insert({
        module_id: moduleId,
        quiz_id: quiz.id,
        student_id: userId,
        score,
        correct_count: correctCount,
        question_count: questions.length,
        passing_score: quiz.passing_score,
        passed,
      })
      .select('id')
      .single(),
  );

  let moduleCompleted = false;
  let certificateIssued = false;

  if (passed) {
    const progress = await applyModuleProgress(svc, {
      moduleId,
      studentId: userId,
      quizDone: true,
    });
    moduleCompleted = progress.completed;

    if (progress.completed) {
      const result = await maybeIssueCertificate(svc, {
        courseId: mod.course_id,
        studentId: userId,
      });
      certificateIssued = result.issued;
    }
  }

  return NextResponse.json({
    data: {
      score,
      passing_score: quiz.passing_score,
      passed,
      correct_count: correctCount,
      question_count: questions.length,
      module_completed: moduleCompleted,
      certificate_issued: certificateIssued,
    },
  });
});
