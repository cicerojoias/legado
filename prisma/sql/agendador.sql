-- Agendador de 10 em 10 min (docs/PLANO-SEGURANCA-REPO.md). Sem segredo aqui: a chave fica no Vault ('cron_secret').
-- Rollback: select cron.unschedule('legado-avisos'); select cron.unschedule('legado-limpeza-cron');
--           delete from vault.secrets where name='cron_secret'; drop extension pg_cron; drop extension pg_net;
select cron.schedule('legado-avisos', '*/10 * * * *', $job$
  select net.http_post(
    url := 'https://legadocicerojoias.vercel.app/api/cron/daily-summary',
    headers := jsonb_build_object('Content-Type','application/json','Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$job$);
select cron.schedule('legado-limpeza-cron', '15 6 * * *',
  $job$delete from cron.job_run_details where end_time < now() - interval '7 days'$job$);
