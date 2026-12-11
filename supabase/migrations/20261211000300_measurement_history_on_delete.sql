-- Deleting a client (or a measurement profile) cascades to its values; the history trigger then tried to log
-- rows for a profile that no longer exists and the whole delete failed. Skip the log when the profile is gone.
create or replace function public.log_measurement_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.measurement_profiles where id = old.profile_id) then
      insert into public.measurement_history(profile_id, definition_code, old_value_cm, new_value_cm, changed_by)
      values (old.profile_id, old.definition_code, old.value_cm, null, auth.uid());
    end if;
    return old;
  elsif tg_op = 'UPDATE' and new.value_cm is not distinct from old.value_cm then
    return new;
  end if;
  insert into public.measurement_history(profile_id, definition_code, old_value_cm, new_value_cm, changed_by)
  values (new.profile_id, new.definition_code, case when tg_op = 'UPDATE' then old.value_cm end, new.value_cm, auth.uid());
  return new;
end $$;
