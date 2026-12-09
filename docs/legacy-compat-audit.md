# Legacy compatibility audit (Windows 8.1)

This audit describes the current implementation in `server/src/legacy-compat.js`.
It is a code review, not evidence that the original Windows 8.1 client accepts these responses.

## Implemented placeholders

- `general/sync_all.php`: stores the submitted JSON under `player.save.legacySync`.
- `multiplayer/start_race.php`: creates a local race record using the submitted theme, lane, length, ghosts, items, and theme metadata.
- `multiplayer/end_race.php`: records a submitted score and updates the community leaderboard.
- `time_attack/start_race.php` and `time_attack/end_race.php`: create and finish a local time-attack record.
- `post_score.php`, `post_score_event.php`, and `post_score_map.php`: append submitted scores to the community leaderboard.

All these routes require the server's cookie session or game bearer token.

## Important limitations found in the current code

1. The success envelope (`success`, `status`, and `ok`) is provisional. The original game's exact response schema has not been captured.
2. Multiplayer start currently creates a race with only its creator. No verified legacy join/matchmaking route is implemented, so this is not yet real multiplayer.
3. Multiplayer finish currently allows an authenticated non-participant to be added at finish time. This must not be treated as secure matchmaking and needs correction before public use.
4. Time-attack finish currently does not reject duplicate submissions and does not verify participant membership.
5. Scores are client-submitted. There is no replay validation or anti-cheat verification; leaderboard results are therefore untrusted.
6. Inventory, gadget pods, gifts, time-limited events, and awards return HTTP 501 deliberately. They are not implemented.
7. Ads, ad rewards, resource downloads, and event configuration are not implemented by this module.
8. Billing and in-app purchase endpoints are intentionally excluded. The app's purchase metadata and platform licensing must remain untouched.

## Evidence required before claiming client compatibility

- A sanitized capture from the original client showing method, path, content type, field names, and response shape (never log cookies, bearer tokens, OAuth codes, or save contents).
- A repeatable Windows 8.1 test showing login, cloud-save upload/restore, and each supported legacy request.
- A separate matchmaking design based on a verified client route or an explicitly documented community-client protocol.
- Server-side score validation before publishing competitive leaderboard results.

Until these checks pass, describe the endpoints as preliminary compatibility scaffolding, not working original-game online services.

## Follow-up fixes committed

The current branch now also:
- Rejects multiplayer finish requests from users not listed in the race.
- Rejects results after a race is closed.
- Rejects duplicate submissions and scores outside the accepted integer range.
- Applies the same participant/state/duplicate/score checks to time-attack submissions.
- Includes focused Node.js unit tests for the shared validation helper.
- Adds a GitHub Actions workflow to run `npm ci` and `npm test` on Node.js 20.

These checks harden the community server but do not establish compatibility with the original game protocol or anti-cheat verification.

## First-finisher rule

The legacy multiplayer finish handler now assigns a monotonically increasing `finishOrder` based on the order in which the server accepts each participant's finish request. The first accepted finisher is stored in `race.winner` and is never replaced by a later participant, even if that later participant submits a higher score. Later registered participants may still submit their finish result while the race is in the `finishing` state; the race becomes `finished` after all registered participants have submitted.

Important limitation: this is server-receipt order, not independently verified physical finish-line timing. A delayed network request could arrive after another player's request even if the client crossed earlier. The current legacy start route also creates a race with only its creator; a verified legacy matchmaking/join protocol is still needed before this can be considered working multiplayer in the original Windows 8.1 game. Client-submitted scores remain unverified.

## Save integrity policy added

- Both the community `PUT /api/save` route and legacy `general/sync_all.php` route now pass submitted saves through a configurable server-side currency validator.
- Configure exact, verified dotted save paths and legitimate maximum values in `SAVE_CURRENCY_LIMITS_JSON`. The default is empty by design: no currency names or legitimate maxima have been confirmed from the proprietary save schema, so the server must not guess.
- A confirmed configured-path violation is rejected and increments the account warning counter. The first two violations return a warning; the third quarantines the previous server save and gives the player an empty save. The quarantined copy is not exposed through player APIs.
- The quarantine is retained server-side for operator review; this avoids irreversible loss from a false positive. It is not a player-facing restore feature. After the reset, another flagged submission is rejected without repeatedly wiping the new clean save; a clean save submission can start the new game state.
- This is not yet full anti-cheat. It does not prove that a client is unmodified, verify gameplay, or validate currencies until the exact save paths and legitimate maxima are configured. Server-authoritative economy and event rewards remain future work.
- Tests cover path configuration, unknown-field non-enforcement, invalid values, warning counts, and third-warning reset behavior.

## Full reset and modified-client notice flow

- Added authenticated `POST /api/game/reset`. It requires the explicit JSON confirmation `{"confirm":"RESET_MY_GAME"}`; without that exact confirmation it does not reset anything.
- A confirmed reset clears that account's cloud save, game stats, inventory and event progress; removes that account's leaderboard rows and race participation/results; and clears that account's quarantined save copies. The Discord account identity remains intact. Other players are unaffected.
- The response tells a future native client to fetch fresh starter game data. This backend does not yet host the original game's clean asset bundle, so the actual asset re-download still needs a resource/CDN service and native client integration.
- The service directory reports `integrity.modified_client_detection: false`. A server cannot reliably determine whether a local EXE or package was modified merely by inspecting a submitted save. Real detection needs a native client check against a project-controlled, signed manifest/hash policy, plus careful handling of unsupported Windows 8.1 APIs. No client-side detector or in-game exit dialog has been implemented yet.
- Proposed player-facing notice text: “تم اكتشاف مشكلة في سلامة اللعبة. يبدو أن نسخة اللعبة معدّلة أو أن بعض ملفاتها غير معتمدة. يرجى التواصل مع أصحاب السيرفر للحصول على المساعدة. يمكنك إعادة البدء من جديد؛ سيُحذف تقدمك الحالي وتُنزّل بيانات البداية النظيفة.”
- The native client must show that notice, stop gameplay, and offer a separately confirmed reset action. Do not automatically erase player data solely because a client-reported integrity flag is received.
