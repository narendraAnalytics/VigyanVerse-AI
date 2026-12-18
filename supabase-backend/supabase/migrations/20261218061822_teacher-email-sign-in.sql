-- TEACHER SIGN-IN BY EMAIL CODE (owner 2026-12-18). Teachers still sign in with a TEACHER ID + password, but the account
-- now uses a REAL platform inbox (the first: admin@vigyanverseai.live, never a personal address) and NO first password is
-- ever written to a file: make-teacher.ts makes the account with an unknown password and Supabase mails a 6-digit code
-- (the recovery template); the teacher types it at the staff door and chooses their own password. "Forgot password?" at
-- the staff door sends a new code the same way. The Teacher ID lives in app_metadata.teacher_id (only the server key can
-- set app_metadata; user_metadata is editable by the user, so it must never be trusted for this).

-- Teacher ID -> the inbox the account signs in with. Called by the site's auth route (anon) for sign-in, code and reset.
-- Returns NULL for anything that is not an active teacher account; the route then gives the same neutral answer.
-- What it can reveal: that a Teacher ID exists and its platform inbox (a public staff address, not a person's mail).
CREATE FUNCTION public.teacher_sign_in_email(p_teacher_id text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT u.email::text
  FROM auth.users u
  JOIN public.profiles p ON p.id = u.id AND p.role = 'teacher'
  WHERE u.raw_app_meta_data ->> 'teacher_id' = lower(btrim(p_teacher_id))
    AND u.deleted_at IS NULL
    AND u.email IS NOT NULL
  ORDER BY u.created_at
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.teacher_sign_in_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.teacher_sign_in_email(text) TO anon, authenticated;

-- The house class ("VigyanVerse Class 10") goes to this teacher (make-teacher.ts, server key only). Needed because the
-- server key cannot read the school tables, and when a teacher account is deleted the class keeps its students but has
-- no teacher (school_classes.teacher_id ON DELETE SET NULL). Links every student again (sharing off stays off).
CREATE FUNCTION public.teacher_take_house_class(p_teacher uuid, p_by uuid)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_class uuid;
BEGIN
  SELECT id INTO v_class FROM public.school_classes WHERE is_house FOR UPDATE;
  IF v_class IS NULL THEN
    RAISE EXCEPTION 'no_house_class' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.school_class_transfer(v_class, p_teacher, p_by);
  PERFORM private.link_to_house(s.profile_id) FROM public.students s;
  RETURN v_class;
END;
$$;
REVOKE ALL ON FUNCTION public.teacher_take_house_class(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_take_house_class(uuid, uuid) TO service_role;
