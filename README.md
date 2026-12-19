# JagaLamar

**Guarded JobStreet application automation for DeepSeek Harness.**

JagaLamar is a DSH bundle with a Host half and a native browser panel. It registers the runtime skill **Job-Hunting-Agent**, six tools, and the Ruang Kendali dashboard for an existing local [`jobstreet-auto`](../jobstreet-auto) engine. The tools let the agent inspect, control, configure, and run that engine without turning the conversation into an unguarded button marked “send”.

The plugin is real and installable. Version **0.3.0** adds the native Ruang Kendali panel to the Host foundation: checkpoint-aware pause, local reporting access, and read-only site verification. It is not the finished public release; see [docs/ROADMAP.md](docs/ROADMAP.md) for the remaining engine capabilities and release checks.

## Names and identifiers

| Object | Name | Role |
|---|---|---|
| Plugin | **JagaLamar** | DSH bundle that owns the gate, tool surface, skill, settings validation, run logs, and fail-safe state. |
| Skill | **Job-Hunting-Agent** | Steward skill inside JagaLamar. Canonical DSH skill identifier: `job-hunting-agent`, because DSH accepts only lowercase kebab-case skill names. |
| Engine | `jobstreet-auto` | Existing local executor: Playwright, scoring, letters, form answering, legacy pause controls, reports. Not bundled here. |

`Job-Hunting-Agent` remains the display name. Call `skill` with `name: "job-hunting-agent"`.

## What v0.3 installs

The bundle inserts one Host plugin row `jagalamar`, loads its client half into the DSH web shell, and registers:

| Tool | Purpose |
|---|---|
| `jagalamar_status` | Read-only state: plugin gate, legacy automation state, Windows Task, running bots, today's sent count, effective quota, target minimum, recent reports. |
| `jagalamar_control` | `pause` closes the plugin gate. `resume` opens it for future confirmed runs and requires `confirm: true` plus a fully quiescent legacy automation. |
| `jagalamar_settings` | `get`, `plan`, or `apply` supported preferences. `apply` requires `confirm: true`, writes atomically with backup and history, and never enables the gate. |
| `jagalamar_run` | `preview`, `dry_run`, or `apply` through the real engine. Every mode touches a real browser and requires `confirm: true`, an active gate, and a quiescent legacy automation. |
| `jagalamar_reports` | Read-only local report inventory and dated Markdown summary reader. Excel/Word files are listed for the normal present/document tools. |
| `jagalamar_verify` | Read-only site comparison through the engine's `verify.py`, with explicit confirmation, active gate, legacy-quiescence preflight, timeout, and local log. It never sends an application. |

The runtime skill is registered under `job-hunting-agent` with both model and user invocation enabled. It instructs the agent to use only these plugin tools and to ask for explicit confirmation before any consequential mode.

## Ruang Kendali

Select **JagaLamar** in the DSH sidebar. The main panel is a native client-slot plugin styled with Host theme tokens, so it follows light and dark themes. Its strings come from the Host locale service.

| Tab | What it shows and does |
|---|---|
| Overview | Plugin gate and pause/activation action, today's sent count against hard ceiling and target, retired automation status, the DSH daily task when the Host exposes one, and the latest report date. |
| Preferences | Editable keyword and accepted-location chips, one search center, expected salary, minimum score, and minimum listed salary. Changes stay in a local draft. |
| Daily limits | Hard daily ceiling and minimum target steppers. The ceiling cannot rise above the policy limit; lowering it clamps a higher minimum. |
| Reports | Lists local Markdown, Excel, and Word reports from the engine. Reads a Markdown summary in a preview card. Binary files stay available through the agent as file cards. |

Preferences and limits share one draft. **Review changes** validates locally, sends only fields that differ from the loaded baseline, asks the Host for a plan, and shows a before/after dialog. That plan returns a config revision. **Save changes** sends `confirm: true` and the reviewed revision only from that dialog. The Host backs up the old config and replaces it atomically. If the config changed after review, the save returns `SETTINGS_STALE`; the panel keeps the draft, reloads the latest baseline, and asks for another review. Discard restores the baseline and moves focus to the stable form heading. Invalid fields produce a focused error summary, inline errors, `aria-invalid`, and field links.

Pause is protective and available directly on Overview when the gate is active. Activation opens a confirmation dialog that explains the consequence and cannot proceed if legacy automation is not quiescent or a run is active. The dialog traps Tab focus, closes on Escape or Cancel when idle, and returns focus to the invoking control when that control is still available. Successful gate changes and saves move focus to the status notice so keyboard and screen-reader users hear the result. No run or submit button is exposed in the panel; actual sending remains with confirmed agent tools.

