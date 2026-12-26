-- COSTUM TAILOR · database tests: security (RLS) and core business flows.
-- Run through tests/run.sh. Any failed assertion aborts with a non-zero exit.
\set ON_ERROR_STOP 1
\set c1 '''11111111-1111-4111-8111-111111111111'''
\set c2 '''22222222-2222-4222-8222-222222222222'''
\set t1 '''33333333-3333-4333-8333-333333333333'''
\set t2 '''44444444-4444-4444-8444-444444444444'''
\set mg '''55555555-5555-4555-8555-555555555555'''
\set ad '''76767676-7676-4676-8676-767676767676'''
\set sa '''75757575-7575-4575-8575-757575757575'''

insert into auth.users(id, email, raw_user_meta_data) values
 (:c1, 'c1@test.local', '{"full_name":"Client One","privacy_consent":true}'),
 (:c2, 'c2@test.local', '{"full_name":"Client Two"}'),
 (:t1, 't1@test.local', '{"full_name":"Tailor One"}'),
 (:t2, 't2@test.local', '{"full_name":"Tailor Two"}'),
 (:mg, 'mg@test.local', '{"full_name":"Manager"}'),
 (:ad, 'ad@test.local', '{"full_name":"Admin"}'),
 (:sa, 'sa@test.local', '{"full_name":"Super"}');
update public.profiles set role = 'tailor' where id in (:t1, :t2);
update public.profiles set role = 'workshop_manager' where id = :mg;
update public.profiles set role = 'admin' where id = :ad;
update public.profiles set role = 'super_admin' where id = :sa;

create or replace function pg_temp.expect_error(sql text, needle text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if position(needle in sqlerrm) = 0 and position(needle in sqlstate) = 0 then
      raise exception 'expected error containing "%", got: % (%)', needle, sqlerrm, sqlstate;
    end if;
    return;
  end;
  raise exception 'expected error containing "%", but statement succeeded: %', needle, sql;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\echo '-- 1. anonymous visitor'
select set_config('request.jwt.claims', '', false) \g /dev/null
set role anon;
do $$
declare n int; q jsonb; p uuid; f uuid;
begin
  select count(*) into n from public.products; assert n = 36, 'anon sees active products (25 house models + 11 demo loaded after the migration): ' || n;
  select count(*) into n from public.profiles; assert n = 0, 'anon must not see profiles';
  select count(*) into n from public.orders; assert n = 0, 'anon must not see orders';
  select count(*) into n from public.fabric_inventory; assert n = 0, 'anon must not see inventory';
  select count(*) into n from public.order_status_transitions; assert n = 0, 'anon must not see transitions';
  select id into p from public.products where slug = 'casablanca-two-piece';
  select id into f from public.fabrics where sku = 'DEMO-W130-BK';
  q := public.price_quote(p, f, '{}'::jsonb);
  assert (q->>'unit_price')::numeric = 4900 + 600, 'default quote = base + fabric: ' || q::text;
  insert into public.newsletter_subscribers(email) values ('someone@example.com');
end $$;
select pg_temp.expect_error($$select public.place_order('[{}]'::jsonb, 'pickup')$$, 'permission denied') \g /dev/null
select pg_temp.expect_error($$select count(*) from public.newsletter_subscribers$$, 'permission denied') \g /dev/null
reset role;
update public.products set active = false where slug = 'men-shirt';
set role anon;
do $$ declare n int; begin select count(*) into n from public.products; assert n = 35, 'inactive product hidden'; end $$;
reset role;
update public.products set active = true where slug = 'men-shirt';

\echo '-- 2. customer measurements'
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
do $$
declare mp uuid; n int;
begin
  select count(*) into n from public.profiles; assert n = 1, 'customer sees only own profile';
  insert into public.measurement_profiles(user_id, name, gender, height_cm) values (auth.uid(), 'Moi', 'men', 180) returning id into mp;
  insert into public.measurement_values(profile_id, definition_code, value_cm) values (mp, 'v_poitrine', 102), (mp, 'v_ventre', 88);
  select count(*) into n from public.measurement_history where profile_id = mp; assert n = 2, 'history kept';
  update public.measurement_values set value_cm = 89 where profile_id = mp and definition_code = 'v_ventre';
  select count(*) into n from public.measurement_history where profile_id = mp; assert n = 3, 'history on update';
end $$;
select pg_temp.expect_error($$insert into public.measurement_profiles(user_id, name, gender, is_verified) values (auth.uid(), 'x', 'men', true)$$, 'permission denied') \g /dev/null
select pg_temp.expect_error($$update public.measurement_profiles set is_verified = true$$, 'permission denied') \g /dev/null
select pg_temp.expect_error($$insert into public.measurement_values(profile_id, definition_code, value_cm) select id, 'neck', 300 from public.measurement_profiles limit 1$$, 'out of range') \g /dev/null
select pg_temp.expect_error($$insert into public.measurement_values(profile_id, definition_code, value_cm) select id, 'bust', 90 from public.measurement_profiles limit 1$$, 'does not apply') \g /dev/null
select pg_temp.expect_error($$insert into public.measurement_profiles(user_id, name, gender) values ('22222222-2222-4222-8222-222222222222', 'x', 'men')$$, 'row-level security') \g /dev/null

\echo '-- 3. pricing engine'
do $$
declare p uuid; p2 uuid; f uuid; fshirt uuid; v_side uuid; v_peak uuid; v_notch uuid; v_cuff uuid; q jsonb;
begin
  select id into p from public.products where slug = 'casablanca-two-piece';
  select id into p2 from public.products where slug = 'men-shirt';
  select id into f from public.fabrics where sku = 'DEMO-W120-NV';
  select id into fshirt from public.fabrics where sku = 'DEMO-CT-WH';
  select v.id into v_side from public.customization_values v join public.customization_options o on o.id = v.option_id where o.code = 'trouser_waistband' and v.code = 'side_adjusters';
  select v.id into v_peak from public.customization_values v join public.customization_options o on o.id = v.option_id where o.code = 'lapel' and v.code = 'peak';
  select v.id into v_notch from public.customization_values v join public.customization_options o on o.id = v.option_id where o.code = 'lapel' and v.code = 'notch';
  select v.id into v_cuff from public.customization_values v join public.customization_options o on o.id = v.option_id where o.code = 'cuff' and v.code = 'french';
  q := public.price_quote(p, f, jsonb_build_object('values', jsonb_build_array(v_side, v_peak), 'texts', jsonb_build_object('monogram', 'AK')));
  assert (q->>'unit_price')::numeric = 4900 + 0 + 150 + 150, 'quote with options: ' || (q->>'unit_price');
  perform pg_temp.expect_error(format('select public.price_quote(%L, %L, %L)', p, f, jsonb_build_object('values', jsonb_build_array(v_peak, v_notch))), 'too_many_values');
  perform pg_temp.expect_error(format('select public.price_quote(%L, %L, %L)', p, f, jsonb_build_object('values', jsonb_build_array(v_cuff))), 'invalid_option_value');
  perform pg_temp.expect_error(format('select public.price_quote(%L, %L, %L)', p, fshirt, '{}'), 'fabric_not_offered');
  perform pg_temp.expect_error(format('select public.price_quote(%L, %L, %L)', p, f, '{"texts":{"monogram":"TOOLONG"}}'), 'text_too_long');
  q := public.price_quote(p2, fshirt, jsonb_build_object('values', jsonb_build_array(v_cuff)));
  assert (q->>'unit_price')::numeric = 900 + 100, 'shirt with french cuff';
end $$;

\echo '-- 4. placing an order'
do $$
declare p uuid; f uuid; mp uuid; r jsonb; n int; o public.orders; d record;
begin
  select id into p from public.products where slug = 'casablanca-two-piece';
  select id into f from public.fabrics where sku = 'DEMO-W130-BK';
  select id into mp from public.measurement_profiles where user_id = auth.uid();
  perform pg_temp.expect_error(format('select public.place_order(%L, %L)', jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)), 'pickup'), 'missing_measurements');
  for d in select * from public.required_measurements(p) loop
    insert into public.measurement_values(profile_id, definition_code, value_cm)
    values (mp, d.code, coalesce(d.typical_min_cm, d.min_cm) + 1) on conflict do nothing;
  end loop;
  perform pg_temp.expect_error(format('select public.place_order(%L, %L, null, %L)', jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)), 'pickup', 'cmi'), 'payment_method_unavailable');
  perform pg_temp.expect_error(format('select public.place_order(%L, %L)', jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)), 'delivery'), 'invalid_address');
  r := public.place_order(jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'quantity', 2,
        'selections', jsonb_build_object('texts', jsonb_build_object('monogram', 'AB')))), 'pickup', null, 'in_store', 'Pour un mariage', 'fr');
  select * into o from public.orders where id = (r->>'order_id')::uuid;
  assert o.total = (4900 + 600 + 150) * 2, 'order total server-side: ' || o.total;
  assert o.deposit_required = o.total / 2, 'deposit 50%';
  assert o.status = 'received', 'initial status';
  assert o.order_number like 'CT__-00100_', 'order number format ' || o.order_number;
  select count(*) into n from public.order_measurement_snapshots s join public.order_items i on i.id = s.order_item_id where i.order_id = o.id and s.status = 'pending';
  assert n = 1, 'measurement snapshot pending';
  select count(*) into n from public.order_customizations c join public.order_items i on i.id = c.order_item_id where i.order_id = o.id;
  assert n > 5, 'customizations recorded incl. defaults: ' || n;
  select count(*) into n from public.notifications; assert n = 1, 'customer notified on receipt';
  -- snapshot does not move when profile changes afterwards
  update public.measurement_values set value_cm = 110 where profile_id = mp and definition_code = 'v_poitrine';
  select count(*) into n from public.order_measurement_snapshots where (values_cm->>'v_poitrine')::numeric = 110; assert n = 0, 'snapshot frozen';
end $$;
select pg_temp.expect_error($$update public.orders set status = 'delivered'$$, 'permission denied') \g /dev/null
select pg_temp.expect_error($$update public.orders set total = 1$$, 'permission denied') \g /dev/null
select pg_temp.expect_error($$insert into public.payments(order_id, kind, method, amount, status) select id, 'full', 'cash', 1, 'succeeded' from public.orders limit 1$$, 'permission denied') \g /dev/null
select pg_temp.expect_error($$select public.transition_order((select id from public.orders limit 1), 'measurements_pending')$$, 'not_found') \g /dev/null
select pg_temp.expect_error($$update public.profiles set role = 'admin' where id = auth.uid()$$, 'not_allowed') \g /dev/null
select pg_temp.expect_error($$select public.admin_stats()$$, 'not_allowed') \g /dev/null
reset role;

\echo '-- 5. another customer sees nothing of client one'
select set_config('request.jwt.claims', json_build_object('sub', :c2)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.orders; assert n = 0, 'c2 orders';
  select count(*) into n from public.order_items; assert n = 0, 'c2 items';
  select count(*) into n from public.order_measurement_snapshots; assert n = 0, 'c2 snapshots';
  select count(*) into n from public.measurement_profiles; assert n = 0, 'c2 profiles';
  select count(*) into n from public.measurement_values; assert n = 0, 'c2 values';
  select count(*) into n from public.measurement_history; assert n = 0, 'c2 history';
  select count(*) into n from public.notifications; assert n = 0, 'c2 notifications';
  select count(*) into n from public.profiles; assert n = 1, 'c2 profiles visible';
end $$;
reset role;

\echo '-- 6. workshop access is limited to assigned orders'
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.orders; assert n = 0, 'unassigned tailor sees no order';
  select count(*) into n from public.measurement_profiles; assert n = 0, 'tailor cannot browse measurement profiles';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :mg)::text, false) \g /dev/null
set role authenticated;
do $$ declare oid uuid; n int; begin
  select id into oid from public.orders limit 1;
  assert oid is not null, 'manager sees orders';
  select count(*) into n from public.list_workshop_staff(); assert n >= 3, 'staff list';
  perform public.assign_order(oid, '33333333-3333-4333-8333-333333333333');
  perform pg_temp.expect_error(format('select public.assign_order(%L, %L)', oid, '11111111-1111-4111-8111-111111111111'), 'invalid_assignee');
  perform public.transition_order(oid, 'measurements_pending', null);
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :t2)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.orders; assert n = 0, 'other tailor sees nothing';
  select count(*) into n from public.order_measurement_snapshots; assert n = 0, 'other tailor no snapshots';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
