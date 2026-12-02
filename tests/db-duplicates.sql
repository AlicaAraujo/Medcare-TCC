begin;
set local statement_timeout = '15s';
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
begin
  perform set_config('medcare_test.a', a::text, true);
  perform set_config('medcare_test.b', b::text, true);
  insert into auth.users(id,aud,role,email) values
    (a,'authenticated','authenticated',a::text || '@example.invalid'),
    (b,'authenticated','authenticated',b::text || '@example.invalid');
end $$;
set local role authenticated;
do $$
declare a uuid := current_setting('medcare_test.a')::uuid;
  b uuid := current_setting('medcare_test.b')::uuid;
  first_id bigint; other_id bigint;
begin
  perform set_config('request.jwt.claim.sub', a::text, true);
  insert into public.medications(user_id,name,dosage,quantity,time)
    values(a,'Tâmisa teste','','1 comprimido','15:00') returning id into first_id;
  begin
    insert into public.medications(user_id,name,dosage,quantity,time)
      values(a,'  TAMISA  TESTE  ',' ','1','15:00');
    raise exception 'FAIL: duplicate accepted';
  exception when unique_violation then null; end;
  insert into public.medications(user_id,name,dosage,quantity,time)
    values(a,'Tâmisa teste','','1','16:00') returning id into other_id;
  begin
    update public.medications set time='15:00' where id=other_id;
    raise exception 'FAIL: duplicate reminder edit accepted';
  exception when unique_violation then null; end;
  update public.medications set time='15:00', notes='Updated', reminder_enabled=false where id=first_id;
  insert into public.medications(user_id,name,dosage,quantity,time)
    values(a,'Tâmisa teste','20 mg','1','15:00');
  insert into public.dose_logs(user_id,medication_id,scheduled_date,status)
    values(a,first_id,current_date,'taken');
  update public.medications set is_active=false where id=first_id;
  insert into public.medications(user_id,name,dosage,quantity,time)
    values(a,'Tâmisa teste','','1','15:00');
  if not exists(select 1 from public.dose_logs where medication_id=first_id) then
    raise exception 'FAIL: archive lost history';
  end if;
  perform set_config('request.jwt.claim.sub', b::text, true);
  insert into public.medications(user_id,name,dosage,quantity,time)
    values(b,'Tâmisa teste','','1','15:00');
end $$;
reset role;
select 'PASS: duplicate insert/update blocked; own edits, other times/dosages/accounts allowed; archive preserves history' as result;
rollback;
