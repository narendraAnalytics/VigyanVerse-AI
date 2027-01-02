-- Run after the migration inside BEGIN: it ends with an exception, so nothing is ever kept.
do $$
declare a uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (a, 'report-test@example.test');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.answer_reports (message_id, answer, reason) values (null, 'x', 'wrong');
  begin
    perform 1 from public.answer_reports;
    raise exception 'FAIL: a student can read reports';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.answer_reports (user_id, answer, reason) values (gen_random_uuid(), 'x', 'wrong');
    raise exception 'FAIL: a student can set another user';
  exception when insufficient_privilege then null;
  end;
  reset role;
  if (select user_id from public.answer_reports where answer = 'x') <> a then raise exception 'FAIL: wrong owner'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
