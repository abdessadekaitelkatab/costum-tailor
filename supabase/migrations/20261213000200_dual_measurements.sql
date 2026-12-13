-- Two numbers for one measurement (person, 2026-12-13: "momkin ndiiro 2 ar9am bhal 80-77").
-- "80-77" is kept as value_cm = 80 and value2_cm = 77; a single number leaves value2_cm empty, so
-- everything that reads value_cm keeps working. Order snapshots get the second numbers too.

alter table public.measurement_values add column if not exists value2_cm numeric(6,1);
alter table public.measurement_history
  add column if not exists old_value2_cm numeric(6,1),
  add column if not exists new_value2_cm numeric(6,1);
alter table public.order_measurement_snapshots
  add column if not exists values2_cm jsonb,            -- {"v_longueur": 77.0} second numbers as entered
  add column if not exists corrected_values2_cm jsonb;  -- second numbers of tailor corrections (null = none)

-- the second number follows the same limits as the first
create or replace function public.validate_measurement() returns trigger
language plpgsql security definer set search_path = public as $$
declare d public.measurement_definitions;
        g text;
begin
  select * into d from public.measurement_definitions where code = new.definition_code;
  select gender into g from public.measurement_profiles where id = new.profile_id;
  if not (g = any(d.genders)) then
    raise exception 'invalid_measurement: % does not apply to %', new.definition_code, g using errcode = '22023';
  end if;
  if new.value_cm < d.min_cm or new.value_cm > d.max_cm
     or (new.value2_cm is not null and (new.value2_cm < d.min_cm or new.value2_cm > d.max_cm)) then
    raise exception 'invalid_measurement: % out of range (% - % cm)', new.definition_code, d.min_cm, d.max_cm using errcode = '22023';
  end if;
  if not public.has_permission('measurements.manage') then
    update public.measurement_profiles set is_verified = false, verified_by = null, verified_at = null
     where id = new.profile_id and is_verified;
  end if;
  return new;
end $$;

-- history keeps both numbers
create or replace function public.log_measurement_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.measurement_profiles where id = old.profile_id) then
      insert into public.measurement_history(profile_id, definition_code, old_value_cm, new_value_cm, old_value2_cm, new_value2_cm, changed_by)
      values (old.profile_id, old.definition_code, old.value_cm, null, old.value2_cm, null, auth.uid());
    end if;
    return old;
  elsif tg_op = 'UPDATE' and new.value_cm is not distinct from old.value_cm and new.value2_cm is not distinct from old.value2_cm then
    return new;
  end if;
  insert into public.measurement_history(profile_id, definition_code, old_value_cm, new_value_cm, old_value2_cm, new_value2_cm, changed_by)
  values (new.profile_id, new.definition_code, case when tg_op = 'UPDATE' then old.value_cm end, new.value_cm,
          case when tg_op = 'UPDATE' then old.value2_cm end, new.value2_cm, auth.uid());
  return new;
end $$;

-- every snapshot (whichever function creates it) copies the second numbers of the measurements it holds
create or replace function public.snapshot_fill_values2() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.values2_cm is null and new.source_profile_id is not null then
    select jsonb_object_agg(v.definition_code, v.value2_cm) into new.values2_cm
      from public.measurement_values v
     where v.profile_id = new.source_profile_id and v.value2_cm is not null
       and new.values_cm ? v.definition_code;
  end if;
  return new;
end $$;
drop trigger if exists snapshot_fill_values2 on public.order_measurement_snapshots;
create trigger snapshot_fill_values2 before insert on public.order_measurement_snapshots
  for each row execute function public.snapshot_fill_values2();

-- tailor review: a correction may also carry a second number ("80-77"); a correction typed as one number clears it
drop function if exists public.review_measurements(uuid, text, jsonb, text);
create or replace function public.review_measurements(p_snapshot uuid, p_status text, p_corrections jsonb default null,
                                                      p_note text default null, p_corrections2 jsonb default null)
returns void
language plpgsql security definer set search_path = public as $$
declare s public.order_measurement_snapshots; v_order uuid; k text; v numeric; d public.measurement_definitions; c2 jsonb := '{}'::jsonb;
begin
  if p_status not in ('approved','needs_review') then raise exception 'invalid_status' using errcode = '22023'; end if;
  select * into s from public.order_measurement_snapshots where id = p_snapshot;
  if not found then raise exception 'not_found' using errcode = '42501'; end if;
  select order_id into v_order from public.order_items where id = s.order_item_id;
  if not (public.has_permission('measurements.manage') or
          (public.has_permission('workshop.access') and public.is_order_staff(v_order))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_corrections is not null then
    for k, v in select key, value::numeric from jsonb_each_text(p_corrections) loop
      select * into d from public.measurement_definitions where code = k;
      if not found or v < d.min_cm or v > d.max_cm then
        raise exception 'invalid_measurement: %', k using errcode = '22023';
      end if;
      if p_corrections2 ? k and jsonb_typeof(p_corrections2->k) = 'number' then
        if (p_corrections2->>k)::numeric < d.min_cm or (p_corrections2->>k)::numeric > d.max_cm then
          raise exception 'invalid_measurement: %', k using errcode = '22023';
        end if;
        c2 := c2 || jsonb_build_object(k, (p_corrections2->>k)::numeric);
      else
        c2 := c2 || jsonb_build_object(k, null);
      end if;
    end loop;
  end if;
  update public.order_measurement_snapshots
     set status = p_status,
         corrected_values_cm = case when p_corrections is null then corrected_values_cm
                                    else coalesce(corrected_values_cm, '{}'::jsonb) || p_corrections end,
         corrected_values2_cm = case when p_corrections is null then corrected_values2_cm
                                     else coalesce(corrected_values2_cm, '{}'::jsonb) || c2 end,
         verified_by = auth.uid(), verified_at = now(), review_note = left(p_note, 2000)
   where id = p_snapshot;
  if p_status = 'needs_review' then
    insert into public.production_notes(order_id, order_item_id, author_id, kind, body)
    values (v_order, s.order_item_id, auth.uid(), 'measurement_issue', coalesce(nullif(p_note,''), 'Measurements need review'));
  end if;
end $$;
revoke execute on function public.review_measurements(uuid, text, jsonb, text, jsonb) from public, anon;
grant execute on function public.review_measurements(uuid, text, jsonb, text, jsonb) to authenticated;
