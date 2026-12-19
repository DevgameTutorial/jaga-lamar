# Changelog

All notable changes to JagaLamar are documented here. The project follows semantic versioning once public.

## 0.3.0 · 2026-12-19

### Added

- Native Ruang Kendali DSH client panel with sidebar entry and four tabs: Overview, Preferences, Daily limits, and Reports.
- Guarded preference drafting shared across tabs, client and Host validation, focused error summary, inline field errors, discard, and before/after review before atomic save.
- Confirmation dialog for gate activation; direct protective pause; active-run status; quota progress against minimum target and hard ceiling; legacy and optional DSH schedule status.
- Markdown report preview and local report inventory from the real engine's reports folder.
- Authenticated `/jagalamar/api/` browser routes that call the same Host functions as the tools. Owner Peer, client header, Origin/Sec-Fetch-Site, method, body-size, and confirmation checks are covered by the test suite.
- Client bundle manifest, runtime dictionary through the Host locale service, and CSS using Host theme tokens with reduced-motion handling.
- Release engineering: `npm run check` with a dependency-free package/manifest/file-allow-list verifier, GitHub Actions CI for `windows-latest`, contribution rules, issue forms, pull-request privacy checklist, and architecture notes.

### Fixed after independent UI/UX review

- Review now sends only changed fields and carries the inspected config revision. A concurrent config change is rejected with `SETTINGS_STALE` before any write; the draft stays in place, the new baseline loads, and another review is required.
- Preferences and Daily limits expose proper tabpanel IDs and labels. Discard moves focus to the form heading; successful saves and gate changes focus the status notice; unavailable modal openers no longer swallow focus.
- Control failures use a gate-specific heading. Known Host error codes, report/internal failures, and field errors map to localized panel copy instead of showing raw Indonesian Host messages in the English UI; list-length validation is checked before calling the Host.
- Initial-load retry calls the data loader again instead of reloading the whole DSH window. A stale-save baseline reload that also fails reports that failure instead of claiming the baseline was refreshed.
- Loading hides the version footer until status is known, and engine failures map to localized copy.

### Verified

- Installed and recomposed live on DeepSeek Harness 0.3.0-rc.4 desktop profile.
- Actual panel exercised through Windows UI Automation in dark and light themes. Real reports loaded and previewed; draft increment, review dialog, cancel, discard, invalid-field focus summary, and activation dialog cancel worked. Plugin gate stayed paused and no preferences were saved in the live config.
- Tests include stale-review rejection at both the shared Host function and authenticated HTTP route, with the externally changed value preserved.
- Uninstalled and reinstalled the local bundle in the active desktop profile. Removal unregistered six tools and the runtime skill; reinstall returned `application: applied`, and status, skill catalog, and Ruang Kendali returned with the gate still paused.

## 0.2.0 · 2026-12-19

### Added

- Six-tool surface including read-only `jagalamar_reports` (dated local report inventory and Markdown summary reader) and `jagalamar_verify` (confirmed read-only `verify.py` wrapper with local log).
- Checkpoint-aware in-flight pause for `jagalamar_run`: the Python bridge reads the plugin gate at engine checkpoints, raises the engine's own pause exception, and reports `stoppedByPause`/`forcedStop`/`completed`.
- Configurable pause grace period (45s default) with process-tree termination fallback on timeout.
- Tests for in-flight checkpoint pause, report listing/reading, and verified non-sending site-check authorization.

### Changed

- Run results distinguish controlled pause, force-stop, timeout, and completed runs; pause-only no longer implies any newly sent applications.

## 0.1.0 · 2026-12-19

### Added

- Installable Host-only DeepSeek Harness bundle `dsh-jagalamar`.
- Runtime skill display name **Job-Hunting-Agent** with canonical DSH identifier `job-hunting-agent`.
- Read-only `jagalamar_status` with plugin gate, legacy quiescence, Windows Task projection, quota, target reporting, sanitized preferences, and recent reports.
- `jagalamar_control` pause/resume for the plugin gate; resume needs explicit confirmation and refuses when the legacy automation is not quiescent.
- `jagalamar_settings` get/plan/apply for supported preferences, atomic config replacement, backup, and history without activating automation.
- `jagalamar_run` preview/dry-run/apply through an allow-listed Python bridge to the existing engine, with run lock, hard remaining-quota cap, logs, and before/after sent counts.
- Fake-engine test suite covering registration, fail-safe state, confirmation gates, legacy refusal, validated settings, non-sending simulations, hard quota cap, and logs.

### Known limits

- Ruang Kendali client UI is not implemented yet.
- Structured employment type, work arrangement, excluded areas, and multiple search centers are not available.
- `minPerDay` is stored and reported; the engine still owns the loop that stops at the ceiling or exhausted candidates.
- An active run is not force-stopped by pause in this version.
