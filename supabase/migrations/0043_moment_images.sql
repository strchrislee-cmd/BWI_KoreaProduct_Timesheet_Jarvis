-- 0043 (2026-12-13) · 모멘트 사진 (Ctrl+V into a moment): a private Storage bucket "moments", like the board's (0028).
-- The app shrinks a picture to 720p WebP (long side 1280, short side 720) before upload, so one is about 100 KB;
-- the bucket takes up to 1 MB, WebP or JPEG. Signed-in people view (the app asks for short-lived links; a path is
-- only found in a moment they may see); each person uploads into their own folder (moments/<user id>/…); the
-- uploader or an admin deletes. Run once in the Supabase SQL Editor after 0042 (Supabase Storage; not part of the
-- local DB tests).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('moments', 'moments', false, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists moment_images_read on storage.objects;
create policy moment_images_read on storage.objects for select to authenticated
  using (bucket_id = 'moments');

drop policy if exists moment_images_upload on storage.objects;
create policy moment_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists moment_images_delete on storage.objects;
create policy moment_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'moments' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
