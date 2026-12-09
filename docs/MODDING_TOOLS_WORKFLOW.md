# Minion Rush Modding Tools workflow (Windows 8.1 client)

This project uses the MIT-licensed community toolkit
[Minion-Rush-Modding-Tools](https://github.com/marethyu/Minion-Rush-Modding-Tools)
for **offline inspection and compatibility QA** of the Windows Store game data.
It is not a game server and does not implement the legacy HTTP protocol.

## Supported toolkit roles

- `minion_rush_save_editor.py`: inspect a supported Windows Store `savegame`,
  verify its structure, and perform a lossless decode/rebuild test.
- `jpk.py`: extract or replace members of game `.jpk` resource archives.
- `blibclara_library_editor.py`: inspect one library from a compatible
  `.blibclara` resource, such as `designlib.blibclara`.
- `minion_rush_config_codec.py`: decode/encode the toolkit's supported
  `filesConfig.dat` and `config##########` containers.

Keep the toolkit's MIT copyright and license notice when redistributing any
of its code. Prefer invoking it as a separately checked-out tool rather than
copying source files into this server repository.

## Safe save-file QA

Always work on a copy of the game's save file. The toolkit's documented
fallback package family is `MinionRushModded_t5wpntz2y2kfm`, which is not
assumed to match this project's APPX identity. Therefore pass the copied
save path explicitly:

```powershell
python .\scripts\minion_rush_save_editor.py verify C:\MR-QA\savegame
python .\scripts\minion_rush_save_editor.py roundtrip C:\MR-QA\savegame C:\MR-QA\savegame.roundtrip
```

Compare the original copy and the round-trip output byte-for-byte. A successful
round-trip is a local format/serialization check only; it does not establish
that a server accepts the save or that another game build uses the same format.
Do not run `encode` against the live game save during compatibility testing.
Keep a separate untouched backup.

## Resource inspection

For a compatible DLC archive, the toolkit README documents extracting a member
with this pattern:

```powershell
python .\scripts\jpk.py extract .\dlc_v7_data_mandatory_w8wp8_up23_data_95.jpk designlib.blibclara .\designlib.blibclara
python .\scripts\blibclara_library_editor.py list-libraries .\designlib.blibclara
python .\scripts\blibclara_library_editor.py decode .\designlib.blibclara Online .\Online.json
```

Use the exact archive and resource build from the same game version. Structural
verification does not prove that edited resources have valid cross-resource
references or work in the game.

## Explicit boundaries

- This toolkit does not reveal the original game's HTTP request/response
  serialization, authentication scheme, host mapping, or server response schema.
- It does not add Discord authentication to the APPX or wire the original
  executable to this community backend.
- It does not replace the APPX, sign packages, or implement multiplayer.
- Keep Microsoft Store licensing and purchase metadata/endpoints untouched.
- Do not treat client-side save values or client-submitted scores as trusted
  server-side proof. The backend must validate its own authoritative state.

## Current integration status

The toolkit is documented as a **local QA and resource-inspection dependency**.
No toolkit code is vendored, no game binary is modified by this document, and
no server compatibility claim is made. The remaining wire-compatibility work
still requires genuine request/response examples from a running client.
