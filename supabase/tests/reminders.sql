\set ON_ERROR_STOP off
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000001','main@x.in'),('00000000-0000-0000-0000-000000000002','a@x.in');
update public.profiles set role='main_admin' where email='main@x.in';
insert into public.batches(start_date,registration_closes) values (public.today_ist()-25, public.today_ist()-30);
insert into public.batch_domains values (1,'python',60);
insert into public.enrolments(user_id,batch_id,domain_slug,weeks,name_on_certificate,fee_inr,amount_inr,status,paid_at) values ('00000000-0000-0000-0000-000000000002',1,'python',8,'A',399,399,'paid',now());
insert into public.items(batch_id,domain_slug,week,kind,title) values (1,'python',1,'assignment','a1');
set role authenticated; set test.uid='00000000-0000-0000-0000-000000000001';
\echo --- behind 1, inactive t, reminders 1 then 0
select behind, inactive from public.student_list();
select public.queue_reminders();
select public.queue_reminders();
\echo --- remove student, not counted as enrolled
select public.remove_student(1); select status from public.student_list();
