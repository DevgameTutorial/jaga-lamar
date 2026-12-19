# Security and safe operation

JagaLamar can send real job applications. Treat `jagalamar_run` with `mode: "apply"` and `jagalamar_control` with `action: "resume"` as consequential actions.

## Defaults

- A fresh state directory is paused.
- The legacy engine gate and Windows Task remain paused and disabled; the plugin refuses to run unless the legacy automation is fully quiescent.
- Every run opens a real browser and requires `confirm: true`.
- `apply` is capped by the remaining daily quota and the plugin policy ceiling.
- Settings apply is atomic, backed up, and never activates automation.

## Report a problem

Do not open a public issue containing cookies, account credentials, personal config, application history, logs, or screenshots of a live signed-in account. Until a private reporting address exists, share only a sanitized reproduction made with `test/fixtures/fake-engine`.

## Scope

The plugin repository never stores browser profiles or JobStreet sessions. It invokes the existing local engine; security of that engine, Playwright, Chrome, Windows Task Scheduler, and the JobStreet account remains with their respective owners.
