# PocketBase hooks

This directory is reserved for PocketBase `*.pb.js` files. PocketBase embeds Goja: use plain JavaScript and PocketBase globals (`routerAdd`, `$app`, `$security`), not Node APIs, TypeScript, timers, or `crypto` imports. The tested pure rules live at `../src/game/engine.js`; adapters will be added after collection migrations are defined.

Secure bounded index selection should use rejection sampling over `$security.randomString`, never `Math.random`. Private bullet position belongs only in a server-only field/record that has no client API rule or realtime exposure.

Active-match disconnect state is stored in the locked `private_matches` collection. The server writes the expiration timestamp and validates reconnect/forfeit transitions transactionally. Room events contain only a `room_changed` signal; clients fetch the authorized safe room projection. Client countdowns are presentation only. PocketBase cron is minute-granularity; the registered job uses the supported JSVM `sleep()` helper for bounded one-second deadline checks and recovers matches after a restart. API reads also settle deadlines against server time.
