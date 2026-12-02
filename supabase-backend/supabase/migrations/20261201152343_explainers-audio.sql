-- Bindu's Class (2026-12-01): Bindu's pre-recorded greeting / question voices (class/*.mp3) live in the PUBLIC explainers
-- bucket next to the videos, so students play them for free. The bucket only accepted video/mp4 + image/jpeg
-- (the first upload of the voices failed with "mime type audio/mpeg is not supported").
UPDATE storage.buckets
SET allowed_mime_types = ARRAY['video/mp4', 'image/jpeg', 'audio/mpeg']
WHERE id = 'explainers';
