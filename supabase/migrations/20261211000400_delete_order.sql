-- Admins can delete orders (person's request 2026-12-11), e.g. test orders or orders entered by mistake.
-- Permanent: the order, its lines, payments, invoices, history and notes are removed together.
create or replace function public.delete_order(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('employees.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.orders where id = p_id) then raise exception 'not_found' using errcode = '22023'; end if;
  delete from public.payments where order_id = p_id;
  delete from public.invoices where order_id = p_id;
  delete from public.orders where id = p_id;
end $$;
revoke all on function public.delete_order(uuid) from public, anon;
grant execute on function public.delete_order(uuid) to authenticated;
