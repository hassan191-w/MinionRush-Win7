# Minion Rush Community Companion (prototype)

A separate Windows Forms diagnostic companion for Windows 8.1 / .NET Framework 4.5.

## Current features

- Checks the public community API configuration using HTTPS.
- Loads the public community events feed.
- Validates the configured service origin and refuses non-HTTPS URLs.
- Does not request credentials, modify the original game, change Store licensing or purchases, or touch local save files.

## Build

Open `MinionRushCommunityCompanion.csproj` in Visual Studio with the .NET Framework 4.5 targeting pack, then build the Release configuration.

The project is source code only until a Windows build runner produces and verifies an executable. No prebuilt EXE is claimed here.

## Important distinction

This is a companion diagnostic app, not a game patch. The original APPX has a compiled native client and no editable source project in this repository. The companion cannot make the original game use the community server. Real in-game integration still requires an authorized editable client project or an independently developed game client.
