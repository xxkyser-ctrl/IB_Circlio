# Publishing a release

1. Bump `VERSION` in `version.py` and update the version in both root browser manifests. The unit tests fail if these values or the release-notes heading disagree.
2. Add the matching `vX.Y.Z` section to `RELEASE_NOTES.md`.
3. Run `py -3 -B -m unittest -q`, `node --test test_extension_updates.js test_content_collection.js`, and `py -3 -m pip_audit -r requirements-build.txt --ignore-vuln CVE-2026-137940`. The Pillow issue is limited to ImageMath operations on mode-I TIFF images; the app does not use ImageMath and only downloads JPEG, PNG, WebP, or GIF avatars.
4. Build with `py -3 -B build_release.py`; verify the all-in-one Windows ZIP contains `ib_circlio.exe`, `INSTALL.txt`, and both browser extensions at the archive root, excludes local data, and has a matching `SHA256SUMS.txt`. Use disposable data for encryption-migration and packaged-service smoke tests.
5. Commit and push the changes to `main`, then wait for the CI workflow to pass.
6. Create and push the matching tag:

   ```powershell
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

7. Confirm the release workflow succeeds, the GitHub Release is published, and the all-in-one Windows ZIP and `SHA256SUMS.txt` are attached. Verify the published checksums.

Users with update checks enabled are notified after GitHub's latest-release API reports the published release.
