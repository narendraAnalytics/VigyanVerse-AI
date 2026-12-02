-- Online Class prices UP (owner 2026-12-02: "start with 2 or 3, not 0.50"). Teaching (lesson + re-teach) stays FREE.
-- Speaking is still charged by the shared voice tasks (voice_input Rs 0.50 per spoken answer / doubt, class_dictate Rs 1
-- per 30 s), so the class prices are set to make round totals for the student:
--   a doubt ............... Rs 2 spoken (0.50 + 1.50)  / Rs 1.50 typed
--   what I understood ..... Rs 3 spoken (1 + 2)        / Rs 2.50 typed (Rs 2 with the teacher muted)
--   each question ......... Rs 2 spoken (0.50 + 1.50)  / Rs 1.50 typed (Rs 1 with the teacher muted)
--   exam answer marked .... Rs 4 (Rs 3 with the teacher muted), speaking the answer Rs 1 per 30 s
-- A typical section by voice = Rs 7; AI cost ~Rs 1.2 (model_usage 2026-12-02) = ~80% gross margin.
-- The AI tutor's own prices (tutor_turn, voice_input, voice_read, photos, quizzes) are NOT changed.
UPDATE public.task_prices SET price_paise = 150 WHERE task = 'class_doubt';
UPDATE public.task_prices SET price_paise = 200 WHERE task = 'class_understood_voice';
UPDATE public.task_prices SET price_paise = 250 WHERE task = 'class_check_voice';
UPDATE public.task_prices SET price_paise = 200 WHERE task = 'class_check';
UPDATE public.task_prices SET price_paise = 150 WHERE task = 'class_answer_voice';
UPDATE public.task_prices SET price_paise = 100 WHERE task = 'class_answer';
UPDATE public.task_prices SET price_paise = 400 WHERE task = 'class_exam_voice';
UPDATE public.task_prices SET price_paise = 300 WHERE task = 'class_exam';
