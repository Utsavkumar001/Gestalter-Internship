\set ON_ERROR_STOP off
\set main '00000000-0000-0000-0000-000000000001'
\set a '00000000-0000-0000-0000-000000000002'
\set b '00000000-0000-0000-0000-000000000003'
\set d '00000000-0000-0000-0000-000000000004'
insert into auth.users(id,email) values (:'main','main@x.in'),(:'a','a@x.in'),(:'b','b@x.in'),(:'d','d@x.in');
update public.profiles set role='main_admin' where email='main@x.in';
update public.profiles set role='domain_admin', domain_slug='ai-ml' where email='d@x.in';
-- batch 1 started 5 weeks ago (4-week course has ended), batch 2 in future
insert into public.batches(start_date,registration_closes) values (public.today_ist()-35, public.today_ist()-36),(public.today_ist()+10, public.today_ist()+5);
insert into public.batch_domains values (1,'python',60),(2,'python',60);
insert into public.enrolments(user_id,batch_id,domain_slug,weeks,name_on_certificate,fee_inr,amount_inr,status,paid_at) values
 (:'a',1,'python',4,'A',199,199,'paid',now()),(:'b',1,'python',4,'B',199,199,'paid',now());
set role authenticated; set test.uid=:'main';
insert into public.items(batch_id,domain_slug,week,kind,title) values
 (1,'python',1,'assignment','a1'),(1,'python',2,'assignment','a2'),(1,'python',3,'assignment','a3'),(1,'python',4,'assignment','a4'),
 (1,'python',4,'final','f4'),(1,'python',6,'assignment','only-for-longer'),(1,'python',1,'lesson','l1');
insert into public.quiz_questions(item_id,question,options,answer) values (7,'q',array['x','y'],2);
insert into public.signatories(name,title,chosen) values ('Founder','Founder',true);
set test.uid=:'d';
\echo --- ai-ml admin: sees 0 python items, cannot add or review (expect 0, error, empty queue)
select count(*) from public.items;
insert into public.items(batch_id,domain_slug,week,kind,title) values (1,'python',1,'lesson','x');
set test.uid=:'a';
\echo --- student: items table and answers hidden (0,0); plan has 6 rows
select count(*) from public.items; select count(*) from public.quiz_questions;
select count(*) from public.my_plan(1);
select * from public.check_quiz(1,7,'{"1":2}');
\echo --- bad link, lesson, other student, not in plan (expect 4 errors)
select public.submit_work(1,1,'http://evil.com');
select public.submit_work(1,7,'https://github.com/a/b');
select public.submit_work(2,1,'https://github.com/a/b');
select public.submit_work(1,6,'https://github.com/a/b');
select public.submit_work(1,i,'https://github.com/a/p'||i) from generate_series(1,5) i;
\echo --- student cannot mark own work (expect error)
select public.review(array[1]::bigint[],'done');
set test.uid=:'b';
select public.submit_work(2,1,'https://github.com/a/p1');
\echo --- B cannot see A submissions (expect 1)
select count(*) from public.submissions;
set test.uid=:'d';
\echo --- ai-ml admin queue (0) and review python (error)
select count(*) from public.review_queue();
select public.review(array[1]::bigint[],'done');
set test.uid=:'main';
\echo --- duplicate link flagged (2 rows true)
select count(*) from public.review_queue() where same_link;
select public.review(array[1,2,3,5]::bigint[],'done','ok');
\echo --- 3 of 4 + final: certificate yes, lor no
select total,done,certificate,lor from public.certificate_list();
select public.issue(array[1,2]::bigint[],'certificate'), public.issue(array[1]::bigint[],'lor');
select code as c from public.documents limit 1 \gset
\echo --- shift refused (document issued)
select public.shift_batch(1,2);
\echo --- undone puts on hold; restore refused; redone restores
select public.review(array[1]::bigint[],'redo');
select status from public.verify(:'c');
select public.set_document_status(:'c','valid');
select public.review(array[1]::bigint[],'done');
select public.set_document_status(:'c','valid');
select status from public.verify(:'c');
\echo --- shift B needs copied content (error), then works
select public.shift_batch(2,2);
select public.copy_content(1,2,'python'), public.copy_content(1,2,'python');
select public.shift_batch(2,2);
set test.uid=:'b';
\echo --- B keeps submitted work after shift (1)
select count(*) from public.my_plan(2) where status='submitted';
set test.uid=:'main';
\echo --- personal coupon, only for that student
select public.personal_coupon(1,50) as code \gset
set test.uid=:'b';
select * from public.quote(2,'python',4,:'code');
set test.uid=:'a';
select * from public.quote(2,'python',4,:'code');
\echo --- student cannot use admin functions (errors / 0)
select public.issue(array[1]::bigint[],'lor'); select public.queue_reminders(); select count(*) from public.student_list();
select public.progress(2); select count(*) from public.email_queue;
set test.uid=:'main';
\echo --- student list and reminders
select student,done,total,behind,inactive from public.student_list();
select public.queue_reminders(), public.queue_reminders();
set role anon; set test.uid='';
\echo --- anon: verify works, documents denied
select name,status from public.verify(lower(:'c'));
select count(*) from public.documents;