do $$ declare oid uuid; sid uuid; n int; begin
  select id into oid from public.orders limit 1; assert oid is not null, 'assigned tailor sees order';
  select s.id into sid from public.order_measurement_snapshots s join public.order_items i on i.id = s.order_item_id where i.order_id = oid;
  assert sid is not null, 'assigned tailor sees snapshot';
  select count(*) into n from public.allowed_transitions(oid); assert n = 1, 'tailor allowed transitions';
  perform pg_temp.expect_error(format('select public.transition_order(%L, %L)', oid, 'measurements_approved'), 'measurements_not_approved');
  perform pg_temp.expect_error(format('select public.review_measurements(%L, %L, %L)', sid, 'approved', '{"v_poitrine": 999}'), 'invalid_measurement');
  perform public.review_measurements(sid, 'approved', '{"v_poitrine": 103.5}', 'Poitrine ajustée après essayage');
  perform public.transition_order(oid, 'measurements_approved', null);
  perform public.transition_order(oid, 'fabric_preparation', null);
  perform pg_temp.expect_error(format('select public.transition_order(%L, %L)', oid, 'cancelled'), 'not_allowed');
  perform pg_temp.expect_error(format('select public.transition_order(%L, %L)', oid, 'delivered'), 'invalid_transition');
  insert into public.production_notes(order_id, author_id, kind, body) values (oid, auth.uid(), 'issue', 'Tissu à recommander');
  update public.production_tasks set status = 'in_progress' where order_id = oid;
  perform pg_temp.expect_error(format('select public.record_payment(%L, %L, %L, %L)', oid, 'deposit', 'cash', 100), 'not_allowed');
end $$;
reset role;

\echo '-- 7. customer view of progress'
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.notifications; assert n = 4, 'customer notifications: ' || n;
  select count(*) into n from public.production_status_history; assert n = 4, 'customer history: ' || n;
  select count(*) into n from public.production_notes; assert n = 0, 'internal notes hidden from customer';
  select count(*) into n from public.order_measurement_snapshots where corrected_values_cm ? 'v_poitrine' and (values_cm->>'v_poitrine')::numeric <> 103.5;
  assert n = 1, 'original measurements kept alongside correction';
  perform public.request_alteration((select id from public.orders limit 1), 'Raccourcir les manches de 1 cm');
  update public.notifications set read_at = now();
end $$;
reset role;

\echo '-- 8. payments by admin'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$ declare oid uuid; o public.orders; s jsonb; begin
  select id into oid from public.orders limit 1;
  perform public.record_payment(oid, 'deposit', 'cash', 1000, 'REC-1', 'Acompte boutique');
  select * into o from public.orders where id = oid; assert o.amount_paid = 1000, 'amount paid updated';
  perform pg_temp.expect_error(format('select public.record_payment(%L, %L, %L, %L)', oid, 'balance', 'cash', o.total), 'amount_exceeds_balance');
  perform pg_temp.expect_error(format('select public.record_payment(%L, %L, %L, %L)', oid, 'refund', 'cash', 5000), 'refund_exceeds_paid');
  perform public.issue_invoice(oid);
  assert public.issue_invoice(oid) is not null, 'invoice idempotent';
  s := public.admin_stats();
  assert (s->>'orders')::int = 1 and (s->>'revenue')::numeric = 1000, 'stats: ' || s::text;
  perform pg_temp.expect_error($q$update public.profiles set role = 'super_admin' where id = '11111111-1111-4111-8111-111111111111'$q$, 'not_allowed');
  update public.profiles set role = 'support' where id = '22222222-2222-4222-8222-222222222222';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.payments; assert n = 1, 'customer sees own payment';
  select count(*) into n from public.invoices; assert n = 1, 'customer sees own invoice';
end $$;
reset role;

\echo '-- 9. appointments'
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
do $$ declare d date := current_date + 1; s timestamptz; n int; begin
  while extract(dow from d) <> 2 loop d := d + 1; end loop;  -- next Tuesday
  select count(*) into n from public.available_slots(d); assert n = 9, 'slots on a weekday: ' || n;
  select min(x) into s from public.available_slots(d) x;
  perform public.book_appointment(s, 'fitting', (select id from public.orders limit 1), null);
  select count(*) into n from public.available_slots(d); assert n = 8, 'slot taken';
  perform pg_temp.expect_error(format('select public.book_appointment(%L, %L)', s, 'fitting'), 'slot_unavailable');
  while extract(dow from d) <> 0 loop d := d + 1; end loop;
  select count(*) into n from public.available_slots(d); assert n = 0, 'closed on Sunday';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :t2)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin select count(*) into n from public.appointments; assert n = 0, 'tailor without perm sees no appointments'; end $$;
reset role;

\echo '-- 10. roles and storage'
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin
  update public.profiles set role = 'admin' where id = '44444444-4444-4444-8444-444444444444';
  select count(*) into n from public.audit_logs where table_name = 'profiles'; assert n >= 1, 'role change audited';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
insert into storage.objects(bucket_id, name) values ('private', '11111111-1111-4111-8111-111111111111/ref.jpg');
select pg_temp.expect_error($$insert into storage.objects(bucket_id, name) values ('private', '22222222-2222-4222-8222-222222222222/x.jpg')$$, 'row-level security') \g /dev/null
select pg_temp.expect_error($$insert into storage.objects(bucket_id, name) values ('catalog', 'x.jpg')$$, 'row-level security') \g /dev/null
reset role;

\echo '-- 11. walk-in (shop) clients'
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error($$select public.create_walk_in_client('X', null, null, 'men', null, true)$$, 'not_allowed') \g /dev/null
select pg_temp.expect_error($$select public.place_order_for('11111111-1111-4111-8111-111111111111', '[]'::jsonb, 'pickup', null, 'in_store', null, 'fr')$$, 'permission denied') \g /dev/null
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :mg)::text, false) \g /dev/null
set role authenticated;
do $$ declare w uuid; begin
  perform pg_temp.expect_error($q$select public.create_walk_in_client('Sans accord', null, null, 'men', null, false)$q$, 'consent_required');
  perform pg_temp.expect_error($q$select public.create_walk_in_client('Bad', null, 'not-an-email', 'men', null, true)$q$, 'invalid_email');
  w := public.create_walk_in_client('Client Boutique', '+212600000000', null, 'men', 'Vient le samedi', true);
  assert (select is_walk_in and role = 'customer' and privacy_consent_at is not null from public.profiles where id = w), 'walk-in profile';
  perform pg_temp.expect_error(format('select public.staff_place_order(%L, %L)', w, '[]'), 'not_allowed');
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare w uuid; p uuid; f uuid; mp uuid; d record; r jsonb; o public.orders;
begin
  select id into w from public.profiles where full_name = 'Client Boutique';
  perform public.update_walk_in_client(w, 'Client Boutique', '+212611111111', 'boutique@test.local', null);
  perform pg_temp.expect_error(format('select public.update_walk_in_client(%L, %L)', '11111111-1111-4111-8111-111111111111', 'Hijack'), 'not_found');
  select id into p from public.products where slug = 'casablanca-two-piece';
  select id into f from public.fabrics where sku = 'DEMO-W130-BK';
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Boutique', 'men') returning id into mp;
  for d in select * from public.required_measurements(p) loop
    insert into public.measurement_values(profile_id, definition_code, value_cm) values (mp, d.code, coalesce(d.typical_min_cm, d.min_cm) + 1);
  end loop;
  perform pg_temp.expect_error(format('select public.staff_place_order(%L, %L)', w,
    jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id',
      (select id from public.measurement_profiles where user_id = '11111111-1111-4111-8111-111111111111' limit 1)))), 'invalid_measurement_profile');
  r := public.staff_place_order(w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)), 'in_store', 'En boutique', 'fr');
  select * into o from public.orders where id = (r->>'order_id')::uuid;
  assert o.customer_id = w and o.delivery_method = 'pickup', 'shop order for walk-in';
  assert o.total = 4900 + 600, 'shop order priced server-side: ' || o.total;
  assert (select changed_by from public.production_status_history where order_id = o.id and from_status is null) = auth.uid(), 'staff recorded as creator';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.profiles where is_walk_in; assert n = 0, 'customer cannot see walk-in clients';
  select count(*) into n from public.measurement_profiles where name = 'Boutique'; assert n = 0, 'customer cannot see walk-in measurements';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.profiles where is_walk_in; assert n = 0, 'tailor without perm cannot list walk-in clients';
end $$;
reset role;

\echo '-- 12. walk-in client links their record to an online account'
select claim_code as wcode, id as wid from public.profiles where full_name = 'Client Boutique' \gset
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$ declare p uuid; f uuid; mp uuid; w uuid; begin
  select id into w from public.profiles where full_name = 'Client Boutique';
  select id into p from public.products where slug = 'casablanca-two-piece';
  select id into f from public.fabrics where sku = 'DEMO-W130-BK';
  select id into mp from public.measurement_profiles where user_id = w;
  perform pg_temp.expect_error(format('select public.staff_place_order(%L, %L, %L, null, %L, %L)', w,
    jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)), 'in_store', 'fr', 'delivery'), 'invalid_address');
  perform public.staff_place_order(w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)),
    'in_store', null, 'fr', 'delivery', '12 rue des Tailleurs', 'Casablanca');
  assert (select count(*) from public.orders where customer_id = w and delivery_method = 'delivery' and delivery_address->>'city' = 'Casablanca') = 1, 'delivery order';
end $$;
reset role;
insert into auth.users(id, email, raw_user_meta_data) values ('88888888-8888-4888-8888-888888888888', 'c3@test.local', '{"full_name":"Client Trois"}');
select set_config('request.jwt.claims', json_build_object('sub', '88888888-8888-4888-8888-888888888888')::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error($$select public.claim_walk_in_profile('WRONGCODE1')$$, 'invalid_code') \g /dev/null
select public.claim_walk_in_profile(:'wcode') \g /dev/null
do $$ declare n int; begin
  select count(*) into n from public.orders where customer_id = auth.uid() and customer_notes = 'En boutique'; assert n = 1, 'claimed shop order now visible: ' || n;
  select count(*) into n from public.measurement_profiles where user_id = auth.uid() and name = 'Boutique'; assert n = 1, 'claimed measurements';
end $$;
select pg_temp.expect_error(format('select public.claim_walk_in_profile(%L)', :'wcode'), 'invalid_code') \g /dev/null
reset role;
do $$ begin assert not exists (select 1 from public.profiles where full_name = 'Client Boutique' and is_walk_in), 'walk-in record removed'; end $$;

\echo '-- 13. order schedule, advance, button/closure check and private receipt link'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare w uuid; p uuid; f uuid; mp uuid; d record; r jsonb; o public.orders; dbl uuid; two uuid; db42 uuid; n int;
begin
  w := public.create_walk_in_client('Client Essai', '+212622222222', null, 'men', null, true);
  select id into p from public.products where slug = 'double-breasted-suit';
  select fabric_id into f from public.product_fabrics where product_id = p limit 1;
  if f is null then select id into f from public.fabrics where active limit 1; end if;
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Essai', 'men') returning id into mp;
  for d in select * from public.required_measurements(p) loop
    insert into public.measurement_values(profile_id, definition_code, value_cm) values (mp, d.code, coalesce(d.typical_min_cm, d.min_cm) + 1);
  end loop;
  select cv.id into dbl from public.customization_values cv join public.customization_options co on co.id = cv.option_id where co.code = 'jacket_closure' and cv.code = 'double_breasted';
  select cv.id into two from public.customization_values cv join public.customization_options co on co.id = cv.option_id where co.code = 'jacket_buttons' and cv.code = 'two';
  select cv.id into db42 from public.customization_values cv join public.customization_options co on co.id = cv.option_id where co.code = 'jacket_buttons' and cv.code = 'db_four_two';
  perform pg_temp.expect_error(format('select public.staff_place_order(%L, %L)', w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f,
    'measurement_profile_id', mp, 'selections', jsonb_build_object('values', jsonb_build_array(dbl, two))))), 'invalid_buttons');
  perform pg_temp.expect_error(format('select public.staff_place_order(%L, %L, p_fitting_at => %L, p_due_at => %L)', w,
    jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)), '2027-01-10 15:00+01', '2027-01-05 12:00+01'), 'invalid_schedule');
  r := public.staff_place_order(w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp,
         'selections', jsonb_build_object('values', jsonb_build_array(dbl, db42)))), 'in_store', null, 'fr', 'pickup', null, null,
         '2027-01-05 17:30+01', '2027-01-12 12:00+01', 1000);
  select * into o from public.orders where id = (r->>'order_id')::uuid;
  assert o.fitting_at = '2027-01-05 17:30+01' and o.due_at = '2027-01-12 12:00+01' and o.estimated_completion = '2027-01-12', 'schedule stored';
  assert o.amount_paid = 1000, 'advance recorded: ' || o.amount_paid;
  assert (select count(*) from public.appointments where order_id = o.id and kind = 'fitting' and starts_at = o.fitting_at) = 1, 'fitting appointment';
  assert r->>'receipt_token' = o.receipt_token and length(o.receipt_token) = 64, 'receipt token';
  perform public.set_order_schedule(o.id, '2027-01-06 10:00+01', '2027-01-12 12:00+01');
  assert (select count(*) from public.appointments where order_id = o.id and kind = 'fitting' and status = 'confirmed' and starts_at = '2027-01-06 10:00+01') = 1, 'fitting moved';
  assert (select count(*) from public.appointments where order_id = o.id and kind = 'fitting' and status = 'cancelled') = 1, 'old fitting cancelled';
  perform set_config('ct.token', o.receipt_token, false);
