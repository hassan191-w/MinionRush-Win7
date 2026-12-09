# Windows 8.1 game-client integration contract

This document describes the API that currently exists on the `integration/windows81-online-services` branch. It is an integration contract, not evidence that the original APPX has already been patched.

## 1. Discover the service

Request:

```http
GET /api/game/config
```

The response provides the public HTTPS origin and service URLs. The client must not hard-code a temporary tunnel hostname. Configure `BASE_URL` to the stable public HTTPS address before deployment.

The helper now exposes `CommunityApi.DiscoverServerOriginAsync`. It requests this directory over HTTPS, checks the service name and API version, requires the returned origin to remain HTTPS, and rejects a host/port mismatch before authentication. `SignInWithDiscordAsync` performs this discovery automatically. This hardens the helper's server selection; it does **not** wire the helper into the proprietary game executable.

## 2. Discord sign-in from the game

1. Open the `account.discord_login` URL from the config response in the system browser.
2. The server performs Discord OAuth2 with the `identify` scope.
3. For game sign-in, the server redirects to the registered `GAME_CALLBACK_URI`, currently defaulting to `minionrush://auth`, with a short-lived, one-use `ticket` query parameter.
4. The Windows app must register that URI scheme in its APPX manifest and handle protocol activation. The activation handler must extract the ticket without logging or persisting it.
5. Exchange the ticket:

```http
POST /api/game/session/exchange
Content-Type: application/json

{"ticket":"<one-time-ticket>"}
```

6. Keep the returned `access_token` in memory and send it as `Authorization: Bearer <access_token>`. Do not place it in URLs, logs, save files, or analytics.

The ticket expires after two minutes and can be exchanged once. The game token currently expires after 14 days. The server stores only a hash of each game token.

## 3. Cloud save

Authenticated requests:

- `GET /api/save` returns `hasSave`, `save`, and integrity warning metadata.
- `PUT /api/save` accepts `{"save":{...}}`, with a maximum serialized payload size of 128 KiB.

The client must preserve the complete original game-save object. Do not rename or flatten fields. Currency validation is inactive until the operator configures exact, verified dotted paths and legitimate ceilings in `SAVE_CURRENCY_LIMITS_JSON`.

A save-integrity response can return HTTP 422 for a warning, HTTP 423 when the save is locked after the warning limit, or an explicit reset result. The client should display the server message and stop uploading the rejected payload.

A user-requested full reset requires:

```http
POST /api/game/reset
Authorization: Bearer <game-token>
Content-Type: application/json

{"confirm":"RESET_MY_GAME"}
```

This resets only that player's game data while preserving their Discord account. It does not yet download the original game's clean starter save or assets. The client must not assume that an empty JSON object is a valid proprietary Minion Rush save.

## 4. Events, leaderboard, and races

- Public event feed: `GET /api/events`. Event entries are operator-configured; an empty list means no events have been configured.
- Authenticated leaderboard: `GET /api/leaderboard`.
- Community race endpoints: `POST /api/races`, `GET /api/races`, `POST /api/races/:id/join`, and `POST /api/races/:id/finish`.
- Legacy-shaped race endpoints are exposed under `/public/api_v10/`, but their response envelopes are provisional until verified against real client requests and responses.

Important limitations:
- Multiplayer matchmaking is not implemented; the current legacy start endpoint creates a single-player race record.
- Submitted scores are range-checked but not independently verified against gameplay.
- The time-attack API tracks five 90-second rounds server-side, but has not been validated against the original game protocol.
- Inventory, gadget pods, powerups, gifts, event reward claims, and awards are explicitly unsupported (HTTP 501). The server must not report those operations as successful.
- Event definitions are not automatically synchronized from the original publisher.

## 5. Event administration

The server operator can replace the public event list without editing the JSON data file:

```http
PUT /api/admin/events
Authorization: Bearer <EVENTS_ADMIN_TOKEN>
Content-Type: application/json

{
  "events": [
    {
      "id": "winter-run",
      "title": "Winter Run",
      "description": "Community challenge",
      "type": "challenge",
      "startsAt": "2030-01-01T00:00:00.000Z",
      "endsAt": "2030-01-08T00:00:00.000Z",
      "rewards": [
        { "type": "coins", "label": "Coin reward", "amount": 250 }
      ]
    }
  ]
}
```

Set `EVENTS_ADMIN_TOKEN` in the server environment to a private random value of at least 32 characters. Keep it out of the game client, repository, screenshots, and chat. Only the server operator should call this endpoint. The request replaces the complete event list; it does not grant rewards or alter player inventories. The endpoint validates IDs, dates, text lengths, and reward display metadata.

## 6. Store and purchases

The public config advertises a display-only store and `purchases_enabled: false`. Do not call original billing, IAP, or purchase endpoints. The legacy compatibility router intentionally does not implement purchase routes.

## 7. Required Windows 8.1 client work

The original game client still needs code changes to:
- register and handle the `minionrush://auth` protocol activation;
- perform the browser sign-in and one-time ticket exchange;
- attach the bearer token to API calls;
- serialize and restore the exact native save format;
- render server event data and leaderboard results;
- disable purchase actions while retaining the catalog display.

The current repository does not contain the original game's editable client source or a patched APPX. The API contract alone cannot modify the compiled game executable or prove that these flows work in-game.
