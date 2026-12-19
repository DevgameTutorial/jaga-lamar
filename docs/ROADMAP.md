# JagaLamar roadmap

This roadmap follows the internal design record v1.3 and public whitepaper v1.1. It records only what the repository contains.

## M0 · Concept and naming · complete

- Plugin: **JagaLamar**.
- Skill: **Job-Hunting-Agent** (DSH runtime id `job-hunting-agent`).
- Engine: existing local `jobstreet-auto`.
- Internal design record and public whitepaper live with the owner, not in this repository.

## M1 · Host foundation v0.1.0 · completed baseline

- [x] Installable Host-only DSH bundle with localized metadata and original icon.
- [x] Runtime skill registration under the kebab-case id.
- [x] `jagalamar_status` read-only status with sanitized preferences, legacy state, quota, and reports.
- [x] Plugin-scoped fail-safe gate; fresh install and invalid state are paused.
- [x] `jagalamar_control` pause/resume with explicit confirmation and legacy-quiescence refusal.
- [x] `jagalamar_settings` get/plan/apply for supported preferences; atomic write, backup, audit history, no activation on apply.
- [x] `jagalamar_run` preview/dry_run/apply through an allow-listed Python bridge and existing engine.
- [x] Hard quota cap and target-minimum reporting; old gate/task untouched.
- [x] Run logs, structured errors, fake-engine tests without live submissions.
- [x] Installed into the owner's desktop profile and verified read-only against the real engine.
- [x] New DSH daily automation task authored for the replacement path, with legacy tasks left off.

## M2 · Trusted controls and reporting v0.2.0 · completed baseline

- [x] Checkpoint-aware in-flight pause for `jagalamar_run`: the bridge reads the plugin gate at engine checkpoints, raises the engine's normal pause exception, and reports `stoppedByPause`; grace expiry force-stops the process tree and reports `forcedStop`.
- [x] `jagalamar_reports`: list recognizable local Markdown/Excel/Word reports by date/type/size and read dated or latest Markdown summaries; binary documents stay for normal present/document tools.
- [x] `jagalamar_verify`: wrap `verify.py` as a read-only, confirmed, gated, locked, timeout-bound evidence check with a local log and explicit limits.
- [x] Implemented and tested: pause during an in-flight run stops at a safe checkpoint and is reported without claiming zero sent for a force-stop.
- [ ] `jagalamar_feedback`: read evaluation notes and propose filter changes without applying them.
- [ ] Settings restore from backup via a new draft and review; never silent rollback.
- [ ] Windows Task preflight tests on a copied fixture and explicit operator diagnostics.

## M3 · Ruang Kendali v1 in v0.3.0 · current

Build the actual DSH client UI, not a mock:

- [x] Native DSH `main` panel and `sidebar.panellist` entry using Host theme tokens and the locale service; no iframe, Harness Client package import, or raw host DOM.
- [x] Ringkasan: plugin and legacy state, active-run status, progress to target/ceiling, the DSH task when exposed by the Host, and the latest report date.
- [x] Preferensi: keyword and location chips, one search center, supported salary/score fields, shared draft indicator, and before/after review.
- [x] Batas harian: min/max steppers, hard policy ceiling, target explanation, and minimum clamping when the ceiling drops.
- [x] Validation summary with focus management, inline errors, `aria-invalid`, field links, text plus shape status labels, keyboard-operable tabs and steppers, labelled dialogs with a focus trap, and reduced-motion CSS.
- [x] Preference changes only via draft → review → apply; saving never resumes automation. Activation has its own confirmation and cannot start a run.
- [x] Optimistic review protection: the plan returns a config revision, the browser sends only dirty fields with that revision, and apply rejects a changed config as `SETTINGS_STALE` without overwriting it. The panel keeps the draft and reloads the latest baseline for another review.
- [x] Settings views expose matching `tabpanel` relationships. Discard and successful actions move focus to a stable heading or status notice. Errors use localized panel copy and action-specific headings instead of raw Host messages, and initial-load retry re-fetches inside the panel without reloading DSH.
- [x] Authenticated browser routes share the Host operations; owner, client-header, Origin, method, body-size, confirmation, and stale-review checks covered by tests.
- [x] Live local review in dark and light themes against the real engine and report files. Only drafts and read-only previews were exercised; no live save, activation, browser run, or application.
- [ ] Dedicated Aktivitas history and Aturan lanjutan views. The overview shows active-run state and the Preferences tab links unsupported advanced capabilities to the roadmap.

## M4 · Engine capabilities behind the remaining controls

These require explicit engine changes and tests, not merely new buttons:

- [ ] Structured employment type: full-time, contract, part-time, internship, freelance.
- [ ] Work arrangement: on-site, hybrid, remote, including conservative handling of missing metadata.
- [ ] Multiple search centers iterated fairly, replacing the single first center and hard-coded Depok fallback.
- [ ] Excluded-area list that wins over accepted areas, including alias normalization.
- [ ] Structured role-family presets mapping to tested tier/exclusion rules.
- [ ] `min_per_day` integrated into scheduling/reporting with explicit shortfall semantics.
- [ ] Safe live validation of unknown application questions; never guess or auto-expand rules.

## M5 · Release readiness before any GitHub push

- [x] Public README reviewed for factuality and includes operation, supported limits, security, and privacy sections. Architecture and contribution notes describe the same trust boundaries.
- [x] Automated CI workflow defined for `windows-latest`: syntax, Python compile, manifest/release-artifact validation, package file allow-list, and the full fake-engine/HTTP test suite. The same commands pass locally. The first remote run waits for the owner's push.
- [x] DSH compatibility rechecked on the installed `0.3.0-rc.4` release: manifest range, Host tools, runtime skill, browser client, and authenticated UI routes. The compatibility range stays `^0.3.0-rc.4`.
- [x] Local privacy scan found no real home paths, contact data, credentials, cookies, personal reports, state, logs, backups, or generated caches in tracked/package files. Tests use synthetic fixture identities only.
- [x] MIT license, contributing rules, issue forms, pull-request privacy checklist, changelog, and release verification script added and reviewed.
- [ ] Upgrade-guide rehearsal when a newer compatible DSH release exists. No newer installed release is available for that test.
- [x] Uninstall/reinstall rehearsal on the active desktop profile: removal deleted the bundle registration and dependency, unregistered all six tools and the skill, and `install_bundle` returned `application: applied`; tools, skill, and Ruang Kendali loaded again. The plugin state directory remained absent, so the fresh gate stayed paused.
- [ ] Optional isolated empty-profile install rehearsal on another machine or a disposable DSH profile. The active-profile install and reinstall are already verified.
- [ ] Owner explicitly approves publication. Until then no remote and no push.
