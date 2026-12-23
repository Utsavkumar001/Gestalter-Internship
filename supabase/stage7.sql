-- Stage 7: the signature shown on a student's own joining letter.
-- Students cannot read the signatories table, so this hands out only the chosen one.
create or replace function public.letter_signatory(p_enrolment bigint)
returns table (name text, title text, image text)
language sql stable security definer set search_path = '' as $$
  select s.name, s.title, s.image from public.signatories s
  where s.chosen and exists (
    select 1 from public.enrolments e
    where e.id = p_enrolment and e.status = 'paid' and (e.user_id = auth.uid() or public.is_main_admin()))
  limit 1
$$;
revoke all on function public.letter_signatory(bigint) from public, anon;
grant execute on function public.letter_signatory(bigint) to authenticated;