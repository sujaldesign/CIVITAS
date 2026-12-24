# CIVITAS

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

The first API endpoints are `/api/health` and `/api/v1`. Auth, persistence, Mapbox and realtime product workflows are staged next. Never commit credentials, private keys or certificates. Location sharing must be opt-in, time-limited and revocable.

## Roadmap
1. Foundation and navigation. 2. PostgreSQL, Prisma and secure auth. 3. Community feed, profiles and groups. 4. Mapbox discovery. 5. Realtime messaging and events. 6. Help, lost & found and moderation. 7. Testing and releases.

CIVITAS is a distinct implementation. Any third-party code reused later must retain its license and attribution.
