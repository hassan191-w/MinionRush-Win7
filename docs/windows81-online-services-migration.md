# Windows 8.1 Online Services Migration — Verified Plan

## Target

Keep the original Minion Rush 4.1.4.1 x86 APPX application model and original in-game UI. Replace only the legacy online identity/game-service integrations with an independently operated community backend. Keep the Microsoft Store/IAP UI assets and metadata present, but disable purchase execution in the modified community build. Do not bypass Microsoft Store entitlement checks or claim an official Microsoft publisher identity.

## Evidence inspected from the uploaded APPX

- Package: `GAMELOFTSA.DespicableMeMinionRush_4.1.4.1_x86__0pp20fcewvvtj.Appx`
- Manifest identity: `GAMELOFTSA.DespicableMeMinionRush`
- Publisher in the original manifest: `CN=8095E365-A86D-47AD-A26E-7F762D481982`
- Version: `4.1.4.1`
- Architecture: `x86`
- Manifest declares `internetClientServer`.
- Manifest registers the protocol `xboxliveapp-1195775863`; no Discord/custom game callback protocol was found in the inspected manifest.
- `Data/snsconfig.json` enables Facebook and XboxLIVE for Windows8. It contains no Discord provider.
- The package includes `Facebook.dll`, `FacebookRuntimeComponent.winmd`, `WCPToolkit.dll`, `WCPToolkit.winmd`, and `InAppPurchaseComponentW8.dll`.
- The separate purchase metadata file is `in-app-purchase_w8.1.xml`. It and `Data/InAppProxyData.xml` are out of scope for server migration and must not be modified as a shortcut to licensing or payment behavior.

## Confirmed legacy service strings

The executable contains these route strings:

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

The executable also contains the service hosts `201205igp.gameloft.com`, `gameoptions.gameloft.com`, `eve.gameloft.com`, `ingameads.gameloft.com`, `secure.gameloft.com`, `etsv2-beta.gameloft.com`, and `interstatic01.gameloft.com`, among others. Literal strings do not establish which host/path is used for every request.

## Confirmed field and subsystem identifiers

- Multiplayer start fields: `items`, `themes_info`, `lane`, `ghosts`, `theme_name`, `length`.
- Multiplayer finish fields include `client_race_id`, `theme`, `theme_version`, `ghost_version`, `seed`, `ghost_data`, `custom_attributes`, `avatar_url`, `race_id`, `keep_winning_streak`, `winning_streak`, `max_winning_streak`, `old_score`, `position_score`, `streak_score`, `new_score`.
- Sync identifiers include `sync_key`, `powerups_sync_key`, `gadget_pods_sync_key`, `multiplayer_sync_key`, and operations `powerups_partial_sync`, `powerups_full_sync`, `gadget_pods_partial_sync`, `gadget_pods_full_sync`, `multiplayer_partial_sync`, `multiplayer_full_sync`.
- Cloud-save worker labels include `GetCloudSaves Thread`, `UploadSaveToDedicated Thread`, `RestoreDedicatedGameSave Thread`; storage identifier `glsl_game_dedicated_slot.dat`.

## Discord game-login bridge added on the integration branch

The backend now has a preliminary browser-to-native handoff:

1. Open `/api/auth/discord?client=game` from the existing game login action.
2. Complete Discord OAuth in the browser. OAuth state is validated using the HttpOnly state cookie.
3. The callback creates a random one-time ticket (stored only as a SHA-256 hash) with a two-minute expiry and redirects to `minionrush://auth?ticket=...`.
4. The native client must POST JSON `{"ticket":"..."}` to `/api/game/session/exchange`.
5. The exchange consumes the ticket once and returns a random 14-day game bearer token. Only its SHA-256 hash is stored.
6. The game can use `Authorization: Bearer <token>` on authenticated API requests, including the existing API and legacy compatibility routes.

Configuration: set `GAME_CALLBACK_URI=minionrush://auth` (or the exact registered app protocol). The modified APPX manifest must register the matching protocol name before this flow can return to the app. The client must implement the ticket exchange and securely retain the game token. Neither client integration nor manifest registration is complete yet.

## Current backend limitations

- Discord OAuth supports both a web cookie session (`mr_session`) and a preliminary game flow that issues a short-lived one-time ticket, redirects to `minionrush://auth`, and exchanges the ticket for a bearer token.
- Authenticated API and legacy compatibility routes accept a game bearer token as well as the web cookie. The native APPX still does not implement the callback, ticket exchange, or bearer-token storage/use.
- The compatibility endpoints currently return a placeholder JSON envelope. The original game's exact form encoding, headers, authentication fields, response envelope, error codes, and TLS behavior are not yet established.
- Existing legacy inventory, gift, TLE, and awards endpoints intentionally return HTTP 501.
- Existing race compatibility code is a prototype and does not establish real matchmaking or event semantics.
- No verified resource manifest/download endpoint or ad-provider integration exists yet.
- Existing local JSON persistence is an MVP, not production multi-user infrastructure.

## Required implementation sequence

