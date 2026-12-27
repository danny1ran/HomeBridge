# RabbitNest

RabbitNest helps students compare Ontario rentals and plan property viewings before they arrive. This folder contains the React and Vite frontend, Express API, and Supabase schema.

## Run locally

Use Node.js 22 or later and pnpm 11.25.0. Run these commands from the folder containing this README and the app's `package.json`.

```bash
pnpm install --frozen-lockfile
pnpm dev:client
```

Open the URL printed by Vite. With no environment file, the app opens in preview mode, with sample rentals and the viewing walkthrough.

```bash
pnpm test
pnpm build
```

## Enable accounts and live bookings

1. Create a Supabase project and apply [the initial migration](supabase/migrations/001_homebridge.sql) once to the new database. Then apply [the integrity migration](supabase/migrations/002_integrity.sql) and [the coordinates migration](supabase/migrations/003_coordinates.sql) once each, in that order.
2. In Supabase Auth URL configuration, set the Site URL to the deployed frontend and allow its `/dashboard` and `/reset-password` redirect URLs. Add the equivalent localhost URLs for local testing.
3. Copy [.env.example](.env.example) to `.env` and fill in the Supabase URL and public key for both the `VITE_SUPABASE_*` and server `SUPABASE_*` variables. Leave `VITE_API_URL` empty locally so Vite routes API requests to Express.
4. Run `pnpm dev` to start both the frontend and API. Test sign-up, email confirmation, sign-in, and password reset with a test account before enabling access for students. Configure a production SMTP provider in Supabase for sending account emails.

## Deploy

- Deploy the Express app using [render.yaml](render.yaml) or another Node.js host. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the project URL and public key. Set `FRONTEND_ORIGIN` to the frontend’s HTTPS origin. Verify that the API's `/api/health` endpoint responds successfully.
- In Vercel, set Root Directory to the folder containing this app's `package.json` and [vercel.json](vercel.json). Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the same Supabase project. Set `VITE_API_URL` to the HTTPS origin of the deployed Express API, without an `/api` suffix. Redeploy after changing frontend environment variables.
- Keep service-role keys in trusted server or seeding environments. Frontend variables prefixed with `VITE_` are public.
