-- Security review 2026-11-29 (answer-key leak, carried over from the InsForge schema).
--
-- Students link questions to their own open assessment themselves (quiz-generate does it as the student).
-- The INSERT policy only checked "own open assessment" + "question validated", so a student could add a
-- question of an OPEN quiz to a second quiz, submit that one (answer-evaluate returns correctAnswer) or
-- read it with quiz_review(), and learn the answer before answering the first quiz.
--
-- Fix: every question belongs to exactly one assessment. quiz-generate always creates fresh questions for
-- the quiz it fills, so this never blocks a real flow; re-linking an existing question now fails with
-- unique_violation. DATA IMPORT: check the InsForge dump has no question in two assessments first
-- (SELECT question_id FROM assessment_questions GROUP BY 1 HAVING count(*) > 1).
DROP INDEX IF EXISTS public.assessment_questions_question_idx;
CREATE UNIQUE INDEX assessment_questions_question_key ON public.assessment_questions (question_id);
