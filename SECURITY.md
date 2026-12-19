# Security and safe operation

JagaLamar can send real job applications. Treat `jagalamar_run` with `mode: "apply"` and `jagalamar_control` with `action: "resume"` as consequential actions.

## Defaults

- A fresh state directory is paused.
- The legacy engine gate and Windows Task remain paused and disabled; the plugin refuses to run unless the legacy automation is fully quiescent.
- Every run opens a real browser and requires `confirm: true`.
- `apply` is capped by the remaining daily quota and the plugin policy ceiling.
- Settings apply is atomic, backed up, and never activates automation.
- The Ruang Kendali panel exposes no run or submit button. Its pause call is protective; activation and preference save each require a confirmation dialog.

## Browser routes

The browser half calls `/jagalamar/api/` over the authenticated DSH web carrier. Every route declares `auth: "required"` and also checks that the admitted Peer is the owner. Requests must carry `x-jagalamar-client: ruang-kendali-v1`, a matching Origin when one is supplied, and non-cross-site `Sec-Fetch-Site` metadata. POST routes require `application/json` and bodies are capped at 64 KiB. Routes accept only allow-listed actions and fields, then call the shared Host functions used by the agent tools.

Settings apply is optimistic: the review plan returns a SHA-256 revision of the parsed live config, the panel submits only fields that differ from its loaded baseline plus that revision, and a mismatch returns `SETTINGS_STALE` before backup or write. This prevents a stale dialog from restoring a value changed elsewhere after review. Direct agent tool calls may omit the revision and then validate against the latest config; passing `expectedRevision` gives them the same protection.

The custom header is a CSRF defense, not an authentication factor. Authentication remains with DSH. A same-origin script already running in the authenticated owner page has the same authority as the owner's UI, so review third-party client plugins with that trust boundary in mind.

## Report a problem

Do not open a public issue containing cookies, account credentials, personal config, application history, logs, or screenshots of a live signed-in account. Until a private reporting address exists, share only a sanitized reproduction made with `test/fixtures/fake-engine`. Screenshots of the real panel can include unrelated personal sidebar content and should be cropped or redrawn from fixtures before sharing.

## Scope

The plugin repository never stores browser profiles or JobStreet sessions. It invokes the existing local engine; security of that engine, Playwright, Chrome, Windows Task Scheduler, and the JobStreet account remains with their respective owners.
