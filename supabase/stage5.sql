-- Stage 5: student list, batch shift, content copy, personal coupons, reminders. Run after stage4.sql.

alter table public.enrolments drop constraint enrolments_status_check;
alter table public.enrolments add constraint enrolments_status_check check (status in ('pending','paid','flagged','cancelled','removed'));
alter table public.coupons add column user_id uuid references public.profiles;

create or replace function public.usable_coupon(p_code text, p_user uuid, p_batch bigint, p_domain text, p_weeks int)
returns public.coupons language plpgsql security definer set search_path = '' as $$
declare c public.coupons; used int;
begin
  select * into c from public.coupons where code = upper(trim(p_code)) for update;
  if c.id is null or not c.active or public.today_ist() not between c.starts_on and c.expires_on
     or (c.domain_slug is not null and c.domain_slug <> p_domain)
     or (c.weeks is not null and c.weeks <> p_weeks)
     or (c.batch_id is not null and c.batch_id <> p_batch)
     or (c.user_id is not null and c.user_id <> p_user)
  then raise exception 'This coupon cannot be used here'; end if;
  if exists (select 1 from public.enrolments where coupon_id = c.id and user_id = p_user and status in ('paid','removed'))
  then raise exception 'You have already used this coupon'; end if;
  select count(*) into used from public.enrolments where coupon_id = c.id
    and (status in ('paid','flagged','removed') or (status = 'pending' and created_at > now() - interval '15 minutes'));
  if used >= c.max_uses then raise exception 'This coupon is used up'; end if;
  return c;
end $$;

create table public.email_queue (
  id bigint generated always as identity primary key,
  to_email text not null, subject text not null, html text not null,
  created_at timestamptz not null default now(), sent_at timestamptz
);
alter table public.email_queue enable row level security;
revoke all on public.email_queue from anon, authenticated;
grant select, update on public.email_queue to service_role;

create function public.student_list() returns table (
  enrolment_id bigint, student text, email text, phone text, college text, domain_slug text, batch_id bigint, weeks int,
  status text, amount_inr int, coupon text, payment_id text, paid_on date, total int, done int, behind int, inactive boolean)
language sql stable security definer set search_path = '' as $$
  with due as (
    select e.id as eid,
      count(*) filter (where b.start_date + i.week * 7 - 1 < public.today_ist() and not exists (
        select 1 from public.submissions s join public.items si on si.id = s.item_id
        where s.enrolment_id = e.id and s.status <> 'redo' and coalesce(si.origin_id, si.id) = coalesce(i.origin_id, i.id)))::int as behind
    from public.enrolments e join public.batches b on b.id = e.batch_id
    join public.items i on i.batch_id = e.batch_id and i.domain_slug = e.domain_slug
      and ((i.kind = 'assignment' and i.week <= e.weeks) or (i.kind = 'final' and i.week = e.weeks))
    group by e.id)
  select e.id, e.name_on_certificate, p.email, p.phone, p.college, e.domain_slug, e.batch_id, e.weeks, e.status,
    e.amount_inr, c.code, e.razorpay_payment_id, (e.paid_at at time zone 'Asia/Kolkata')::date,
    coalesce(pr.total, 0), coalesce(pr.done, 0), coalesce(due.behind, 0),
    -- behind, three weeks into the course, and nothing sent in for three weeks
    coalesce(due.behind, 0) > 0 and public.today_ist() >= b.start_date + 21
      and public.today_ist() < b.start_date + e.weeks * 7
      and not exists (select 1 from public.submissions s where s.enrolment_id = e.id and s.submitted_at > now() - interval '21 days')
  from public.enrolments e
  join public.profiles p on p.id = e.user_id
  join public.batches b on b.id = e.batch_id
  left join public.coupons c on c.id = e.coupon_id
  left join due on due.eid = e.id
  left join lateral public.progress(e.id) pr on true
  where public.is_main_admin() and e.status in ('paid','flagged','removed')
  order by e.id desc
$$;

