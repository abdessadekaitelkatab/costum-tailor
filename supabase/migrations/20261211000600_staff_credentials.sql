-- Team accounts: keep the first (temporary) password so an admin can hand it over again (person's request 2026-12-11).
-- Only staff managers can read it, and it is erased as soon as the employee chooses their own password.
create table if not exists public.staff_credentials (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  login_email text not null,
  temp_password text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.staff_credentials enable row level security;
drop policy if exists scred_admin on public.staff_credentials;
create policy scred_admin on public.staff_credentials for all to authenticated
  using (public.has_permission('employees.manage') and public.role_rank((select role from public.profiles where id = user_id)) <= public.role_rank(public.current_role_code()))
  with check (public.has_permission('employees.manage'));
grant select, insert, update, delete on public.staff_credentials to authenticated;

-- the employee sets their own password: the stored temporary one is erased
create or replace function public.clear_own_temp_password() returns void
language sql security definer set search_path = public as $$
  delete from public.staff_credentials where user_id = auth.uid();
$$;
revoke all on function public.clear_own_temp_password() from public, anon;
grant execute on function public.clear_own_temp_password() to authenticated;

-- last sign-in and account creation, for the team card
create or replace function public.staff_account_info(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare r jsonb;
begin
  if not public.has_permission('employees.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select jsonb_build_object('last_sign_in_at', u.last_sign_in_at, 'created_at', u.created_at) into r from auth.users u where u.id = p_id;
  return coalesce(r, '{}'::jsonb);
end $$;
revoke all on function public.staff_account_info(uuid) from public, anon;
grant execute on function public.staff_account_info(uuid) to authenticated;
