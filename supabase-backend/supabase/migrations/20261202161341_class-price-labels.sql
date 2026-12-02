-- Online Class price labels (owner 2026-12-02: rename "Bindu's Class" to "Online Class"). The class has three
-- teachers now (Bindu Ma'am, Arjun Sir, Tulsi Ma'am), so the labels say "the teacher". Labels only: prices unchanged.
-- Shown on the Pricing page and in "What things cost" on the Credits page.
update public.task_prices set label = 'Online Class: check an explanation' where task = 'class_check';
update public.task_prices set label = 'Online Class: check, with the teacher''s voice' where task = 'class_check_voice';
update public.task_prices set label = 'Online Class: speak an answer (30 s)' where task = 'class_dictate';
update public.task_prices set label = 'Online Class: answer a question, with the teacher''s voice' where task = 'class_answer_voice';
update public.task_prices set label = 'Online Class: answer a question (teacher muted)' where task = 'class_answer';
update public.task_prices set label = 'Online Class: check what you understood (spoken)' where task = 'class_understood_voice';
update public.task_prices set label = 'Online Class: ask the teacher a doubt' where task = 'class_doubt';
