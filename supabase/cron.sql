-- Elke 5 minuten de meldingen-ronde draaien (spoedregel, herinneringen, feedbackvragen).
-- Gratis in Supabase: zet eerst de extensies pg_cron en pg_net aan (Database → Extensions).
-- Vervang APP_URL en CRON_SECRET door je eigen waarden. Dit houdt meteen het gratis
-- Supabase-project actief (het pauzeert anders na 7 dagen zonder verkeer).
select cron.schedule(
  'oppas-meldingen',
  '*/5 * * * *',
  $$ select net.http_get(
       url := 'https://APP_URL/api/cron',
       headers := jsonb_build_object('Authorization', 'Bearer CRON_SECRET')
     ) $$
);
-- Stoppen: select cron.unschedule('oppas-meldingen');
