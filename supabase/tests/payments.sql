\set ON_ERROR_STOP off
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000001','main@x.in'),('00000000-0000-0000-0000-000000000002','a@x.in'),('00000000-0000-0000-0000-000000000003','b@x.in');
update public.profiles set role='main_admin' where email='main@x.in';
update public.profiles set phone='9999999999', college='C' where role='student';
set role authenticated; set test.uid='00000000-0000-0000-0000-000000000001';
\echo --- main creates batch with 1 seat, coupon
select public.create_batch(public.today_ist()+10, public.today_ist()+5, array['python','ai-ml'], 1);
insert into public.coupons(code,percent,starts_on,expires_on,max_uses) values('SAVE98',98,public.today_ist(),public.today_ist(),1);
\echo --- 99% coupon (expect error)
insert into public.coupons(code,percent,starts_on,expires_on,max_uses) values('BAD99',99,public.today_ist(),public.today_ist(),1);
set test.uid='00000000-0000-0000-0000-000000000002';
\echo --- student: create batch / coupon / read coupons / insert enrolment / confirm (expect errors or 0)
select public.create_batch(public.today_ist()+10, public.today_ist()+5, array['python'], 5);
insert into public.coupons(code,percent,starts_on,expires_on,max_uses) values('FREE',98,public.today_ist(),public.today_ist(),9);
select count(*) from public.coupons;
insert into public.enrolments(user_id,batch_id,domain_slug,weeks,name_on_certificate,fee_inr,amount_inr) values(auth.uid(),1,'python',4,'x',199,1);
select public.confirm_payment('o','p',100);
\echo --- quote with coupon (expect 199, 4)
select * from public.quote(1,'python',4,'save98');
\echo --- A starts enrolment (amount 4)
select * from public.start_enrolment(1,'python',4,'A Student','SAVE98');
set test.uid='00000000-0000-0000-0000-000000000003';
\echo --- B: coupon used up, then seat full (expect 2 errors)
select * from public.quote(1,'ai-ml',4,'SAVE98');
select * from public.start_enrolment(1,'python',4,'B Student');
reset role; update public.enrolments set razorpay_order_id='o1' where id=1;
set role service_role;
\echo --- wrong amount flagged / unknown order
begin; select public.confirm_payment('o1','p1',100); rollback;
select public.confirm_payment('nope','p',400);
\echo --- paid, then repeated call
select public.confirm_payment('o1','p1',400);
select public.confirm_payment('o1','p1',400);
reset role; set role authenticated;
\echo --- B sees 0 enrolments, seats 0
select count(*) from public.enrolments;
select domain_slug, seats_left from public.open_batches();
set test.uid='00000000-0000-0000-0000-000000000001';
\echo --- delete batch with enrolment (expect FK error)
delete from public.batches where id=1;
reset role;
\echo --- late payment after hold expired and seat resold is flagged
insert into public.enrolments(user_id,batch_id,domain_slug,weeks,name_on_certificate,fee_inr,amount_inr,razorpay_order_id,created_at)
 values('00000000-0000-0000-0000-000000000003',1,'python',4,'B',199,199,'o2',now()-interval '1 hour');
select public.confirm_payment('o2','p2',19900);
