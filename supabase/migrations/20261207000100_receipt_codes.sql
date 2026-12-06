-- receipt: include each detail's option code so the printed receipt can keep only the main lines
-- receipt data by its private link (the client opens it from WhatsApp, no account needed)
create or replace function public.order_receipt(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'order_number', o.order_number, 'created_at', o.created_at, 'fitting_at', o.fitting_at,
      'due_at', o.due_at, 'estimated_completion', o.estimated_completion, 'subtotal', o.subtotal, 'discount', o.discount,
      'delivery_fee', o.delivery_fee, 'total', o.total, 'paid', o.amount_paid - o.amount_refunded,
      'payment_method', o.payment_method, 'delivery_method', o.delivery_method, 'delivery_address', o.delivery_address,
      'customer_notes', o.customer_notes, 'status', o.status),
    'customer', jsonb_build_object('full_name', p.full_name, 'phone', p.phone, 'email', p.email,
      'claim_code', case when p.is_walk_in then p.claim_code end),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'product', i.product_snapshot->'name', 'parts', i.product_snapshot->'parts', 'fabric', i.fabric_snapshot->'name',
        'sku', i.fabric_snapshot->>'sku', 'quantity', i.quantity, 'line_total', i.line_total,
        'profile', (select s.profile_name from public.order_measurement_snapshots s where s.order_item_id = i.id limit 1),
        'details', coalesce((select jsonb_agg(jsonb_build_object('part', coalesce(co.part, 'extras'), 'code', c.option_code, 'option', c.option_name,
              'value', c.value_name, 'text', c.text_value) order by coalesce(co.sort, 999))
            from public.order_customizations c left join public.customization_options co on co.code = c.option_code
           where c.order_item_id = i.id), '[]'::jsonb)) order by i.created_at)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'company', coalesce(public.setting('company'), '{}'::jsonb),
    'contact', coalesce(public.setting('contact'), '{}'::jsonb))
  from public.orders o join public.profiles p on p.id = o.customer_id
  where o.receipt_token = p_token and length(p_token) >= 32;
$$;

