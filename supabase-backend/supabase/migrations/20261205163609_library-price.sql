-- Knowledge Library price (owner 2026-12-05): Rs 3 per answered question (was Rs 1 in knowledge-library). Questions that
-- are declined (not science, unsafe, upset) stay free. A spoken question also pays voice_input in voice-transcribe.
UPDATE public.task_prices SET price_paise = 300 WHERE task = 'library_ask';