end $$;
reset role;
set role anon;
do $$ declare j jsonb; begin
  j := public.order_receipt(current_setting('ct.token'));
  assert j->'customer'->>'full_name' = 'Client Essai', 'receipt by link';
  assert (j->'order'->>'paid')::numeric = 1000, 'receipt paid';
  assert exists (select 1 from jsonb_array_elements(j->'items'->0->'details') x where x->>'part' = 'trousers'), 'receipt groups trouser details';
  assert exists (select 1 from jsonb_array_elements(j->'items'->0->'details') x where x->'value'->>'fr' = 'Croisé 4 boutons, 2 fermés'), 'receipt shows the buttons';
  assert public.order_receipt('nope') is null, 'bad token gives nothing';
  perform pg_temp.expect_error($q$select public.set_order_schedule(gen_random_uuid(), null, null)$q$, 'permission denied');
end $$;
reset role;

\echo '-- 14. account opened by the shop takes over the walk-in record'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$ declare w uuid; begin
  w := public.create_walk_in_client('Client Compte', '+212633333333', 'compte@test.local', 'men', null, true);
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Compte', 'men');
end $$;
reset role;
select claim_code as ccode from public.profiles where full_name = 'Client Compte' \gset
-- wrong email: no takeover
insert into auth.users(id, email, raw_user_meta_data) values ('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'other@test.local', json_build_object('full_name', 'X', 'claim_code', :'ccode')::jsonb);
do $$ begin assert exists (select 1 from public.profiles where full_name = 'Client Compte' and is_walk_in), 'no takeover with another email'; end $$;
insert into auth.users(id, email, raw_user_meta_data) values ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'compte@test.local', json_build_object('full_name', 'Client Compte', 'claim_code', :'ccode')::jsonb);
do $$ begin
  assert not exists (select 1 from public.profiles where full_name = 'Client Compte' and is_walk_in), 'walk-in taken over';
  assert (select user_id from public.measurement_profiles where name = 'Compte') = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'measurements moved to the account';
end $$;

\echo 'tests finished'

\echo '-- delete a walk-in client that has measurements'
reset role;
select set_config('request.jwt.claims', '', false) \g /dev/null
insert into public.profiles(id,full_name,role,is_walk_in) values ('99999999-9999-4999-8999-999999999999','Walk Delete','customer',true);
insert into public.measurement_profiles(user_id,name,gender) values ('99999999-9999-4999-8999-999999999999','p','men');
insert into public.measurement_values(profile_id,definition_code,value_cm)
  select mp.id, d.code, 50 from public.measurement_profiles mp, public.measurement_definitions d
  where mp.user_id = '99999999-9999-4999-8999-999999999999' and 'men' = any(d.genders) limit 1;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select public.delete_customer('99999999-9999-4999-8999-999999999999') \g /dev/null
reset role;
do $$ begin
  if exists (select 1 from public.profiles where id = '99999999-9999-4999-8999-999999999999') then raise exception 'walk-in not deleted'; end if;
end $$;

\echo '-- delete orders (admin only), payments and invoices go with them'
reset role;
select set_config('request.jwt.claims', '', false) \g /dev/null
do $$ declare o uuid; n int;
begin
  select id into o from public.orders where exists (select 1 from public.payments p where p.order_id = orders.id) limit 1;
  if o is null then select id into o from public.orders limit 1; end if;
  if o is null then raise exception 'no order to test delete'; end if;
  perform set_config('test.order', o::text, false);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.delete_order(%L)', current_setting('test.order')), 'not_allowed');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select public.delete_order(current_setting('test.order')::uuid) \g /dev/null
reset role;
do $$ begin
  if exists (select 1 from public.orders where id = current_setting('test.order')::uuid) then raise exception 'order not deleted'; end if;
  if exists (select 1 from public.payments where order_id = current_setting('test.order')::uuid) then raise exception 'payments left'; end if;
end $$;

\echo '-- client acquisition source'
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select public.set_client_source(:c1, 'instagram') \g /dev/null
select pg_temp.expect_error(format('select public.set_client_source(%L, %L)', '11111111-1111-4111-8111-111111111111', 'myspace'), 'invalid_source');
reset role;
do $$ begin
  if (select acquisition_source from public.profiles where id = '11111111-1111-4111-8111-111111111111') <> 'instagram' then raise exception 'source not saved'; end if;
end $$;

\echo '-- staff credentials: admins only, erased when the employee sets a password'
reset role;
select set_config('request.jwt.claims', '', false) \g /dev/null
insert into public.staff_credentials(user_id, login_email, temp_password) values (:t2, 't2@test.local', 'Temp12345');
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
do $$ begin if exists (select 1 from public.staff_credentials) then raise exception 'tailor can read credentials'; end if; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
do $$ begin if not exists (select 1 from public.staff_credentials where temp_password = 'Temp12345') then raise exception 'admin cannot read credentials'; end if; end $$;
select public.staff_account_info(:t2) \g /dev/null
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :t2)::text, false) \g /dev/null
set role authenticated;
select public.clear_own_temp_password() \g /dev/null
reset role;
do $$ begin if exists (select 1 from public.staff_credentials where user_id = '44444444-4444-4444-8444-444444444444') then raise exception 'temp password not cleared'; end if; end $$;

\echo '-- workshops (Casablanca / Agadir) and alterations'
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select public.set_client_intake(:c1, 'agadir', 'costume', 'handmade') \g /dev/null
select pg_temp.expect_error(format('select public.set_client_intake(%L, %L, null, null)', '11111111-1111-4111-8111-111111111111', 'rabat'), 'invalid_atelier');
select pg_temp.expect_error(format('select public.staff_place_retouche(%L, %L::jsonb)', '11111111-1111-4111-8111-111111111111', '[]'), 'invalid_items');
select pg_temp.expect_error(format('select public.staff_place_retouche(%L, %L::jsonb)', '11111111-1111-4111-8111-111111111111', '[{"label":"Ourlet","price":-5}]'), 'invalid_amount');
select set_config('test.ret', (public.staff_place_retouche(:c1, '[{"label":"Ourlet pantalon","price":"80"},{"label":"Reprendre taille veste","price":150.5}]'::jsonb,
  'in_store', null, 'fr', 'pickup', null, null, null, null, 50))->>'order_id', false) \g /dev/null
reset role;
do $$ declare o public.orders; begin
  select * into o from public.orders where id = current_setting('test.ret')::uuid;
  if o.service <> 'retouche' or o.atelier <> 'agadir' or o.make is not null then raise exception 'retouche order fields wrong: % % %', o.service, o.atelier, o.make; end if;
  if o.total <> 230.5 or jsonb_array_length(o.retouche_lines) <> 2 then raise exception 'retouche total wrong: %', o.total; end if;
  if o.amount_paid <> 50 then raise exception 'advance not recorded: %', o.amount_paid; end if;
  if o.receipt_token is null then raise exception 'no receipt token'; end if;
end $$;
-- a suit order takes the client's workshop and requested make
insert into public.orders(order_number, customer_id, subtotal, total, payment_method, delivery_method)
values ('CT-TEST-MAKE', '11111111-1111-4111-8111-111111111111', 0, 0, 'in_store', 'pickup');
do $$ begin
  if not exists (select 1 from public.orders where order_number = 'CT-TEST-MAKE' and atelier = 'agadir' and make = 'handmade' and service = 'costume') then
    raise exception 'order intake defaults not applied'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select public.set_order_work((select id from public.orders where order_number = 'CT-TEST-MAKE'), 'casablanca', 'machine') \g /dev/null
do $$ begin
  if (public.admin_stats(current_date - 1, current_date, 'agadir')->>'orders')::int < 1 then raise exception 'agadir stats empty'; end if;
  if (public.admin_stats(current_date - 1, current_date, 'agadir')->'by_service'->>'retouche')::int < 1 then raise exception 'retouche not counted'; end if;
  if (public.admin_stats(current_date - 1, current_date, 'casablanca')->'by_service'->>'machine')::int <> 1 then raise exception 'casablanca machine count wrong'; end if;
end $$;
select pg_temp.expect_error(format('select public.set_order_work(%L, %L, null)', current_setting('test.ret'), 'paris'), 'invalid_atelier');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.set_staff_atelier(%L, %L)', '44444444-4444-4444-8444-444444444444', 'agadir'), 'not_allowed');
reset role;
do $$ begin
  if (public.order_receipt((select receipt_token from public.orders where id = current_setting('test.ret')::uuid))->'order'->>'service') <> 'retouche' then raise exception 'receipt lacks service'; end if;
end $$;

\echo '-- fabric references typed at the counter'
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select set_config('test.fref', public.ensure_fabric_ref('  ab 1234 ')::text, false) \g /dev/null
do $$ begin
  if public.ensure_fabric_ref('AB 1234')::text <> current_setting('test.fref') then raise exception 'same reference created twice'; end if;
end $$;
select pg_temp.expect_error('select public.ensure_fabric_ref(''   '')', 'invalid_code');
reset role;
do $$ begin
  if not exists (select 1 from public.fabrics where sku = 'AB 1234' and active and available and price_supplement = 0) then raise exception 'reference not created'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error('select public.ensure_fabric_ref(''ZZ-9'')', 'not_allowed');
reset role;

\echo '-- deadlines: ready_at and the fabric brought by the client'
do $$ declare o uuid := (select id from public.orders where order_number = 'CT-TEST-MAKE'); r timestamptz; begin
  if (select ready_at from public.orders where id = o) is not null then raise exception 'ready_at set too early'; end if;
  update public.orders set status = 'ready' where id = o;
  select ready_at into r from public.orders where id = o;
  if r is null then raise exception 'ready_at not stamped'; end if;
  update public.orders set status = 'shipped' where id = o;
  if (select ready_at from public.orders where id = o) <> r then raise exception 'ready_at moved on ready -> shipped'; end if;
  update public.orders set status = 'alterations_required' where id = o;
  if (select ready_at from public.orders where id = o) is not null then raise exception 'ready_at kept after going back'; end if;
  insert into public.order_items(order_id, product_snapshot, fabric_id, fabric_snapshot, unit_price, line_total, price_breakdown)
  values (o, '{"name":{"fr":"Test"}}', (select id from public.fabrics where sku = 'TISSU-CLIENT'), '{"sku":"TISSU-CLIENT","name":{"fr":"Tissu du client"}}', 0, 0, '{}');
  if not exists (select 1 from public.fabrics where sku = 'TISSU-CLIENT' and is_client and price_supplement = 0) then raise exception 'client fabric missing'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select public.set_client_fabric((select id from public.orders where order_number = 'CT-TEST-MAKE'), '  Laine   bleu marine ', 3.2) \g /dev/null
