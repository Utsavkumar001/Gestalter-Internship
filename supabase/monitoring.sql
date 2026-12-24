-- Weekly security check. Read-only: run it in the Supabase SQL editor. It changes nothing.
-- Sign-ins are listed only if Authentication > Audit Logs is set to write to the database.
with report (area, who, detail, last_seen) as (
  select '1. Payment needs a look', p.email, e.flag_reason, e.created_at
  from public.enrolments e join public.profiles p on p.id = e.user_id
  where coalesce(e.flag_reason, '') <> ''
  union all
  select '2. Many wrong coupon codes', coalesce(p.email, h.user_id::text), count(*) || ' wrong codes in one day', max(h.at)
  from public.rate_hits h left join public.profiles p on p.id = h.user_id
  where h.action = 'coupon' and h.at > now() - interval '7 days'
  group by p.email, h.user_id, date_trunc('day', h.at) having count(*) >= 5
  union all
  select '3. Unusually busy account', coalesce(p.email, h.user_id::text), count(*) || ' actions in one hour', max(h.at)
  from public.rate_hits h left join public.profiles p on p.id = h.user_id
  where h.at > now() - interval '7 days'
  group by p.email, h.user_id, date_trunc('hour', h.at) having count(*) >= 20
  union all
  select '4. Signed in from several places', a.payload->>'actor_username',
         count(distinct a.ip_address) || ' different network addresses in 7 days', max(a.created_at)
  from auth.audit_log_entries a
  where a.payload->>'action' = 'login' and a.created_at > now() - interval '7 days'
  group by a.payload->>'actor_username' having count(distinct a.ip_address) >= 4
  union all
  select '5. Admin password reset or change', p.email, a.payload->>'action', a.created_at
  from auth.audit_log_entries a join public.profiles p on p.email = a.payload->>'actor_username'
  where p.role <> 'student' and a.created_at > now() - interval '7 days'
    and a.payload->>'action' in ('user_recovery_requested', 'user_updated_password')
  union all
  select '6. New accounts in the last day', '', count(*)::text, max(created_at)
  from auth.users where created_at > now() - interval '1 day'
  union all
  select '7. Who has admin rights', email, role || coalesce(' (' || domain_slug || ')', ''), null
  from public.profiles where role <> 'student'
)
select * from report order by area, last_seen desc nulls last;
