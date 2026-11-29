-- Storage buckets + access control. Ported to Supabase 2026-11-29 (InsForge version: same rules).
-- Supabase storage.objects uses bucket_id / name / owner_id (InsForge: bucket / key / uploaded_by),
-- RLS is already on and the table belongs to Supabase, so no ALTER TABLE / GRANT on it here.
--
--   curriculum       licensed textbook PDFs. App admins only (is_admin()).
--                    Ingestion scripts use the secret key (service_role), which bypasses RLS.
--   student-uploads  name = '<auth uid>/...'. The owner may read, overwrite and delete their own
--                    folder. Writing (insert/update) also requires has_consent(.., 'document_upload')
--                    (true for a student's own account since 2026-11-15). Delete never needs consent,
--                    so a student can always remove their own data.
--
-- Any bucket not named here has no end-user access (service_role only). Never make these buckets
-- public: public buckets serve files without RLS.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('curriculum',      'curriculum',      false, 104857600, ARRAY['application/pdf']),
  -- Images only, at most 4 MB (same limits as public.uploaded_documents).
  ('student-uploads', 'student-uploads', false, 4194304,   ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- student-uploads: path-scoped, owner only
-- ---------------------------------------------------------------------------
CREATE POLICY student_uploads_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'student-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

CREATE POLICY student_uploads_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'student-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (SELECT public.has_consent((SELECT auth.uid()), 'document_upload'))
  );

CREATE POLICY student_uploads_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'student-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'student-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (SELECT public.has_consent((SELECT auth.uid()), 'document_upload'))
  );

CREATE POLICY student_uploads_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'student-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

-- ---------------------------------------------------------------------------
-- curriculum: app admins only (all four operations)
-- ---------------------------------------------------------------------------
CREATE POLICY curriculum_admin_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'curriculum' AND (SELECT public.is_admin()));

CREATE POLICY curriculum_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'curriculum' AND (SELECT public.is_admin()));

CREATE POLICY curriculum_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING      (bucket_id = 'curriculum' AND (SELECT public.is_admin()))
  WITH CHECK (bucket_id = 'curriculum' AND (SELECT public.is_admin()));

CREATE POLICY curriculum_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'curriculum' AND (SELECT public.is_admin()));
