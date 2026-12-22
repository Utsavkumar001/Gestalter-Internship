-- Stage 2: batch creation, coupons, enrolment and payment records.
-- Run after schema.sql.

create table public.coupons (
  id bigint generated always as identity primary key,
  code text not null unique check (code = upper(trim(code)) and length(code) >= 3),
  percent int not null check (percent between 1 and 98),
  starts_on date not null,
  expires_on date not null check (expires_on >= starts_on),
  max_uses int not null check (max_uses > 0),
  domain_slug text references public.domains,
  weeks int references public.fees,
  batch_id bigint references public.batches on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.enrolments (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles,
  batch_id bigint not null,
  domain_slug text not null,
  weeks int not null,
  name_on_certificate text not null,
  coupon_id bigint references public.coupons,
  fee_inr int not null,
  amount_inr int not null check (amount_inr >= 1),
  -- pending: paying now (holds a seat for 15 minutes); paid: enrolled;
  -- flagged: money received but not enrolled, admin must refund or move
  status text not null default 'pending' check (status in ('pending','paid','flagged','cancelled')),
  flag_reason text,
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  email_sent_at timestamptz,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  foreign key (batch_id, domain_slug) references public.batch_domains (batch_id, domain_slug)
);
create unique index one_enrolment on public.enrolments (user_id, batch_id, domain_slug) where status = 'paid';

create function public.today_ist() returns date language sql stable as
  $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- seats that are taken: paid, or being paid for right now
create function public.seats_taken(p_batch bigint, p_domain text) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.enrolments
  where batch_id = p_batch and domain_slug = p_domain
    and (status = 'paid' or (status = 'pending' and created_at > now() - interval '15 minutes'))
$$;

create function public.open_batches() returns table
  (batch_id bigint, start_date date, registration_closes date, domain_slug text, seats_left int)
language sql stable security definer set search_path = '' as $$
  select b.id, b.start_date, b.registration_closes, d.domain_slug,
         greatest(d.seats - public.seats_taken(b.id, d.domain_slug), 0)
  from public.batches b join public.batch_domains d on d.batch_id = b.id
  where b.registration_closes >= public.today_ist()
  order by b.start_date, b.id, d.domain_slug
$$;

create function public.create_batch(p_start date, p_closes date, p_domains text[], p_seats int default 60)
returns bigint language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can do this'; end if;
  if p_closes < public.today_ist() then raise exception 'Registration closing date is in the past'; end if;
  if coalesce(array_length(p_domains, 1), 0) = 0 then raise exception 'Choose at least one domain'; end if;
  insert into public.batches (start_date, registration_closes) values (p_start, p_closes) returning id into new_id;
  insert into public.batch_domains select new_id, x, p_seats from unnest(p_domains) x;
  insert into public.activity_log (actor, action, target) values (auth.uid(), 'create_batch', new_id::text);
  return new_id;
end $$;

-- returns the coupon row if it can be used by this student for this choice
create function public.usable_coupon(p_code text, p_user uuid, p_batch bigint, p_domain text, p_weeks int)
returns public.coupons language plpgsql security definer set search_path = '' as $$
declare c public.coupons; used int;
begin
  -- the row lock stops two students taking the last use at the same moment
  select * into c from public.coupons where code = upper(trim(p_code)) for update;
  if c.id is null or not c.active or public.today_ist() not between c.starts_on and c.expires_on
     or (c.domain_slug is not null and c.domain_slug <> p_domain)
     or (c.weeks is not null and c.weeks <> p_weeks)
     or (c.batch_id is not null and c.batch_id <> p_batch)
  then raise exception 'This coupon cannot be used here'; end if;
  if exists (select 1 from public.enrolments where coupon_id = c.id and user_id = p_user and status = 'paid')
  then raise exception 'You have already used this coupon'; end if;
  select count(*) into used from public.enrolments where coupon_id = c.id
    and (status in ('paid','flagged') or (status = 'pending' and created_at > now() - interval '15 minutes'));
  if used >= c.max_uses then raise exception 'This coupon is used up'; end if;
  return c;
end $$;

-- the only place a price is worked out
create function public.quote(p_batch bigint, p_domain text, p_weeks int, p_coupon text default '')
returns table (fee int, amount int)
language plpgsql security definer set search_path = '' as $$
declare f int; c public.coupons;
begin
  if auth.uid() is null then raise exception 'Please log in'; end if;
  select amount_inr into f from public.fees where weeks = p_weeks;
  if f is null then raise exception 'Choose a duration'; end if;
  if trim(coalesce(p_coupon, '')) = '' then return query select f, f; return; end if;
  c := public.usable_coupon(p_coupon, auth.uid(), p_batch, p_domain, p_weeks);
  return query select f, greatest(round(f * (100 - c.percent) / 100.0)::int, 1);
end $$;

create function public.start_enrolment(p_batch bigint, p_domain text, p_weeks int, p_name text, p_coupon text default '')
returns table (enrolment_id bigint, amount int)
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); bd public.batch_domains; c public.coupons; f int; price int; new_id bigint;
begin
  if not exists (select 1 from public.profiles where id = me and role = 'student')
  then raise exception 'Only student accounts can enrol'; end if;
  if length(trim(p_name)) < 2 then raise exception 'Enter your name'; end if;
  if not exists (select 1 from public.profiles where id = me and phone <> '' and college <> '')
  then raise exception 'Complete your profile first'; end if;
  if not exists (select 1 from public.batches where id = p_batch and registration_closes >= public.today_ist())
  then raise exception 'Registration for this batch has closed'; end if;
  -- lock the domain's seat row so the last seat cannot be sold twice
  select * into bd from public.batch_domains where batch_id = p_batch and domain_slug = p_domain for update;
  if bd.batch_id is null then raise exception 'This domain is not in the batch'; end if;
  if exists (select 1 from public.enrolments where user_id = me and batch_id = p_batch and domain_slug = p_domain and status = 'paid')
  then raise exception 'You are already enrolled'; end if;
  -- a fresh attempt replaces the student's earlier unpaid one
  update public.enrolments set status = 'cancelled'
    where user_id = me and batch_id = p_batch and domain_slug = p_domain and status = 'pending';
  if public.seats_taken(p_batch, p_domain) >= bd.seats then raise exception 'This batch is full'; end if;
  select q.fee, q.amount into f, price from public.quote(p_batch, p_domain, p_weeks, p_coupon) q;
  if trim(coalesce(p_coupon, '')) <> '' then
    c := public.usable_coupon(p_coupon, me, p_batch, p_domain, p_weeks);
  end if;
  insert into public.enrolments (user_id, batch_id, domain_slug, weeks, name_on_certificate, coupon_id, fee_inr, amount_inr)
  values (me, p_batch, p_domain, p_weeks, trim(p_name), c.id, f, price) returning id into new_id;
  return query select new_id, price;