select pg_temp.expect_error(format('select public.set_client_fabric(%L, %L, 0)', current_setting('test.ret'), 'x'), 'invalid_quantity');
reset role;
do $$ declare s jsonb := (select i.fabric_snapshot from public.order_items i join public.orders o on o.id = i.order_id where o.order_number = 'CT-TEST-MAKE' limit 1); begin
  if s->'name'->>'fr' <> 'Tissu du client · Laine bleu marine · 3,2 m' then raise exception 'client fabric label wrong: %', s->'name'->>'fr'; end if;
  if (s->>'client')::boolean is not true or (s->>'meters')::numeric <> 3.2 then raise exception 'client fabric flags wrong: %', s; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.set_client_fabric(%L, %L, null)', current_setting('test.ret'), 'x'), 'not_allowed');
reset role;

\echo '-- cash per workshop, expenses, closing'
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select set_config('test.cash0', (public.cash_summary('agadir', (now() at time zone 'Africa/Casablanca')::date)->>'expected_cash'), false) \g /dev/null
insert into public.expenses(atelier, category, label, amount, method) values ('agadir', 'supplies', 'Fil et boutons', 20, 'cash');
insert into public.expenses(atelier, category, label, amount, method) values ('agadir', 'rent', 'Loyer', 3000, 'bank_transfer');
do $$ declare s jsonb := public.cash_summary('agadir', (now() at time zone 'Africa/Casablanca')::date); begin
  if (s->>'expected_cash')::numeric <> current_setting('test.cash0')::numeric - 20 then raise exception 'expected cash wrong: %', s; end if;
  if (s->>'out_total')::numeric <> 3020 then raise exception 'expenses total wrong: %', s; end if;
  if (s->'in'->>'cash')::numeric < 50 then raise exception 'counter advance not counted as cash: %', s; end if;
end $$;
select public.close_cash('agadir', (now() at time zone 'Africa/Casablanca')::date, 100, 'test') \g /dev/null
select public.close_cash('agadir', (now() at time zone 'Africa/Casablanca')::date, 120, 'recount') \g /dev/null
do $$ declare c public.cash_closings; begin
  select * into c from public.cash_closings where atelier = 'agadir';
  if c.counted_cash <> 120 or c.difference <> 120 - c.expected_cash or c.note <> 'recount' then raise exception 'closing wrong: %', row_to_json(c); end if;
  if (public.finance_summary(current_date - 1, current_date + 1, 'agadir')->>'expenses')::numeric <> 3020 then raise exception 'finance expenses wrong'; end if;
end $$;
select pg_temp.expect_error('select public.close_cash(''paris'', current_date, 1)', 'invalid_atelier');
select pg_temp.expect_error('select public.close_cash(''agadir'', current_date, -1)', 'invalid_amount');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error('select public.cash_summary(''agadir'', current_date)', 'not_allowed');
do $$ begin if exists (select 1 from public.expenses) then raise exception 'customer can read expenses'; end if; end $$;
select pg_temp.expect_error('insert into public.expenses(atelier, category, label, amount) values (''agadir'', ''other'', ''x'', 1)', 'row-level security');
reset role;

\echo '-- tailors paid by the piece'
insert into public.orders(order_number, customer_id, subtotal, total, payment_method, delivery_method, atelier, make)
values ('CT-TEST-PAY', '11111111-1111-4111-8111-111111111111', 3000, 3000, 'in_store', 'pickup', 'casablanca', 'handmade');
insert into public.order_items(order_id, product_snapshot, fabric_snapshot, quantity, unit_price, line_total, price_breakdown)
select id, '{"name":{"fr":"Costume"},"parts":["jacket","trousers"]}', '{"sku":"X"}', 2, 1500, 3000, '{}' from public.orders where order_number = 'CT-TEST-PAY';
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
update public.tailor_rates set machine = 300, handmade = 500 where piece = 'jacket';
update public.tailor_rates set machine = 100, handmade = 150 where piece = 'trousers';
select public.assign_pieces((select id from public.orders where order_number = 'CT-TEST-PAY'), :t1, null) \g /dev/null
select public.assign_pieces((select id from public.orders where order_number = 'CT-TEST-PAY'), :t2, array['trousers']) \g /dev/null
select pg_temp.expect_error(format('select public.assign_pieces(%L, %L, array[''hat''])', (select id from public.orders where order_number = 'CT-TEST-PAY'), '33333333-3333-4333-8333-333333333333'), 'invalid_items');
reset role;
do $$ declare o uuid := (select id from public.orders where order_number = 'CT-TEST-PAY'); begin
  if (select pieces from public.production_tasks where order_id = o and assigned_to = '33333333-3333-4333-8333-333333333333') <> array['jacket'] then
    raise exception 'jacket not left to t1: %', (select array_agg(row(assigned_to, pieces)) from public.production_tasks where order_id = o); end if;
  if (select pieces from public.production_tasks where order_id = o and assigned_to = '44444444-4444-4444-8444-444444444444') <> array['trousers'] then raise exception 'trousers not given to t2'; end if;
  update public.orders set status = 'ready' where id = o;
  if (select amount from public.tailor_earnings where order_id = o and tailor_id = '33333333-3333-4333-8333-333333333333') <> 1000 then
    raise exception 't1 earning wrong: %', (select array_agg(row(tailor_id, amount, lines)) from public.tailor_earnings where order_id = o); end if;
  if (select amount from public.tailor_earnings where order_id = o and tailor_id = '44444444-4444-4444-8444-444444444444') <> 300 then raise exception 't2 earning wrong'; end if;
  update public.tailor_rates set handmade = 999 where piece = 'jacket';
  if (select amount from public.tailor_earnings where order_id = o and tailor_id = '33333333-3333-4333-8333-333333333333') <> 1000 then raise exception 'earning changed with the rate'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
select public.give_tailor_advance(:t1, 200, 'casablanca', 'cash', 'avance') \g /dev/null
select pg_temp.expect_error(format('select public.give_tailor_advance(%L, 0, %L)', '33333333-3333-4333-8333-333333333333', 'casablanca'), 'invalid_amount');
select set_config('test.payout', public.pay_tailor(:t1, (now() at time zone 'Africa/Casablanca')::date, 'casablanca', 'cash')::text, false) \g /dev/null
select pg_temp.expect_error(format('select public.pay_tailor(%L, current_date, %L)', '33333333-3333-4333-8333-333333333333', 'casablanca'), 'invalid_amount');
reset role;
do $$ declare p public.tailor_payouts; begin
  select * into p from public.tailor_payouts where id = current_setting('test.payout')::uuid;
  if p.gross <> 1000 or p.advances <> 200 or p.net <> 800 or p.expense_id is null then raise exception 'payout wrong: %', row_to_json(p); end if;
  if (select count(*) from public.expenses where category = 'salaries' and atelier = 'casablanca') <> 2 then raise exception 'salary expenses not written'; end if;
  if exists (select 1 from public.tailor_earnings where tailor_id = '33333333-3333-4333-8333-333333333333' and payout_id is null) then raise exception 'earnings left unpaid'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
do $$ begin
  if (select count(*) from public.tailor_earnings) <> 1 then raise exception 'tailor sees other earnings: %', (select count(*) from public.tailor_earnings); end if;
end $$;
select pg_temp.expect_error(format('select public.pay_tailor(%L, current_date, %L)', '33333333-3333-4333-8333-333333333333', 'casablanca'), 'not_allowed');
reset role;

\echo '-- several pieces in one order, groups (wedding party)'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare w uuid; p uuid; f uuid; mp uuid; d record; r jsonb; o public.orders; o2 uuid; it2 uuid; dbl uuid; two uuid; pct numeric; j jsonb; t1 numeric;
begin
  w := public.create_walk_in_client('Invité Mariage', '+212633333333', null, 'men', null, true);
  select id into p from public.products where slug = 'double-breasted-suit';
  select fabric_id into f from public.product_fabrics where product_id = p limit 1;
  if f is null then select id into f from public.fabrics where active limit 1; end if;
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Marié', 'men') returning id into mp;
  for d in select * from public.required_measurements(p) loop
    insert into public.measurement_values(profile_id, definition_code, value_cm) values (mp, d.code, coalesce(d.typical_min_cm, d.min_cm) + 1);
  end loop;
  r := public.staff_place_order(w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)));
  select * into o from public.orders where id = (r->>'order_id')::uuid;
  t1 := o.total;
  -- a second piece, two of them
  r := public.staff_add_order_item(o.id, jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'quantity', 2));
  it2 := (r->>'item_id')::uuid;
  select * into o from public.orders where id = o.id;
  pct := coalesce((public.setting('deposit')->>'percent')::numeric, 50);
  assert (select count(*) from public.order_items where order_id = o.id) = 2, 'second piece added';
  assert o.subtotal = (select sum(line_total) from public.order_items where order_id = o.id) and o.total = o.subtotal + o.delivery_fee, 'totals follow the lines';
  assert o.total = t1 * 3, 'two more of the same suit: ' || o.total || ' vs ' || t1;
  assert o.deposit_required = round(o.total * pct / 100, 2), 'deposit follows the total';
  assert (select count(*) from public.order_measurement_snapshots s join public.order_items i on i.id = s.order_item_id where i.order_id = o.id) = 2, 'measurements frozen for the new piece';
  assert exists (select 1 from public.production_notes where order_id = o.id and body like 'Pièce ajoutée%'), 'added piece written in the notes';
  select cv.id into dbl from public.customization_values cv join public.customization_options co on co.id = cv.option_id where co.code = 'jacket_closure' and cv.code = 'double_breasted';
  select cv.id into two from public.customization_values cv join public.customization_options co on co.id = cv.option_id where co.code = 'jacket_buttons' and cv.code = 'two';
  perform pg_temp.expect_error(format('select public.staff_add_order_item(%L, %L)', o.id, jsonb_build_object('product_id', p, 'fabric_id', f,
    'measurement_profile_id', mp, 'selections', jsonb_build_object('values', jsonb_build_array(dbl, two)))), 'invalid_buttons');
  perform pg_temp.expect_error(format('select public.staff_add_order_item(%L, %L)', o.id, jsonb_build_object('product_id', p, 'fabric_id', f,
    'measurement_profile_id', (select id from public.measurement_profiles where user_id <> w limit 1))), 'invalid_measurement_profile');
  -- the client paid more than what would be left: the piece cannot be removed
  perform public.record_payment(o.id, 'deposit', 'cash', t1 + 1);
  perform pg_temp.expect_error(format('select public.staff_remove_order_item(%L)', it2), 'paid_exceeds_total');
  assert (select count(*) from public.order_items where order_id = o.id) = 2, 'piece kept after refused removal';
  -- remove the first line instead (paid t1 + 1 <= 2 * t1)
  r := public.staff_remove_order_item((select id from public.order_items where order_id = o.id and id <> it2));
  assert (select total from public.orders where id = o.id) = t1 * 2, 'total after removal';
  perform pg_temp.expect_error(format('select public.staff_remove_order_item(%L)', it2), 'last_item');
  -- groups: one spelling for the whole party
  perform public.set_order_group(o.id, '  mariage   Benali ');
  assert (select group_label from public.orders where id = o.id) = 'mariage Benali', 'group label cleaned';
  r := public.staff_place_order(w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp)));
  o2 := (r->>'order_id')::uuid;
  perform public.set_order_group(o2, 'MARIAGE BENALI');
  assert (select group_label from public.orders where id = o2) = 'mariage Benali', 'group spelling reused';
  perform public.set_order_group(o2, '');
  assert (select group_label from public.orders where id = o2) is null, 'group cleared';
  perform set_config('ct.grp', o.receipt_token, false);
  perform set_config('ct.grporder', o.id::text, false);
  perform set_config('ct.grpitem', it2::text, false);
end $$;
reset role;
do $$ declare j jsonb := public.order_receipt(current_setting('ct.grp')); begin
  if j->'order'->>'group_label' <> 'mariage Benali' then raise exception 'receipt misses the group'; end if;
  update public.orders set status = 'ready' where id = current_setting('ct.grporder')::uuid;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.staff_add_order_item(%L, %L)', current_setting('ct.grporder'), '{}'), 'order_locked');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.staff_add_order_item(%L, %L)', current_setting('ct.grporder'), '{}'), 'not_allowed');
select pg_temp.expect_error(format('select public.staff_remove_order_item(%L)', current_setting('ct.grpitem')), 'not_allowed');
select pg_temp.expect_error(format('select public.set_order_group(%L, %L)', current_setting('ct.grporder'), 'x'), 'not_allowed');
reset role;

