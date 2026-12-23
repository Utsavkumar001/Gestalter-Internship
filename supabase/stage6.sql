-- Stage 6: a plan per duration, mini projects, the 14-day late rule, notifications
-- and the reminder two days before a due date. Run once, after stage5.sql.
-- Existing data is kept: content added before this file applies to every duration.

begin;

alter table public.items add column duration int references public.fees;
alter table public.items drop constraint items_kind_check;
alter table public.items add constraint items_kind_check check (kind in ('lesson','assignment','mini','final'));
update public.items set duration = week where kind = 'final' and week in (select weeks from public.fees);

-- is this item part of the plan of a student who enrolled for p_weeks?
create function public.in_plan(p_kind text, p_week int, p_duration int, p_weeks int) returns boolean
language sql immutable as $$
  select case when p_kind = 'final' then p_week = p_weeks
              else p_week <= p_weeks and (p_duration is null or p_duration = p_weeks) end
$$;

create or replace function public.item_open(p_enrolment bigint, p_item bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.enrolments e
    join public.batches b on b.id = e.batch_id
    join public.items i on i.batch_id = e.batch_id and i.domain_slug = e.domain_slug
    where e.id = p_enrolment and i.id = p_item and e.status = 'paid'
      and public.in_plan(i.kind, i.week, i.duration, e.weeks)
      and public.today_ist() >= b.start_date + (case when i.kind = 'final' then e.weeks else i.week end - 1) * 7)
$$;

