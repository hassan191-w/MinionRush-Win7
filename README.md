# Minion Rush — Windows 7 x64 port

This repository is for a clean-room Win32/D3D11 desktop engine that reuses the game's locally supplied assets. It is not the original Store app, and the current asset viewer is not yet a playable game.

## Build status

The repository was created as an empty repository. The source tree from the v8 starter archive has **not** been uploaded yet, so the workflow cannot produce executables until the CMake project and source files are committed.

## Cloud build

The GitHub Actions workflow in `.github/workflows/build-win7.yml` builds the CMake project on a Windows Server 2019 runner using the Visual Studio 2019 x64 toolchain. You do not need Visual Studio or CMake installed on your Windows 7 PC.

After source files are added, open **Actions**, run **Build Windows x64**, then download the `MinionRush-Win7-x64` artifact from the completed run.

## Compatibility notes

- Target: Windows 7 SP1 x64.
- Use the Windows 7-compatible D3D11 API surface; avoid D3D11.1-only interfaces.
- The build succeeding on the runner does not by itself prove Windows 7 runtime compatibility.
- The static mesh viewer is a development tool, not a playable Minion Rush release.
