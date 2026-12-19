# Changelog

All notable changes to JagaLamar are documented here. The project follows semantic versioning once public.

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
