-- Libera operações na API; as políticas continuam filtrando os dados por conta.
begin;
grant usage on schema public to authenticated;
revoke all on public.medications, public.dose_logs from public, anon, authenticated;
grant select, insert, update on public.medications to authenticated;
grant select, insert on public.dose_logs to authenticated;
revoke all on sequence public.medications_id_seq, public.dose_logs_id_seq from public, anon, authenticated;
grant usage on sequence public.medications_id_seq, public.dose_logs_id_seq to authenticated;
revoke execute on function public.capture_medcare_dose() from public, anon, authenticated;

-- A função de configuração automática de RLS não deve ser exposta pela API.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