create function public.shift_batch(p_enrolment bigint, p_batch bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.enrolments; bd public.batch_domains;
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can do this'; end if;
  select * into e from public.enrolments where id = p_enrolment and status in ('paid','flagged') for update;
  if e.id is null then raise exception 'No such enrolment'; end if;
  if e.batch_id = p_batch then raise exception 'The student is already in this batch'; end if;
  select * into bd from public.batch_domains where batch_id = p_batch and domain_slug = e.domain_slug for update;
  if bd.batch_id is null then raise exception 'That batch does not have this domain'; end if;
  if public.seats_taken(p_batch, e.domain_slug) >= bd.seats then raise exception 'That batch is full'; end if;
  if exists (select 1 from public.documents where enrolment_id = e.id) then raise exception 'A document has already been issued'; end if;
  if exists (select 1 from public.submissions s join public.items si on si.id = s.item_id
             where s.enrolment_id = e.id and not exists (
               select 1 from public.items i where i.batch_id = p_batch and i.domain_slug = e.domain_slug
                 and coalesce(i.origin_id, i.id) = coalesce(si.origin_id, si.id)))
  then raise exception 'Copy the old batch content into that batch first, so completed work is kept'; end if;
  update public.enrolments set batch_id = p_batch, status = 'paid', flag_reason = null where id = e.id;
  insert into public.activity_log (actor, action, target) values (auth.uid(), 'shift_batch', e.id || ' to ' || p_batch);
end $$;

create function public.remove_student(p_enrolment bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can do this'; end if;
  update public.enrolments set status = 'removed' where id = p_enrolment and status = 'paid';
  insert into public.activity_log (actor, action, target) values (auth.uid(), 'remove_student', p_enrolment::text);
end $$;

create function public.copy_content(p_from bigint, p_to bigint, p_domain text) returns int
language plpgsql security definer set search_path = '' as $$
declare i public.items; new_id bigint; n int := 0;
begin
  if not public.can_manage(p_domain) then raise exception 'You cannot edit this domain'; end if;
  for i in select * from public.items where batch_id = p_from and domain_slug = p_domain order by id loop
    if exists (select 1 from public.items where batch_id = p_to and domain_slug = p_domain
               and (coalesce(origin_id, id) = coalesce(i.origin_id, i.id) or (kind = 'final' and i.kind = 'final' and week = i.week)))
    then continue; end if;
    insert into public.items (batch_id, domain_slug, week, kind, title, body, origin_id)
    values (p_to, p_domain, i.week, i.kind, i.title, i.body, coalesce(i.origin_id, i.id)) returning id into new_id;
    insert into public.quiz_questions (item_id, question, options, answer)
      select new_id, question, options, answer from public.quiz_questions where item_id = i.id order by id;
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.personal_coupon(p_enrolment bigint, p_percent int) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid; new_code text := 'NEXT' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can create coupons'; end if;
  select user_id into u from public.enrolments where id = p_enrolment;
  insert into public.coupons (code, percent, starts_on, expires_on, max_uses, user_id)
  values (new_code, p_percent, public.today_ist(), public.today_ist() + 180, 1, u);
  return new_code;
end $$;

-- one reminder per student per week, only to those who are behind
create function public.queue_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can do this'; end if;
  insert into public.email_queue (to_email, subject, html)
  select l.email, 'You have pending internship work',
    '<p>You have ' || l.behind || ' task(s) past the due date. Please log in and submit them.</p><p>Gestalter Studio</p>'
  from public.student_list() l join public.enrolments e on e.id = l.enrolment_id join public.batches b on b.id = e.batch_id
  where l.status = 'paid' and l.behind > 0 and public.today_ist() < b.start_date + e.weeks * 7 + 14
    and not exists (select 1 from public.email_queue q where q.to_email = l.email
                    and q.subject = 'You have pending internship work' and q.created_at > now() - interval '7 days');
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.student_list(), public.shift_batch(bigint,bigint), public.remove_student(bigint),
  public.copy_content(bigint,bigint,text), public.personal_coupon(bigint,int), public.queue_reminders() from public, anon;
grant execute on function public.student_list(), public.shift_batch(bigint,bigint), public.remove_student(bigint),
  public.copy_content(bigint,bigint,text), public.personal_coupon(bigint,int), public.queue_reminders() to authenticated;
