# Minion Rush Community Edition — Windows 8.1 release gate

Status: **development / not ready for distribution**

This checklist is the required gate before anyone advertises a replacement APPX or asks a community-store operator to replace an existing listing.

## Current verified state

- The community API has automated server tests. The recorded CI run for commit `e63421deb1f4d7c6015f8093a2ebf6182c5eba80` completed successfully.
- The Windows 8.1 C# helper and protocol manifest fragment exist as integration materials.
- The original Windows APPX is a compiled native x86 application. The repository does not contain its editable original game source or Visual Studio project.
- The original client has not been integrated with the helper; no new APPX has been built or tested.
- Legacy route handlers are provisional. Exact original-client wire compatibility is unverified.
- Store and in-app purchase routes are intentionally excluded; `purchases_enabled` remains false.

## Work that can proceed without the original game source

1. Keep the API test suite green on every change.
2. Add isolated API contract tests for sign-in ticket exchange, save round-trip, logout, event listing, and race lifecycle.
3. Add a Windows 8.1 companion/test client that talks only to the documented HTTPS community API. It must be clearly labeled as a companion client, not as the original game.
4. Add a sanitized protocol-capture fixture only when it comes from a legitimately running test client. Never store account credentials, tokens, cookies, personal data, or complete user save files in Git.
5. Keep unsupported inventory, rewards, and purchase operations visibly unsupported rather than returning fake success.

## Required before a game APPX can be called a Community Edition

- Obtain a legitimate editable source project and the necessary rights to modify and distribute it, or build a genuinely independent game client without bundling proprietary game code/assets.
- Integrate the community API into real UI code; a helper source file by itself does not change the native executable.
- Confirm protocol request/response formats from controlled test captures. Do not disable TLS validation, redirect unrelated service domains, or impersonate the original publisher.
- Preserve Store entitlements and billing controls; do not patch purchase checks or claim purchases are free.
- Build and sign the authorized package with a suitable development certificate.
- Install on a clean Windows 8.1 test account and verify launch, sign-in, save upload/download, logout, and graceful offline/error behavior.
- Record package version, SHA-256, signing identity, test machine/OS, and test results.
- Run a second independent install test before release.

## Distribution decision

**Do not ask any community-store operator to delete or replace the existing game yet.** Keep the original listing available. Only offer a clearly labeled test build after all applicable gates above pass and the distribution rights are confirmed. A rollback path must be available.

## Windows 8.1 security note

Windows 8.1 is out of support. Use a dedicated test account and avoid storing personal or account secrets on the test machine. Microsoft documents the end of support at https://support.microsoft.com/en-us/windows/experience/windows-8-1-support-ended-on-january-10-2023.
