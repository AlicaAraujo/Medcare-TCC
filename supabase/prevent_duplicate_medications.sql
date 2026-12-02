-- Aplicar após a estrutura inicial e as regras de segurança.
-- Duplicados antigos são preservados para não apagar seus registros de doses.
create or replace function public.medcare_key_text(value text)
returns text language sql immutable strict security invoker set search_path = '' as $$
  select btrim(regexp_replace(
    lower(regexp_replace(normalize(value, NFD), U&'[\0300-\036f]', '', 'g')),
    '\s+', ' ', 'g'
  ));
$$;
revoke all on function public.medcare_key_text(text) from public, anon;
grant execute on function public.medcare_key_text(text) to authenticated;

create or replace function public.prevent_duplicate_medcare_medication()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  name_key text := public.medcare_key_text(new.name);
  dosage_key text := public.medcare_key_text(new.dosage);
begin
  if not new.is_active then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.is_active and new.user_id = old.user_id and new.time = old.time
      and name_key = public.medcare_key_text(old.name)
      and dosage_key = public.medcare_key_text(old.dosage) then
      return new;
    end if;
  end if;
  -- Serializa o mesmo cadastro entre aparelhos. A consulta seguinte enxerga os
  -- dados confirmados após o bloqueio, no isolamento padrão READ COMMITTED.
  perform pg_advisory_xact_lock(hashtextextended(
    jsonb_build_array(new.user_id, name_key, dosage_key, new.time)::text, 0
  ));
  if exists (
    select 1 from public.medications m
    where m.user_id = new.user_id and m.is_active and m.id <> new.id
      and m.time = new.time and public.medcare_key_text(m.name) = name_key
      and public.medcare_key_text(m.dosage) = dosage_key
  ) then
    raise exception using errcode = '23505', message = 'medcare_duplicate_medication';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_duplicate_medcare_medication() from public, anon, authenticated;
drop trigger if exists prevent_duplicate_medcare_medication on public.medications;
create trigger prevent_duplicate_medcare_medication
before insert or update of name, dosage, time, is_active, user_id on public.medications
for each row execute function public.prevent_duplicate_medcare_medication();
