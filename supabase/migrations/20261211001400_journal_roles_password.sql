-- Lot 6: activity journal (wider audit trail), role permissions edited by the super admin, first password change.

-- ---------- audit trail: who created, changed or deleted what ----------
-- orders: creation and deletion too (changes were already logged)
drop trigger if exists audit_orders on public.orders;
create trigger audit_orders after insert or update or delete on public.orders for each row execute function public.audit_trigger();
drop trigger if exists audit_order_items on public.order_items;
create trigger audit_order_items after insert or delete on public.order_items for each row execute function public.audit_trigger();
drop trigger if exists audit_role_permissions on public.role_permissions;
create trigger audit_role_permissions after insert or delete on public.role_permissions for each row execute function public.audit_trigger();
drop trigger if exists audit_profiles_role on public.profiles;
create trigger audit_profiles_role after update of role on public.profiles for each row
  when (old.role is distinct from new.role) execute function public.audit_trigger();
drop trigger if exists audit_profiles_delete on public.profiles;
create trigger audit_profiles_delete after delete on public.profiles for each row execute function public.audit_trigger();
drop trigger if exists audit_settings on public.settings;
create trigger audit_settings after insert or update or delete on public.settings for each row execute function public.audit_trigger();
drop trigger if exists audit_stock_movements on public.stock_movements;
create trigger audit_stock_movements after insert on public.stock_movements for each row execute function public.audit_trigger();
drop trigger if exists audit_tailor_payouts on public.tailor_payouts;
create trigger audit_tailor_payouts after insert or delete on public.tailor_payouts for each row execute function public.audit_trigger();
drop trigger if exists audit_tailor_advances on public.tailor_advances;
create trigger audit_tailor_advances after insert or delete on public.tailor_advances for each row execute function public.audit_trigger();
drop trigger if exists audit_order_transfers on public.order_transfers;
create trigger audit_order_transfers after insert on public.order_transfers for each row execute function public.audit_trigger();
drop trigger if exists audit_photos on public.photos;
create trigger audit_photos after insert or delete on public.photos for each row execute function public.audit_trigger();
drop trigger if exists audit_order_qc on public.order_qc;
create trigger audit_order_qc after insert or update on public.order_qc for each row execute function public.audit_trigger();
drop trigger if exists audit_production_tasks on public.production_tasks;
create trigger audit_production_tasks after insert or delete or update of assigned_to, status on public.production_tasks for each row execute function public.audit_trigger();
-- note: staff_credentials is never audited (it holds a temporary password)

create index if not exists audit_logs_created_idx on public.audit_logs(created_at desc);
create index if not exists audit_logs_actor_idx on public.audit_logs(actor_id, created_at desc);

-- names of the people in the journal (actor ids have no foreign key: deleted accounts stay in the log)
create or replace function public.audit_actor_names(p_ids uuid[]) returns table(id uuid, full_name text, role text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.role from public.profiles p
   where p.id = any(p_ids) and public.has_permission('employees.manage')
$$;
revoke execute on function public.audit_actor_names(uuid[]) from public, anon;
grant execute on function public.audit_actor_names(uuid[]) to authenticated;

-- ---------- permissions per role (super admin only; the super admin role keeps everything) ----------
create or replace function public.set_role_permissions(p_role text, p_perms text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if public.current_role_code() <> 'super_admin' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_role = 'super_admin' or not exists (select 1 from public.roles where code = p_role and is_staff) then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_perms, '{}')) x where not exists (select 1 from public.permissions where code = x)) then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  delete from public.role_permissions where role = p_role and permission <> all(coalesce(p_perms, '{}'));
  insert into public.role_permissions(role, permission)
  select p_role, x from unnest(coalesce(p_perms, '{}')) x on conflict do nothing;
end $$;
revoke execute on function public.set_role_permissions(text, text[]) from public, anon;
grant execute on function public.set_role_permissions(text, text[]) to authenticated;

-- ---------- first sign-in of a team account: the temporary password must be replaced ----------
create or replace function public.must_change_password() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff_credentials where user_id = auth.uid())
$$;
revoke execute on function public.must_change_password() from public, anon;
grant execute on function public.must_change_password() to authenticated;
