-- A student reports an AI answer (Google Play: in-app reporting of AI-generated content).
-- Write-only for students; the owner reads the reports in the dashboard.
create table public.answer_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  message_id bigint,
  answer text not null check (char_length(answer) <= 4000),
  reason text not null check (reason in ('wrong', 'unclear', 'unsafe')),
  created_at timestamptz not null default now()
);
create index answer_reports_user on public.answer_reports (user_id);
alter table public.answer_reports enable row level security;
revoke all on public.answer_reports from anon, authenticated;
grant insert (message_id, answer, reason) on public.answer_reports to authenticated;
create policy answer_reports_insert_own on public.answer_reports
  for insert to authenticated with check (user_id = (select auth.uid()));
