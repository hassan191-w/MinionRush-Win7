# Minion Rush Community integration bundle

**Status: integration scaffold — not an installable game patch.**

This folder is the installer-facing index for the Windows 8.1 community API integration materials. It deliberately does not contain or modify the proprietary Minion Rush executable, purchase logic, Store entitlements, publisher domains, or TLS validation.

## Included source materials

- `../client/Windows81CommunityApi.cs` — reusable Windows 8.1 API helper source.
- `../client/Windows81ProtocolManifest.fragment.xml` — protocol registration fragment for an authorized APPX source project.
- `../docs/windows81-client-integration.md` — API and client integration contract.

## Important

The original APPX available to this project contains a compiled native x86 executable; its editable source project is not present here. Copying these files beside the APPX will **not** make the original game call the community server.

A real game integration requires an authorized editable client project (or an independently developed client), implementation of the documented API calls in its UI/game flow, a correctly packaged and signed build, and end-to-end testing on Windows 8.1.

The installer must not:
- patch or replace the original game executable;
- redirect or impersonate legacy publisher services;
- disable certificate/TLS validation;
- alter Store licensing, in-app purchases, or entitlements;
- overwrite a player's save with an empty or invalid save.

Until those requirements are met, an installer may present this as an optional **developer integration component**, not as a working in-game server patch.