\echo '-- stock: fabric and supplies movements'
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
do $$
declare f uuid; s uuid; o uuid := (select id from public.orders where order_number = 'CT-TEST-PAY'); m uuid; n0 int;
begin
  select id into f from public.fabrics where not coalesce(is_client, false) and active order by sku limit 1;
  insert into public.supplies(name, category, unit, reorder_level) values ('Boutons corne 20 mm', 'buttons', 'piece', 50) returning id into s;
  select count(*) into n0 from public.expenses;
  perform public.record_stock_movement(f, null, 'adjust', 0);           -- count = 0
  m := public.record_stock_movement(f, null, 'purchase', 30, 120, null, null, 'casablanca', 'rouleau', 'cash');
  if (select meters_in_stock from public.fabric_inventory where fabric_id = f) <> 30 then raise exception 'purchase not in stock'; end if;
  if (select cost_per_meter from public.fabric_inventory where fabric_id = f) <> 120 then raise exception 'cost not kept'; end if;
  if (select count(*) from public.expenses) <> n0 + 1 or (select amount from public.expenses e join public.stock_movements sm on sm.expense_id = e.id where sm.id = m) <> 3600 then
    raise exception 'purchase expense wrong'; end if;
  perform public.record_stock_movement(f, null, 'use', 3.2, null, null, o, 'casablanca');
  if (select meters_in_stock from public.fabric_inventory where fabric_id = f) <> 26.8 then raise exception 'use not taken'; end if;
  perform public.record_stock_movement(f, null, 'adjust', 25);
  if (select meters_in_stock from public.fabric_inventory where fabric_id = f) <> 25 or not exists (select 1 from public.stock_movements where fabric_id = f and kind = 'adjust' and qty = -1.8) then raise exception 'count delta wrong'; end if;
  perform public.record_stock_movement(null, s, 'purchase', 200, 1.5);
  perform public.record_stock_movement(null, s, 'use', 12, null, null, o);
  if (select quantity from public.supplies where id = s) <> 188 then raise exception 'supply stock wrong'; end if;
  perform pg_temp.expect_error(format('select public.record_stock_movement(%L, %L, %L, 1)', f, s, 'use'), 'invalid_items');
  perform pg_temp.expect_error(format('select public.record_stock_movement(%L, null, %L, 0)', f, 'use'), 'invalid_quantity');
  perform pg_temp.expect_error(format('select public.record_stock_movement(%L, null, %L, 1, 10, null, null, null, null, %L)', f, 'purchase', 'cash'), 'invalid_atelier');
  perform pg_temp.expect_error(format('select public.record_stock_movement(%L, null, %L, 1)', (select id from public.fabrics where sku = 'TISSU-CLIENT'), 'use'), 'invalid_fabric');
  perform set_config('ct.fab', f::text, false);
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
select public.record_stock_movement(current_setting('ct.fab')::uuid, null, 'use', 1) \g /dev/null
select pg_temp.expect_error(format('select public.record_stock_movement(%L, null, %L, 5)', current_setting('ct.fab'), 'purchase'), 'not_allowed');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.record_stock_movement(%L, null, %L, 1)', current_setting('ct.fab'), 'use'), 'not_allowed');
do $$ begin
  if exists (select 1 from public.stock_movements) or exists (select 1 from public.supplies) then raise exception 'client sees stock'; end if;
end $$;
reset role;

\echo '-- transfers between workshops, quality check before ready, photos'
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
do $$
declare o uuid := (select id from public.orders where order_number = 'CT-TEST-PAY'); tr uuid; r uuid := current_setting('test.ret')::uuid; ok boolean;
begin
  tr := public.transfer_order(o, 'agadir', 'fait à Agadir');
  if (select production_atelier from public.orders where id = o) <> 'agadir' then raise exception 'production atelier not set'; end if;
  perform pg_temp.expect_error(format('select public.transfer_order(%L, %L)', o, 'agadir'), 'invalid_atelier');
  perform public.receive_transfer(tr);
  if (select received_at from public.order_transfers where id = tr) is null then raise exception 'transfer not received'; end if;
  perform pg_temp.expect_error(format('select public.receive_transfer(%L)', tr), 'not_found');
  perform public.transfer_order(o, 'casablanca');
  if (select production_atelier from public.orders where id = o) is not null then raise exception 'back home should clear production atelier'; end if;
  if (select count(*) from public.order_transfers where order_id = o) <> 2 then raise exception 'transfers not logged'; end if;
  -- quality check (retouche list: work_done, pressing, packaging)
  perform set_config('ct.qc', r::text, false);
end $$;
reset role;
update public.orders set status = 'fitting' where id = current_setting('ct.qc')::uuid;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
do $$ declare r uuid := current_setting('ct.qc')::uuid; begin
  perform pg_temp.expect_error(format('select public.transition_order(%L, %L)', r, 'ready'), 'qc_required');
  if public.save_order_qc(r, array['work_done','pressing','seams']) then raise exception 'qc passed with a missing check'; end if;
  perform pg_temp.expect_error(format('select public.transition_order(%L, %L)', r, 'ready'), 'qc_required');
  if not public.save_order_qc(r, array['work_done','pressing','packaging'], 'ok') then raise exception 'qc not passed'; end if;
  perform public.transition_order(r, 'ready');
  if (select status from public.orders where id = r) <> 'ready' then raise exception 'not ready after qc'; end if;
  insert into public.photos(customer_id, order_id, path, kind) values ('11111111-1111-4111-8111-111111111111', r,
    '75757575-7575-4575-8575-757575757575/photos/11111111-1111-4111-8111-111111111111/a.jpg', 'finished');
  perform pg_temp.expect_error($q$insert into public.photos(customer_id, path) values ('11111111-1111-4111-8111-111111111111', 'someone/photos/11111111-1111-4111-8111-111111111111/b.jpg')$q$, 'row-level security');
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
do $$ begin
  if exists (select 1 from public.photos) or exists (select 1 from public.order_qc) or exists (select 1 from public.order_transfers) then raise exception 'client sees staff data'; end if;
end $$;
select pg_temp.expect_error(format('select public.save_order_qc(%L, %L)', current_setting('ct.qc'), '{}'), 'not_allowed');
select pg_temp.expect_error(format('select public.transfer_order(%L, %L)', current_setting('ct.qc'), 'agadir'), 'not_allowed');
reset role;

\echo '-- journal, role permissions, first password change'
do $$ begin
  if not exists (select 1 from public.audit_logs where table_name = 'orders' and action = 'INSERT') then raise exception 'order creation not in the journal'; end if;
  if not exists (select 1 from public.audit_logs where table_name = 'stock_movements') then raise exception 'stock movement not in the journal'; end if;
  if exists (select 1 from public.audit_logs where table_name = 'staff_credentials') then raise exception 'temporary passwords must never be logged'; end if;
end $$;
insert into public.staff_credentials(user_id, login_email, temp_password) values (:t1, 't1@example.com', 'Temp-12345') on conflict (user_id) do nothing;
select set_config('request.jwt.claims', json_build_object('sub', :t1)::text, false) \g /dev/null
set role authenticated;
do $$ begin
  if not public.must_change_password() then raise exception 'temp password not detected'; end if;
  perform public.clear_own_temp_password();
  if public.must_change_password() then raise exception 'temp password still there'; end if;
  if exists (select 1 from public.audit_actor_names(array['75757575-7575-4575-8575-757575757575'::uuid])) then raise exception 'tailor reads the journal names'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error($q$select public.set_role_permissions('support', array['orders.view_all'])$q$, 'not_allowed');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
do $$ begin
  perform public.set_role_permissions('support', array['orders.view_all', 'customers.view']);
  if (select array_agg(permission order by permission) from public.role_permissions where role = 'support') <> array['customers.view', 'orders.view_all'] then
    raise exception 'support permissions not replaced: %', (select array_agg(permission) from public.role_permissions where role = 'support'); end if;
  perform pg_temp.expect_error($q$select public.set_role_permissions('super_admin', '{}')$q$, 'invalid_items');
  perform pg_temp.expect_error($q$select public.set_role_permissions('support', array['fly.away'])$q$, 'invalid_items');
  if not exists (select 1 from public.audit_logs where table_name = 'role_permissions' and action = 'DELETE') then raise exception 'permission change not in the journal'; end if;
  if (select count(*) from public.audit_actor_names(array['75757575-7575-4575-8575-757575757575'::uuid])) <> 1 then raise exception 'journal names missing'; end if;
end $$;
reset role;

\echo '-- reminders, birthday, appointments per workshop'
select set_config('request.jwt.claims', json_build_object('sub', :sa)::text, false) \g /dev/null
set role authenticated;
do $$
declare c uuid := '11111111-1111-4111-8111-111111111111'; o uuid := current_setting('ct.grporder')::uuid; w uuid; t timestamptz := '2027-02-03 10:00+01';
begin
  perform public.set_client_birthday(c, '1990-05-17');
  if (select birthday from public.profiles where id = c) <> '1990-05-17' then raise exception 'birthday not saved'; end if;
  perform pg_temp.expect_error(format('select public.set_client_birthday(%L, %L)', c, (current_date + 3)::text), 'invalid_date');
  perform public.set_client_consent(c, false);
  perform pg_temp.expect_error(format('select public.log_reminder(%L, null, %L)', c, 'campaign'), 'consent_required');
  perform public.set_client_consent(c, true);
  if (select marketing_consent_at from public.profiles where id = c) is null then raise exception 'consent date missing'; end if;
  perform public.log_reminder(c, null, 'campaign');
  w := (select customer_id from public.orders where id = o);
  perform public.log_reminder(w, o, 'ready');
  perform pg_temp.expect_error(format('select public.log_reminder(%L, %L, %L)', c, o, 'ready'), 'not_found');
  if (select count(*) from public.reminder_log) <> 2 then raise exception 'reminders not logged'; end if;
end $$;
reset role;
do $$
declare c uuid := '11111111-1111-4111-8111-111111111111'; o uuid := current_setting('ct.grporder')::uuid; w uuid := (select customer_id from public.orders where id = current_setting('ct.grporder')::uuid); t timestamptz := '2027-02-03 10:00+01';
begin
  -- the same hour in both workshops
  insert into public.appointments(customer_id, kind, starts_at, ends_at, status, atelier) values (c, 'fitting', t, t + interval '30 minutes', 'confirmed', 'casablanca');
  insert into public.appointments(customer_id, kind, starts_at, ends_at, status, atelier) values (c, 'fitting', t, t + interval '30 minutes', 'confirmed', 'agadir');
  perform pg_temp.expect_error(format('insert into public.appointments(customer_id, kind, starts_at, ends_at, status, atelier) values (%L, %L, %L, %L, %L, %L)', c, 'fitting', t, t + interval '30 minutes', 'confirmed', 'agadir'), 'duplicate key');
  insert into public.appointments(customer_id, order_id, kind, starts_at, ends_at, status) values (w, o, 'pickup', t + interval '2 hours', t + interval '150 minutes', 'booked');
  if (select atelier from public.appointments where order_id = o and kind = 'pickup') is distinct from (select atelier from public.orders where id = o) then raise exception 'appointment atelier not taken from the order'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.log_reminder(%L, null, %L)', '11111111-1111-4111-8111-111111111111', 'ready'), 'not_allowed');
select pg_temp.expect_error(format('select public.set_client_birthday(%L, %L)', '11111111-1111-4111-8111-111111111111', '1990-01-01'), 'not_allowed');
select pg_temp.expect_error(format('select public.set_client_consent(%L, true)', '11111111-1111-4111-8111-111111111111'), 'not_allowed');
do $$ begin if exists (select 1 from public.reminder_log) then raise exception 'client reads reminder log'; end if; end $$;
reset role;

