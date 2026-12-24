# CIVITAS

**Your city. Your community. Your network.**

CIVITAS is a cross-platform community intelligence and city-coordination platform for web, iOS and Android.

> Under active development. Some modules are prototypes and public routing/geocoding services are intended for development and light testing.

## Workspace

- `apps/web` — React 19, Vite, TypeScript, MapLibre GL.
- `apps/api` — Node.js, Express, TypeScript, Socket.IO, Prisma.
- `apps/mobile` — Expo and React Native.
- `packages/shared` — shared domain types.
- `packages/validation` — shared Zod validation schemas.

## Requirements

- Node.js **20.19+** (Node 22 LTS recommended)
- pnpm **10.12.1**
- Docker Desktop with Compose (for local PostgreSQL)
- VS Code (recommended)

## First-time setup (Windows / PowerShell)

Run commands from the repository root, `D:\Projects\CIVITAS` or your own clone directory.

1. Install Node.js 22 LTS and pnpm 10.12.1.
2. Open the repository folder in VS Code.
3. Install dependencies:

   ```powershell
   corepack enable
   corepack prepare pnpm@10.12.1 --activate
   pnpm install
   ```

4. Create your local environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

   Keep `.env` local. Never commit real secrets or production credentials.

5. Start PostgreSQL:

   ```powershell
   docker compose up -d postgres
   docker compose ps
   ```

   The default local database is `civitas`, user `postgres`, password `postgres`, port `5432`. Change these values in your local `.env` and Compose configuration together if you need different credentials.

6. Generate Prisma Client and apply all migrations:

   ```powershell
   pnpm db:generate
   pnpm db:migrate
   ```

7. Start the API and web app:

   ```powershell
   pnpm dev
   ```

8. Open **http://localhost:5173**. The API health endpoint is **http://localhost:4000/api/health**.

## Daily development

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start web + API together |
| `pnpm dev:web` | Start only the Vite web app |
| `pnpm dev:api` | Start only the Express API |
| `pnpm dev:mobile` | Start Expo |
| `pnpm typecheck` | Typecheck all workspaces |
| `pnpm build` | Build API and web |
| `pnpm db:generate` | Regenerate Prisma Client |
| `pnpm db:migrate` | Create/apply a development migration |
| `pnpm db:deploy` | Apply committed migrations in deployment/CI |

Stop dev servers with Ctrl+C. Keep Docker running while using database-backed features.

## Native mobile app (iOS + Android)

The Expo app uses the same Express API and PostgreSQL data as the web client.

1. Create the mobile environment file:

   ```powershell
   Copy-Item apps/mobile/.env.example apps/mobile/.env
   ```

2. Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env`:
   - iOS Simulator: `http://localhost:4000/api`
   - Android Emulator: `http://10.0.2.2:4000/api`
   - Physical iPhone / Android: `http://YOUR_COMPUTER_LAN_IP:4000/api` (phone and computer must use the same Wi-Fi network).

3. Start PostgreSQL in Docker and start the API from the repository root:

   ```powershell
   pnpm dev:api
   ```

4. Start Expo in another terminal:

   ```powershell
   pnpm dev:mobile
   ```

   Scan the QR code with Expo Go where supported, or run an Android development build with `pnpm --filter @civitas/mobile android`.

5. iOS Simulator builds require macOS and Xcode. From Windows, use EAS Build for cloud iOS builds; an Apple Developer account is required for App Store/TestFlight distribution.

For custom Android development/production builds, configure `GOOGLE_MAPS_API_KEY` as an environment variable for the Expo config. Restrict the key to the Android Maps SDK and your app package/signing certificates. Expo Go uses its own native configuration; iOS uses Apple Maps by default.

Native authentication uses revocable database-backed session tokens stored with Expo SecureStore. The API continues to use HTTP-only cookies for the web client. Foreground location is requested only when the user opens the map or explicitly enables meetup sharing. Background location is not enabled.
## VS Code

The repository includes recommended extensions, workspace settings and tasks under `.vscode/`. Open the Command Palette and run **Tasks: Run Task** to access the CIVITAS setup, database, dev-server, typecheck and build tasks.

## Environment variables

The root `.env.example` is the template. The web app reads `VITE_API_URL` (default `http://localhost:4000/api`). The API uses `PORT`, `WEB_ORIGIN`, `DATABASE_URL`, and cookie settings. Mobile development uses `EXPO_PUBLIC_API_URL`; on a physical phone, replace localhost with your computer's LAN IP address and ensure both devices are on the same network.

For trusted trip links in a deployed environment, set `WEB_PUBLIC_URL` to the public web origin. Configure `ROUTING_FOOT_URL` and `ROUTING_DRIVING_URL` to a routing provider suitable for your traffic. Do not use placeholder secrets in production. Use HTTPS and secure cookie settings in production.

## Features currently represented in the codebase

- Account signup/login with HTTP-only session cookies.
- Editable user profile and interests.
- Community creation, membership and public posts.
- Explore map with OpenStreetMap search and browser GPS controls.
- Private meetups with invite-code joining.
- Opt-in, meetup-member-only location sharing and nearby participant radar.
- Walking/driving route lookup, ETA and arrival check-ins.
- In-app safety alerts, SOS notifications to meetup participants, and revocable, expiring trusted-contact trip links.

**Safety limitations:** Location sharing is opt-in and limited to meetup participants. Trusted links are bearer links and should only be shared with trusted contacts. SOS alerts do not contact emergency services. GPS requires HTTPS or localhost. Do not treat a prototype as an emergency-response service.

## Maps and external services

The web maps use MapLibre GL JS and OpenStreetMap raster tiles. Place search uses the public Nominatim service through the API. No Mapbox token is required. Public OSM tile, Nominatim and community routing endpoints have usage limits and are not a production SLA. Review the [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/), [tile policy](https://operations.osmfoundation.org/policies/tiles/) and select suitable providers before public launch.

## Database migrations

Migrations are committed under `apps/api/prisma/migrations`. A fresh database must apply the baseline migration before feature migrations. For local development use `pnpm db:migrate`; in CI/deployment use `pnpm db:deploy`. Never delete a migration that has already been applied to a shared database.

## Troubleshooting

- **Failed to fetch:** confirm both Vite and API terminals are running; open `http://localhost:4000/api/health`; verify `WEB_ORIGIN=http://localhost:5173`.
- **Database connection refused:** run `docker compose up -d postgres`, then `docker compose ps`.
- **Prisma Client/schema mismatch:** run `pnpm db:generate` after installing dependencies or changing the Prisma schema.
- **Migration error on a fresh clone:** run `pnpm db:migrate`; confirm the baseline migration exists under `apps/api/prisma/migrations`.
- **Port already in use:** stop the previous dev server or change the port and update `WEB_ORIGIN` / `VITE_API_URL` consistently.
- **GPS unavailable:** grant browser location permission and use localhost or HTTPS.

## CI

GitHub Actions installs workspace dependencies, generates Prisma Client, applies migrations to a PostgreSQL service, typechecks all workspaces and builds API + web. The repository currently does not commit a pnpm lockfile, so CI uses `pnpm install --no-frozen-lockfile`; add and commit `pnpm-lock.yaml` to make installs fully reproducible.
