# Contributing to JagaLamar

JagaLamar is local-first job-application automation. Keep changes small enough to review, and keep the safety boundary intact.

## Before changing code

- Open a GitHub issue for a behaviour change or new engine capability. Security reports go through [SECURITY.md](SECURITY.md), not a public issue.
- Never paste cookies, account credentials, contact details, real application history, reports from a personal account, or screenshots of a signed-in JobStreet page. Use a reproduction based on `test/fixtures/fake-engine`.
- Confirm that the change belongs in the plugin. Scoring, browser form filling, letter generation, and legacy pause controls live in `jobstreet-auto`. The plugin owns the gate, agent tools, Ruang Kendali, supported settings validation, and evidence presentation.

## Local setup

The plugin has no npm runtime dependencies. Use Node.js 24 or later and Python 3.13 or later. On Windows, `python` must resolve to the interpreter that runs the engine bridge.

```powershell
npm run check
npm test
```

`npm run check` checks JavaScript syntax, compiles the Python bridge, validates the bundle manifest, and inspects the `npm pack --dry-run` file list. `npm test` uses Node's test runner and a fake engine. It does not open a browser, launch the real engine, change the real config, or send applications.

To load the plugin in a local DSH profile, follow the installation steps in [README.md](README.md). Let DSH's Plugin Manager install the bundle. Do not copy packages into the profile by hand or commit profile files.

## Change rules

- Agent tools and Ruang Kendali call the same Host functions in `src/core.js`. Do not duplicate pause or settings logic in `client.js`.
- Real application submissions and gate activation remain explicit actions. A preference save, page refresh, or retry must never resume automation.
- UI text goes through the Host locale service. Use `--dsw-alias-*` theme tokens for colors and inherit the Host font. Do not import a DSH Client package or add an iframe.
- Keep the legacy state file and Windows Task untouched. The bridge verifies legacy quiescence before starting an engine run.
- Add tests for behaviour changes. For stale settings review, keep the revision guard and confirm that an external config value survives the rejected write.
- Update [CHANGELOG.md](CHANGELOG.md), [README.md](README.md), and [docs/ROADMAP.md](docs/ROADMAP.md) when behaviour or scope changes. State only what you verified.

## Pull requests

Describe the problem, the change, the safety effect, and the commands you ran. Include screenshots only when they contain fixture data or no account information. A pull request does not authorize a push to a remote, npm publication, or enabling live job applications; the repository owner handles publication and activation.
