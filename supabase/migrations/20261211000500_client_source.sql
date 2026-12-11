-- Where a client heard of the shop (person's request 2026-12-11): marketing insight for the dashboard.
alter table public.profiles add column if not exists acquisition_source text
  check (acquisition_source in ('facebook','instagram','tiktok','youtube','google_maps','google','recommendation','walk_by','returning','other'));

create or replace function public.set_client_source(p_id uuid, p_source text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_permission('measurements.manage') or public.has_permission('customers.view')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_source is not null and p_source not in ('facebook','instagram','tiktok','youtube','google_maps','google','recommendation','walk_by','returning','other') then
    raise exception 'invalid_source' using errcode = '22023';
  end if;
  update public.profiles set acquisition_source = p_source where id = p_id and role = 'customer';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.set_client_source(uuid, text) from public, anon;
grant execute on function public.set_client_source(uuid, text) to authenticated;
