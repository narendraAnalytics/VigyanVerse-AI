-- Owner 2026-12-06: the Library's price row says just "Library" (was "Knowledge Library: ask a question").
-- Label text only; the price (Rs 5, migration library-price-5) is unchanged.
UPDATE public.task_prices SET label = 'Library: ask a question' WHERE task = 'library_ask';
