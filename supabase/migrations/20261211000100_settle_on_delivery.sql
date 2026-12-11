-- "Livré" means the client has paid everything (person's rule 2026-12-10): when an order moves to delivered,
-- whatever is still owed is recorded as an in-shop payment. Done in the database so every path (status form,
-- timeline buttons, workshop) behaves the same.
create or replace function public.settle_on_delivery() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_due numeric;
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    v_due := round(new.total - (new.amount_paid - new.amount_refunded), 2);
    if v_due > 0 then
      insert into public.payments(order_id, kind, method, amount, status, provider, recorded_by, note)
      values (new.id, case when new.amount_paid > 0 then 'balance' else 'full' end, 'in_store', v_due, 'succeeded', 'manual', auth.uid(), 'Reste payé à la livraison');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_settle_on_delivery on public.orders;
create trigger orders_settle_on_delivery after update of status on public.orders
  for each row execute function public.settle_on_delivery();

-- Orders already delivered with a balance left: settle them the same way.
insert into public.payments(order_id, kind, method, amount, status, provider, note)
select o.id, case when o.amount_paid > 0 then 'balance' else 'full' end, 'in_store',
       round(o.total - (o.amount_paid - o.amount_refunded), 2), 'succeeded', 'manual', 'Reste payé à la livraison'
  from public.orders o
 where o.status = 'delivered' and o.total - (o.amount_paid - o.amount_refunded) > 0;
