# Last Chamber

A lightweight React and PocketBase foundation for a two-player virtual Russian Roulette game.

## Current implementation

- Responsive public homepage with a plain-language tutorial and the 100 credit entry / 90% winner share rules.
- Account creation and login through PocketBase's `users` auth collection, with client validation and server-side field validation.
- Persistent virtual coin balances initialized to 1000 on signup or migrated existing accounts; client balance edits are ignored.
- PocketBase SDK auth-store persistence, session refresh on startup/tab return, expired or invalid session clearing, logout, and a protected `/rooms` route.
- Authenticated public room lobby with PocketBase listing, creation, joining, and an automatically started two-player table with realtime room state.
- Standalone Classic 1v1 game configuration and pure game transition rules in `frontend/src/game` and `backend/src`.
- A PocketBase migration that creates the minimal `users` auth collection with unique usernames and owner-only record view/update rules.

Entry fees, payouts, transfers, private room flows, disconnect recovery, and shot mechanics remain unimplemented. The client does not decide match outcomes.

## Requirements

- Node.js 20.19+ or 22.12+ for Vite 7.
- PocketBase v0.43.0 (documented API baseline) for authentication.
- The `users` and `rooms` collection migrations are in `backend/pb_migrations`; PocketBase applies them on `serve`.

Create `frontend/.env.local` with:

```env
VITE_POCKETBASE_URL=https://pb.example.com
```

If omitted, the development client uses `http://127.0.0.1:8090`.

## Development

```sh
cd frontend
npm ci
npm run dev
```

Place the PocketBase v0.43.0 executable in `backend/`, then run it there:

```sh
./pocketbase serve --http=127.0.0.1:8090 --dir=./pb_data
```

PocketBase applies the `pb_migrations` collection migration at startup. Complete PocketBase's initial superuser setup from its installer link or CLI. Configure allowed origins to include the frontend origin. For local work, the default development origin is `http://localhost:5173`.

## Production build and deployment

```sh
cd frontend
npm ci
npm run build
```

Publish `frontend/dist/` to any static web server or CDN. Configure SPA fallback to `index.html` if serving nested frontend routes in the future. Run PocketBase as a separate service behind HTTPS with persistent storage for its data directory and `pb_hooks`/`pb_migrations`. Set `VITE_POCKETBASE_URL` to the public PocketBase URL at build time and allow the deployed frontend origin in PocketBase CORS settings. Do not expose PocketBase superuser credentials to the frontend.

## Checks

```sh
cd frontend && npm run build
cd ../backend && npm test
```

The backend unit tests cover pure rules and migration shape. The room integration suite uses actual HTTP requests. Run it against a disposable PocketBase data directory, never your existing application database:

```sh
cd backend
mkdir -p ./pb_test_data
./pocketbase superuser create test-admin@example.test 'Use-A-Unique-Local-Password-42' --dir=./pb_test_data
./pocketbase serve --http=127.0.0.1:8090 --dir=./pb_test_data
```

In a second terminal:

```sh
cd backend
POCKETBASE_URL=http://127.0.0.1:8090 \\
POCKETBASE_SUPERUSER_EMAIL=test-admin@example.test \\
POCKETBASE_SUPERUSER_PASSWORD='Use-A-Unique-Local-Password-42' \\
npm run test:rooms
```

PocketBase applies migrations and loads `pb_hooks/rooms.pb.js` when serving. The script creates uniquely named users, authenticates them through the auth API, records only IDs returned for those users and its own rooms, then deletes those records using the disposable test superuser in a `finally` cleanup. The disposable data directory keeps existing records isolated. `POCKETBASE_URL` can target another test instance. The script uses Node's built-in `fetch` (Node 20+) and adds no dependencies. The integration suite has not been run successfully in the restricted environment because local socket binding is denied there.
