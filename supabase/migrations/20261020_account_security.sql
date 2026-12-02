-- Compatibilidade e isolamento por conta para projetos com a estrutura inicial.
begin;

alter table public.medications add column if not exists is_active boolean not null default true;
alter table public.medications add column if not exists created_at timestamptz not null default now();
alter table public.dose_logs add column if not exists medication_name text;
alter table public.dose_logs add column if not exists dosage text;
alter table public.dose_logs add column if not exists quantity text;
alter table public.dose_logs add column if not exists scheduled_time time;

create unique index if not exists medications_id_owner_idx on public.medications(id, user_id);
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'dose_logs_medication_owner_fk'
      and conrelid = 'public.dose_logs'::regclass
  ) then
    alter table public.dose_logs add constraint dose_logs_medication_owner_fk
      foreign key (medication_id, user_id) references public.medications(id, user_id);
  end if;
end $$;

alter table public.medications enable row level security;
alter table public.dose_logs enable row level security;
drop policy if exists "users manage own medications" on public.medications;
drop policy if exists "users manage own dose logs" on public.dose_logs;
drop policy if exists "medications_select_own" on public.medications;
drop policy if exists "medications_insert_own" on public.medications;
drop policy if exists "medications_update_own" on public.medications;
drop policy if exists "dose_logs_select_own" on public.dose_logs;
drop policy if exists "dose_logs_insert_own" on public.dose_logs;

create policy "medications_select_own" on public.medications for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "medications_insert_own" on public.medications for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "medications_update_own" on public.medications for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dose_logs_select_own" on public.dose_logs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "dose_logs_insert_own" on public.dose_logs for insert to authenticated
  with check (
    (select auth.uid()) = user_id and exists (
      select 1 from public.medications m
      where m.id = medication_id and m.user_id = (select auth.uid()) and m.is_active
    )
  );

-- Guarda os dados do medicamento no momento do registro da dose.
create or replace function public.capture_medcare_dose()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare medication public.medications%rowtype;
begin
  select * into strict medication from public.medications
  where id = new.medication_id and user_id = new.user_id and is_active;
  if new.status not in ('taken', 'missed') then
    raise exception 'A dose must have a final status';
  end if;
  new.medication_name := medication.name;
  new.dosage := medication.dosage;
  new.quantity := medication.quantity;
  new.scheduled_time := medication.time;
  new.confirmed_at := now();
  return new;
end $$;
drop trigger if exists capture_medcare_dose on public.dose_logs;
create trigger capture_medcare_dose before insert on public.dose_logs
  for each row execute function public.capture_medcare_dose();

create index if not exists medications_user_active_time_idx on public.medications(user_id, is_active, time);
create index if not exists dose_logs_user_date_idx on public.dose_logs(user_id, scheduled_date desc);
commit;
