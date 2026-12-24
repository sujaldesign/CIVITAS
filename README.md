# CIVITAS

NOTE: Under Development⚠️⚠️⚠️

**Your city. Your community. Your network.**

CIVITAS is a cross-platform community intelligence and city-coordination platform for web, iOS and Android.

## Modules
- Community Home: local updates and announcements.
- Explore: discover posts, events and public resources on a map.
- Community: local groups and discussions.
- CIVITAS Meet: invite-only meetups with shared destination routing, opt-in live location, nearby participant radar and safety check-ins.
- Help Network: offer or request practical assistance.
- Messaging, Events, Lost & Found, Trust & Safety and moderation.

## Monorepo
- `apps/web` — React + Vite + TypeScript.
- `apps/mobile` — Expo + React Native for iOS and Android.
- `apps/api` — Node.js + Express + TypeScript + Socket.IO.
- `packages/shared` — shared domain types.
- `packages/validation` — shared Zod schemas.

## Requirements
Node.js 20.19+, pnpm 10+, Docker (optional local PostgreSQL), Expo tooling.

## Getting started
1. `pnpm install`
2. Copy `.env.example` to `.env` and configure local values.
3. `docker compose up -d postgres` (optional until database features are enabled).
4. `pnpm dev` starts API and web; `pnpm dev:mobile` starts Expo.

The API exposes `/api/health`, `/api/v1/auth/signup`, `/api/v1/auth/login`, `/api/v1/auth/logout`, `/api/v1/auth/me`, `/api/v1/profile`, `/api/v1/feed` and authenticated `/api/v1/meetups` endpoints. Authentication uses an HTTP-only session cookie and PostgreSQL-backed sessions.

### Database setup
1. Start PostgreSQL: `docker compose up -d postgres`.
2. Copy `.env.example` to the repository root as `.env`.
3. Install dependencies: `pnpm install`.
4. Generate Prisma Client: `pnpm --filter @civitas/api db:generate`.
5. Apply the database schema: `pnpm --filter @civitas/api db:migrate`.
6. Start the API and web client: `pnpm dev`.

The web client reads `VITE_API_URL` (default `http://localhost:4000/api`) and includes credentials for the HTTP-only session cookie. Profile editing, public feed posts, community creation/membership and OpenStreetMap place search are backed by PostgreSQL through the API. The feed is empty until members publish posts; no fabricated seed content is shown.

### Maps (MapLibre + OpenStreetMap)
The web Explore map uses MapLibre GL JS to render OpenStreetMap raster tiles. Place search is proxied through the API using the OpenStreetMap Nominatim service; the browser does not need a mapping access token.

- No Mapbox account or Mapbox environment variables are required.
- Keep visible OpenStreetMap attribution in the map.
- The public OSM tile service and public Nominatim endpoint have usage policies and capacity limits. They are suitable for development and light testing, not an unrestricted high-traffic production service. Before public launch, select a compliant commercial OSM tile/geocoding provider or operate infrastructure with appropriate capacity.
- Nominatim usage policy: https://operations.osmfoundation.org/policies/nominatim/
- OSM tile usage policy: https://operations.osmfoundation.org/policies/tiles/
- MapLibre documentation: https://maplibre.org/maplibre-gl-js/docs/

Explore starts centered on Pune; browser location is requested only after a user chooses a location action. CIVITAS Meet supports private positioning for directions without uploading coordinates, plus explicit group sharing that is revocable and expires after 90 seconds without updates. Exact coordinates are visible only to authenticated members of the same meetup. The nearby radar calculates distances on the client from the user’s private GPS fix. Safety check-ins and SOS alerts are scoped to meetup participants; an in-app SOS does not contact emergency services.

### CIVITAS Meet setup and usage
1. Apply the new meetup database migration with `pnpm --filter @civitas/api db:migrate` (then regenerate with `pnpm --filter @civitas/api db:generate` if needed).
2. Open **Meetup** in the web sidebar.
3. Create a meetup, click the map to pin its destination, then share the generated invite code privately.
4. Invitees sign in and join using the code. Participants can use **Locate me privately** for directions and nearby distances without sharing their position.
5. **Start sharing with group** explicitly publishes GPS updates to meetup members. **Stop sharing live location** revokes the share; stale shares expire after 90 seconds.
6. Use **I’m safe**, **I’ve arrived**, or **Send SOS to meetup** for group safety status.

Meetup route geometry, road distance and ETA currently use the public OSRM demo routing endpoint. It is for development and light testing only; use a managed routing service or self-hosted OSRM before production traffic. Live participant data refreshes every five seconds; push notifications and background mobile tracking are not included in this web milestone.

## Roadmap
1. Foundation and navigation. 2. PostgreSQL, Prisma and secure auth. 3. Community feed, profiles and groups. 4. MapLibre/OpenStreetMap discovery and CIVITAS Meet. 5. Realtime messaging and events. 6. Help, lost & found and moderation. 7. Testing and releases.

CIVITAS is a distinct implementation. Any third-party code reused later must retain its license and attribution.
