# Architecture overview

Web and native clients use a versioned API. The API owns authentication, authorization, validation and persistence. PostgreSQL is the source of truth. Socket.IO is reserved for authenticated realtime events; room membership must be authorized server-side. Mapbox client tokens should be scope- and origin-restricted; secrets remain server-side.

Share domain types, validation and business rules, while keeping platform navigation and UI native. Expo development builds are required for native modules not supported by Expo Go.

Privacy: request location in context; live sharing is off by default, time-limited and revocable; never expose exact user coordinates in public feeds; enforce ownership, membership and role checks on the server.

Initial endpoints: `GET /api/health` and `GET /api/v1`. Domain routes will be introduced with persistence, authorization and tests rather than placeholders.
