# Minion Rush — Windows 7 x64 port

This repository is for a clean-room Win32/D3D11 desktop engine that reuses the game's locally supplied assets. It is not the original Store app, and the current asset viewer is not yet a playable game.

## Add the v8 source archive

Upload **MinionRush_Win7_Engine_Starter_v8.zip** to the repository root (the same level as this README). On GitHub, use **Add file → Upload files**, select the ZIP, and commit it to `main`. The Actions workflow expands this archive before configuring CMake.

## Cloud build

The workflow in `.github/workflows/build-win7.yml` builds on a Windows Server 2019 runner with Visual Studio 2019 x64. You do not need Visual Studio or CMake installed on your Windows 7 PC.

1. Open the repository's **Actions** tab.
2. Choose **Build Windows x64**.
3. Press **Run workflow** on branch `main`.
4. When the run finishes successfully, open it and download the `MinionRush-Win7-x64` artifact.

The workflow also runs the portable PIG unit test and packages the viewer, engine, and asset tools when their targets are produced.

## Compatibility and current limits

- Target: Windows 7 SP1 x64.
- The project uses a Windows 7-compatible D3D11 API baseline.
- A successful cloud build does not by itself prove runtime compatibility on a physical Windows 7 PC.
- The static mesh viewer is a development tool, not a playable Minion Rush release.
- Static mesh decoding is included in v8; skinned meshes, animation playback, full scene assembly, and a playable game loop are still incomplete.
