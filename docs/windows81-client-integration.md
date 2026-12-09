# Windows 8.1 game-client integration contract

This document describes the API that currently exists on the `integration/windows81-online-services` branch. It is an integration contract, not evidence that the original APPX has already been patched.

## 1. Discover the service

Request:

```http
GET /api/game/config
```

The response provides the public HTTPS origin and service URLs. The client must not hard-code a temporary tunnel hostname. Configure `BASE_URL` to the stable public HTTPS address before deployment.

The helper exposes `CommunityApi.DiscoverServerOriginAsync`. It requests this directory over HTTPS, checks the service name and API version, requires the returned origin to remain HTTPS, and rejects a host/port mismatch before authentication. `SignInWithDiscordAsync` performs this discovery automatically.

## 2. Discord sign-in from the game

The server's default `GAME_CALLBACK_URI` is `minionrush://auth`. The helper now exposes the matching `CommunityApi.DefaultCallbackUri` and a one-argument sign-in overload:

```csharp
CommunityApi api = await CommunityApi.SignInWithDiscordAsync(
    new Uri("https://minion-rush-community-api.onrender.com/"));
```

The configured origin above is an example of the current Render service address; use the stable HTTPS origin actually configured by the server operator.

The APPX manifest must register the `minionrush` scheme inside the package's existing `<Application>` element. The minimal extension fragment is stored at `client/Windows81ProtocolManifest.fragment.xml`:

```xml
<Extensions>
  <Extension Category="windows.protocol">
    <Protocol Name="minionrush">
      <DisplayName>Minion Rush Community Sign-in</DisplayName>
    </Protocol>
  </Extension>
</Extensions>
```

Do not replace the package's existing manifest. Merge this extension into the existing application element while preserving its identity, capabilities, executable, entry point, and publisher declarations. The callback URI scheme must match `GAME_CALLBACK_URI` exactly.

The helper uses `WebAuthenticationBroker`: the broker receives the registered callback URI and returns the response through `WebAuthenticationResult.ResponseData`. The helper extracts the one-time ticket and exchanges it at:

```http
POST /api/game/session/exchange
Content-Type: application/json

{"ticket":"<one-time-ticket>"}
```

Keep the returned `access_token` in memory and send it as `Authorization: Bearer <access_token>`. Do not place it in URLs, logs, save files, or analytics. The ticket expires after two minutes and can be exchanged once. The game token currently expires after 14 days; the server stores only a hash of each game token.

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
- The current legacy multiplayer start route has not been verified as a complete multiplayer matchmaking implementation. Do not describe it as live multiplayer until real client request/response compatibility is demonstrated.
- Submitted scores are range-checked but not independently verified against gameplay.
- The time-attack API has not been validated against the original game protocol.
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

## 7. What remains before a working APPX exists

The helper and manifest fragment are integration materials, not a patched game. The current repository does not contain the original game's editable client source or a patched APPX. Therefore the following still require the original app project/source and a Windows 8.1 packaging toolchain:

- merge the protocol extension into the real `AppxManifest.xml`;
- add a call to `CommunityApi.SignInWithDiscordAsync` from a real game account/login UI;
- route authenticated save, event, leaderboard, and race UI actions through the helper;
- preserve and validate the exact native save and legacy request/response formats;
- build, sign with an appropriate development certificate, install, and test the resulting package on Windows 8.1.

The proprietary native executable cannot be made to call this helper merely by adding the C# file to the repository. No binary patch, purchase bypass, store entitlement bypass, or certificate-validation bypass is part of this integration.
