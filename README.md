# Popbooth

A browser photo booth: live camera preview, filters, countdown shots, a gallery of your takes, and one-tap download. Built with TanStack Start, React 19, Vite and Tailwind, deployed on Vercel.

## Run it locally
Requires Node.js 24+.

```bash
npm install
npm run dev        # http://localhost:8080
```

The app falls back to an in-browser PGLite database when `DATABASE_URL` isn't set, so no database is needed for local work.

## Scripts
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript
- `npm test` — script and library tests (Node test runner)
- `npm run build` — production build, then applies migrations if `DATABASE_URL` is set

CI runs lint, typecheck, tests and build on every push and PR to `main`.

## Where things live
- `src/components/photo-booth.tsx` — the booth UI
- `src/lib/booth/` — filters and booth helpers
- `src/lib/og/site.json` — share-card title and card settings
- `migrations/` — SQL migrations
