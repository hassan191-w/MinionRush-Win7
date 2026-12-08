# Minion Rush 4.1.4.1 — Original Network Protocol Inventory

Source inspected: `GAMELOFTSA.DespicableMeMinionRush_4.1.4.1_x86__0pp20fcewvvtj.Appx`
Executable: `DespicableMe_w8.exe` (x86 PE, 19,684,352 bytes)
Config: `Data/snsconfig.json`
Inspection method: static string extraction from the original executable and direct reading of the packaged config. This is an inventory, not proof that each endpoint is reachable or fully understood.

## Confirmed legacy game-service routes

The executable contains these literal route strings:

- `public/api_v10/scripts/general/sync_all.php`
- `public/api_v10/scripts/multiplayer/start_race.php`
- `public/api_v10/scripts/multiplayer/end_race.php`
- `public/api_v10/scripts/time_attack/start_race.php`
- `public/api_v10/scripts/time_attack/end_race.php`
- `public/api_v10/scripts/server_inventory/gadget_pods_sync.php`
- `public/api_v10/scripts/server_inventory/powerups_sync.php`
- `public/api_v10/scripts/gadget_pods/open_gadget_pod.php`
- `public/api_v10/scripts/tle/claim_tle.php`
- `public/api_v10/scripts/gifts/claim_gift.php`
- `public/api_v10/scripts/ad_rewards/claim.php`
- `public/api_v10/awards_script.php`
- `public/api_v10/post_score.php`
- `public/api_v10/post_score_event.php`
- `public/api_v10/post_score_map.php`

## Multiplayer fields and save-sync identifiers

Nearby executable strings identify these multiplayer request/response fields:

- Race start: `items`, `themes_info`, `lane`, `ghosts`, `theme_name`, `length`
- Race finish: `client_race_id`, `theme`, `theme_version`, `ghost_version`, `seed`, `ghost_data`, `custom_attributes`, `avatar_url`, `race_id`, `keep_winning_streak`, `winning_streak`, `max_winning_streak`, `old_score`, `position_score`, `streak_score`, `new_score`
- Sync: `sync_key`, `Request`, `POST`, `code`, `exception_description`, `metadata`
- Per-subsystem sync keys: `powerups_sync_key`, `gadget_pods_sync_key`, `multiplayer_sync_key`
- Sync operations: `powerups_partial_sync`, `powerups_full_sync`, `gadget_pods_partial_sync`, `gadget_pods_full_sync`, `multiplayer_partial_sync`, `multiplayer_full_sync`

The executable also contains cloud-save worker labels `GetCloudSaves Thread`, `UploadSaveToDedicated Thread`, `RestoreDedicatedGameSave Thread`, and storage identifiers `storage`, `destination_file`, `glsl_game_dedicated_slot.dat`.

## Service hosts found in the executable

- `201205igp.gameloft.com` (literal URL includes HTTP and HTTPS)
- `gameoptions.gameloft.com`
- `gameoptions-staging.gameloft.com`
- `eve.gameloft.com`
- `ingameads.gameloft.com`
- `iap.gameloft.com`
- `secure.gameloft.com`
- `etsv2-beta.gameloft.com`
- `interstatic01.gameloft.com`

Other embedded URLs include Facebook Graph endpoints `/me/`, `/me/scores`, and `/me/achievements`.

## Login configuration from Data/snsconfig.json

For `Windows8`, the packaged config enables Facebook with app ID `134079133419718` and game extension `dme2`, and sets `XboxLIVE: 1`. The file also contains Facebook settings for Windows Phone and mobile platforms. This config does not define a Discord provider.

## Scope protection

Do not alter Microsoft Store / IAP / purchase routes or `in-app-purchase_w8.1.xml`. The requested migration scope is account identity, game save/sync, multiplayer races, leaderboards, and (only if separately approved) advertising. The presence of a route string does not establish its request schema.

## Next implementation requirements

1. Capture or derive exact HTTP method, headers, query/form fields, payload encoding, authentication token format, and success/error response examples for each in-scope route.
2. Implement compatibility endpoints under the same `/public/api_v10/...` paths on the new server, initially for read-only health/profile/sync probes.
3. Add a client-side endpoint/base-host override only after confirming how the executable builds URLs and handles TLS/certificates.
4. Bridge the existing Facebook login action to Discord through the existing login UI; do not add new UI controls.
5. Validate save round-trip and multiplayer matchmaking/start/finish against the original game's expected schema.
6. Keep IAP/store hosts and files untouched.

## Important limitation

The current backend's `/api/save`, `/api/races`, and Discord OAuth routes are a new REST API. They are not yet wire-compatible with these legacy PHP-style game routes. Repointing the executable at the current API alone will not make the game work.
