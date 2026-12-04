-- COSTUM TAILOR · Row Level Security. Everything is closed unless a policy opens it.

do $$
declare t text;
begin
  foreach t in array array[
    'roles','permissions','role_permissions','profiles','customer_profiles','employee_profiles','addresses','settings','audit_logs',
    'categories','products','product_images','suppliers','fabrics','fabric_inventory','product_fabrics',
    'customization_options','customization_values','product_customization_options',
    'measurement_definitions','measurement_profiles','measurement_values','measurement_history','designs',
    'order_statuses','order_status_transitions','orders','order_items','order_customizations','order_measurement_snapshots',
    'payments','invoices','production_tasks','production_status_history','production_notes','alterations',
    'business_hours','appointments','notifications','newsletter_subscribers']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------- roles / permissions ----------
create policy roles_read on public.roles for select to authenticated using (true);
create policy roles_admin on public.roles for all to authenticated using (public.current_role_code() = 'super_admin') with check (public.current_role_code() = 'super_admin');
create policy perms_read on public.permissions for select to authenticated using (public.is_staff());
create policy perms_admin on public.permissions for all to authenticated using (public.current_role_code() = 'super_admin') with check (public.current_role_code() = 'super_admin');
create policy rp_read on public.role_permissions for select to authenticated using (true);
create policy rp_admin on public.role_permissions for all to authenticated using (public.current_role_code() = 'super_admin') with check (public.current_role_code() = 'super_admin');

-- ---------- profiles ----------
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_permission('customers.view') or public.has_permission('employees.manage'));
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_permission('employees.manage'))
  with check (id = auth.uid() or public.has_permission('employees.manage'));

create policy cprof_rw on public.customer_profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy cprof_staff on public.customer_profiles for select to authenticated using (public.has_permission('customers.view'));

create policy eprof_read on public.employee_profiles for select to authenticated using (user_id = auth.uid() or public.has_permission('employees.manage'));
create policy eprof_admin on public.employee_profiles for all to authenticated
  using (public.has_permission('employees.manage')) with check (public.has_permission('employees.manage'));

create policy addresses_own on public.addresses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy addresses_staff on public.addresses for select to authenticated using (public.has_permission('customers.view'));

create policy settings_public on public.settings for select to anon, authenticated using (is_public or public.is_staff());
create policy settings_admin on public.settings for all to authenticated
  using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));

create policy audit_read on public.audit_logs for select to authenticated using (public.has_permission('employees.manage'));

-- ---------- catalogue: public read of active items, staff write ----------
create policy categories_read on public.categories for select to anon, authenticated using (active or public.is_staff());
create policy categories_write on public.categories for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));

create policy products_read on public.products for select to anon, authenticated using (active or public.is_staff());
create policy products_write on public.products for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));

create policy pimg_read on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and (p.active or public.is_staff())));
create policy pimg_write on public.product_images for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));

create policy suppliers_read on public.suppliers for select to authenticated using (public.is_staff());
create policy suppliers_write on public.suppliers for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));

create policy fabrics_read on public.fabrics for select to anon, authenticated using (active or public.is_staff());
create policy fabrics_write on public.fabrics for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));

create policy finv_read on public.fabric_inventory for select to authenticated using (public.is_staff());
create policy finv_write on public.fabric_inventory for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));

create policy pf_read on public.product_fabrics for select to anon, authenticated using (true);
create policy pf_write on public.product_fabrics for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));

create policy copt_read on public.customization_options for select to anon, authenticated using (active or public.is_staff());
create policy copt_write on public.customization_options for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));
create policy cval_read on public.customization_values for select to anon, authenticated using (active or public.is_staff());
create policy cval_write on public.customization_values for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));
create policy pco_read on public.product_customization_options for select to anon, authenticated using (true);
create policy pco_write on public.product_customization_options for all to authenticated using (public.has_permission('catalog.manage')) with check (public.has_permission('catalog.manage'));

create policy mdef_read on public.measurement_definitions for select to anon, authenticated using (active or public.is_staff());
create policy mdef_write on public.measurement_definitions for all to authenticated using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));

-- ---------- measurements: private personal data ----------
create policy mprof_own on public.measurement_profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy mprof_staff on public.measurement_profiles for all to authenticated
  using (public.has_permission('measurements.manage')) with check (public.has_permission('measurements.manage'));

create policy mval_own on public.measurement_values for all to authenticated
  using (exists (select 1 from public.measurement_profiles p where p.id = profile_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.measurement_profiles p where p.id = profile_id and p.user_id = auth.uid()));
create policy mval_staff on public.measurement_values for all to authenticated
  using (public.has_permission('measurements.manage')) with check (public.has_permission('measurements.manage'));

create policy mhist_read on public.measurement_history for select to authenticated
  using (exists (select 1 from public.measurement_profiles p where p.id = profile_id and p.user_id = auth.uid())
         or public.has_permission('measurements.manage'));

create policy designs_own on public.designs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- order configuration ----------
create policy ost_read on public.order_statuses for select to anon, authenticated using (true);
create policy ost_write on public.order_statuses for all to authenticated using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));
create policy otr_read on public.order_status_transitions for select to authenticated using (public.is_staff());
create policy otr_write on public.order_status_transitions for all to authenticated using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));

-- ---------- orders: customers see theirs, tailors see assigned, office sees all ----------
create policy orders_read on public.orders for select to authenticated using (public.can_access_order(id));
create policy orders_update on public.orders for update to authenticated
  using (public.has_permission('orders.manage')) with check (public.has_permission('orders.manage'));

