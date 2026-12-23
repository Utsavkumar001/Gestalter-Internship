-- Sends the "due in two days" email every morning. Run once, after stage6.sql and after the
-- send-emails function is deployed.
-- 1. Make up a long random text and save it as the CRON_SECRET function secret in Supabase.
-- 2. Replace the three CAPITAL placeholders below, then run this in the SQL editor.
-- Do not commit the filled-in copy or paste the secret anywhere else.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('due-soon-reminders', '30 3 * * *', -- 9:00 am India time
$$
  select net.http_post(
    url := 'https://PROJECT_REF.supabase.co/functions/v1/send-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ANON_PUBLIC_KEY',
      'x-cron-secret', 'YOUR_CRON_SECRET'),
    body := '{}'::jsonb)
$$);