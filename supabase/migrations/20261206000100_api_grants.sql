-- Explicit Data API grants.
-- Newer Supabase projects no longer grant table privileges to anon/authenticated by default,
-- so the live API answered "permission denied" on every table. RLS policies still decide which ROWS
-- each role sees; these grants only make the tables reachable, then the column guards are re-applied.
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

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

-- anon must never call functions other than the public ones granted in the RLS migration
revoke execute on all functions in schema public from anon;
grant execute on function public.price_quote(uuid, uuid, jsonb), public.required_measurements(uuid), public.available_slots(date),
  public.is_staff(), public.has_permission(text), public.current_role_code() to anon;
