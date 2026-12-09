# Windows 8.1 client bridge

`client/Windows81CommunityApi.cs` is a reusable C# WinRT helper for a Windows 8.1 Store/APPX client. It provides:

- Discord sign-in through `WebAuthenticationBroker`.
- One-time game-ticket exchange for a short-lived bearer token.
- Public game configuration and event-feed reads.\n- Authenticated profile and cloud-save reads, plus logout.
- Authenticated cloud-save upload and an explicit game-data reset call (only after the player confirms).
- Multiplayer and Time Attack start/finish requests using the game's captured JSON fields.\n- Race list and race-detail polling, including the server's bot labels and finish results.

## Add the helper to the APPX project

1. Add `Windows81CommunityApi.cs` to the Windows 8.1 C# project that owns the social-login integration.
2. Add the `Internet (Client)` capability to the package manifest.
3. Register the callback protocol under the app's `Application/Extensions` element:

```xml
<uap:Extension Category="windows.protocol">
  <uap:Protocol Name="minionrush">
    <uap:DisplayName>Minion Rush Community Login</uap:DisplayName>
  </uap:Protocol>
</uap:Extension>
```

4. The server must use HTTPS in production. Configure `BASE_URL`, `DISCORD_REDIRECT_URI`, and `GAME_CALLBACK_URI=minionrush://auth`. Register the exact Discord redirect URL in the Discord developer portal.
5. Call `CommunityApi.SignInWithDiscordAsync(new Uri("https://YOUR-SERVER"), new Uri("minionrush://auth"))` from the existing Facebook-login entry point, then retain the returned `CommunityApi` object for the signed-in session.
6. Fetch `GetPublicConfigJsonAsync` before enabling features; the response advertises the 10-second matchmaking window and whether events/resources/ads are available. Use `GetEventsJsonAsync` for the event list.\n7. Use `GetProfileJsonAsync`, `DownloadSaveJsonAsync`, and `UploadSaveJsonAsync` from the game's existing account/save layer. Call `LogoutAsync` when the player signs out. `ResetGameDataAsync` clears only game progress, not the Discord account; call it only after a clear confirmation screen.
8. Call `StartMultiplayerRaceAsync` and `FinishMultiplayerRaceAsync` from the multiplayer flow, passing the original game's request fields as a `JsonObject`. Use the returned race ID for polling.\n9. Poll `ListRacesJsonAsync` and `GetRaceJsonAsync` from the multiplayer screen. Read `players[].isBot`, `matchmaking.status`, `results[]`, and `winner` to render the server state. Time Attack uses the corresponding `StartTimeAttackAsync` and `FinishTimeAttackAsync` methods.

## Important limitations

- This source is a bridge module, not a rebuilt APPX. It has not been compiled against the original project or wired into its actual login/race UI.
- The original package's implementation language and project structure must be checked before adding this C# file. A native C++/Unity client needs a corresponding native/managed bridge.
- Race polling is implemented, but the original game's exact legacy request and response format remains unverified. Do not point the unmodified APPX at these JSON endpoints and expect compatibility.
- Do not embed Discord client secrets in the APPX. OAuth secrets stay on the server.
- Store and purchase endpoints remain disabled; this module does not alter billing.
