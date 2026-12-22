-- Stage 1: roles, profiles, domains, fees and batches.
-- Run once in the Supabase SQL editor.

create table public.domains (
  slug text primary key,
  name text not null
);
create table public.fees (
  weeks int primary key,
  amount_inr int not null check (amount_inr > 0)
);
create table public.batches (
  id bigint generated always as identity primary key,
  start_date date not null,
  registration_closes date not null,
  check (registration_closes <= start_date)
);
create table public.batch_domains (
  batch_id bigint not null references public.batches on delete cascade,
  domain_slug text not null references public.domains,
  seats int not null default 60 check (seats > 0),
  primary key (batch_id, domain_slug)
);
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  full_name text not null default '',
  college text not null default '',
  course text not null default '',
  year text not null default '',
  phone text not null default '',
  role text not null default 'student' check (role in ('student','domain_admin','main_admin')),
  domain_slug text references public.domains,
  check ((role = 'domain_admin') = (domain_slug is not null))
);
-- one domain admin per domain
create unique index one_admin_per_domain on public.profiles (domain_slug) where role = 'domain_admin';

create table public.activity_log (
  id bigint generated always as identity primary key,
  actor uuid not null,
  action text not null,
  target text not null,
  created_at timestamptz not null default now()
);

create function public.is_main_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'main_admin')
$$;

-- every new sign-up starts as a student; the role is never read from sign-up data
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.appoint_domain_admin(p_email text, p_domain text) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can do this'; end if;
  select id into target from public.profiles where lower(email) = lower(trim(p_email)) and role <> 'main_admin';
  if target is null then raise exception 'No student or domain admin account with that email'; end if;
  -- the previous admin of this domain goes back to student
  update public.profiles set role = 'student', domain_slug = null where domain_slug = p_domain;
  update public.profiles set role = 'domain_admin', domain_slug = p_domain where id = target;
  insert into public.activity_log (actor, action, target) values (auth.uid(), 'appoint_domain_admin', p_email || ' -> ' || p_domain);
end $$;

create function public.remove_domain_admin(p_domain text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can do this'; end if;
  update public.profiles set role = 'student', domain_slug = null where domain_slug = p_domain;
  insert into public.activity_log (actor, action, target) values (auth.uid(), 'remove_domain_admin', p_domain);
end $$;

alter table public.domains enable row level security;
alter table public.fees enable row level security;
alter table public.batches enable row level security;
alter table public.batch_domains enable row level security;
alter table public.profiles enable row level security;
alter table public.activity_log enable row level security;

-- start from no access, then grant only what is needed
revoke all on public.domains, public.fees, public.batches, public.batch_domains,
  public.profiles, public.activity_log from anon, authenticated;

grant select on public.domains, public.fees, public.batches, public.batch_domains to anon, authenticated;
grant insert, update, delete on public.domains, public.fees, public.batches, public.batch_domains to authenticated;
grant select on public.profiles, public.activity_log to authenticated;
-- students may edit only these columns, so nobody can change their own role
grant update (full_name, college, course, year, phone) on public.profiles to authenticated;

create policy "public read" on public.domains for select using (true);
create policy "public read" on public.fees for select using (true);
create policy "public read" on public.batches for select using (true);
create policy "public read" on public.batch_domains for select using (true);
create policy "main admin writes" on public.domains for all to authenticated using (public.is_main_admin()) with check (public.is_main_admin());
create policy "main admin writes" on public.fees for all to authenticated using (public.is_main_admin()) with check (public.is_main_admin());
create policy "main admin writes" on public.batches for all to authenticated using (public.is_main_admin()) with check (public.is_main_admin());
create policy "main admin writes" on public.batch_domains for all to authenticated using (public.is_main_admin()) with check (public.is_main_admin());

create policy "read own or main admin" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_main_admin());
create policy "update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "main admin reads log" on public.activity_log for select to authenticated using (public.is_main_admin());

revoke execute on function public.appoint_domain_admin(text, text), public.remove_domain_admin(text) from public, anon;
grant execute on function public.appoint_domain_admin(text, text), public.remove_domain_admin(text) to authenticated;

insert into public.domains values ('web-development','Web Development'), ('python','Python'), ('ai-ml','AI/ML');
insert into public.fees values (4,199), (6,299), (8,399), (12,599), (16,749), (20,899);

-- After you sign up on the site with your own email, make yourself main admin:
-- update public.profiles set role = 'main_admin' where email = 'YOUR_EMAIL';
