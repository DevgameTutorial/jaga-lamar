# JagaLamar architecture

JagaLamar connects one DeepSeek Harness profile to one local `jobstreet-auto` checkout. It adds a guard and a clear control surface around the existing executor.

| Part | Location | Responsibility |
|---|---|---|
| DSH bundle row | `cordis.patch.yml` | Inserts the Host plugin `jagalamar` as `dsh-jagalamar`. |
| Host plugin | `index.js` | Registers six tools, the runtime skill, optional schedule projection, and authenticated browser routes. |
| Host operations | `src/core.js` | Owns the fail-safe gate, settings draft/apply validation, quota enforcement, run locks, logs, reports, verification, and the Python bridge. |
| Bridge | `runtime/jagamalar_bridge.py` | Reads engine state without a browser; starts the existing engine with an allow-listed mode and a plugin-scoped checkpoint gate after proving legacy quiescence. |
| Skill | `skills/job-hunting-agent/SKILL.md` | Tells the model which tool routes a request, which confirmation is required, and how to report evidence. DSH runtime id: `job-hunting-agent`. |
| Browser routes | `src/ui-api.js` | Exposes allow-listed GET/POST operations to the authenticated DSH page and maps errors. Calls `src/core.js`, not a second implementation. |
| Client panel | `client.js` | Plain JavaScript loaded by the DSH module loader. Registers the sidebar entry and main panel, renders Ruang Kendali, and calls `/jagalamar/api/`. |

## Trust boundaries

1. **Model to Host tools.** The skill asks for explicit confirmation. The tool also requires `confirm: true` for browser modes, resume, and settings apply. The Host cannot read the conversation to infer consent; the model must supply the explicit confirmation after asking.
2. **Host to engine.** The old Windows Task and old state file stay off. The bridge verifies the old state is paused, the old task is disabled, and no old bot PID is running. Only then does its Python process replace the old in-process gate with the plugin state file. The engine can raise its normal pause exception at a safe checkpoint; grace expiry force-stops the process tree.
3. **Browser to Host.** Every route asks DSH for an owner Peer. It also checks a custom `x-jagalamar-client` header, matching Origin when supplied, and non-cross-site fetch metadata. These checks complement DSH authentication and block cross-site form posts.
4. **Host to repository.** The repository contains no engine config, identity, logs, reports, backups, browser profile, cookies, or plugin state. Runtime files go under `~/.jagalamar` by default and are ignored by Git and npm packaging.

## Main flows

### Status

`jagalamar_status` or GET `/jagalamar/api/status` calls `getStatus()`, which reads plugin state and runs the bridge's read-only `status` command. The status projection includes legacy task/enablement, running PIDs, today's sent rows, configured quota, effective quota under the plugin policy ceiling, target shortfall, and recent report names. It does not return identity or contact fields.

### Guarded run

POST `/jagalamar/api/control` handles pause and activation. A run is available only as the agent tool `jagalamar_run`; Ruang Kendali has no run button.

`runAutomation()` checks fail-safe state, mode, confirmation, active gate, run lock, and legacy quiescence. It passes only `--preview <n>`, `--dry-run --limit <n>`, or `--limit <n>` to the existing `bot.py`. For `apply`, the effective limit is `min(requested, effectiveCeiling - sentToday)`. Every run writes a local log and returns before/after sent counts plus target status.

### Preferences

GET `/settings` returns sanitized supported settings and a SHA-256 revision of the parsed live config. The panel stores that as its baseline. Only changed fields leave the browser for POST `/settings/plan`. The Host validates, diffs against the live config, returns before/after changes and the inspected revision, and writes nothing.

Saving posts only the planned patch, confirmation, and reviewed revision. `settings()` refuses a mismatch with `SETTINGS_STALE` before backup or write. A successful apply writes a backup under the state directory, replaces `config.json` atomically, appends `settings-history.jsonl`, and returns a new revision. It never changes the plugin gate.

### Reports and checks

`jagalamar_reports` and GET `/reports` read recognizable local Markdown, Excel, and Word filenames from the engine reports directory. Only dated or latest Markdown is returned as text; binary documents remain available to the agent's present/document tools.

`jagalamar_verify` requires confirmation, an active gate, no active run, and legacy quiescence. It runs the engine's `verify.py` read-only, captures output in a local log, and reports exit/timeout/pause facts. It never writes `sent` rows.

## Compatibility and limits

The bundle targets DSH `^0.3.0-rc.4` and was installed and exercised on the desktop profile with that release. The browser artifact is plain JavaScript and asks only for `react` through the Host module table. It uses no third-party modules, build step, CDN, iframe, or copied Harness Client package.

Version 0.3.0 supports one search center. Structured employment type, work arrangement, excluded areas, multi-center search, feedback summaries, and contract history views remain roadmap items. See [ROADMAP.md](ROADMAP.md) and [SECURITY.md](../SECURITY.md).
