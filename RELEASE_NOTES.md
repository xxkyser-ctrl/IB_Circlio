# IB Circlio v1.1.3

## What's new

- Clarify in the app listing, website, and all 14 website languages that collections work for public profiles and private profiles the signed-in account follows, only when Instagram makes the lists visible.
- Explain that hidden or restricted lists are not accessible to IB Circlio.

# IB Circlio v1.1.2

## What's new

- Prefer the highest-resolution profile picture URL Instagram provides for each account, and open saved profile pictures with a single click in the desktop app.
- Show an explicit saving status after collection and keep the Stop control disabled until saving is complete.
- Keep local-service startup errors visible and explain how to start the service before retrying.
- Offer a clear choice when Instagram's displayed count still differs from the collected list: save as partial, or explicitly accept a complete snapshot with a warning.
- Continue bounded retries when a slowly loading list is close to its Instagram count, reducing false incomplete results.

## Important notes

- Instagram only provides the image sizes exposed for each account; IB Circlio cannot add detail that is absent from the source image. Previously saved snapshots are not automatically re-downloaded.
- Switching apps or browser tabs after the extension says it is saving does not interrupt the local save. Keep the Instagram profile tab open during collection because leaving it can interrupt list scanning.
- Accepting a count mismatch as complete may make later comparisons inaccurate; the missing account name cannot be recovered by that choice.

# IB Circlio v1.1.1

## What's new

- Use Instagram's profile count captured before opening either list as the collection target, retry gradual scrolling when loading stalls, and keep collecting approximate totals until the list end is confirmed.
- Fix Instagram dialogs with scrollable account rows by selecting the list container that contains the most unique accounts, so collection can continue beyond the initially visible rows.
- Stop a list scan after a scroll produces no new usernames, allowing one short wait for delayed Instagram rendering and one targeted retry when only one account is missing.
- Report incomplete counts as partial snapshots instead of continuing to scroll without finding new accounts.
- Disable the Stop button immediately after it is pressed and keep the popup status on “Stopping collection...” until the scan ends.
- Check that the local collection service is running before scanning an Instagram profile, with a clear instruction to start it when unavailable.

## Important notes

- The app never fabricates missing usernames to match Instagram's displayed total. If Instagram does not render an account after the retry, the snapshot is marked partial with the count discrepancy.
- Collection remains limited to accounts Instagram exposes to the signed-in browser.

# IB Circlio v1.1.0

## What's new

- Stop collecting an exact Instagram list as soon as its displayed total is reached, avoiding extra links after the actual list.
- Save a partial snapshot with a clear reason if collection stops making progress before the end of a list.
- Add right-click deletion for complete and partial snapshots in the Overview list, with confirmation.
- Apply the IB Circlio logo to the application and child windows from startup, including encryption and recovery-key dialogs.
- Expand the website language selector to 14 languages, including RTL Arabic.

## Important notes

- Instagram may show approximate totals such as `200+` or `1.2K`; these are treated as minimums or estimates, not exact stopping targets.
- Collections continue to reflect the accounts and totals Instagram makes available to the signed-in browser.

# IB Circlio v1.0.9

## What's new

- Ship one all-in-one Windows ZIP with `ib_circlio.exe`, quick-start instructions, and both browser extensions at the top level.
- Add a direct download path for the complete Windows package and simplify the installation steps.
- Wait longer at the bottom of dynamically loaded Instagram lists and test against delayed pagination and virtualized rows.
- Use the IB Circlio logo as the project website's search favicon.
- Redesign the project website with a responsive product preview, French/English language switch, concise setup guide, and FAQ.

## Important notes

- Chrome, Edge, Brave, and other Chromium browsers use `extensions\chromium`; Firefox uses `extensions\firefox`. Both are inside the same Windows ZIP.
- Collection still depends on the accounts Instagram renders and exposes to the signed-in browser. Incomplete or short lists are saved as partial snapshots rather than treated as complete.

# IB Circlio v1.0.8

## What's new

- Encrypt new Windows databases with SQLCipher and encrypt archived profile pictures and the local service token with authenticated encryption.
- Add Windows-account (DPAPI) and passphrase key protection, plus a one-time recovery key that can be copied or saved outside the PC.
- Offer existing plaintext installations an explicit, verified migration with a sibling backup, and provide controls to enable or disable encryption later.
- Decrypt profile pictures in memory for reports, and keep local reset operations within the existing encryption configuration.
- Keep generated extension `config.js` and exported Excel workbooks readable; these files must be protected separately.

## Important notes

- A recovery key or intact backup is required if the Windows-protected key or passphrase is lost. Keep recovery material separate from the data folder.
- Encryption does not retroactively protect retained migration backups, exported workbooks, or the plaintext extension configuration. The migration flow asks before deleting its specific backup; deleting files cannot guarantee forensic erasure.

# IB Circlio v1.0.7

## What's new

- Add optional, once-daily release checks to the desktop app and browser extension, with release notes and a link to the official GitHub release. No files are downloaded or installed automatically.
- Add Firefox support alongside Chrome, Edge, Brave, Opera, and other Chromium browsers, with separate browser-family extension packages and a service-version warning.
- Harden the loopback service with exact local-host and extension-origin checks, token-required data routes, strict collection validation, bounded image downloads, and formula-safe workbook text.
- Store new installations under `%LOCALAPPDATA%\IB Circlio`, while continuing to use the legacy Desktop folder when it exists and the new folder does not.
- Add the MIT license, third-party notices, release checksums, pinned build dependencies, and GitHub Actions CI/release workflows.

## Important notes

- The database, local token, avatar archive, and exported workbooks are not encrypted in v1.0.7. Encryption was added in v1.0.8.
- Update checks are enabled by default and can be disabled separately in the desktop app and extension. They contact the public GitHub Releases API only and send no personal or collection data.

# IB_Circlio v1.0.6

## What's new

- Refresh report views automatically when a collection is saved while the local service is running. Manual **Refresh reports** remains available.
- Set a stable Windows app identity and use the IB_Circlio logo for the application window and taskbar.
- Replace the older documentation screenshots with updated, privacy-redacted collection and report screens.
- Keep the versioned portable release and browser extension manifests in sync at v1.0.6.

## Included

- Chromium browser extension for collecting visible Instagram Followers and Following lists.
- Local Python service and SQLite snapshot history.
- One Windows desktop application for starting/stopping the service and browsing, searching, comparing, and exporting saved collections.
- Combined-list membership filters for follower-only, following-only, and mutual accounts.
- Local profile-picture archive when Instagram exposes a downloadable image in a list row.
- Portable Windows executables; Python is not needed when using the packaged release.

## Install and use

1. Download `IB-Circlio-1.0.6-windows.zip` from the [GitHub v1.0.6 release](https://github.com/xxkyser-ctrl/IB_Circlio/releases/tag/v1.0.6).
2. Extract the archive to a normal folder and load that folder as an unpacked extension in a supported Chromium-based browser.
3. Double-click the single application, `ib_circlio.exe`.
4. Select the green **Start service** button and wait for the status to show **Running**.
5. Open an Instagram profile and start a collection from the extension.
6. Reports refresh automatically while the service is running. Select the red **Stop service** button when finished; closing the app also stops the service.

The database, token, and archived profile pictures are stored on the PC under `Desktop\Instagram Exporter Data` by default. See [README.md](README.md) for complete setup, usage, and limitations.
