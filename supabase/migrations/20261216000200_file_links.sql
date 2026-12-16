-- PDFs and Excel files opened OUTSIDE the app (person, 2026-12-16: "ila dkhlt chi pdf ... ndiirouh kaytftah outside app").
-- In the iPad home-screen app, the Android app and the Mac app a file link used to replace the platform's own screen.
-- The server now renders the file for the signed-in user, stores a copy under exports/<user id>/ and hands back a
-- short signed link that Safari, Chrome or Preview can open without the user's session. Copies are removed after an hour.
insert into storage.buckets (id, name, public) values ('exports', 'exports', false) on conflict (id) do nothing;

drop policy if exists "exports own read" on storage.objects;
create policy "exports own read" on storage.objects for select to authenticated
  using (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "exports own write" on storage.objects;
create policy "exports own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "exports own delete" on storage.objects;
create policy "exports own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text);
