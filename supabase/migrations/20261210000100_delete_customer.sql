-- Admins can delete a client who has no orders (e.g. duplicates entered by mistake).
-- Walk-in clients are a profile row only; online clients also lose their sign-in account (auth user -> profile cascade).
-- Clients with orders are kept: orders, payments and receipts are business records.
create or replace function public.delete_customer(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  if not public.has_permission('employees.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into p from public.profiles where id = p_id;
  if not found or p.role <> 'customer' then raise exception 'not_found' using errcode = '22023'; end if;
  if exists (select 1 from public.orders where customer_id = p_id) then raise exception 'customer_has_orders' using errcode = '22023'; end if;
  if p.is_walk_in then
    delete from public.profiles where id = p_id;
  else
    delete from auth.users where id = p_id;
    delete from public.profiles where id = p_id;
  end if;
end $$;
revoke all on function public.delete_customer(uuid) from public, anon;
grant execute on function public.delete_customer(uuid) to authenticated;
