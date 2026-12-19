# Perfionix AI Training Program Website

Full-stack Next.js (App Router) + Three.js/R3F + GSAP/Lenis + MongoDB application built to the **PRD – AI Training Program Website**.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Fill in `DATABASE_URL`, `ADMIN_JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, Cloudinary credentials (`CLOUDINARY_*`), and program placeholders (`NEXT_PUBLIC_PROGRAM_*`, `NEXT_PUBLIC_PAYMENT_QR_URL`, `NEXT_PUBLIC_SOCIAL_*`).

3. Seed the initial Admin account:
   ```bash
   npm run seed-admin
   ```

4. Check the database connection (optional, read-only):
   ```bash
   npm run db:check
   ```

## Database

Only `DATABASE_URL` is needed, for example `mongodb://localhost:27017/perfionix_ai`. A standalone
server and a replica set both work. Collections and indexes are created automatically on first use.

- Query through `db` from `@/lib/db`; collections, fields and relations are in `src/lib/db/schema.ts`.
- `db.$transaction` uses a real transaction on a replica set. On a standalone server it runs one
  at a time and reverts its writes on error, but a crash midway can leave partial data, and the
  one-at-a-time guarantee covers a single app process. Use a replica set if you run several.

## One-time copy from Neon PostgreSQL

Set `SOURCE_POSTGRES_URL` and `TARGET_MONGO_URL` in `.env`, stop the app, then run
`npx tsx scripts/migrate-postgres-to-mongodb.ts` (dry run), followed by the `--backup`,
`--migrate` (add `--replace` to clear the target first) and `--verify` options.

## Run

- Development server:
  ```bash
  npm run dev
  ```
- Production build & start:
  ```bash
  npm run build
  npm start
  ```

## Routes

- Public pages: `/`, `/about`, `/modules`, `/register`, `/contact`
- Admin panel: `/admin/login`, `/admin`, `/admin/students`, `/admin/payments`
