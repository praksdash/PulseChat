-- Owner setup: enable pg_cron and pg_net in Database > Extensions first.
-- Store these two secrets in Supabase Vault (do not paste secret values here):
-- pulsechat_project_url = the existing project's https://<ref>.supabase.co URL
-- pulsechat_call_maintenance_secret = SAME value as Edge CALL_MAINTENANCE_SECRET
-- Deploy reconcile-call-rooms before scheduling. Safe to rerun this setup.
do $$ declare job_id bigint; begin
 if not exists(select 1 from pg_extension where extname='pg_cron')
  or not exists(select 1 from pg_extension where extname='pg_net') then
  raise exception 'Enable pg_cron and pg_net before scheduling call maintenance.';
 end if;
 if to_regclass('vault.decrypted_secrets') is null then raise exception 'Configure Supabase Vault first.'; end if;
 if (select count(*) from vault.decrypted_secrets where name in('pulsechat_project_url','pulsechat_call_maintenance_secret'))<>2 then
  raise exception 'Add the two named Vault secrets described at the top of this file.';
 end if;
 for job_id in select jobid from cron.job where jobname='pulsechat-call-maintenance' loop
  perform cron.unschedule(job_id);
 end loop;
 perform cron.schedule('pulsechat-call-maintenance','* * * * *',$job$
  select net.http_post(
   url := rtrim((select decrypted_secret from vault.decrypted_secrets where name='pulsechat_project_url'),'/') || '/functions/v1/reconcile-call-rooms',
   headers := jsonb_build_object('Content-Type','application/json','x-pulsechat-call-secret',
    (select decrypted_secret from vault.decrypted_secrets where name='pulsechat_call_maintenance_secret')),
   body := '{}'::jsonb,
   timeout_milliseconds := 55000
  );
 $job$);
end;$$;
select jobname,schedule,active from cron.job where jobname='pulsechat-call-maintenance';
-- Inspect Edge invocation HTTP status and cleanup_overdue from phase27_11_verify.sql.
-- A successful cron enqueue does NOT prove the Edge request returned HTTP 200.
