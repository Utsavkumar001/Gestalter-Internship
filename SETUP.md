# Setup, testing and launch

Do these in order. Never put secret keys in `.env`, in the code or in a chat message.

## Before you start (start early, approvals take time)
- [ ] Accounts: Supabase, Cloudflare, Razorpay (complete verification), Brevo (request transactional email approval)
- [ ] Founder's name, title and signature image (PNG/JPG under 200 KB)
- [ ] Weekly content for each domain, and a final project for each duration you offer
- [ ] Final wording for terms, privacy, refund, certificate and LoR (the current text is a draft)

## 1. Database (Supabase, SQL editor)
Run one at a time, in this order, on a new project:
`schema.sql`, `stage2.sql`, `stage3.sql`, `stage4.sql`, `stage5.sql`. Each is run once.

## 2. Website
1. Copy `.env.example` to `.env`; add the project URL and the anon/publishable key.
2. `npm install`, then `npm run dev` to try it on your computer.
3. Cloudflare Pages: build command `npm run build`, output folder `dist`, the same two variables.
4. Add the domain `internships.gestalter.online`.

## 3. Logins (Supabase, Authentication)
- Redirect URLs: your site's `/login` and `/reset-password`.
- Turn on the Google provider.
- Under SMTP, enter your Brevo SMTP details so confirmation emails are sent.
- Sign up on the site with your own email, then in the SQL editor:
  `update public.profiles set role = 'main_admin' where email = 'YOUR_EMAIL';`

## 4. Payments and email
1. `npx supabase login`, `npx supabase link`, `npx supabase functions deploy`.
2. Function secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `BREVO_API_KEY`,
   `MAIL_FROM` (a sender verified in Brevo), `SITE_URL` (your site address, no trailing slash).
3. Razorpay: turn on automatic capture; add a webhook for `order.paid` to
   `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook` with the same webhook secret.
4. Use test keys until the checklist below passes.

## 5. First batch (Main admin screen)
1. Batches: create the batch.
2. Teaching: add weekly items and final projects for each domain.
3. Certificates: add a signatory.
4. Admins: appoint domain admins (they sign up first).

## 6. Test before launch
On a phone and a computer:
- [ ] Sign up, confirmation email, login, Google login, password reset
- [ ] Payment with and without a coupon; failed payment; closing the window; closing the page right after paying
- [ ] Joining email arrives once
- [ ] A full batch refuses another student
- [ ] Student submits work; domain admin reviews and sees only their domain
- [ ] Second student account cannot see the first one's data
- [ ] Certificate and LoR issue, PDF download, QR code, on hold and revoke
- [ ] Reminder button sends email

To test certificates without waiting weeks, use a test project and create a batch there, then move its
`start_date` into the past in the SQL editor.

## 7. Go live
- [ ] Switch Razorpay to live keys and add the live webhook
- [ ] Run a small trial batch first
- [ ] Link the site from gestalter.online

## Backups and uptime
- Supabase pauses Free plan projects that see little activity for a week. Use a paid plan once students rely on the site.
- Export the database regularly and keep the file somewhere else: `npx supabase db dump --data-only -f backup.sql`.
  The file holds student personal data, so store it privately.

## Daily use
- Reminders are not automatic: press "Email students who are behind" in the Students tab.
- Refunds for "Paid but not enrolled" payments are made from the Razorpay dashboard.
- Before moving a student to another batch, copy the content into that batch (Teaching tab).
