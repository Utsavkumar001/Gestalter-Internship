-- Stage 4: signatures, certificates, LoRs and public verification. Run after stage3.sql.

create table public.signatories (
  id bigint generated always as identity primary key,
  name text not null, title text not null,
  image text not null default '' check (image = '' or (image like 'data:image/%' and length(image) < 300000)),
  chosen boolean not null default false
);

create table public.documents (
  id bigint generated always as identity primary key,
  code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  enrolment_id bigint not null references public.enrolments,
  type text not null check (type in ('certificate','lor')),
  -- copied at issue time, so later changes do not alter an issued document
  name text not null, domain_name text not null, weeks int not null, start_date date not null, end_date date not null,
  signer_name text not null, signer_title text not null, signer_image text not null,
  status text not null default 'valid' check (status in ('valid','hold','revoked')),
  issued_on date not null default public.today_ist(),
  unique (enrolment_id, type)
);

create function public.progress(p_enrolment bigint) returns table (total int, done int, final_done boolean, ended boolean, certificate boolean, lor boolean)
language sql stable security definer set search_path = '' as $$
  with e as (
    select e.*, b.start_date from public.enrolments e join public.batches b on b.id = e.batch_id
    where e.id = p_enrolment and e.status = 'paid'),
  plan as (
    select i.kind, exists (
      select 1 from public.submissions s join public.items si on si.id = s.item_id
      where s.enrolment_id = e.id and s.status = 'done' and coalesce(si.origin_id, si.id) = coalesce(i.origin_id, i.id)) as done
    from e join public.items i on i.batch_id = e.batch_id and i.domain_slug = e.domain_slug
      and ((i.kind = 'assignment' and i.week <= e.weeks) or (i.kind = 'final' and i.week = e.weeks))),
  c as (
    select count(*) filter (where kind = 'assignment')::int as total,
           count(*) filter (where kind = 'assignment' and done)::int as done,
           coalesce(bool_or(done) filter (where kind = 'final'), false) as final_done from plan),
  f as (select c.*, public.today_ist() >= e.start_date + e.weeks * 7 as ended from c, e)
  select total, done, final_done, ended,
    ended and final_done and total > 0 and done * 4 >= total * 3,
    ended and final_done and total > 0 and done = total
  from f
$$;

create function public.certificate_list() returns table (
  enrolment_id bigint, student text, domain_slug text, batch_id bigint, total int, done int, certificate boolean, lor boolean,
  certificate_code text, certificate_status text, lor_code text, lor_status text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.name_on_certificate, e.domain_slug, e.batch_id, p.total, p.done, p.certificate, p.lor,
         c.code, c.status, l.code, l.status
  from public.enrolments e
  cross join lateral public.progress(e.id) p
  left join public.documents c on c.enrolment_id = e.id and c.type = 'certificate'
  left join public.documents l on l.enrolment_id = e.id and l.type = 'lor'
  where public.is_main_admin() and e.status = 'paid' and (p.certificate or c.id is not null or l.id is not null)
  order by e.id
$$;

create function public.issue(p_enrolments bigint[], p_type text) returns int
language plpgsql security definer set search_path = '' as $$
declare e bigint; p record; sig public.signatories; n int := 0; added int;
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can issue'; end if;
  if p_type not in ('certificate','lor') then raise exception 'Unknown document'; end if;
  select * into sig from public.signatories where chosen limit 1;
  if sig.id is null then raise exception 'Choose a signatory first'; end if;
  foreach e in array p_enrolments loop
    select * into p from public.progress(e);
    if not coalesce(case when p_type = 'certificate' then p.certificate else p.lor end, false) then continue; end if;
    insert into public.documents (enrolment_id, type, name, domain_name, weeks, start_date, end_date, signer_name, signer_title, signer_image)
    select en.id, p_type, en.name_on_certificate, d.name, en.weeks, b.start_date, b.start_date + en.weeks * 7 - 1, sig.name, sig.title, sig.image
    from public.enrolments en join public.batches b on b.id = en.batch_id join public.domains d on d.slug = en.domain_slug
    where en.id = e on conflict (enrolment_id, type) do nothing;
    get diagnostics added = row_count;
    n := n + added;
  end loop;
  insert into public.activity_log (actor, action, target) values (auth.uid(), 'issue_' || p_type, array_to_string(p_enrolments, ','));
  return n;
end $$;

create function public.set_document_status(p_code text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.documents; p record;
begin
  if not public.is_main_admin() then raise exception 'Only the main admin can do this'; end if;
  select * into d from public.documents where code = p_code;
  if d.id is null then raise exception 'No such document'; end if;
  if p_status = 'valid' then
    select * into p from public.progress(d.enrolment_id);
    if not coalesce(case when d.type = 'certificate' then p.certificate else p.lor end, false)
    then raise exception 'This student no longer meets the rules'; end if;
  elsif p_status <> 'revoked' then raise exception 'Unknown status';
  end if;
  update public.documents set status = p_status where id = d.id;
  insert into public.activity_log (actor, action, target) values (auth.uid(), 'document_' || p_status, p_code);
end $$;

-- work marked undone after issue puts the affected document on hold
create function public.hold_if_needed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  if old.status = 'done' and new.status <> 'done' then
    select * into p from public.progress(new.enrolment_id);
    update public.documents set status = 'hold' where enrolment_id = new.enrolment_id and status = 'valid'
      and not coalesce(case when type = 'certificate' then p.certificate else p.lor end, false);
  end if;
  return new;
end $$;
create trigger hold_documents after update of status on public.submissions for each row execute function public.hold_if_needed();

create function public.verify(p_code text) returns table (
  type text, name text, domain_name text, weeks int, start_date date, end_date date, issued_on date, status text)
language sql stable security definer set search_path = '' as $$
  select type, name, domain_name, weeks, start_date, end_date, issued_on, status from public.documents where code = upper(trim(p_code))
$$;

alter table public.signatories enable row level security;
alter table public.documents enable row level security;
revoke all on public.signatories, public.documents from anon, authenticated;
grant select, insert, update, delete on public.signatories to authenticated;
grant select on public.documents to authenticated;
create policy "main admin only" on public.signatories for all to authenticated using (public.is_main_admin()) with check (public.is_main_admin());
create policy "owner or main admin" on public.documents for select to authenticated using (public.owns(enrolment_id) or public.is_main_admin());
revoke execute on function public.progress(bigint), public.certificate_list(), public.issue(bigint[],text),
  public.set_document_status(text,text), public.hold_if_needed() from public, anon, authenticated;
grant execute on function public.certificate_list(), public.issue(bigint[],text), public.set_document_status(text,text) to authenticated;
grant execute on function public.verify(text) to anon, authenticated;
