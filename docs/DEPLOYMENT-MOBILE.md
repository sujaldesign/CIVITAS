# CIVITAS deployment and mobile setup

## Web + API

The web app calls `/api` on its own origin. `vercel.json` forwards those requests to the Render service at `https://civitas-api.onrender.com`. Do not set `VITE_API_URL` on Vercel unless the API host changes.

1. In Render, choose **New → Blueprint** and connect this repository.
2. Select branch `fix/civitas-api-deployment-mobile` and apply `render.yaml`.
3. Create a PostgreSQL database with a provider such as Neon. Copy its pooled connection string (with SSL enabled) into the Render service's `DATABASE_URL` secret. Never commit this value.
4. Ensure the Render web service is named `civitas-api` so its public hostname is `https://civitas-api.onrender.com`. If Render assigns a different hostname, update the destination in `vercel.json` and the mobile API URL in `apps/mobile/App.tsx`.
5. Wait for the Render health check `/api/health` to pass. The service start command runs Prisma migrations before starting the API.
6. Deploy the web project from this branch on Vercel. The same-origin rewrite avoids browser CORS and cross-site cookie issues.
7. In Vercel Project Settings → Deployment Protection, make sure the domain you share with users is not behind team SSO. Use a production/custom domain for public access.

Render free web services can sleep when idle; the first request after inactivity may take a while. The API needs a persistent PostgreSQL connection string. The Blueprint intentionally leaves `DATABASE_URL` unset so a database secret is not committed.

## Mobile app (Expo)

The mobile app defaults to `https://civitas-api.onrender.com/api`; it also accepts `EXPO_PUBLIC_API_URL` to override the API base.

1. Install dependencies from the repository root: `pnpm install`.
2. Start Expo: `pnpm dev:mobile`.
3. Install **Expo Go** on your iPhone or Android phone and scan the QR code shown by Expo. Your computer and phone should be on the same Wi-Fi network.
4. For a standalone app build, configure EAS Build and run an iOS or Android build after the API is publicly reachable.

Location sharing requires HTTPS (provided by the hosted API) and user permission. It is opt-in and can be switched off in the meetup.

## Local development

For local web + API development, set `VITE_API_URL=http://localhost:4000/api` in the root `.env`. For mobile on a physical device, set `EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:4000/api` (not localhost), and keep the phone and computer on the same Wi-Fi network.
