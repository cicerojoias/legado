-- Agendador de 1 min (R4, docs/PLANO-ENTREGA-B.md). APLICADO em produção em 13/12/2026, depois de a rota
-- /api/cron/avisos publicada e testada (etapa 3). Sem segredo aqui: a chave fica no Vault ('cron_secret').
-- O job de 10 min (legado-avisos, agendador.sql) continua até o novo provar o mesmo trabalho; aí é removido.
-- Rollback: select cron.unschedule('legado-avisos-1min');
select cron.schedule('legado-avisos-1min', '* * * * *', $job$
  select net.http_post(
    url := 'https://legadocicerojoias.vercel.app/api/cron/avisos',
    headers := jsonb_build_object('Content-Type','application/json','Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$job$);