end $$;

-- called only by the server after Razorpay confirms the money; safe to call twice
create function public.confirm_payment(p_order text, p_payment text, p_amount_paise int)
returns text language plpgsql security definer set search_path = '' as $$
declare e public.enrolments; bd public.batch_domains; reason text;
begin
  select * into e from public.enrolments where razorpay_order_id = p_order;
  if e.id is null then return 'unknown_order'; end if;
  select * into bd from public.batch_domains where batch_id = e.batch_id and domain_slug = e.domain_slug for update;
  select * into e from public.enrolments where id = e.id for update;
  if e.status in ('paid','flagged') then return e.status; end if;
  if p_amount_paise <> e.amount_inr * 100 then reason := 'Amount does not match';
  elsif exists (select 1 from public.enrolments where user_id = e.user_id and batch_id = e.batch_id
                and domain_slug = e.domain_slug and status = 'paid') then reason := 'Paid twice';
  elsif (select count(*) from public.enrolments where batch_id = e.batch_id and domain_slug = e.domain_slug
         and id <> e.id and (status = 'paid' or (status = 'pending' and created_at > now() - interval '15 minutes'))) >= bd.seats
  then reason := 'Batch became full';
  end if;
  update public.enrolments set razorpay_payment_id = p_payment, paid_at = now(), flag_reason = reason,
    status = case when reason is null then 'paid' else 'flagged' end where id = e.id;
  return case when reason is null then 'paid' else 'flagged' end;
end $$;

alter table public.coupons enable row level security;
alter table public.enrolments enable row level security;
revoke all on public.coupons, public.enrolments from anon, authenticated;
grant select, insert, update, delete on public.coupons to authenticated;
grant select on public.enrolments to authenticated;
create policy "main admin only" on public.coupons for all to authenticated
  using (public.is_main_admin()) with check (public.is_main_admin());
create policy "own, main admin, or domain admin" on public.enrolments for select to authenticated using (
  user_id = auth.uid() or public.is_main_admin()
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'domain_admin'
             and p.domain_slug = enrolments.domain_slug and enrolments.status = 'paid'));

revoke execute on function public.seats_taken(bigint,text), public.usable_coupon(text,uuid,bigint,text,int),
  public.create_batch(date,date,text[],int), public.quote(bigint,text,int,text),
  public.start_enrolment(bigint,text,int,text,text), public.confirm_payment(text,text,int)
  from public, anon, authenticated;
grant execute on function public.create_batch(date,date,text[],int), public.quote(bigint,text,int,text),
  public.start_enrolment(bigint,text,int,text,text) to authenticated;
grant execute on function public.open_batches() to anon, authenticated;
grant execute on function public.confirm_payment(text,text,int) to service_role;
grant select, update on public.enrolments to service_role;
grant select on public.profiles, public.batches, public.domains to service_role;