1. **Client protocol discovery:** inspect the URL construction and request serialization in the executable and collect safe request-shape observations from a client configured for a controlled test endpoint. Never log credentials, tokens, cookies, save contents, or personal data.
2. **Discord-to-game authentication bridge:** preserve the existing Facebook login control, open Discord OAuth, then return a short-lived one-time code through an explicitly registered app protocol. Exchange that code for a revocable game bearer token. Do not reuse Discord OAuth access tokens as game tokens and do not impersonate Facebook IDs.
3. **Cloud save:** identify the original save payload and response envelope; implement authenticated upload, fetch, conflict/version handling, and a clear no-save state.
4. **Races and events:** map start/finish, time attack, TLE/event schedules, event scores, and rewards separately. Do not report client-submitted scores as anti-cheat verified.
5. **Resources:** identify original manifest/config/resource requests, versioning, hashes, and expected compression before implementing CDN-compatible downloads.
6. **Advertising:** implement only a separately configured ad provider or clearly disclosed house-ad service, plus server-validated reward receipts. Do not fake third-party ad impressions.
7. **Store:** leave purchase metadata and Store components untouched. Disable purchase execution through a clearly isolated client-side feature gate; keep catalog display only if it can operate without purchase/entitlement calls. Do not forge licenses or bypass entitlement verification.
8. **APPX signing and installation:** rebuild and sign with a development certificate controlled by the project, install/trust that certificate on test devices, and test package identity/dependencies on Windows 8.1. A self-signed certificate is not a Microsoft Store publisher certificate and does not grant Store entitlements.

## Acceptance tests

- Install and launch the signed x86 APPX on a clean Windows 8.1 test environment.
- Complete Discord sign-in from the existing login UI and return to the running app.
- Confirm an account with no cloud save displays a no-save state; upload then restore a real save round-trip.
- Load event metadata and verify event availability, timers, score submission, and reward claiming.
- Complete a multiplayer/time-attack round with two test accounts and verify each result independently.
- Download a versioned resource and verify its SHA-256 before use.
- Verify ad reward claims require a valid server-issued receipt.
- Confirm Store/catalog display does not permit or initiate purchases.
- Confirm no original Gameloft service host is required for the migrated online features.
- Confirm certificate trust, package identity, and dependencies on Windows 8.1.

## Safety and scope rules

- Preserve the original in-game UI; no new buttons unless a blocker makes a callback mechanism impossible.
- Do not modify purchase metadata or implement free/unauthorized purchases.
- Do not claim compatibility until an end-to-end test passes.
- Keep all secrets in environment variables; never commit `.env`, OAuth secrets, cookies, or player saves.


## Owned-server service directory (added)

The backend now exposes `GET /api/game/config`. It publishes the configured public origin and concrete URLs for the account, game-ticket exchange, cloud-save, leaderboard, regular-race, and time-attack routes. It also publishes the server-managed event feed. Matchmaking, score verification, resource hosting, and advertising remain unavailable until implemented and tested. This endpoint is a service directory; it does not automatically rewrite the APPX executable or make the original client consume these URLs.

### Hosting address

The current development arrangement previously used the Termux API at `http://127.0.0.1:3000` with a Cloudflare Quick Tunnel. A `trycloudflare.com` Quick Tunnel hostname is temporary and is not a production server address. For a stable owned endpoint, use a domain controlled by the project and a named Cloudflare Tunnel (or a VPS with HTTPS), then set:

- `BASE_URL=https://<your-owned-domain>`
- `COOKIE_SECURE=true`
- `NODE_ENV=production`
- `SESSION_SECRET` to a newly generated random secret of at least 32 characters
- Discord application's OAuth redirect URL to `https://<your-owned-domain>/api/auth/discord/callback`
- `DISCORD_REDIRECT_URI` to that exact same callback URL

Keep `.env` private and never commit it. The phone can remain the origin server for testing, but it must stay powered, connected, and running; a named tunnel gives a stable hostname but does not make the phone itself highly available. For a public always-on service, deploy the backend and persistent database to an always-on host.

### Current service status

- Implemented API routes are published by `/api/game/config`.
- The Windows 8.1 APPX has not yet been changed to fetch this directory or use the returned URLs.
- The legacy client request format and response envelope are not yet verified, so the listed legacy paths are provisional compatibility endpoints.
- A public `GET /api/events` feed is available and reads operator-managed entries from `store.events`; the original game client is not yet wired to consume it. Resource/CDN delivery, ad serving, and real matchmaking remain unavailable.
- The JSON file store is development-grade. Use durable database storage and backups before inviting real players.


## Event feed and display-only store update

- `GET /api/events` returns configured event records, server time, and an `upcoming` or `active` status based on each event's `startsAt` and `endsAt` fields. Expired events are omitted.
- Operators populate the `events` array in the server's persistent JSON data file. An empty array means no events are currently configured.
- `/api/game/config` now advertises the event feed URL and marks the catalog as display-only with purchases disabled.
- This is a backend feed, not proof that the original APPX renders events. The native game client still needs to request the feed and map its data into the original event UI.
