-- COSTUM TAILOR · storage buckets
-- catalog: public product & fabric photography (staff upload)
-- private: customer files (reference photos), path = <user_id>/<file>; staff with customers.view can read
insert into storage.buckets (id, name, public) values ('catalog', 'catalog', true) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('private', 'private', false) on conflict (id) do nothing;

create policy "catalog public read" on storage.objects for select to anon, authenticated using (bucket_id = 'catalog');
create policy "catalog staff write" on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog' and public.has_permission('catalog.manage'));
create policy "catalog staff update" on storage.objects for update to authenticated
  using (bucket_id = 'catalog' and public.has_permission('catalog.manage'));
create policy "catalog staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'catalog' and public.has_permission('catalog.manage'));

create policy "private own read" on storage.objects for select to authenticated
  using (bucket_id = 'private' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_permission('customers.view')));
create policy "private own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'private' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "private own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'private' and (storage.foldername(name))[1] = auth.uid()::text);
