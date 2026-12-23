-- Client catalogue: the number the client picked ("v2-33" = model 33 of the printed catalogue v2) is kept on the order line.
-- What a number means (photos, details) lives in packages/shared/src/catalogue.ts. Empty on every other order.
alter table public.order_items add column if not exists catalog_model text
  constraint order_items_catalog_model_fmt check (catalog_model ~ '^v[0-9]{1,3}-[1-9][0-9]{0,2}$');

-- p_drop_buttons: the model is defined by its six buttons, so a "1 to 4 buttons" answer would contradict it on the workshop sheet
create or replace function public.set_item_catalog_model(p_item uuid, p_model text, p_drop_buttons boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare v_order uuid;
begin
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select order_id into v_order from public.order_items where id = p_item;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.assert_order_editable(v_order);
  update public.order_items set catalog_model = nullif(btrim(coalesce(p_model, '')), '') where id = p_item;
  if p_drop_buttons and nullif(btrim(coalesce(p_model, '')), '') is not null then
    delete from public.order_customizations where order_item_id = p_item and option_code = 'jacket_buttons';
  end if;
end $$;
revoke execute on function public.set_item_catalog_model(uuid, text, boolean) from public, anon;
grant execute on function public.set_item_catalog_model(uuid, text, boolean) to authenticated;

-- receipt data: same as 20261213000100, + catalog_model on each piece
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
        'sku', i.fabric_snapshot->>'sku', 'quantity', i.quantity, 'line_total', i.line_total, 'catalog_model', i.catalog_model,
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
