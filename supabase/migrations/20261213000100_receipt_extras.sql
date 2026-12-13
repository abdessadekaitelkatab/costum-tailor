-- Bon de commande extras (2026-12-13): who took the order, how the advance was paid,
-- the address / phone of each workshop, and the token for the tracking QR code.

-- 1. who took the order (staff member signed in when the order was saved)
alter table public.orders add column if not exists created_by uuid default auth.uid() references public.profiles(id) on delete set null;

-- earlier orders: best guess from the journal, then the advance payment, then the first status change
alter table public.orders disable trigger user;
update public.orders o set created_by = x.actor_id
  from (select distinct on (record_id) record_id, actor_id from public.audit_logs
         where table_name = 'orders' and action = 'INSERT' and actor_id is not null order by record_id, created_at) x
 where o.created_by is null and x.record_id = o.id::text;
update public.orders o set created_by = x.recorded_by
  from (select distinct on (order_id) order_id, recorded_by from public.payments
         where recorded_by is not null order by order_id, created_at) x
 where o.created_by is null and x.order_id = o.id;
update public.orders o set created_by = x.changed_by
  from (select distinct on (order_id) order_id, changed_by from public.production_status_history
         where changed_by is not null order by order_id, created_at) x
 where o.created_by is null and x.order_id = o.id;
alter table public.orders enable trigger user;

-- 2. workshop address / phone shown on the receipt of each workshop (edited in Réglages)
insert into public.settings(key, value, is_public)
values ('atelier_contacts', '{"casablanca":{},"agadir":{}}'::jsonb, true)
on conflict (key) do nothing;

-- 3. receipt data: + token (tracking QR), taken_by (staff only), payments, atelier_contact
create or replace function public.order_receipt(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'order_number', o.order_number, 'created_at', o.created_at, 'fitting_at', o.fitting_at,
      'due_at', o.due_at, 'estimated_completion', o.estimated_completion, 'subtotal', o.subtotal, 'discount', o.discount,
      'delivery_fee', o.delivery_fee, 'total', o.total, 'paid', o.amount_paid - o.amount_refunded,
      'payment_method', o.payment_method, 'delivery_method', o.delivery_method, 'delivery_address', o.delivery_address,
      'customer_notes', o.customer_notes, 'status', o.status, 'token', o.receipt_token,
      'atelier', o.atelier, 'service', o.service, 'make', o.make, 'retouche_lines', o.retouche_lines, 'group_label', o.group_label),
    'customer', jsonb_build_object('full_name', p.full_name, 'phone', p.phone, 'email', p.email,
      'claim_code', case when p.is_walk_in then p.claim_code end),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'product', i.product_snapshot->'name', 'parts', i.product_snapshot->'parts', 'fabric', i.fabric_snapshot->'name',
        'sku', i.fabric_snapshot->>'sku', 'quantity', i.quantity, 'line_total', i.line_total,
        'profile', (select s.profile_name from public.order_measurement_snapshots s where s.order_item_id = i.id limit 1),
        'details', coalesce((select jsonb_agg(jsonb_build_object('part', coalesce(co.part, 'extras'), 'option', c.option_name,
              'value', c.value_name, 'text', c.text_value) order by coalesce(co.sort, 999))
            from public.order_customizations c left join public.customization_options co on co.code = c.option_code
           where c.order_item_id = i.id), '[]'::jsonb)) order by i.created_at)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'taken_by', (select s.full_name from public.profiles s join public.roles r on r.code = s.role
                  where s.id = o.created_by and r.is_staff),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', pm.amount, 'method', pm.method, 'kind', pm.kind, 'at', pm.created_at)
                  order by pm.created_at)
               from public.payments pm where pm.order_id = o.id and pm.status = 'succeeded' and pm.kind <> 'refund'), '[]'::jsonb),
    'atelier_contact', coalesce(public.setting('atelier_contacts') -> o.atelier, '{}'::jsonb),
    'company', coalesce(public.setting('company'), '{}'::jsonb),
    'contact', coalesce(public.setting('contact'), '{}'::jsonb))
  from public.orders o join public.profiles p on p.id = o.customer_id
  where o.receipt_token = p_token and length(p_token) >= 32;
$$;
revoke execute on function public.order_receipt(text) from public;
grant execute on function public.order_receipt(text) to anon, authenticated;