\echo '-- price agreed with each client'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare w uuid; p uuid; f uuid; mp uuid; d record; r jsonb; o public.orders; it public.order_items; computed numeric;
begin
  w := public.create_walk_in_client('Client Prix', '+212644444444', null, 'men', null, true);
  select id into p from public.products where slug = 'double-breasted-suit';
  select fabric_id into f from public.product_fabrics where product_id = p limit 1;
  if f is null then select id into f from public.fabrics where active limit 1; end if;
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Moi', 'men') returning id into mp;
  for d in select * from public.required_measurements(p) loop
    insert into public.measurement_values(profile_id, definition_code, value_cm) values (mp, d.code, coalesce(d.typical_min_cm, d.min_cm) + 1);
  end loop;
  computed := (public.price_quote(p, f, '{}'::jsonb)->>'unit_price')::numeric;
  r := public.staff_place_order(w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 4321.5)));
  select * into o from public.orders where id = (r->>'order_id')::uuid;
  select * into it from public.order_items where order_id = o.id;
  if it.unit_price <> 4321.5 or it.line_total <> 4321.5 then raise exception 'agreed price not used: %', it.unit_price; end if;
  if (it.price_breakdown->>'computed_unit_price')::numeric <> computed or not (it.price_breakdown->>'manual')::boolean then raise exception 'catalogue price not kept'; end if;
  if o.total <> 4321.5 + o.delivery_fee then raise exception 'order total ignores the agreed price: %', o.total; end if;
  -- an empty price keeps the catalogue price
  r := public.staff_add_order_item(o.id, jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', ''));
  if (select unit_price from public.order_items where id = (r->>'item_id')::uuid) <> computed then raise exception 'empty price should keep the catalogue price'; end if;
  perform public.staff_remove_order_item((r->>'item_id')::uuid);
  -- changed later on the order page
  r := public.set_item_price(it.id, 3900);
  if (r->>'total')::numeric <> 3900 or (select total from public.orders where id = o.id) <> 3900 then raise exception 'new price not in the total'; end if;
  if (select deposit_required from public.orders where id = o.id) <> round(3900 * coalesce((public.setting('deposit')->>'percent')::numeric, 50) / 100, 2) then raise exception 'deposit not updated'; end if;
  if (select (price_breakdown->>'computed_unit_price')::numeric from public.order_items where id = it.id) <> computed then raise exception 'catalogue price lost'; end if;
  if not exists (select 1 from public.production_notes where order_id = o.id and body like 'Prix modifié%') then raise exception 'price change not noted'; end if;
  perform pg_temp.expect_error(format('select public.set_item_price(%L, %L)', it.id, -1), 'invalid_amount');
  perform pg_temp.expect_error(format('select public.staff_place_order(%L, %L)', w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 2000000))), 'invalid_amount');
  -- never below what the client already paid
  perform public.record_payment(o.id, 'deposit', 'cash', 3000);
  perform pg_temp.expect_error(format('select public.set_item_price(%L, %L)', it.id, 2500), 'paid_exceeds_total');
  if (select unit_price from public.order_items where id = it.id) <> 3900 then raise exception 'refused price change was kept'; end if;
  perform set_config('ct.priceorder', o.id::text, false);
  perform set_config('ct.priceitem', it.id::text, false);
  perform set_config('ct.pricewalk', w::text, false);
  perform set_config('ct.priceprofile', mp::text, false);
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.audit_logs where table_name = 'order_items' and action = 'UPDATE') then raise exception 'price change not in the journal'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.set_item_price(%L, 1)', current_setting('ct.priceitem')), 'not_allowed');
do $$
declare p uuid; f uuid; mp uuid;
begin
  select id into p from public.products where slug = 'casablanca-two-piece';
  select id into f from public.fabrics where sku = 'DEMO-W130-BK';
  select id into mp from public.measurement_profiles where user_id = auth.uid() limit 1;
  perform pg_temp.expect_error(format('select public.place_order(%L, %L)', jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 1)), 'pickup'), 'not_allowed');
end $$;
reset role;
update public.orders set status = 'delivered' where id = current_setting('ct.priceorder')::uuid;
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.set_item_price(%L, 4000)', current_setting('ct.priceitem')), 'price_locked');
reset role;

\echo '-- receipt extras: who took the order, payments, workshop contact'
update public.settings set value = '{"casablanca":{"address":"12 rue Test, Casablanca","phone":"0522000000"},"agadir":{}}' where key = 'atelier_contacts';
update public.orders set atelier = 'casablanca' where receipt_token = current_setting('ct.token');
set role anon;
do $$ declare j jsonb; begin
  j := public.order_receipt(current_setting('ct.token'));
  assert j->'order'->>'token' = current_setting('ct.token'), 'receipt carries its token';
  assert coalesce(j->>'taken_by', '') <> '', 'receipt names who took the order';
  assert jsonb_array_length(j->'payments') = 1 and (j->'payments'->0->>'amount')::numeric = 1000 and j->'payments'->0->>'method' = 'in_store', 'receipt lists the advance: ' || (j->'payments')::text;
  assert j->'atelier_contact'->>'phone' = '0522000000', 'receipt has the workshop phone';
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.orders o join public.profiles p on p.id = o.created_by join public.roles r on r.code = p.role
              where o.receipt_token = current_setting('ct.token') and not r.is_staff) then raise exception 'created_by is not staff'; end if;
end $$;

\echo '-- two numbers for one measurement (80-77)'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare p uuid; f uuid; mp uuid := current_setting('ct.priceprofile')::uuid; w uuid := current_setting('ct.pricewalk')::uuid;
        code text; r jsonb; s public.order_measurement_snapshots; n int;
begin
  select id into p from public.products where slug = 'casablanca-two-piece';
  select id into f from public.fabrics where sku = 'DEMO-W130-BK';
  select d.code into code from public.required_measurements(p) d join public.measurement_definitions md on md.code = d.code where md.min_cm <= 77 and md.max_cm >= 82 order by d.code limit 1;
  update public.measurement_values set value_cm = 80, value2_cm = 77 where profile_id = mp and definition_code = code;
  if not exists (select 1 from public.measurement_history where profile_id = mp and definition_code = code and new_value_cm = 80 and new_value2_cm = 77) then raise exception 'history lost the second number'; end if;
  perform pg_temp.expect_error(format('update public.measurement_values set value2_cm = 0 where profile_id = %L and definition_code = %L', mp, code), 'out of range');
  r := public.staff_place_order(w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 3000)));
  select s2.* into s from public.order_measurement_snapshots s2 join public.order_items i on i.id = s2.order_item_id where i.order_id = (r->>'order_id')::uuid;
  if (s.values_cm->>code)::numeric <> 80 or (s.values2_cm->>code)::numeric <> 77 then raise exception 'snapshot lost 80-77: % %', s.values_cm->code, s.values2_cm; end if;
  if (select count(*) from jsonb_object_keys(s.values2_cm)) <> 1 then raise exception 'single values got a second number: %', s.values2_cm; end if;
  -- correction typed as 81-78, then as a single 82 (clears the second number)
  perform public.review_measurements(s.id, 'approved', jsonb_build_object(code, 81), null, jsonb_build_object(code, 78));
  select * into s from public.order_measurement_snapshots where id = s.id;
  if (s.corrected_values_cm->>code)::numeric <> 81 or (s.corrected_values2_cm->>code)::numeric <> 78 then raise exception 'dual correction not kept: % %', s.corrected_values_cm, s.corrected_values2_cm; end if;
  perform public.review_measurements(s.id, 'approved', jsonb_build_object(code, 82));
  select * into s from public.order_measurement_snapshots where id = s.id;
  if (s.corrected_values_cm->>code)::numeric <> 82 or jsonb_typeof(s.corrected_values2_cm->code) <> 'null' then raise exception 'single correction should clear the second number: %', s.corrected_values2_cm; end if;
  perform pg_temp.expect_error(format('select public.review_measurements(%L, %L, %L, null, %L)', s.id, 'approved', jsonb_build_object(code, 80), jsonb_build_object(code, 5000)), 'invalid_measurement');
  update public.measurement_values set value2_cm = null where profile_id = mp and definition_code = code;
end $$;
reset role;

\echo '-- edit an order after it was taken (client name, piece, hand-over, alteration lines)'
update public.settings set value = '{"amount":40}' where key = 'delivery_fee';
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare p uuid; f uuid; mp uuid := current_setting('ct.priceprofile')::uuid; w uuid := current_setting('ct.pricewalk')::uuid;
        r jsonb; oid uuid; it uuid; sid uuid; sid2 uuid; n int; code text; ret uuid; c1 uuid := '11111111-1111-4111-8111-111111111111';
begin
  select id into p from public.products where slug = 'casablanca-two-piece';
  select id into f from public.fabrics where sku = 'DEMO-W130-BK';
  r := public.staff_place_order(w, jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 3000)));
  oid := (r->>'order_id')::uuid;
  select id into it from public.order_items where order_id = oid;
  select id into sid from public.order_measurement_snapshots where order_item_id = it;
  select d.code into code from public.required_measurements(p) d order by d.code limit 1;
  perform public.review_measurements(sid, 'approved', jsonb_build_object(code, (select value_cm from public.measurement_values where profile_id = mp and definition_code = code)));
  insert into public.production_tasks(order_id, order_item_id, status) values (oid, it, 'todo');
  -- same measurements: quantity and price change, the line, its task and the tailor's check stay
  r := public.staff_update_order_item(it, jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 2500, 'quantity', 2));
  if (r->>'total')::numeric <> 5000 or r->>'measures' <> 'kept' then raise exception 'piece edit wrong: %', r; end if;
  if (select status from public.order_measurement_snapshots where order_item_id = it) <> 'approved' or (select id from public.order_measurement_snapshots where order_item_id = it) <> sid then raise exception 'snapshot should be kept'; end if;
  if not exists (select 1 from public.production_tasks where order_item_id = it) then raise exception 'task lost with the edit'; end if;
  if (select count(*) from public.order_customizations where order_item_id = it) = 0 then raise exception 'options lost'; end if;
  if not exists (select 1 from public.production_notes where order_id = oid and body like 'Pièce modifiée%') then raise exception 'edit not noted'; end if;
  -- the client's measurements changed meanwhile: the snapshot is taken again, the correction follows
  update public.measurement_values set value_cm = value_cm + 1 where profile_id = mp and definition_code = (select d.code from public.required_measurements(p) d order by d.code desc limit 1);
  r := public.staff_update_order_item(it, jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 2500, 'quantity', 2));
  select id into sid2 from public.order_measurement_snapshots where order_item_id = it;
  if r->>'measures' <> 'updated' or sid2 = sid then raise exception 'snapshot should be renewed: %', r; end if;
  if not (select corrected_values_cm ? code from public.order_measurement_snapshots where id = sid2) then raise exception 'correction lost'; end if;
  perform pg_temp.expect_error(format('select public.staff_update_order_item(%L, %L)', it, jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', -1)), 'invalid_amount');
  -- never under what was paid
  perform public.record_payment(oid, 'deposit', 'cash', 2000);
  perform pg_temp.expect_error(format('select public.staff_update_order_item(%L, %L)', it, jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 1000)), 'paid_exceeds_total');
  -- hand-over and note
  r := public.staff_update_order_details(oid, 'delivery', '5 rue Test', 'Rabat', 'Livrer après 18h');
  if (r->>'total')::numeric <> 5040 then raise exception 'delivery fee not added: %', r; end if;
  if (select delivery_address->>'city' from public.orders where id = oid) <> 'Rabat' or (select customer_notes from public.orders where id = oid) <> 'Livrer après 18h' then raise exception 'details not saved'; end if;
  perform pg_temp.expect_error(format('select public.staff_update_order_details(%L, %L)', oid, 'delivery'), 'invalid_address');
  r := public.staff_update_order_details(oid, 'pickup', null, null, null);
  if (r->>'total')::numeric <> 5000 or (select delivery_address from public.orders where id = oid) is not null then raise exception 'pickup not restored: %', r; end if;
  -- the client's name (shop client: e-mail too; account client: e-mail is the login)
  perform public.staff_update_client(w, '  Nom   Corrigé ', '0611223344', 'corrige@test.local');
  if (select full_name || '|' || phone || '|' || email from public.profiles where id = w) <> 'Nom Corrigé|0611223344|corrige@test.local' then raise exception 'walk-in not updated'; end if;
  perform public.staff_update_client(c1, 'Client Renommé', '0600000001', (select email from public.profiles where id = c1));
  if (select full_name from public.profiles where id = c1) <> 'Client Renommé' then raise exception 'account client name not updated'; end if;
  perform pg_temp.expect_error(format('select public.staff_update_client(%L, %L, null, %L)', c1, 'X', 'autre@test.local'), 'email_locked');
  perform pg_temp.expect_error(format('select public.staff_update_client(%L, %L)', c1, ' '), 'invalid_name');
  perform pg_temp.expect_error(format('select public.staff_update_client(%L, %L)', auth.uid(), 'Staff'), 'not_found');
  if not exists (select 1 from public.audit_logs where table_name = 'profiles' and record_id = c1::text and action = 'UPDATE') then raise exception 'name change not in the journal'; end if;
  -- alteration lines
  ret := (public.staff_place_retouche(w, '[{"label":"Ourlet","price":100}]'::jsonb)->>'order_id')::uuid;
  r := public.staff_update_retouche(ret, '[{"label":"Ourlet","price":100},{"label":"Manches","price":60.5}]'::jsonb);
end $$;
do $$
declare r jsonb; ret uuid;
begin
  select id into ret from public.orders where service = 'retouche' and retouche_lines @> '[{"label":"Manches"}]' order by created_at desc limit 1;
  if ret is null then raise exception 'retouche lines not updated'; end if;
  if (select subtotal from public.orders where id = ret) <> 160.5 then raise exception 'retouche total wrong: %', (select subtotal from public.orders where id = ret); end if;
  perform pg_temp.expect_error(format('select public.staff_update_retouche(%L, %L::jsonb)', ret, '[]'), 'invalid_items');
  perform public.record_payment(ret, 'deposit', 'cash', 150);
  perform pg_temp.expect_error(format('select public.staff_update_retouche(%L, %L::jsonb)', ret, '[{"label":"Ourlet","price":100}]'), 'paid_exceeds_total');
  perform set_config('ct.editret', ret::text, false);
end $$;
reset role;
update public.orders set status = 'delivered' where id = current_setting('ct.editret')::uuid;
set role authenticated;
select pg_temp.expect_error(format('select public.staff_update_retouche(%L, %L::jsonb)', current_setting('ct.editret'), '[{"label":"Ourlet","price":300}]'), 'order_closed') \g /dev/null
select pg_temp.expect_error(format('select public.staff_update_order_details(%L, %L)', current_setting('ct.editret'), 'pickup'), 'order_closed') \g /dev/null
reset role;
update public.settings set value = '{"amount":0}' where key = 'delivery_fee';
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.staff_update_client(%L, %L)', '11111111-1111-4111-8111-111111111111', 'Moi'), 'not_allowed');
select pg_temp.expect_error(format('select public.staff_update_order_details(%L, %L)', (select id from public.orders limit 1), 'pickup'), 'not_allowed');
reset role;

\echo '-- files opened outside the app: each user only their own exports/<uid>/ copies'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
insert into storage.objects(bucket_id, name) values ('exports', '76767676-7676-4676-8676-767676767676/1-recu.pdf');
select pg_temp.expect_error($$insert into storage.objects(bucket_id, name) values ('exports', '11111111-1111-4111-8111-111111111111/x.pdf')$$, 'row-level security') \g /dev/null
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'exports') then raise exception 'another user''s export is visible'; end if;
end $$;
reset role;