Browser requests go to authenticated Host routes under `/jagalamar/api/`. They require a live owner Peer through the Host's default admission, a custom `x-jagalamar-client` header, and matching Origin or same-site fetch metadata. They call the same Host functions as the tools. There is no second settings or pause implementation in the browser.

## Safety model in v0.3

- **Fail-safe gate.** Missing, unreadable, or invalid plugin state means paused. A fresh install is paused until the owner explicitly resumes it.
- **Legacy automation remains untouched and off.** The old Windows Task and its state file are never enabled or modified by the plugin. `jagalamar_run` and `resume` refuse unless the old state is paused, the old task is disabled, and no old bot process is running.
- **Plugin-scoped bridge.** Only the Python bridge process neutralizes the old in-process gate after verifying legacy quiescence. That lets the old engine run as the new executor while the old scheduler stays retired. The bridge does not modify the legacy state file or task.
- **Confirmation at the point of impact.** `apply`, `dry_run`, and even read-only-site `preview` require `confirm: true`; every mode opens a browser. The tool rejects missing confirmation. The panel confirms activation and preference saves with dialogs and never calls a run mode.
- **Hard daily cap.** `apply` passes `min(requestedLimit, remainingEffectiveQuota)`. Effective quota is `min(config.max_per_day, policyMaxPerDay)` with default policy ceiling **5/day**. A full quota returns `QUOTA_FULL`.
- **Target is not a guarantee.** `min_per_day` is stored as a target and reported as reached/shortfall. It never relaxes filters and never authorizes extra applications beyond the ceiling.
- **Atomic preferences.** `settings apply` validates first, backs up the old config under the plugin state directory, replaces `config.json` atomically, and records an audit entry. Failure leaves old settings intact. It never resumes automation.
- **Auditability.** Every run writes stdout/stderr to `<stateDir>/runs/<timestamp>-<mode>.log` and returns before/after sent counts from the next read-only status query.
- **Local data only.** No telemetry, cloud service, or credential reading. Identity fields from `config.json` are not returned by the tools.

- **Checkpoint-aware pause.** `jagalamar_control action=pause` closes the plugin gate immediately and signals an in-flight bridge. The existing engine checks that plugin gate at its safe checkpoints and raises its normal pause exception before the next search or submission step. The bridge catches it and reports `stoppedByPause: true`. If the process does not reach a checkpoint within `pauseGraceMs` (default 45 seconds), the plugin force-terminates its process tree and reports `forcedStop: true`. An application already in the final submit round may have completed; verify evidence instead of assuming zero sent.

Version 0.3 covers the normal run action and its checkpoint-aware pause. A separate browser-only `verify.py` process does not expose checkpoints; pausing it closes the gate for new work and falls back to the same grace-period process-tree stop.

## Prerequisites

- DeepSeek Harness `0.3.0-rc.4` compatible (`engines.dsh: ^0.3.0-rc.4`), desktop profile.
- Windows with `python` on PATH (tested with Python 3.14), Playwright, and a logged-in JobStreet Chrome profile as required by the engine.
- A local `jobstreet-auto`-compatible engine checkout. The repository deliberately does not vendor personal configs, cookies, application history, reports, or credentials.

Engine discovery order:

1. `config.engineDir` from the plugin row.
2. Environment `JAGALAMAR_ENGINE_DIR` or `JOBSTREET_AUTO_DIR`.
3. `~/Documents/deepseek-harness/default-workspace/jobstreet-auto` and the sibling `../jobstreet-auto` of this checkout.
4. `./jobstreet-auto` under the process cwd or the cwd itself.

Override in the user's profile patch when the engine lives elsewhere:

```yaml
- id: jagalamar
  name: dsh-jagalamar
  config:
    engineDir: C:/path/to/jobstreet-auto
    policyMaxPerDay: 5
```

Other optional config keys: `pythonExecutable` (default `python`), `stateDir` (default `~/.jagalamar`), `statusTimeoutMs` (default 20000), `runTimeoutMs` (default 3600000), `verifyTimeoutMs` (default 180000), `pauseGraceMs` (default 45000), `maxOutputChars` (default 12000).

## Install for development or local use

From a DSH session with `plugin_manager`:

