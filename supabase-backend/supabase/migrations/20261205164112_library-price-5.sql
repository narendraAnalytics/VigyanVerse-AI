-- Knowledge Library price (owner 2026-12-05, same day): Rs 5 per answered question "for profit" (was Rs 3 in
-- library-price). Declined questions stay free; a spoken question also pays voice_input (Rs 0.50) in voice-transcribe.
-- AI cost per answer measured ~Rs 0.03-0.08 (featurelib.txt V3).
UPDATE public.task_prices SET price_paise = 500 WHERE task = 'library_ask';
