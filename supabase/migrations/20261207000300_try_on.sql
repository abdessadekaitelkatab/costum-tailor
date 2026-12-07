-- Virtual try-on: staff take the client's photo (with the client's consent) and an image service renders the client
-- wearing the suit chosen in the order. Photos and results are private files in the 'private' bucket under
-- <customer_id>/tryon/; the client sees the results of their own orders.
create table public.try_ons (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid references public.order_items(id) on delete set null,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  photo_path text not null,
  result_path text,
  status text not null default 'pending' check (status in ('pending','done','failed')),
  error text,
  provider_request_id text,
  provider_status_url text,
  consent_at timestamptz not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index try_ons_order_idx on public.try_ons(order_id, created_at desc);
create index try_ons_customer_idx on public.try_ons(customer_id);
create trigger t_try_ons_upd before update on public.try_ons for each row execute function public.set_updated_at();
alter table public.try_ons enable row level security;

create policy try_ons_read on public.try_ons for select to authenticated
  using (customer_id = auth.uid() or public.has_permission('customers.view'));
create policy try_ons_staff_insert on public.try_ons for insert to authenticated
  with check (public.has_permission('orders.manage') and created_by = auth.uid()
              and exists (select 1 from public.orders o where o.id = order_id and o.customer_id = try_ons.customer_id));
create policy try_ons_staff_update on public.try_ons for update to authenticated
  using (public.has_permission('orders.manage')) with check (public.has_permission('orders.manage'));
create policy try_ons_staff_delete on public.try_ons for delete to authenticated
  using (public.has_permission('orders.manage'));
grant select, insert, update, delete on public.try_ons to authenticated;

-- staff may write try-on files into a client's private folder
create policy "private staff tryon write" on storage.objects for insert to authenticated
  with check (bucket_id = 'private' and (storage.foldername(name))[2] = 'tryon' and public.has_permission('orders.manage'));
create policy "private staff tryon delete" on storage.objects for delete to authenticated
  using (bucket_id = 'private' and (storage.foldername(name))[2] = 'tryon' and public.has_permission('orders.manage'));
-- the client reads their own try-on files, also after a walk-in record was merged into their account
create policy "private tryon owner read" on storage.objects for select to authenticated
  using (bucket_id = 'private' and exists (select 1 from public.try_ons t where t.customer_id = auth.uid() and (t.photo_path = name or t.result_path = name)));