\echo '-- Tissus: several fabrics removed at once (unused deleted, used archived, client fabric kept)'
insert into public.fabrics(sku, name, composition) values ('TEST-UNUSED-1', '{"fr":"Test 1"}', ''), ('TEST-UNUSED-2', '{"fr":"Test 2"}', '');
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare used uuid; u1 uuid; u2 uuid; cli uuid; r jsonb; back uuid; usku text; n int;
begin
  select fabric_id into used from public.order_items where fabric_id is not null and fabric_id not in (select id from public.fabrics where sku = 'TISSU-CLIENT') limit 1;
  select sku into usku from public.fabrics where id = used;
  select id into u1 from public.fabrics where sku = 'TEST-UNUSED-1';
  select id into u2 from public.fabrics where sku = 'TEST-UNUSED-2';
  select id into cli from public.fabrics where sku = 'TISSU-CLIENT';
  r := public.remove_fabrics(array[used, u1, u2, cli]);
  if (r->>'deleted')::int <> 2 or (r->>'archived')::int <> 1 then raise exception 'remove_fabrics counts wrong: %', r; end if;
  if exists (select 1 from public.fabrics where id in (u1, u2)) then raise exception 'unused fabrics not deleted'; end if;
  if not exists (select 1 from public.fabrics where id = used and archived_at is not null and not active and not available) then raise exception 'used fabric not archived'; end if;
  if not exists (select 1 from public.fabrics where id = cli and archived_at is null and active) then raise exception 'client fabric touched'; end if;
  if not exists (select 1 from public.order_items where fabric_id = used) then raise exception 'order lost its fabric'; end if;
  -- typing the reference again in an order brings it back
  back := public.ensure_fabric_ref(usku);
  if back <> used or not exists (select 1 from public.fabrics where id = used and archived_at is null and active and available) then raise exception 'archived reference not restored'; end if;
  perform public.remove_fabrics(array[used]);
  n := public.restore_fabrics(array[used]);
  if n <> 1 then raise exception 'restore_fabrics returned %', n; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error($$select public.remove_fabrics(array[(select id from public.fabrics limit 1)])$$, 'not_allowed') \g /dev/null
reset role;

\echo '-- jacket options removed from the configurator'
reset role;
do $$ begin
  assert (select count(*) from public.customization_options where not active
    and code in ('jacket_closure','chest_pocket','button_style','lining_type','lining')) = 5, 'five jacket options are off, seed re-run included';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare w uuid; p uuid; f uuid; mp uuid; d record; r jsonb; it uuid; dbl uuid; db42 uuid; piece jsonb;
begin
  w := public.create_walk_in_client('Client Options', '+212633333333', null, 'men', null, true);
  select id into p from public.products where slug = 'double-breasted-suit';
  select fabric_id into f from public.product_fabrics where product_id = p limit 1;
  if f is null then select id into f from public.fabrics where active limit 1; end if;
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Options', 'men') returning id into mp;
  for d in select * from public.required_measurements(p) loop
    insert into public.measurement_values(profile_id, definition_code, value_cm) values (mp, d.code, coalesce(d.typical_min_cm, d.min_cm) + 1);
  end loop;
  select cv.id into dbl from public.customization_values cv join public.customization_options co on co.id = cv.option_id where co.code = 'jacket_closure' and cv.code = 'double_breasted';
  select cv.id into db42 from public.customization_values cv join public.customization_options co on co.id = cv.option_id where co.code = 'jacket_buttons' and cv.code = 'db_four_two';
  piece := jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp);
  -- a choice made before the removal is accepted and ignored
  r := public.staff_place_order(w, jsonb_build_array(piece || jsonb_build_object('selections', jsonb_build_object('values', jsonb_build_array(dbl, db42)))));
  select id into it from public.order_items where order_id = (r->>'order_id')::uuid;
  assert not exists (select 1 from public.order_customizations where order_item_id = it
    and option_code in ('jacket_closure','chest_pocket','button_style','lining_type','lining')), 'removed options are not on new orders';
  assert exists (select 1 from public.order_customizations where order_item_id = it and option_code = 'lapel'), 'other options still are';
  perform set_config('ct.opt', jsonb_build_object('it', it, 'piece', piece, 'db42', db42)::text, false);
end $$;
reset role;
-- as on an order taken before the removal
insert into public.order_customizations(order_item_id, option_code, option_name, value_code, value_name, price_supplement)
select (current_setting('ct.opt')::jsonb->>'it')::uuid, o.code, o.name, v.code, v.name, 0
  from public.customization_options o join public.customization_values v on v.option_id = o.id
 where (o.code, v.code) in (('jacket_closure','double_breasted'), ('lining','navy'));
set role authenticated;
do $$
declare c jsonb := current_setting('ct.opt')::jsonb; it uuid := (c->>'it')::uuid;
begin
  -- a withdrawn button layout sent back by the edit page is kept, like the choices of switched-off options
  perform public.staff_update_order_item(it, (c->'piece') || jsonb_build_object('quantity', 2, 'selections', jsonb_build_object('values', jsonb_build_array(c->>'db42'))));
  assert (select count(*) from public.order_customizations where order_item_id = it and value_code in ('double_breasted','db_four_two','navy')) = 3, 'old choices survive an edit';
  -- another model: its closure and buttons are its own
  perform public.staff_update_order_item(it, (c->'piece') || jsonb_build_object('product_id', (select id from public.products where slug = 'two-button-suit')));
  assert not exists (select 1 from public.order_customizations where order_item_id = it and option_code = 'jacket_closure'), 'closure dropped with the model';
  assert (select value_code from public.order_customizations where order_item_id = it and option_code = 'jacket_buttons') = 'two', 'new model starts from two buttons';
  assert exists (select 1 from public.order_customizations where order_item_id = it and value_code = 'navy'), 'lining colour kept';
end $$;
reset role;

\echo '-- jacket: buttons 1 to 4, then vents, then the collar'
do $$ declare m record; begin
  assert (select array_agg(v.code order by v.sort) from public.customization_values v join public.customization_options o on o.id = v.option_id where o.code = 'jacket_buttons' and v.active) = '{one,two,three,four}', 'buttons';
  assert (select array_agg(v.code order by v.sort) from public.customization_values v join public.customization_options o on o.id = v.option_id where o.code = 'vent' and v.active) = '{none,single,double}', 'vents';
  assert (select array_agg(v.code order by v.sort) from public.customization_values v join public.customization_options o on o.id = v.option_id where o.code = 'jacket_collar' and v.active) = '{simple,croise,w,royal}', 'collar';
  for m in select p.slug, array_agg(o.code order by pco.sort) as codes from public.products p join public.product_customization_options pco on pco.product_id = p.id
             join public.customization_options o on o.id = pco.option_id and o.active and o.part = 'jacket' where p.active and 'jacket' = any(p.parts) group by p.slug loop
    if m.slug in ('double-breasted-6-suit', 'womens-double-breasted') then assert not 'jacket_buttons' = any(m.codes), m.slug || ' keeps its six buttons';
    elsif m.slug ~ 'mandarin' then assert not 'jacket_collar' = any(m.codes), m.slug || ' keeps its own collar';
    else assert array_to_string(m.codes, ',') like '%jacket_buttons,vent,jacket_collar%', m.slug || ': ' || m.codes::text;
    end if;
  end loop;
end $$;

\echo '-- tour de bras: last of the jacket measurements, optional, on the workshop sheet once filled'
set role authenticated;
do $$
declare w uuid; p uuid; f uuid; mp uuid; r jsonb; piece jsonb; it uuid;
begin
  assert (select code from public.measurement_definitions where active and code like 'v\_%' order by sort desc limit 1) = 'v_tour_bras', 'last of LA VESTE';
  assert (select max(sort) from public.measurement_definitions where active and code like 'v\_%') < (select min(sort) from public.measurement_definitions where active and code like 'p\_%'), 'before LE PANTALON';
  w := public.create_walk_in_client('Client Bras', '+212644444444', null, 'men', null, true);
  select id into p from public.products where slug = 'double-breasted-suit';
  select id into f from public.fabrics where active and available limit 1;
  select coalesce((select fabric_id from public.product_fabrics where product_id = p limit 1), f) into f;
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Bras', 'men') returning id into mp;
  insert into public.measurement_values(profile_id, definition_code, value_cm) select mp, d.code, 50 from public.required_measurements(p) d where d.required;
  piece := jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp);
  r := public.staff_place_order(w, jsonb_build_array(piece));
  select id into it from public.order_items where order_id = (r->>'order_id')::uuid;
  assert not (select values_cm ? 'v_tour_bras' from public.order_measurement_snapshots where order_item_id = it), 'order accepted without it';
  insert into public.measurement_values(profile_id, definition_code, value_cm) values (mp, 'v_tour_bras', 34);
  perform public.staff_update_order_item(it, piece);
  assert (select (values_cm->>'v_tour_bras')::numeric from public.order_measurement_snapshots where order_item_id = it) = 34, 'on the order once filled';
  delete from public.measurement_values where profile_id = mp and definition_code = 'v_taille';
  perform pg_temp.expect_error(format('select public.staff_place_order(%L, %L)', w, jsonb_build_array(piece)), 'missing_measurements');
end $$;
reset role;

