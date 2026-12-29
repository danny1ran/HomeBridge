# Open RabbitNest in Visual Studio Code

1. Extract this ZIP to a normal folder.
2. In VS Code, select File > Open Folder and choose RabbitNest (the folder containing package.json).
3. Install Node.js 22 and pnpm 11.25.0 if they are not already installed.
4. Open Terminal > New Terminal and run:

```sh
pnpm install
pnpm dev:client
```

Open the local URL printed in the terminal. This starts the interface with fictional sample rentals. No Supabase credentials are needed for this preview.

## Enable accounts and bookings

Follow README.md to create Supabase, run every file in supabase/migrations in order, and configure authentication redirects. Every file means all nineteen of them, from 001_homebridge.sql to 018_withdrawn_public.sql. The highest number is 018 and there are nineteen files because two of them are numbered 005: apply 005_notifications.sql and then 005_owner_ads.sql, and check that both ran, because a migration tool keyed on the number alone records one and skips the other. Stopping part way leaves a site that looks installed and then refuses ordinary work: without 003_coordinates.sql no listing can be saved, and without 005_owner_ads.sql no listing can be published. Copy .env.example to a new file named .env using VS Code, then fill in your project URL and public key.

Run `pnpm dev` to start both the frontend and backend. Never put a service-role key in a VITE_ variable.

## Main files

- client/src/public-pages.tsx: landing, browsing, and property pages
- client/src/styles.css: colors, fonts, and responsive styles
- client/src/motion.tsx: scroll and FAQ animations
- server/src/app.ts: API
- supabase/migrations/001_homebridge.sql: database setup

## Check and build

```sh
pnpm test
pnpm build
```

This package includes the latest Discover property-page correction. Dependencies and generated builds are omitted; pnpm install restores dependencies from the included lockfile. The included .openai/hosting.json belongs to the existing hosted RabbitNest site; it is not needed to run locally.
