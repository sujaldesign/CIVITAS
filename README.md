# CIVITAS

NOTE: Under Development⚠️⚠️⚠️

**Your city. Your community. Your network.**

CIVITAS is a cross-platform community intelligence and city-coordination platform for web, iOS and Android.

## Modules
- Community Home: local updates and announcements.
- Explore: discover posts, events and public resources on a map.
- Community: local groups and discussions.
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

The API exposes authentication, profiles, community feeds and private meetup endpoints. Meetup features include invite-code joining, opt-in live location, member-only nearby radar, walking/driving routes, arrival check-ins, SOS/safety alerts and revocable trusted-contact trip links. Authentication uses an HTTP-only session cookie and PostgreSQL-backed sessions.

### Database setup
1. Start PostgreSQL: `docker compose up -d postgres`.
2. Copy `.env.example` to the repository root as `.env`.
3. Install dependencies: `pnpm install`.
4. Generate Prisma Client: `pnpm --filter @civitas/api db:generate`.
5. Apply the database schema: `pnpm --filter @civitas/api db:migrate`.
6. Start the API and web client: `pnpm dev`.

The web client reads `VITE_API_URL` (default `http://localhost:4000/api`) and includes credentials for the HTTP-only session cookie. Profile editing, community membership, place search and meetup coordination are backed by PostgreSQL. After adding the meetup migration, run `pnpm --filter @civitas/api db:generate` and `pnpm --filter @civitas/api db:migrate`. Set `WEB_PUBLIC_URL` to the externally reachable web origin in deployed environments so trusted-contact links open the public trip page. Trusted-contact links expire after the requested window (2 hours in the current UI) and can be revoked. `ROUTING_FOOT_URL` and `ROUTING_DRIVING_URL` can be set to a routing provider with production service guarantees; the defaults are community-operated endpoints intended for development and light testing.

### Maps (MapLibre + OpenStreetMap)
The web Explore map uses MapLibre GL JS to render OpenStreetMap raster tiles. Place search is proxied through the API using the OpenStreetMap Nominatim service; the browser does not need a mapping access token.

- No Mapbox account or Mapbox environment variables are required.
- Keep visible OpenStreetMap attribution in the map.
- The public OSM tile service and public Nominatim endpoint have usage policies and capacity limits. They are suitable for development and light testing, not an unrestricted high-traffic production service. Before public launch, select a compliant commercial OSM tile/geocoding provider or operate infrastructure with appropriate capacity.
- Nominatim usage policy: https://operations.osmfoundation.org/policies/nominatim/
- OSM tile usage policy: https://operations.osmfoundation.org/policies/tiles/
- MapLibre documentation: https://maplibre.org/maplibre-gl-js/docs/

Explore starts centered on Pune; browser location is requested only after a user presses “Use my location” and is not sent to CIVITAS. Location sharing must remain opt-in, time-limited and revocable.

## Roadmap
1. Foundation and navigation. 2. PostgreSQL, Prisma and secure auth. 3. Community feed, profiles and groups. 4. MapLibre and OpenStreetMap discovery plus meetup navigation, live radar and safety check-ins. 5. Realtime messaging and events. 6. Help, lost & found and moderation. 7. Testing and releases.

CIVITAS is a distinct implementation. Any third-party code reused later must retain its license and attribution.

Meetup routing and live-location sharing are in active development; location remains opt-in and meetup-scoped.
