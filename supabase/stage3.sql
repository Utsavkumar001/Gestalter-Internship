-- Stage 3: weekly content, quizzes, submissions, reviews, announcements and doubts.
-- Run after stage2.sql.

create table public.items (
  id bigint generated always as identity primary key,
  batch_id bigint not null,
  domain_slug text not null,
  -- lesson/assignment: the week it opens. final: the duration it belongs to.
  week int not null check (week between 1 and 20),
  kind text not null check (kind in ('lesson','assignment','final')),
  title text not null check (length(trim(title)) > 0),
  body text not null default '',
  origin_id bigint,  -- set on copies, so completed work follows a student to another batch
  created_at timestamptz not null default now(),
  foreign key (batch_id, domain_slug) references public.batch_domains (batch_id, domain_slug) on delete cascade
);
create unique index one_final on public.items (batch_id, domain_slug, week) where kind = 'final';

create table public.quiz_questions (
  id bigint generated always as identity primary key,
  item_id bigint not null references public.items on delete cascade,
  question text not null,
  options text[] not null check (array_length(options, 1) >= 2),
  answer int not null check (answer >= 1 and answer <= array_length(options, 1))
);

create table public.submissions (
  id bigint generated always as identity primary key,
  enrolment_id bigint not null references public.enrolments on delete cascade,
  item_id bigint not null references public.items,  -- work cannot be deleted by accident
  github_url text not null,
  status text not null default 'submitted' check (status in ('submitted','under_review','done','redo')),
  comment text not null default '',
  reviewed_by uuid references public.profiles,
  submitted_at timestamptz not null default now(),
  unique (enrolment_id, item_id)
);

