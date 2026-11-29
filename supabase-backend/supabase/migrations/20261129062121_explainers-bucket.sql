-- Explainer videos + posters (owner 2026-11-29: move them from InsForge to Supabase Storage).
-- PUBLIC bucket on purpose: the videos are marketing / learning material everyone may watch, served by URL
-- (https://<ref>.supabase.co/storage/v1/object/public/explainers/<key>), same keys as on InsForge
-- (physics/ohms-law-720p.mp4, home/intro-720p.mp4, ...). No storage.objects policy is added: clients can
-- only read through the public URL; uploads use the secret key (scripts/upload-explainers.ts).
-- Egress note: every play counts toward the Free plan's 5 GB/month (the 13 MB intro ~ 390 plays).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('explainers', 'explainers', true, 15728640, ARRAY['video/mp4', 'image/jpeg'])
ON CONFLICT (id) DO NOTHING;
