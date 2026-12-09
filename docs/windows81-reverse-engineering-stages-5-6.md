# Minion Rush 4.1.4.1 — Reverse-engineering stages 5–6

Target: Windows 8 APPX, x86, version 4.1.4.1.
Branch: `integration/windows81-online-services`.

This report continues the earlier package/resource review. It distinguishes static evidence from the community server's current implementation. It is not proof of runtime compatibility with the original client.

## Stage 5 — Network and service analysis

### Static evidence already found in the packaged executable

The previous read-only string inventory found references to these service hosts and concepts:

- `eve.gameloft.com`, `etsv2-beta.gameloft.com`, `gameoptions.gameloft.com`, `gameoptions-staging.gameloft.com`
- `201205igp.gameloft.com`, `ingameads.gameloft.com`, `iap.gameloft.com`, `secure.gameloft.com`
- service-discovery terms: `/locate`, `matchmaker`, `globalidservice`, `leaderboards`
- legacy route strings: `/public/api_v10/scripts/general/sync_all.php`, multiplayer start/end, time-attack start/end, and score-post routes.
- sync field/key strings: `sync_key`, `powerups_sync_key`, `gadget_pods_sync_key`, `multiplayer_sync_key`.
- save-related strings: `GetCloudSaves Thread`, `UploadSaveToDedicated Thread`, `RestoreDedicatedGameSave Thread`, `glsl_game_dedicated_slot.dat`.

These strings establish that the names occur in the executable. They do not establish which host receives each request, the actual HTTP method, request serialization, authentication, or response schema.

### Community server routes currently implemented

The branch's `server/src/legacy-compat.js` implements handlers for:

| Community adapter route | Current behavior |
|---|---|
| `POST /public/api_v10/scripts/general/sync_all.php` | Stores submitted sync JSON as legacy save data, with configured save-integrity checks. |
| `POST /public/api_v10/scripts/multiplayer/start_race.php` | Creates or joins a short-window community queue using available submitted metadata. |
| `POST /public/api_v10/scripts/multiplayer/end_race.php` | Records a participant's submitted score and race result. |
| `POST /public/api_v10/scripts/time_attack/start_race.php` | Creates a local time-attack round. |
| `POST /public/api_v10/scripts/time_attack/end_race.php` | Records round results and advances the local round state. |
| `POST /public/api_v10/post_score.php`, `post_score_event.php`, `post_score_map.php` | Records submitted scores on the community leaderboard. |

These are the adapter's implemented methods, not independently verified original-client methods. Responses are provisional JSON envelopes.

The server also deliberately returns HTTP 501 for unmapped inventory, gadget-pod, power-up, gift, event-claim, awards, and social-player operations. Billing and purchase routes are excluded.

### Protocol observer

`server/src/legacy-protocol-observer.js` can be enabled with `LEGACY_PROTOCOL_LOG=true`. It records method, path, content type, Accept header, content length, body-key names, query-key names, response status/type/length, and elapsed time. It intentionally does not record request values, save contents, cookies, bearer tokens, or response bodies.

A real client capture is still required to validate each flow. Capture only a test account and redact credentials and personal data before sharing. Do not weaken TLS, redirect unrelated domains, or bypass certificate checks to obtain the capture.

### Network compatibility conclusion

**Not yet established:** original APPX → community API compatibility. Static route strings plus an adapter implementation are insufficient. We still need a sanitized request/response pair from a legitimately running client for each desired flow, including headers and exact body shape. Host-to-path mapping and authentication behavior also remain unverified.

## Stage 6 — Rebuild and integration feasibility

### What is technically feasible from the available materials

- Continue static analysis and document executable imports, strings, resources, and protocol clues.
- Build and test the community server independently.
- Build a separate Windows 8.1 test client or companion utility that uses the documented community API.
- If a legitimate editable client source project becomes available, integrate the helper into its UI, merge the protocol declaration into its manifest, and build a new package with the appropriate Windows 8.1 toolchain.
- For a package the user is authorized to modify and redistribute, update package identity/branding and sign the resulting test package with an appropriate development certificate. Re-signing is not the same as preserving the original publisher signature.

### What cannot be reconstructed from this APPX alone

- The original C++/native source project, symbols, original Visual Studio solution, and original build pipeline.
- A faithful source-level rebuild of the proprietary executable.
- Proof that adding a standalone C# helper or protocol manifest fragment causes the native game EXE to call it.
- Exact compatibility for cloud saves, multiplayer, time attack, inventory, events, or rewards without original protocol captures and client integration.
- A fully working replacement game package without a verified build and install test on Windows 8.1.

### Required verification gates

1. Run the server's existing automated test suite and inspect the corresponding CI result. A workflow file existing in the repository is not itself proof that tests passed.
2. Validate the API contract with controlled test requests and verify authentication, save round trips, and race-state validation.
3. Obtain sanitized runtime protocol evidence for the original client, if it can be run legitimately in a test environment.
4. Implement the client side only through an editable project or a separately developed companion client; do not claim the original native EXE is integrated until an actual test proves it.
5. Build, sign, install, and test a package on Windows 8.1. Record the exact package hash and test results.

## Final assessment

The network analysis has identified useful service and route clues, and the community backend contains preliminary handlers. The original client's wire protocol and runtime compatibility remain unverified.

A repackaged APPX and a faithful rebuild of the original native game are different tasks. The APPX can serve as an analysis reference, but the original executable cannot be faithfully rebuilt from the package without its source project. The realistic next deliverable is either a separately built community companion client, or an integration build once a legitimate editable game project is available.
