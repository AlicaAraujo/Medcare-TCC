-- Run the entire file in the SQL Editor. All fixtures are rolled back.
begin;
set local statement_timeout = '15s';

do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); medication bigint;
begin
  perform set_config('medcare_test.user_a', a::text, true);
  perform set_config('medcare_test.user_b', b::text, true);
  insert into auth.users(id, aud, role, email)
    values (a, 'authenticated', 'authenticated', a::text || '@example.invalid'),
           (b, 'authenticated', 'authenticated', b::text || '@example.invalid');
  insert into public.medications(user_id,name,dosage,quantity,time)
    values(a,'SQL test A','10 mg','1','08:00') returning id into medication;
  perform set_config('medcare_test.med_a', medication::text, true);
  insert into public.medications(user_id,name,dosage,quantity,time)
    values(b,'SQL test B','20 mg','1','09:00') returning id into medication;
  perform set_config('medcare_test.med_b', medication::text, true);
end $$;

set local role authenticated;
do $$
declare a uuid := current_setting('medcare_test.user_a')::uuid;
  b uuid := current_setting('medcare_test.user_b')::uuid;
  ma bigint := current_setting('medcare_test.med_a')::bigint;
  mb bigint := current_setting('medcare_test.med_b')::bigint;
  affected integer;
begin
  perform set_config('request.jwt.claim.sub', a::text, true);
  if (select count(*) from public.medications where id in (ma,mb)) <> 1 then
    raise exception 'FAIL: medication read isolation';
  end if;
  update public.medications set name='forbidden' where id=mb;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'FAIL: cross-account update'; end if;

  begin
    insert into public.medications(user_id,name,dosage,quantity,time)
      values(b,'forbidden','1','1','08:00');
    raise exception 'FAIL: forged medication owner';
  exception when insufficient_privilege then null; end;

  begin
    insert into public.dose_logs(user_id,medication_id,scheduled_date,status)
      values(a,mb,current_date,'taken');
    raise exception 'FAIL: cross-account dose';
  exception when insufficient_privilege or no_data_found or foreign_key_violation then null; end;

  insert into public.dose_logs(user_id,medication_id,scheduled_date,status,medication_name)
    values(a,ma,current_date,'taken','forged snapshot');
  if not exists(select 1 from public.dose_logs where medication_id=ma
      and medication_name='SQL test A' and confirmed_at is not null) then
    raise exception 'FAIL: server-owned dose snapshot';
  end if;
  begin
    insert into public.dose_logs(user_id,medication_id,scheduled_date,status)
      values(a,ma,current_date,'taken');
    raise exception 'FAIL: duplicate dose accepted';
  exception when unique_violation then null; end;
  begin
    update public.dose_logs set status='missed' where medication_id=ma;
    raise exception 'FAIL: history update accepted';
  exception when insufficient_privilege then null; end;

  update public.medications set name='SQL changed',is_active=false where id=ma;
  if not exists(select 1 from public.dose_logs where medication_id=ma and medication_name='SQL test A') then
    raise exception 'FAIL: history lost on archive/edit';
  end if;
  begin
    insert into public.dose_logs(user_id,medication_id,scheduled_date,status)
      values(a,ma,current_date+1,'taken');
    raise exception 'FAIL: archived medication accepted';
  exception when insufficient_privilege or no_data_found then null; end;

  perform set_config('request.jwt.claim.sub', b::text, true);
  if exists(select 1 from public.dose_logs where medication_id=ma) then
    raise exception 'FAIL: cross-account history';
  end if;
end $$;

set local role anon;
do $$
begin
  begin
    perform count(*) from public.medications;
    raise exception 'FAIL: anonymous medication access';
  exception when insufficient_privilege then null; end;
  begin
    perform count(*) from public.dose_logs;
    raise exception 'FAIL: anonymous history access';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'PASS: RLS, grants, snapshots, duplicate protection and immutable history; fixtures rolled back.' as result;
