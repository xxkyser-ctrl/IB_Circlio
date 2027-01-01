# IB Circlio

**A local-first Windows app and browser extension for tracking visible Instagram follower and following lists over time.**

[![Latest release](https://img.shields.io/github/v/release/xxkyser-ctrl/IB_Circlio)](https://github.com/xxkyser-ctrl/IB_Circlio/releases/latest)
[![Platform: Windows](https://img.shields.io/badge/platform-Windows-3766A3)](#installation)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

IB Circlio can collect the Followers and Following lists of any public Instagram profile, or a private profile your signed-in account follows, when Instagram makes those lists visible to your account. Some profiles hide or restrict their lists; IB Circlio cannot collect lists Instagram does not let your account view. It saves timestamped snapshots to your PC and helps you review changes and export reports. Collection history stays on your PC; IB Circlio has no cloud account or hosted data service. `IB_Circlio` is the repository and project-site identifier.

[Project website](https://xxkyser-ctrl.github.io/IB_Circlio/) · [Latest release](https://github.com/xxkyser-ctrl/IB_Circlio/releases/latest) · [Source code](https://github.com/xxkyser-ctrl/IB_Circlio)

## What it does

- Collects Followers and Following from any public profile, or a private profile your account follows, when Instagram makes the lists visible; it scrolls as Instagram loads more accounts.
- Saves complete and partial collections locally. A first complete collection is the baseline; later complete collections can show accounts added to or removed from either list.
- Lets you browse and search saved lists, compare any two complete snapshots, and review changes at the collection times they were observed.
- Shows overview totals, relationship categories, and best-effort profile-picture history when image URLs are available.
- Exports a formatted Excel workbook for a snapshot or the currently displayed rows of a report table.

Collection results reflect what Instagram exposed to the browser during that run. They are not a live feed, and cannot reveal changes from before the first snapshot or the exact time a relationship changed.

## Screenshots

These existing, privacy-redacted screenshots show example data.

| Desktop overview | Collection complete |
|---|---|
| ![IB Circlio desktop overview with saved collection totals](docs/screenshots/demo-overview.png) | ![IB Circlio browser extension after a collection](docs/screenshots/demo-finished.png) |

| Browse a saved list | Export a report |
|---|---|
| ![Browse and filter a saved Instagram list](docs/screenshots/demo-browse.png) | ![Choose a snapshot and export an Excel report](docs/screenshots/demo-export.png) |

## How it works

1. Start the IB Circlio desktop app and its local collection service.
2. Open an Instagram profile in a supported Chromium-based browser and start a collection from the extension.
3. The extension reads usernames and any available image URLs from the visible Followers and Following dialogs, then sends the results to the local service.
4. The service saves a timestamped snapshot and calculates changes against the previous complete snapshot for that profile.
5. Browse, compare, and export the saved data in the desktop reports.

The service listens on `127.0.0.1` and stores data on the same PC. The desktop application reads that local data to prepare reports.

![IB Circlio architecture: browser extension, local service, SQLite, and reports](docs/architecture.svg)

## Installation

IB Circlio is intended for Windows. Download the single [all-in-one Windows ZIP](https://github.com/xxkyser-ctrl/IB_Circlio/releases/latest/download/IB-Circlio-1.1.3-windows.zip). It contains the portable app, quick-start instructions, and extensions for Chromium browsers and Firefox. You do not need to choose or download a separate extension package, and the app does not require Python.

1. Download the ZIP and choose **Extract All** in File Explorer. The extracted folder contains `ib_circlio.exe` and `INSTALL.txt` at its top level.
2. Start `ib_circlio.exe`. In the **Collection service** tab, select **Start service** and wait for **Running**.
3. In the browser you already use, load the matching extension folder from the same extracted package. Chrome, Edge, Brave, Opera, and other Chromium browsers use `extensions\chromium`; Firefox uses `extensions\firefox`.
4. Refresh any Instagram tab that was already open, open a profile while signed in, and start a collection from the IB Circlio extension.
5. Return to the desktop app to browse, compare, and export snapshots. Keep the app open while collecting; close it when finished.

For Firefox, open `about:debugging`, choose **This Firefox**, select **Load Temporary Add-on...**, and choose `manifest.json` inside `extensions\firefox`. Firefox temporary add-ons must be loaded again after Firefox closes. For Chrome, Edge, Brave, Opera, and other Chromium browsers, open the browser's extensions page, enable developer mode, and select **Load unpacked** for `extensions\chromium`.

The ZIP includes both browser variants, so the release has one download for the complete setup. Keep the extracted app and extension folders in place while installed. The desktop app creates the private extension configuration when the collection service starts.

The source checkout includes `manifest.firefox.json` for temporary Firefox add-on loading; release builds package it as `extensions\firefox\manifest.json`.

## Development

### Requirements

- Windows
- Git
- Python 3.13 or later
- Node.js 22 (to run the browser update-notification tests)
- Chrome, Edge, Brave, Opera, another Chromium browser, or Firefox

### Set up and run from source

```powershell
git clone https://github.com/xxkyser-ctrl/IB_Circlio.git
Set-Location IB_Circlio
py -3 -m pip install -r requirements-build.txt
.\ib_circlio.bat
```

Load the repository folder as an unpacked extension. Start the local service from the desktop app, then use the extension on Instagram.

To launch the report application directly with an explicit data directory:

```powershell
py -3 -B result_gui.py --data-dir "$env:LOCALAPPDATA\IB Circlio"
```

Run the tests and build the portable Windows package with:

```powershell
py -3 -B -m unittest -q
node --test test_extension_updates.js
py -3 -B build_release.py
```

The build uses `requirements-build.txt` and writes version-specific output beneath `build/` and `release/`. The `-B` option prevents Python bytecode cache files from being written into the source tree.

### Project structure

| Path | Purpose |
|---|---|
| `background.js`, `content.js`, `popup.js`, `popup.html` | Browser extension collection workflow |
| `server.py`, `launcher.py`, `database.py`, `encryption.py` | Local API, persistence, key management, and startup |
| `result_gui.py`, `result.py` | Desktop reports, command-line reporting, and workbook export |
| `clear_database.py`, `clear_database.bat` | Confirmed local-data reset utility |
| `manifest.json` | Chromium extension manifest |
| `manifest.firefox.json` | Firefox manifest; see the compatibility note above |
| `release_check.py`, `version.py`, `data_paths.py`, `file_permissions.py` | Update checks, canonical version, local data paths, and secret-file permissions |
| `test_server.py`, `test_result.py`, `test_updates.py`, `test_encryption.py`, `test_extension_updates.js`, `test_data_paths.py`, `test_file_permissions.py`, `test_build_release.py` | Automated tests |
| `docs/` | Project website, architecture diagram, screenshots, and encryption guide |

## Local data and privacy

- By default, the SQLite database and archived profile pictures are stored under `%LOCALAPPDATA%\IB Circlio`. The database file is `instagram.db`; pictures are stored in an `avatars` subfolder. If the legacy `%USERPROFILE%\Desktop\Instagram Exporter Data` folder exists and the new folder does not, IB Circlio continues using the legacy folder. No data is moved or deleted automatically.
- The extension sends collection results to the service on `127.0.0.1:8765`. The app creates a local token for requests to protected service routes.
- Collection history is not sent to an IB Circlio cloud service. The browser still connects to Instagram, and the service may download profile pictures from URLs Instagram exposed in the page.
- Optional update checks are enabled by default in the desktop app and extension. Each checks GitHub's public release API at most once per day (plus manual checks) and sends no usernames, collection data, token, or other personal data. Turn the checks off independently using **Check for updates automatically** in the desktop app and **Check for updates** in the extension popup.
- New Windows data folders encrypt the database, local service token, and archived pictures. Existing plaintext data is preserved until you choose **Enable local encryption** in the desktop app; migration creates a sibling backup first. Excel exports and the generated browser `config.js` remain plaintext. See [the encryption guide](docs/encryption.md) for recovery and migration details.
- The extension stores only update-check preferences and release metadata in browser extension storage; follower/following lists and collection history remain in the local SQLite database.
- Do not publish `config.js`, token or key files, encryption metadata, database files, exported workbooks, migration backups, or screenshots containing real usernames.

For direct service or development workflows, `INSTAGRAM_DB` overrides the default database path and `INSTAGRAM_PORT` sets the port (default `8765`). Starting the service directly also requires a random `INSTAGRAM_EXPORTER_TOKEN` of at least 32 non-whitespace characters, or a `--token-file`. The desktop app creates and manages the local token and extension configuration for normal use. The direct `--data-dir` option remains available for the desktop app and reset utility.

## Clearing local data

The reset utility permanently deletes local collection history and archived pictures. Stop the service and close the desktop app first.

- Portable release: run `clear_database.bat` or `ib-circlio-clear-database.exe`.
- Source checkout: run `clear_database.bat`, or use the default location:

```powershell
py -3 -B clear_database.py
```

Use `--data-dir "<path>"` to reset a specific data directory. The utility requires a separate password and an explicit `CLEAR` confirmation before deleting data. Keep the password safe; it is stored locally as a salted PBKDF2 hash.

## Troubleshooting

- **The extension cannot connect:** start the **Collection service** in the desktop app, check that its status is **Running**, and confirm that the extension was loaded from the extracted folder.
- **A list does not open:** allow the profile to finish loading. If needed, open its Followers or Following list once manually, then try again.
- **A collection is partial or short:** Instagram loads list rows dynamically and may change its page behavior. Keep the tab open and retry later. Partial collections are saved but excluded from complete-snapshot comparisons.
- **No changes appear:** collect a second complete snapshot for the same profile. A first snapshot only establishes a baseline.
- **Pictures are missing:** image capture is best-effort and depends on Instagram exposing a usable, downloadable image URL during collection.
- **The service cannot start:** check the service log for errors, including whether another process is already using port `8765`.

## Security and limitations

The local service binds to loopback, validates the `Host` and browser `Origin`, and requires the local token for protected routes. Avatar downloads are limited to HTTPS Instagram/Facebook CDN hosts and verified image content. See [SECURITY.md](SECURITY.md) for the security model and release checklist.

IB Circlio can collect lists from any public Instagram profile or a private profile your signed-in account follows, but only when Instagram makes the lists visible to your account. Some profiles hide or restrict their lists; IB Circlio cannot access or collect those lists. Collection also depends on Instagram's rendered page, loading behavior, and rate limits. It cannot infer historical changes before the first snapshot. Profile-picture capture is best-effort. Use the extension in accordance with Instagram's terms and applicable law.

IB Circlio is an independent project and is not affiliated with, endorsed by, or sponsored by Instagram or Meta.

## License

Released under the MIT License. See [LICENSE](LICENSE). Third-party software is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The all-in-one Windows ZIP is accompanied by `SHA256SUMS.txt`. After downloading, compare the file's SHA-256 digest with its line in the checksum file. For example:

```powershell
Get-FileHash .\IB-Circlio-1.1.3-windows.zip -Algorithm SHA256
```

The `VERSION` constant in `version.py` is the source version for the desktop app, local service, and portable build; the build synchronizes both packaged browser manifests to it.

See [docs/releasing.md](docs/releasing.md) for the versioning, testing, and GitHub Release publishing checklist.

## Links

- [Project website](https://xxkyser-ctrl.github.io/IB_Circlio/)
- [Source code and releases](https://github.com/xxkyser-ctrl/IB_Circlio)
- [Latest Windows download](https://github.com/xxkyser-ctrl/IB_Circlio/releases/latest)
- [Questions and bug reports](https://github.com/xxkyser-ctrl/IB_Circlio/issues)
- [Security policy](SECURITY.md)

Developed and maintained by [@xxkyser-ctrl](https://github.com/xxkyser-ctrl).
