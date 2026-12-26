# FloodLens Setup Guide (Gemini, Supabase & Vercel)

This guide connects **real Gemini Vision**, **Supabase (Postgres + Storage)**, and **Vercel** so FloodLens runs in production with zero Mock AI.

> **Safety rule:** In production (`NODE_ENV === "production"`), **Mock AI is permanently disabled** and missing `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, or `DEVICE_HMAC_SECRET` returns HTTP `503`. Never commit `.env.local`.

---

## 1. Create a Gemini API Key (Free Tier)

1. Open [Google AI Studio](https://aistudio.google.com/apikey) and sign in.
2. Click **Create API key** → choose or create a Google Cloud project → copy the key.
3. Save it for `.env.local` and Vercel:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-2.5-flash
   ```
4. Never prefix with `NEXT_PUBLIC_`. This key is only ever read inside Next.js server routes (`src/lib/gemini.ts`).

---

## 2. Create a Supabase Project (Free Tier)

1. Open [Supabase Dashboard](https://supabase.com/dashboard) → **New project**.
2. Choose region **South Asia (Mumbai / ap-south-1)** for lowest latency in India.
3. Save your database password safely.
4. Once provisioned, go to **SQL Editor** → **New query**.
5. Copy the entire contents of [`supabase/schema.sql`](./supabase/schema.sql) into the editor and click **Run**.
   This creates:
   - `public.reports` (active flood reports, `expires_at = NULL` for never-expiring Demo pins)
   - `public.report_votes` (Phase 2 deduplicated crowd verification)
   - `public.rate_limits` + `check_and_increment_rate_limit()` RPC (atomic serverless rate limiting)
   - **Strict RLS lockdown**: `anon` and `authenticated` have ZERO direct table access; all DB reads/writes run exclusively through Next.js API routes using `SUPABASE_SERVICE_ROLE_KEY`
   - Public-read-only Storage bucket `flood-photos` (1 MB max, JPEG/PNG/WebP only; uploads only via server)
6. Go to **Project Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **service_role (secret)** key → `SUPABASE_SERVICE_ROLE_KEY` (server-only, never `NEXT_PUBLIC_`)

---

## 3. Generate a Secret for Device/IP Hashing

Run locally:
```bash
openssl rand -hex 32
```
Save the output as `DEVICE_HMAC_SECRET`.

---

## 4. Configure `.env.local` (Local Testing with Live Services)

Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
Fill in:
```env
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-2.5-flash
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
SUPABASE_STORAGE_BUCKET=flood-photos
DEVICE_HMAC_SECRET=...
```

Seed the 5 non-expiring **Delhi Demo pins** (including Minto Road underpass):
```bash
set -a && source .env.local && set +a && npm run seed
```
Verify locally with `npm run dev` — the `"Mock AI"` badge in the header should disappear immediately.

---

## 5. Deploy to Vercel (Free Tier)

1. Push the `floodlens` folder to a GitHub repository (confirm `git status` does NOT show `.env.local` or `.data/`).
2. Open [Vercel](https://vercel.com/new) and import that repository.
3. Add **Environment Variables** (Production & Preview):
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` (`gemini-2.5-flash`)
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_STORAGE_BUCKET` (`flood-photos`)
   - `DEVICE_HMAC_SECRET`
4. Click **Deploy**.
5. Smoke test on your deployed URL at mobile width (`390px`):
   - All 5 Delhi **Demo** pins (including **Minto Road underpass**) appear and never expire.
   - No `"Mock AI"` badge appears.
   - Upload a dry street photo → displays `"No flooding detected in this photo"`, no pin created.
   - Upload a flood photo → compresses `< 1 MB`, strips EXIF, shows Gemini analysis + deterministic score breakdown + `"Avoid entering floodwater"` + `112`.
