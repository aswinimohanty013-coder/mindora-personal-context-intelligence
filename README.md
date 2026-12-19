# Mindora — Personal Context Intelligence

Full-stack personal context intelligence app with a React + Vite + Three.js frontend, Express TypeScript API, WebAuthn passkeys, Scrypt authentication, and dual PostgreSQL / SQLite persistence.

## Local Development

```bash
npm install
npm run dev
```

- Frontend runs on `http://localhost:3000` (with `/api` proxied to `http://localhost:3001`).
- Backend runs on `http://localhost:3001` and automatically uses local SQLite WAL at `./data/mindora.db` unless `DATABASE_URL` is set.

## Deploying Full-Stack on Render (Recommended)

This repository includes `render.yaml` for deploying a single full-stack Node.js Web Service + PostgreSQL database on Render:

1. Create a **Blueprint** (or **Web Service** + **PostgreSQL**) on Render connected to this repository (leave **Root Directory** blank).
2. **Runtime:** Node (`>=22.13.0`, pinned via `.node-version` and `package.json`).
3. **Build Command:** `npm install && npm run build`
4. **Start Command:** `npm start`
5. **Environment Variables:**
   - `NODE_ENV=production`
   - `DATABASE_URL` (Render PostgreSQL connection string — tables are created automatically on startup)
   - `GEMINI_API_KEY` (optional, enables Gemini 2.5 Flash grounded synthesis; falls back to the local context engine if unset)
6. **Health Check Path:** `/api/health`

## Vercel / Split Hosting

- **All-in-one Vercel:** `vercel.json` + `api/index.ts` route `/api/*` requests to the Express backend; configure `DATABASE_URL` (e.g., Neon, Supabase, or Render Postgres) in Vercel Environment Variables.
- **Separate Frontend + Render Backend:** Set `VITE_API_BASE_URL` on the frontend build to your Render service URL, and set `ALLOWED_ORIGINS` on the Render backend to your frontend origin.
