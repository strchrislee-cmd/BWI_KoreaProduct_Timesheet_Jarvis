-- 2026-12-01 · 게시판 pictures (Ctrl+V into a post): a private Storage bucket "board". Signed-in people view
-- them (the app asks for short-lived links); each person uploads into their own folder (board/<user id>/…);
-- the uploader or an admin deletes. Pictures only, up to 5 MB each (the app shrinks them before upload).
-- Run once in the Supabase SQL Editor after 0027 (Supabase Storage; not part of the local DB tests).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('board', 'board', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists board_images_read on storage.objects;
create policy board_images_read on storage.objects for select to authenticated
  using (bucket_id = 'board');

drop policy if exists board_images_upload on storage.objects;
create policy board_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'board' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists board_images_delete on storage.objects;
create policy board_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'board' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
