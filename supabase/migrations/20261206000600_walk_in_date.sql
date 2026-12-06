-- COSTUM TAILOR · walk-in client: date of the measurement sheet (as on the paper form)
drop function if exists public.create_walk_in_client(text, text, text, text, text, boolean, text, text);
create or replace function public.create_walk_in_client(
  p_full_name text,
  p_phone text default null,
  p_email text default null,
  p_gender text default null,
  p_notes text default null,
  p_consent boolean default false,
  p_locale text default 'fr',
  p_unit text default 'cm',
  p_date date default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('measurements.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_name is null or length(v_name) > 120 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if not coalesce(p_consent, false) then raise exception 'consent_required' using errcode = '22023'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;
  if p_gender is not null and p_gender not in ('men','women') then raise exception 'invalid_gender' using errcode = '22023'; end if;

  if p_date is not null and (p_date > current_date or p_date < date '2000-01-01') then raise exception 'invalid_date' using errcode = '22023'; end if;

  insert into public.profiles(full_name, email, phone, locale, unit_pref, privacy_consent_at, is_walk_in, created_by, created_at)
  values (v_name, v_email, left(nullif(btrim(coalesce(p_phone, '')), ''), 40),
          case when p_locale in ('fr','ar','en') then p_locale else 'fr' end,
          case when p_unit in ('cm','in') then p_unit else 'cm' end,
          now(), true, auth.uid(),
          case when p_date is null or p_date = current_date then now() else (p_date + time '12:00') at time zone 'Africa/Casablanca' end)
  returning id into v_id;
  insert into public.customer_profiles(user_id, gender, notes) values (v_id, p_gender, left(p_notes, 2000));
  return v_id;
end $$;
revoke execute on function public.create_walk_in_client(text, text, text, text, text, boolean, text, text, date) from public, anon;
grant execute on function public.create_walk_in_client(text, text, text, text, text, boolean, text, text, date) to authenticated;
