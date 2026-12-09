# Legacy Minion Rush server compatibility status

Target package: Despicable Me: Minion Rush 4.1.4.1 (Windows 8 APPX)

## Implemented on branch `integration/windows81-online-services`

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

## Multiplayer queue and client polling contract

The community race API now advertises a 10-second matchmaking window. If fewer than four human players join before the window ends, the server fills the remaining seats with explicitly labeled NPC placeholders. Time Attack is not filled with bots.

Authenticated clients can poll:

- `GET /api/races/:id` — returns race status, matchmaking status, players, bot identities, results, and winner.
- `GET /api/races?status=open` — lists open races.

The race representation includes `matchmaking.status` (`waiting` or `ready`), `matchmaking.expiresAt`, `matchmaking.botCount`, `players[].isBot`, `bots[]`, and `results[].isBot`.

NPC finish scores are currently server-generated placeholders derived from the human-submitted score. They are not simulated gameplay and must not be presented as real human competitors. Bot scores are excluded from the real-player leaderboard.

This polling contract is available to a modified client; the original APPX has not yet been wired to call it.


## Protocol evidence review (2026-12-09)

The read-only inspection inventory for the 4.1.4.1 Windows APPX confirms the PHP-style route strings and nearby field-name strings listed above. The Windows `snsconfig.json` confirms Facebook and Xbox Live providers; it does not define Discord or a replacement-server protocol. The packaged `InAppProxyData.xml` is Microsoft Store listing/license/product metadata, not a game API schema.

### What is evidenced
- The executable contains the listed `/public/api_v10/...` route strings.
- Multiplayer start field-name strings include `items`, `themes_info`, `lane`, `ghosts`, `theme_name`, and `length`.
- Multiplayer finish field-name strings include `client_race_id`, `theme`, `theme_version`, `ghost_version`, `seed`, `ghost_data`, `custom_attributes`, `avatar_url`, `race_id`, `winning_streak`, `max_winning_streak`, `old_score`, `position_score`, `streak_score`, and `new_score`.
- Sync-related strings include `sync_key`, `powerups_sync_key`, `gadget_pods_sync_key`, `multiplayer_sync_key`, and the partial/full sync operation labels.
- Cloud-save strings include `GetCloudSaves Thread`, `UploadSaveToDedicated Thread`, `RestoreDedicatedGameSave Thread`, and `glsl_game_dedicated_slot.dat`.

### What is not yet evidenced
The static inventory does **not** prove the HTTP method for every route, exact host-to-path mapping, request content type, URL encoding, multipart/binary framing, field nesting, authentication/signature scheme, compression, response JSON/XML/binary schema, status-code handling, or required response headers. Nearby strings alone do not establish a valid request or response example.

### Current adapter behavior
The current adapter accepts parsed JSON or URL-encoded form bodies (the server has JSON and URL-encoded parsers), and returns provisional JSON envelopes. These are compatibility placeholders, not a confirmed match for the original client. The optional `LEGACY_PROTOCOL_LOG=true` observer now records request method/path, content type, Accept header, content length, field names, query-key names, and response status/content type/length/timing. It deliberately never logs body values, cookies, authorization headers, or response bodies.

### Evidence needed to finish wire compatibility
Capture at least one real request and response pair for each required flow (initial sync, multiplayer start, multiplayer finish, time-attack start/finish, and score post) from a running copy of the game. Preserve raw headers and body bytes in a private test capture, redact credentials and player data before sharing, and compare the exact response body and headers. Until that capture exists, do not change the adapter to a guessed schema or claim the original APPX can communicate with it.
