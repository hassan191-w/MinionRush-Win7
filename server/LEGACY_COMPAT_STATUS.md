# Legacy Minion Rush server compatibility status

Target package: Despicable Me: Minion Rush 4.1.4.1 (Windows 8 APPX)

## Implemented on branch `feature/game-discord-races`

The server now mounts `src/legacy-compat.js` and exposes handlers for the discovered legacy paths:

- `POST /public/api_v10/scripts/general/sync_all.php`
- `POST /public/api_v10/scripts/multiplayer/start_race.php`
- `POST /public/api_v10/scripts/multiplayer/end_race.php`
- `POST /public/api_v10/scripts/time_attack/start_race.php`
- `POST /public/api_v10/scripts/time_attack/end_race.php`
- `POST /public/api_v10/post_score.php`
- `POST /public/api_v10/post_score_event.php`
- `POST /public/api_v10/post_score_map.php`

Handlers require the existing signed Discord session cookie. They preserve submitted save/race metadata and store score submissions. The score system is client-submitted and is not anti-cheat verified.

## Deliberately not implemented

These discovered routes return HTTP 501 instead of pretending to succeed:

- gadget pod and power-up inventory sync
- opening gadget pods
- gift claims
- time-limited event claims
- awards
- `social_player.php`

All purchase/billing endpoints and data are outside this project and must remain untouched.

## Important integration blockers

1. The executable contains hardcoded Gameloft and Facebook host references. The APPX has not been modified to route those hosts to the new server.
2. The game uses HTTPS. A hostname-only replacement will fail certificate validation unless the client trusts the replacement certificate or its networking is safely adapted.
3. The exact legacy request serialization, authentication fields, response envelope, and host-to-path mapping have not yet been confirmed with a running game capture. The adapter's JSON response envelope is provisional and is not certified as wire-compatible.
4. Discord OAuth currently creates the browser-based server session. The native Windows game has not yet been taught to consume that session or invoke Discord from its existing social-login entry point.
5. The APPX is not yet rebuilt or signed, and no playable-client integration test has been completed.

## Verification status

The routes are implemented as server code, but end-to-end compatibility with the original Windows client is unverified. Do not treat this branch as a finished replacement server for the game yet.
