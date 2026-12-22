# Gestalter Internships (Stage 1)

## Run on your computer
1. Install Node.js 20.19 or newer.
2. `npm install`
3. Copy `.env.example` to `.env` and fill in the two values (step below).
4. `npm run dev`

## Connect Supabase
1. Create a project. In the SQL editor, run `supabase/schema.sql` once.
2. From the project's API settings, copy the project URL and the anon (publishable) key into `.env`.
   Never put the service_role or secret key in this project.
3. In Authentication settings, set the site URL and add redirect URLs for `/login` and `/reset-password`.
4. To use "Continue with Google", enable the Google provider and add your Google OAuth client.
5. For real sign-up volume, set Brevo as the custom SMTP sender.
6. Sign up on the site with your own email, then run in the SQL editor:
   `update public.profiles set role = 'main_admin' where email = 'YOUR_EMAIL';`

## Put it online (Cloudflare)
Build command `npm run build`, output folder `dist`. Add the two `VITE_` values as build variables.
Then add the custom domain `internships.gestalter.online`.

**Full setup, testing and launch steps are in `SETUP.md`.** Run all the SQL files listed there, not only `schema.sql`.
Database rule checks: `supabase/tests/run.sh`.
