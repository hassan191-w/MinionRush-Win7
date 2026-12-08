# v8 source validation (Linux)

Validated from the uploaded `MinionRush_Win7_Engine_Starter_v8.zip`.

## Environment and commands

- CMake configure: passed with GNU C++ 14.2.0.
- Full Linux build: passed for the portable targets.
- CTest: `pig_unit` passed (1/1).
- Corpus test against the archive's included sample data: `files 1/1`, `submeshes 1`, bounds check passed, zero test failures.
- `MRPigExtract aux_plane10m.pig ... --obj`: passed; wrote the OBJ and segment/metadata files.

## Important scope

This ZIP contains only one sample PIG asset (`aux_plane10m.pig`), so this validation does not re-run the earlier 518-file corpus audit. The Linux build does not compile the Win32-only D3D11 viewer or engine targets. No Windows executable has been produced or tested on Windows 7 by this validation.

## Next build step

Upload `MinionRush_Win7_Engine_Starter_v8.zip` to the repository root. The GitHub Actions workflow expands it, configures the Visual Studio x64 build, runs CTest, and packages the generated executables.