drop function public.my_plan(bigint);
create function public.my_plan(p_enrolment bigint) returns table (
  item_id bigint, week int, kind text, title text, body text, unlocked boolean, unlocks_on date, due_on date,
  status text, comment text, github_url text, has_quiz boolean, accept_until date, closed boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.week, i.kind, i.title,
    case when public.item_open(e.id, i.id) then i.body else '' end,
    public.item_open(e.id, i.id),
    b.start_date + (i.week - 1) * 7,
    b.start_date + i.week * 7 - 1,
    s.status, s.comment, s.github_url,
    exists (select 1 from public.quiz_questions q where q.item_id = i.id),
    b.start_date + i.week * 7 - 1 + 14,
    -- work sent back for a redo stays open, so a late review never locks a student out
    i.kind <> 'lesson' and coalesce(s.status, '') <> 'redo' and public.today_ist() > b.start_date + i.week * 7 - 1 + 14
  from public.enrolments e
  join public.batches b on b.id = e.batch_id
  join public.items i on i.batch_id = e.batch_id and i.domain_slug = e.domain_slug
    and public.in_plan(i.kind, i.week, i.duration, e.weeks)
  left join lateral (
    select s.* from public.submissions s join public.items si on si.id = s.item_id
    where s.enrolment_id = e.id and coalesce(si.origin_id, si.id) = coalesce(i.origin_id, i.id)
    order by s.submitted_at desc limit 1) s on true
  where e.id = p_enrolment and e.status = 'paid' and e.user_id = auth.uid()
  order by i.week, i.kind = 'final', i.kind <> 'lesson', i.id
$$;

create or replace function public.submit_work(p_enrolment bigint, p_item bigint, p_url text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.items; old public.submissions; start date;
begin
  if not public.owns(p_enrolment) or not public.item_open(p_enrolment, p_item) then
    raise exception 'This task is not open for you'; end if;
  select * into i from public.items where id = p_item;
  if i.kind = 'lesson' then raise exception 'Lessons need no submission'; end if;
  if p_url !~ '^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(/\S*)?$' then
    raise exception 'Paste a GitHub repository link, like https://github.com/name/project'; end if;
  select s.* into old from public.submissions s join public.items si on si.id = s.item_id
    where s.enrolment_id = p_enrolment and coalesce(si.origin_id, si.id) = coalesce(i.origin_id, i.id)
    order by s.submitted_at desc limit 1;
  if old.status = 'done' then raise exception 'This task is already marked done'; end if;
  select b.start_date into start from public.enrolments e join public.batches b on b.id = e.batch_id where e.id = p_enrolment;
  if coalesce(old.status, '') <> 'redo' and public.today_ist() > start + i.week * 7 - 1 + 14 then
    raise exception 'This task closed 14 days after its due date'; end if;
  if old.id is not null then
    update public.submissions set item_id = p_item, github_url = p_url, status = 'submitted', submitted_at = now() where id = old.id;
  else
    insert into public.submissions (enrolment_id, item_id, github_url) values (p_enrolment, p_item, p_url);
  end if;
end $$;

create or replace function public.progress(p_enrolment bigint) returns table (total int, done int, final_done boolean, ended boolean, certificate boolean, lor boolean)
language sql stable security definer set search_path = '' as $$
  with e as (
    select e.*, b.start_date from public.enrolments e join public.batches b on b.id = e.batch_id
    where e.id = p_enrolment and e.status = 'paid'),
  plan as (
    select i.kind, exists (
      select 1 from public.submissions s join public.items si on si.id = s.item_id
      where s.enrolment_id = e.id and s.status = 'done' and coalesce(si.origin_id, si.id) = coalesce(i.origin_id, i.id)) as done
    from e join public.items i on i.batch_id = e.batch_id and i.domain_slug = e.domain_slug
      and i.kind <> 'lesson' and public.in_plan(i.kind, i.week, i.duration, e.weeks)),
  c as (
    select count(*) filter (where kind <> 'final')::int as total,
           count(*) filter (where kind <> 'final' and done)::int as done,
           coalesce(bool_or(done) filter (where kind = 'final'), false) as final_done from plan),
  f as (select c.*, public.today_ist() >= e.start_date + e.weeks * 7 as ended from c, e)
  select total, done, final_done, ended,
    ended and final_done and total > 0 and done * 4 >= total * 3,
    ended and final_done and total > 0 and done = total
  from f
$$;

create or replace function public.student_list() returns table (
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
      and i.kind <> 'lesson' and public.in_plan(i.kind, i.week, i.duration, e.weeks)
    group by e.id)
  select e.id, e.name_on_certificate, p.email, p.phone, p.college, e.domain_slug, e.batch_id, e.weeks, e.status,
    e.amount_inr, c.code, e.razorpay_payment_id, (e.paid_at at time zone 'Asia/Kolkata')::date,
    coalesce(pr.total, 0), coalesce(pr.done, 0), coalesce(due.behind, 0),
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

create or replace function public.copy_content(p_from bigint, p_to bigint, p_domain text) returns int
language plpgsql security definer set search_path = '' as $$
declare i public.items; new_id bigint; n int := 0;
begin
  if not public.can_manage(p_domain) then raise exception 'You cannot edit this domain'; end if;
  for i in select * from public.items where batch_id = p_from and domain_slug = p_domain order by id loop
    if exists (select 1 from public.items where batch_id = p_to and domain_slug = p_domain
               and (coalesce(origin_id, id) = coalesce(i.origin_id, i.id) or (kind = 'final' and i.kind = 'final' and week = i.week)))
    then continue; end if;
    insert into public.items (batch_id, domain_slug, week, kind, title, body, origin_id, duration)
    values (p_to, p_domain, i.week, i.kind, i.title, i.body, coalesce(i.origin_id, i.id), i.duration) returning id into new_id;
    insert into public.quiz_questions (item_id, question, options, answer)
      select new_id, question, options, answer from public.quiz_questions where item_id = i.id order by id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- notifications: review results, replies to doubts and announcements
alter table public.submissions add column reviewed_at timestamptz;
alter table public.doubts add column answered_at timestamptz;

create function public.stamp_review() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status <> 'submitted' and (new.status, new.comment) is distinct from (old.status, old.comment) then
    new.reviewed_at := now();
  end if;
  return new;
end $$;
create trigger stamp_review before update on public.submissions for each row execute function public.stamp_review();

create function public.stamp_answer() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.answer <> '' and new.answer is distinct from old.answer then new.answered_at := now(); end if;
  return new;
end $$;
create trigger stamp_answer before update on public.doubts for each row execute function public.stamp_answer();

create function public.notifications() returns table (kind text, title text, detail text, at timestamptz, enrolment_id bigint)
language sql stable security definer set search_path = '' as $$
  with mine as (select * from public.enrolments where user_id = auth.uid() and status = 'paid')
  select * from (
    select 'review'::text as kind,
      case s.status when 'done' then 'Marked done: ' when 'redo' then 'Redo asked: ' else 'Under review: ' end || i.title as title,
      s.comment as detail, s.reviewed_at as at, m.id as enrolment_id
    from mine m join public.submissions s on s.enrolment_id = m.id join public.items i on i.id = s.item_id
    where s.reviewed_at is not null
    union all
    select 'reply', 'Reply to your doubt', d.answer, d.answered_at, m.id
    from mine m join public.doubts d on d.enrolment_id = m.id where d.answered_at is not null
    union all
    select 'announcement', 'New announcement', a.body, a.created_at, null::bigint
    from public.announcements a where exists (
      select 1 from mine m where (a.batch_id is null or a.batch_id = m.batch_id)
        and (a.domain_slug is null or a.domain_slug = m.domain_slug))
  ) n order by at desc limit 15
$$;

-- reminder two days before a task is due; ref stops the same reminder being queued twice
alter table public.email_queue add column ref text unique;

create function public.queue_due_soon() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.email_queue (to_email, subject, html, ref)
  select p.email, 'A task is due in two days',
    '<p>Your task <b>' || replace(replace(replace(i.title, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</b> is due on '
      || to_char(b.start_date + i.week * 7 - 1, 'DD Mon YYYY') || '. Please log in and submit it.</p><p>Gestalter Studio</p>',
    'due:' || e.id || ':' || coalesce(i.origin_id, i.id)
  from public.enrolments e
  join public.profiles p on p.id = e.user_id
  join public.batches b on b.id = e.batch_id
  join public.items i on i.batch_id = e.batch_id and i.domain_slug = e.domain_slug
    and i.kind <> 'lesson' and public.in_plan(i.kind, i.week, i.duration, e.weeks)
  where e.status = 'paid' and b.start_date + i.week * 7 - 1 = public.today_ist() + 2
    and not exists (select 1 from public.submissions s join public.items si on si.id = s.item_id
      where s.enrolment_id = e.id and s.status <> 'redo' and coalesce(si.origin_id, si.id) = coalesce(i.origin_id, i.id))
  on conflict (ref) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.my_plan(bigint), public.notifications(), public.queue_due_soon(),
  public.stamp_review(), public.stamp_answer() from public, anon, authenticated;
grant execute on function public.my_plan(bigint), public.notifications() to authenticated;
grant execute on function public.queue_due_soon() to service_role;

commit;