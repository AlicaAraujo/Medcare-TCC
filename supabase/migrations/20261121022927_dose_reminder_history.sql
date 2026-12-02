alter table public.dose_logs add column if not exists auto_missed boolean not null default false;
alter table public.dose_logs add column if not exists taken_late_at timestamptz;
alter table public.dose_logs add column if not exists corrected_at timestamptz;

-- Só esta operação pode corrigir um registro; o cliente não recebe UPDATE geral no histórico.
create or replace function public.correct_missed_dose(p_id bigint, p_taken_at timestamptz, p_timezone text)
returns void language plpgsql security definer set search_path = '' as $$
declare entry public.dose_logs%rowtype; scheduled timestamptz;
begin
  if auth.uid() is null then raise exception 'Autenticação necessária'; end if;
  select * into entry from public.dose_logs where id=p_id and user_id=auth.uid() for update;
  if not found or entry.status <> 'missed' then raise exception 'Este registro não pode ser corrigido'; end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then
    raise exception 'Fuso horário inválido';
  end if;
  scheduled := (entry.scheduled_date + entry.scheduled_time) at time zone p_timezone;
  if scheduled is null or p_taken_at is null or p_taken_at <= scheduled or p_taken_at > now() then
    raise exception 'Informe quando tomou a dose, depois do horário previsto e sem usar uma data futura';
  end if;
  update public.dose_logs set status='taken', taken_late_at=p_taken_at, corrected_at=now()
  where id=entry.id and user_id=auth.uid();
end $$;
revoke all on function public.correct_missed_dose(bigint,timestamptz,text) from public, anon;
grant execute on function public.correct_missed_dose(bigint,timestamptz,text) to authenticated;