1. Keep the companion engine in its own folder. Confirm its legacy automation is paused and its Windows Task is disabled.
2. Install this package directory as a DSH bundle, using the absolute path to this checkout as `target` for `install_bundle`.
3. Confirm `application` is `applied` and inspect the installed `JagaLamar` row and icon.
4. In a fresh session or after the catalog updates, call `skill` with `job-hunting-agent` or call `jagalamar_status`.

The plugin row is in `cordis.patch.yml`. Do not edit the profile's `package.json` or `cordis.patch.yml` by hand; let DSH install and change bundle state.

## Using Job-Hunting-Agent

Typical read-only request:

> Periksa keadaan JagaLamar. Berapa sisa kuota hari ini?

The agent loads `job-hunting-agent`, calls `jagalamar_status`, and answers from the structured status. It does not need to open a browser.

Tunable preferences in v0.3:

| Request field | Engine mapping | Notes |
|---|---|---|
| `keywords` | `keywords` | At least one; whitespace-normalized and deduplicated. |
| `areas` | `areas` | Location text fragments, at least one. |
| `areaSearchCenters` | `area_search_centers` | Exactly one city on v0.3; the engine still uses the first center. |
| `expectedSalary` | `expected_salary` | Monthly rupiah. |
| `maxPerDay` | `max_per_day` | 0 through `policyMaxPerDay` (5). |
| `minPerDay` | `min_per_day` | 0 through `maxPerDay`; reporting target only. |
| `minScore` | `selection.min_score` | 0 through 10. |
| `minListedSalary` | `selection.min_listed_salary` | Monthly rupiah; listed salary below this is skipped by the engine. |

Structured employment type, work arrangement, excluded areas, multi-center search, and the advanced-rules tab are not exposed yet. The Ruang Kendali form states this beside the supported fields. See the roadmap.

## Daily task replacement

The plugin does not create host schedules silently at install. To replace a retired Windows Task, create a DSH Automation task that opens a new standard session at the chosen time and delivers a prompt such as:

```text
Jalankan tugas harian JagaLamar sebelum bekerja mencari lowongan luar.
Muat skill job-hunting-agent lalu ikuti seluruh aturannya.
1. Panggil jagalamar_status dan periksa plugin.state.paused, activeRun, legacy.quiescent, serta effectiveQuota.
2. Jika plugin dijeda, legacy tidak tenang, atau kuota penuh, laporkan keadaan dan berhenti. Jangan memanggil resume atau mengubah setelan.
3. Jika aktif dan kuota tersedia, panggil jagalamar_run dengan mode "apply" dan confirm true. Batas adalah sisa kuota efektif; jangan melebihinya.
4. Laporkan sentTodayBefore, sentTodayAfter, newlySent, exitCode, kekurangan target minimum bila ada, dan lokasi laporan harian terbaru. Jangan mengklaim hasil karier yang tidak diukur.
```

This prompt is the owner's standing authorization for the scheduled run. Interactive runs still require explicit confirmation for each scope. Keep the old Windows Task disabled and the old DSH report task paused; this new task is the replacement path.

## Verify locally

From the repository root:

```powershell
npm run check
npm test
```

`npm run check` covers JavaScript syntax, Python compilation, bundle manifest and version consistency, icon constraints, and the `npm pack --dry-run` file list. `npm test` uses a fake engine fixture and never opens JobStreet or sends a real application. It covers the Host tools, bridge, authenticated Ruang Kendali routes, stale-review rejection, and quota enforcement. Read-only `jagalamar_status` can be exercised against the real engine without opening a browser.

The GitHub Actions workflow in [.github/workflows/ci.yml](.github/workflows/ci.yml) runs the same checks on `windows-latest` with Node.js 24 and Python 3.13. It has not run on GitHub yet because this checkout has no remote and has not been pushed. See [CONTRIBUTING.md](CONTRIBUTING.md) for change rules and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the trust boundaries and flows.

## Privacy

The repo excludes `.env`, credentials, cookies, browser profiles, personal configs, logs, reports, run state, and backups via `.gitignore`. Real state lives outside version control in `~/.jagalamar` by default. Do not commit a real `config.json` containing identity or contact data.

## Status and distribution

Version 0.3.0 is the current local release candidate. The package is marked private to prevent an accidental npm publication. No remote, npm publication, GitHub push, or remote CI run has been performed. Owner approval remains the gate before publication; remaining capability work is tracked separately from this local release baseline in [docs/ROADMAP.md](docs/ROADMAP.md).

## License

[MIT](LICENSE)