create policy oitems_read on public.order_items for select to authenticated using (public.can_access_order(order_id));
create policy ocust_read on public.order_customizations for select to authenticated
  using (exists (select 1 from public.order_items i where i.id = order_item_id and public.can_access_order(i.order_id)));
create policy osnap_read on public.order_measurement_snapshots for select to authenticated
  using (exists (select 1 from public.order_items i where i.id = order_item_id and public.can_access_order(i.order_id)));

create policy payments_read on public.payments for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()) or public.has_permission('payments.view'));
create policy invoices_read on public.invoices for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()) or public.has_permission('payments.view'));

create policy tasks_read on public.production_tasks for select to authenticated
  using (assigned_to = auth.uid() or public.has_permission('orders.view_all'));
create policy tasks_assign on public.production_tasks for all to authenticated
  using (public.has_permission('orders.assign')) with check (public.has_permission('orders.assign'));
create policy tasks_self_update on public.production_tasks for update to authenticated
  using (assigned_to = auth.uid()) with check (assigned_to = auth.uid());

-- customers see history only for customer-visible statuses
create policy psh_read on public.production_status_history for select to authenticated
  using (public.is_order_staff(order_id)
         or (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid())
             and exists (select 1 from public.order_statuses s where s.code = to_status and s.customer_visible)));

create policy pnotes_read on public.production_notes for select to authenticated using (public.is_order_staff(order_id));
create policy pnotes_insert on public.production_notes for insert to authenticated
  with check (public.is_order_staff(order_id) and author_id = auth.uid());
create policy pnotes_update on public.production_notes for update to authenticated
  using (author_id = auth.uid() or public.has_permission('orders.manage'))
  with check (author_id = auth.uid() or public.has_permission('orders.manage'));

create policy alter_read on public.alterations for select to authenticated using (public.can_access_order(order_id));
create policy alter_staff_insert on public.alterations for insert to authenticated
  with check (public.is_order_staff(order_id) and requested_by = auth.uid() and source in ('workshop','fitting'));
create policy alter_staff_update on public.alterations for update to authenticated
  using (public.is_order_staff(order_id)) with check (public.is_order_staff(order_id));

-- ---------- appointments ----------
create policy hours_read on public.business_hours for select to anon, authenticated using (true);
create policy hours_write on public.business_hours for all to authenticated using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));
create policy appts_read on public.appointments for select to authenticated
  using (customer_id = auth.uid() or public.has_permission('appointments.manage'));
create policy appts_staff on public.appointments for all to authenticated
  using (public.has_permission('appointments.manage')) with check (public.has_permission('appointments.manage'));

-- ---------- notifications ----------
create policy notif_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- newsletter: anyone may subscribe, nobody can list through the API (except staff with customers.view)
create policy news_insert on public.newsletter_subscribers for insert to anon, authenticated with check (true);
create policy news_staff on public.newsletter_subscribers for select to authenticated using (public.has_permission('customers.view'));

-- ---------- column-level guards ----------
-- customers cannot mark their own measurements as verified
revoke update on public.measurement_profiles from anon, authenticated;
grant update (name, gender, height_cm, weight_kg, fit_preference, notes) on public.measurement_profiles to authenticated;
revoke insert on public.measurement_profiles from anon, authenticated;
grant insert (user_id, name, gender, height_cm, weight_kg, fit_preference, notes) on public.measurement_profiles to authenticated;

-- orders: no direct inserts (place_order only); status/amounts only through functions
revoke insert, delete on public.orders, public.order_items, public.order_customizations, public.order_measurement_snapshots from anon, authenticated;
revoke update on public.orders from anon, authenticated;
grant update (internal_notes, estimated_completion, discount) on public.orders to authenticated;
revoke update on public.order_items, public.order_customizations, public.order_measurement_snapshots from anon, authenticated;
revoke insert, update, delete on public.payments, public.invoices, public.production_status_history, public.audit_logs, public.measurement_history from anon, authenticated;
revoke insert, delete on public.notifications from anon, authenticated;
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
revoke insert, delete on public.appointments from anon, authenticated;  -- book_appointment() only; staff updates
revoke all on public.newsletter_subscribers from anon;
grant insert (email, locale) on public.newsletter_subscribers to anon, authenticated;

-- profiles: users edit their own contact fields; the role column is guarded by trigger
revoke insert, delete on public.profiles from anon, authenticated;

-- RPC exposure
revoke execute on all functions in schema public from public, anon;
grant execute on function public.price_quote(uuid, uuid, jsonb) to anon, authenticated;
grant execute on function public.required_measurements(uuid) to anon, authenticated;
grant execute on function public.available_slots(date) to anon, authenticated;
grant execute on function
  public.place_order(jsonb, text, uuid, text, text, text),
  public.transition_order(uuid, text, text),
  public.allowed_transitions(uuid),
  public.review_measurements(uuid, text, jsonb, text),
  public.verify_measurement_profile(uuid),
  public.assign_order(uuid, uuid, date),
  public.record_payment(uuid, text, text, numeric, text, text),
  public.issue_invoice(uuid),
  public.book_appointment(timestamptz, text, uuid, text),
  public.cancel_my_appointment(uuid),
  public.request_alteration(uuid, text, uuid),
  public.admin_stats(date, date),
  public.list_workshop_staff(),
  public.current_role_code(), public.is_staff(), public.has_permission(text), public.can_access_order(uuid), public.is_order_staff(uuid)
to authenticated;
-- helpers used inside policies must stay callable by anon for public catalogue policies
grant execute on function public.is_staff(), public.has_permission(text), public.current_role_code() to anon;