\echo '-- catalogue number: kept on the line, on the receipt, dropped with the model, staff only'
set role authenticated;
do $$
declare w uuid; p uuid; p3 uuid; f uuid; mp uuid; r jsonb; piece jsonb; it uuid; o uuid; j jsonb;
begin
  w := public.create_walk_in_client('Client Catalogue', '+212655555555', null, 'men', null, true);
  select id into p from public.products where slug = 'two-button-suit';
  select id into f from public.fabrics where active and available limit 1;
  select coalesce((select fabric_id from public.product_fabrics where product_id = p limit 1), f) into f;
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Cat', 'men') returning id into mp;
  insert into public.measurement_values(profile_id, definition_code, value_cm) select mp, d.code, 50 from public.required_measurements(p) d;
  piece := jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp);
  r := public.staff_place_order(w, jsonb_build_array(piece));
  o := (r->>'order_id')::uuid;
  select id into it from public.order_items where order_id = o;
  perform public.set_item_catalog_model(it, 'v2-1');
  assert (select catalog_model from public.order_items where id = it) = 'v2-1', 'number saved';
  assert exists (select 1 from public.order_customizations where order_item_id = it and option_code = 'jacket_buttons'), 'buttons kept';
  j := public.order_receipt((select receipt_token from public.orders where id = o));
  assert j->'items'->0->>'catalog_model' = 'v2-1', 'number on the receipt';
  assert jsonb_array_length(j->'payments') = 0 and j ? 'atelier_contact' and j ? 'taken_by', 'rest of the receipt unchanged';
  perform public.staff_update_order_item(it, piece || '{"quantity":2}');
  assert (select catalog_model from public.order_items where id = it) = 'v2-1', 'an edit keeps the number';
  perform public.set_item_catalog_model(it, 'v2-38', true);
  assert not exists (select 1 from public.order_customizations where order_item_id = it and option_code = 'jacket_buttons'), 'six-button model: no 1-4 count';
  perform public.set_item_catalog_model(it, null);
  assert (select catalog_model from public.order_items where id = it) is null, 'number removed';
  perform pg_temp.expect_error(format('select public.set_item_catalog_model(%L, %L)', it, '33; drop'), 'order_items_catalog_model_fmt');
  perform set_config('ct.catitem', it::text, false);
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.set_item_catalog_model(%L, %L)', current_setting('ct.catitem'), 'v2-2'), 'not_allowed');
reset role;

\echo '-- advance: added or corrected on any order (open, invoiced, delivered), never above the total'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare w uuid; o uuid; pid uuid; r jsonb; yesterday date := (now() at time zone 'Africa/Casablanca')::date - 1;
begin
  w := public.create_walk_in_client('Client Avance', '+212666666666', null, 'men', null, true);
  o := (public.staff_place_retouche(w, '[{"label":"Ourlet","price":1000}]'::jsonb)->>'order_id')::uuid;
  -- an order taken without an advance
  r := public.staff_save_advance(o, 300, 'cash', yesterday);
  assert (r->>'paid')::numeric = 300 and (r->>'rest')::numeric = 700, 'advance added';
  select id into pid from public.payments where order_id = o;
  assert (select (created_at at time zone 'Africa/Casablanca')::date from public.payments where id = pid) = yesterday, 'on the chosen day';
  -- corrected in place
  r := public.staff_save_advance(o, 450.5, 'cheque', yesterday, pid);
  assert (r->>'rest')::numeric = 549.5 and (select count(*) from public.payments where order_id = o) = 1, 'corrected, not added';
  assert (select method || '|' || kind from public.payments where id = pid) = 'cheque|deposit', 'method corrected';
  assert exists (select 1 from public.audit_logs where table_name = 'payments' and record_id = pid::text and action = 'UPDATE'), 'in the journal';
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 1000.01, %L, null, %L)', o, 'cash', pid), 'amount_exceeds_balance');
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, -1, %L, null, %L)', o, 'cash', pid), 'invalid_amount');
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 0, %L)', o, 'cash'), 'invalid_amount');
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 10, %L)', o, 'bitcoin'), 'payment_method_unavailable');
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 10, %L, %L)', o, 'cash', yesterday + 3), 'invalid_date');
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 10, %L, null, %L)', gen_random_uuid(), 'cash', pid), 'not_found');
  r := public.staff_save_advance(o, 1000, 'cash', null, pid);
  assert (select kind from public.payments where id = pid) = 'full', 'covers everything';
  r := public.staff_save_advance(o, 0, 'cash', null, pid);
  assert (r->>'rest')::numeric = 1000 and not exists (select 1 from public.payments where order_id = o), '0 removes it';
  r := public.staff_save_advance(o, 400, 'cash');
  perform public.issue_invoice(o);
  select id into pid from public.payments where order_id = o;
  r := public.staff_save_advance(o, 500, 'cash', null, pid);
  assert (r->>'rest')::numeric = 500, 'invoiced order';
  -- a refund is never below zero, and is not an advance
  perform public.record_payment(o, 'refund', 'cash', 200);
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 100, %L, null, %L)', o, 'cash', pid), 'refund_exceeds_paid');
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 100, %L, null, %L)', o, 'cash', (select id from public.payments where order_id = o and kind = 'refund')), 'not_allowed');
  -- old delivered order: stays settled, the line of the delivery moves
  o := (public.staff_place_retouche(w, '[{"label":"Veste","price":1000}]'::jsonb)->>'order_id')::uuid;
  perform set_config('ct.advorder', o::text, false);
end $$;
reset role;
update public.orders set status = 'delivered' where id = current_setting('ct.advorder')::uuid;
set role authenticated;
do $$
declare o uuid := current_setting('ct.advorder')::uuid; pid uuid; r jsonb;
begin
  assert (select kind || '|' || amount from public.payments where order_id = o) = 'full|1000.00', 'settled on delivery';
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 100, %L, null, %L)', o, 'cash', (select id from public.payments where order_id = o)), 'not_allowed');
  r := public.staff_save_advance(o, 300, 'cash');
  assert (r->>'paid')::numeric = 1000, 'still settled';
  assert (select amount || '|' || kind from public.payments where order_id = o and note = 'Reste payé à la livraison') = '700.00|balance', 'rest follows';
  select id into pid from public.payments where order_id = o and note = 'Avance';
  r := public.staff_save_advance(o, 1000, 'cash', null, pid);
  assert (r->>'paid')::numeric = 1000 and (select count(*) from public.payments where order_id = o) = 1, 'advance covers all';
  perform pg_temp.expect_error(format('select public.staff_save_advance(%L, 1001, %L, null, %L)', o, 'cash', pid), 'amount_exceeds_balance');
  r := public.staff_save_advance(o, 250, 'cash', null, pid);
  assert (r->>'paid')::numeric = 1000 and (select amount from public.payments where order_id = o and note = 'Reste payé à la livraison') = 750, 'rest comes back';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.staff_save_advance(%L, 10, %L)', current_setting('ct.advorder'), 'cash'), 'not_allowed');
reset role;

\echo '-- euro / dollar payments: MAD value for the accounts, original amount and rate kept, notes apart in the till'
select set_config('request.jwt.claims', json_build_object('sub', :ad)::text, false) \g /dev/null
set role authenticated;
do $$
declare w uuid; o uuid; pid uuid; r jsonb; c0 jsonb; c1 jsonb; d date := (now() at time zone 'Africa/Casablanca')::date; args jsonb;
begin
  w := public.create_walk_in_client('Client Devise', '+212677777777', null, 'men', null, true);
  c0 := public.cash_summary('agadir', d);
  args := jsonb_build_object('p_customer', w, 'p_lines', '[{"label":"Veste","price":3000}]'::jsonb, 'p_payment_method', 'in_store', 'p_locale', 'fr', 'p_delivery_method', 'pickup', 'p_atelier', 'agadir');
  r := public.staff_place_with_foreign_advance('retouche', args, 100, 'EUR', 10.7);
  o := (r->>'order_id')::uuid;
  select id into pid from public.payments where order_id = o;
  assert (select kind || '|' || amount || '|' || received_amount || received_currency || '|' || fx_rate from public.payments where id = pid) = 'deposit|1070.00|100.00EUR|10.7000', 'euro advance';
  assert (select amount_paid from public.orders where id = o) = 1070, 'balance in MAD';
  c1 := public.cash_summary('agadir', d);
  assert (c1->>'in_total')::numeric - (c0->>'in_total')::numeric = 1070, 'counted in the income';
  assert c1->>'expected_cash' = c0->>'expected_cash', 'no dirhams expected in the till';
  assert (c1->'foreign_cash'->>'EUR')::numeric = 100, 'euros listed apart';
  r := public.order_receipt((select receipt_token from public.orders where id = o));
  assert r->'payments'->0->>'received_currency' = 'EUR' and (r->'payments'->0->>'received_amount')::numeric = 100, 'on the receipt';
  -- corrected: other currency, then dirhams
  r := public.staff_save_advance(o, 200, 'cash', null, pid, 'USD', 9.1);
  assert (r->>'paid')::numeric = 1820, 'dollar value';
  r := public.staff_save_advance(o, 500, 'cash', null, pid);
  assert (select received_currency is null and received_amount is null and fx_rate is null from public.payments where id = pid), 'back to MAD';
  -- balance: a few dirhams over because of the rate is the balance, more is refused
  perform pg_temp.expect_error(format('select public.record_payment(%L, %L, %L, 240, null, null, %L, 10.7)', o, 'balance', 'cash', 'EUR'), 'amount_exceeds_balance');
  perform public.record_payment(o, 'balance', 'cash', 234, null, null, 'EUR', 10.7);
  assert (select amount_paid = total from public.orders where id = o), 'settled exactly';
  perform public.record_payment(o, 'refund', 'cash', 34, null, null, 'EUR', 10.7);
  assert (public.cash_summary('agadir', d)->'foreign_cash'->>'EUR')::numeric = 200, 'refund leaves the till';
  perform pg_temp.expect_error(format('select public.record_payment(%L, %L, %L, 1, null, null, %L, 10)', o, 'balance', 'cash', 'GBP'), 'invalid_currency');
  perform pg_temp.expect_error(format('select public.record_payment(%L, %L, %L, 1, null, null, %L)', o, 'balance', 'cash', 'EUR'), 'invalid_rate');
  perform pg_temp.expect_error(format('select public.record_payment(%L, %L, %L, 1, null, null, %L, 0.093)', o, 'balance', 'cash', 'EUR'), 'invalid_rate');
  -- too much: neither the order nor the payment is kept
  perform pg_temp.expect_error(format('select public.staff_place_with_foreign_advance(%L, %L, 400, %L, 10.7)', 'retouche', args, 'EUR'), 'amount_exceeds_balance');
  assert (select count(*) from public.orders where customer_id = w) = 1, 'nothing half saved';
  -- delivered order: the line of the delivery gives way
  o := (public.staff_place_retouche(w, '[{"label":"Veste","price":1000}]'::jsonb)->>'order_id')::uuid;
  perform set_config('ct.fxorder', o::text, false);
end $$;
do $$
declare w uuid; p uuid; f uuid; mp uuid; r jsonb;
begin
  w := public.create_walk_in_client('Client Dollar', '+212688888888', null, 'men', null, true);
  select id into p from public.products where slug = 'two-button-suit';
  select coalesce((select fabric_id from public.product_fabrics where product_id = p limit 1), (select id from public.fabrics where active and available limit 1)) into f;
  insert into public.measurement_profiles(user_id, name, gender) values (w, 'Usd', 'men') returning id into mp;
  insert into public.measurement_values(profile_id, definition_code, value_cm) select mp, d.code, 50 from public.required_measurements(p) d;
  r := public.staff_place_with_foreign_advance('costume', jsonb_build_object('p_customer', w, 'p_items', jsonb_build_array(jsonb_build_object('product_id', p, 'fabric_id', f, 'measurement_profile_id', mp, 'agreed_price', 5000)),
    'p_payment_method', 'in_store', 'p_locale', 'fr', 'p_delivery_method', 'pickup'), 200, 'USD', 9.15);
  assert (select amount_paid || '/' || total from public.orders where id = (r->>'order_id')::uuid) = '1830.00/5000.00', 'suit with a dollar advance';
end $$;
reset role;
update public.orders set status = 'delivered' where id = current_setting('ct.fxorder')::uuid;
set role authenticated;
do $$
declare o uuid := current_setting('ct.fxorder')::uuid; r jsonb;
begin
  r := public.staff_save_advance(o, 50, 'cash', null, null, 'EUR', 10.7);
  assert (r->>'paid')::numeric = 1000 and (select amount from public.payments where order_id = o and note = 'Reste payé à la livraison') = 465, 'rest follows the MAD value';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :c1)::text, false) \g /dev/null
set role authenticated;
select pg_temp.expect_error(format('select public.record_payment(%L, %L, %L, 1, null, null, %L, 10)', current_setting('ct.fxorder'), 'balance', 'cash', 'EUR'), 'not_allowed');
reset role;