create table public.announcements (
  id bigint generated always as identity primary key,
  batch_id bigint references public.batches on delete cascade,
  domain_slug text references public.domains,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create table public.doubts (
  id bigint generated always as identity primary key,
  enrolment_id bigint not null references public.enrolments on delete cascade,
  message text not null check (length(trim(message)) between 3 and 2000),
  answer text not null default '',
  created_at timestamptz not null default now()
);

create function public.can_manage(p_domain text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid()
    and (role = 'main_admin' or (role = 'domain_admin' and domain_slug = p_domain)))
$$;

create function public.owns(p_enrolment bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments where id = p_enrolment and user_id = auth.uid() and status = 'paid')
$$;

-- a student sees an item only if it belongs to their plan and its week has opened
create function public.item_open(p_enrolment bigint, p_item bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.enrolments e
    join public.batches b on b.id = e.batch_id
    join public.items i on i.batch_id = e.batch_id and i.domain_slug = e.domain_slug
    where e.id = p_enrolment and i.id = p_item and e.status = 'paid'
      and case when i.kind = 'final' then i.week = e.weeks and public.today_ist() >= b.start_date + (e.weeks - 1) * 7
               else i.week <= e.weeks and public.today_ist() >= b.start_date + (i.week - 1) * 7 end)
$$;

-- everything in one student's plan, with the state of each; locked items show no text
create function public.my_plan(p_enrolment bigint) returns table (
  item_id bigint, week int, kind text, title text, body text, unlocked boolean, unlocks_on date, due_on date,
  status text, comment text, github_url text, has_quiz boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.week, i.kind, i.title,
    case when public.item_open(e.id, i.id) then i.body else '' end,
    public.item_open(e.id, i.id),
    b.start_date + (i.week - 1) * 7,
    b.start_date + i.week * 7 - 1,
    s.status, s.comment, s.github_url,
    exists (select 1 from public.quiz_questions q where q.item_id = i.id)
  from public.enrolments e
  join public.batches b on b.id = e.batch_id
  join public.items i on i.batch_id = e.batch_id and i.domain_slug = e.domain_slug
    and case when i.kind = 'final' then i.week = e.weeks else i.week <= e.weeks end
  left join lateral (
    select s.* from public.submissions s join public.items si on si.id = s.item_id
    where s.enrolment_id = e.id and coalesce(si.origin_id, si.id) = coalesce(i.origin_id, i.id)
    order by s.submitted_at desc limit 1) s on true
  where e.id = p_enrolment and e.status = 'paid' and e.user_id = auth.uid()
  order by i.week, i.kind = 'final', i.kind desc, i.id
$$;

create function public.submit_work(p_enrolment bigint, p_item bigint, p_url text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.items; old public.submissions;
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
  if old.id is not null then
    update public.submissions set item_id = p_item, github_url = p_url, status = 'submitted', submitted_at = now() where id = old.id;
  else
    insert into public.submissions (enrolment_id, item_id, github_url) values (p_enrolment, p_item, p_url);
  end if;
end $$;

create function public.review(p_ids bigint[], p_status text, p_comment text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_status not in ('under_review','done','redo') then raise exception 'Unknown status'; end if;
  if exists (select 1 from public.submissions s join public.items i on i.id = s.item_id
             where s.id = any(p_ids) and not public.can_manage(i.domain_slug))
  then raise exception 'You cannot review this domain'; end if;
  update public.submissions s set status = p_status, comment = coalesce(p_comment, s.comment), reviewed_by = auth.uid()
    from public.items i where i.id = s.item_id and s.id = any(p_ids) and public.can_manage(i.domain_slug);
  get diagnostics n = row_count;
  insert into public.activity_log (actor, action, target) values (auth.uid(), 'review_' || p_status, array_to_string(p_ids, ','));
  return n;
end $$;

create function public.review_queue() returns table (
  id bigint, student text, domain_slug text, batch_id bigint, title text, kind text, github_url text,
  status text, comment text, submitted_at timestamptz, same_link boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, e.name_on_certificate, i.domain_slug, i.batch_id, i.title, i.kind, s.github_url, s.status, s.comment, s.submitted_at,
    exists (select 1 from public.submissions o join public.enrolments oe on oe.id = o.enrolment_id
            where oe.user_id <> e.user_id
              and lower(regexp_replace(o.github_url, '(\.git)?/*$', '')) = lower(regexp_replace(s.github_url, '(\.git)?/*$', '')))
  from public.submissions s
  join public.items i on i.id = s.item_id
  join public.enrolments e on e.id = s.enrolment_id
  where public.can_manage(i.domain_slug)
  order by s.status = 'done', s.status = 'redo', s.submitted_at
$$;

create function public.quiz(p_enrolment bigint, p_item bigint) returns table (id bigint, question text, options text[])
language sql stable security definer set search_path = '' as $$
  select q.id, q.question, q.options from public.quiz_questions q
  where q.item_id = p_item and public.owns(p_enrolment) and public.item_open(p_enrolment, p_item) order by q.id
$$;

-- answers is {"question id": chosen option number}; correct answers are never sent out
create function public.check_quiz(p_enrolment bigint, p_item bigint, p_answers jsonb) returns table (score int, total int)
language sql stable security definer set search_path = '' as $$
  select count(*) filter (where (p_answers ->> q.id::text) = q.answer::text)::int, count(*)::int
  from public.quiz_questions q
  where q.item_id = p_item and public.owns(p_enrolment) and public.item_open(p_enrolment, p_item)
$$;

alter table public.items enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.submissions enable row level security;
alter table public.announcements enable row level security;
alter table public.doubts enable row level security;
revoke all on public.items, public.quiz_questions, public.submissions, public.announcements, public.doubts from anon, authenticated;
grant select, insert, update, delete on public.items, public.quiz_questions, public.announcements to authenticated;
grant select on public.submissions to authenticated;
grant select, insert on public.doubts to authenticated;
grant update (answer) on public.doubts to authenticated;

create policy "admins of the domain" on public.items for all to authenticated
  using (public.can_manage(domain_slug)) with check (public.can_manage(domain_slug));
create policy "admins of the domain" on public.quiz_questions for all to authenticated
  using (exists (select 1 from public.items i where i.id = item_id and public.can_manage(i.domain_slug)))
  with check (exists (select 1 from public.items i where i.id = item_id and public.can_manage(i.domain_slug)));
create policy "owner or domain admin" on public.submissions for select to authenticated using (
  public.owns(enrolment_id) or exists (select 1 from public.items i where i.id = item_id and public.can_manage(i.domain_slug)));
create policy "students read theirs" on public.announcements for select to authenticated using (
  public.is_main_admin() or (domain_slug is not null and public.can_manage(domain_slug))
  or exists (select 1 from public.enrolments e where e.user_id = auth.uid() and e.status = 'paid'
             and (announcements.batch_id is null or announcements.batch_id = e.batch_id)
             and (announcements.domain_slug is null or announcements.domain_slug = e.domain_slug)));
create policy "post for own domain" on public.announcements for insert to authenticated
  with check (public.is_main_admin() or (domain_slug is not null and public.can_manage(domain_slug)));
create policy "remove for own domain" on public.announcements for delete to authenticated
  using (public.is_main_admin() or (domain_slug is not null and public.can_manage(domain_slug)));
create policy "owner or domain admin reads" on public.doubts for select to authenticated using (
  public.owns(enrolment_id) or exists (select 1 from public.enrolments e where e.id = enrolment_id and public.can_manage(e.domain_slug)));
create policy "owner asks" on public.doubts for insert to authenticated with check (public.owns(enrolment_id) and answer = '');
create policy "domain admin answers" on public.doubts for update to authenticated
  using (exists (select 1 from public.enrolments e where e.id = enrolment_id and public.can_manage(e.domain_slug)));

revoke execute on function public.can_manage(text), public.owns(bigint), public.item_open(bigint,bigint), public.my_plan(bigint),
  public.submit_work(bigint,bigint,text), public.review(bigint[],text,text), public.review_queue(),
  public.quiz(bigint,bigint), public.check_quiz(bigint,bigint,jsonb) from public, anon;
grant execute on function public.can_manage(text), public.owns(bigint), public.my_plan(bigint),
  public.submit_work(bigint,bigint,text), public.review(bigint[],text,text), public.review_queue(),
  public.quiz(bigint,bigint), public.check_quiz(bigint,bigint,jsonb) to authenticated;
revoke execute on function public.item_open(bigint,bigint) from authenticated;
