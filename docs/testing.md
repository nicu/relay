# Testing

Three layers, each for what it's good at. `npm test`, then `npm run test:e2e`.

## Unit and component (Vitest, `src/**/*.test.{ts,tsx}`)

Pure decisions and verbs: `shared/`, `main/data/derive/`, `features/write-commands`, the read layer. Containers render through the real hooks against a fake preload bridge (`src/test/bridge.ts`, `globalThis.fakeBridge`): `answer(query, value)` says what a read returns, `calls` and `reads` record what was written and how many reads happened, `changed(topics)` broadcasts as main does. `renderApp` (`src/test/render.tsx`) renders as the app does.

## Main on a real schema

Tests of `src/main` are marked `// @vitest-environment node` and run on every migration in memory (`testDatabase`), with fakes only at the edges: Jira, the network, the model, the clock. `vi.mock('electron')` throwing proves a module needs no Electron. Tests marked `it.fails` are known bugs waiting on a decision: making one pass fails the suite until the marker goes.

## Mock builders (`typemockr`)

`npm run mocks` generates builders from the data models into `src/test/mocks/` (not committed): `MockIssue({ summary: 'Fix it' })` is a complete, valid `Issue` with sensible defaults, so a test names only what it cares about. `typemockr.json` maps names to realistic values (a status name is a status, not a person's name). Optional fields are left out, so add what a test needs. The seed is fixed in `src/test/setup.ts`, so a failure reproduces.

## End to end (Playwright, `e2e/`)

The real app, built, on demo data (`RELAY_DEMO`, `src/main/demo/`): a seeded team in its own folder, offline, secrets in memory, so nothing can reach Jira or the keychain. Each test gets a fresh seed. Only the Jira flows put it online, against a fake Jira (below).

- `e2e/flows/`: what a user does, across pages.
- `e2e/reuse.spec.ts`: the same thing is the same component wherever it shows.
- `e2e/performance.spec.ts`: budgets for what a user would feel, and memory, DOM nodes and listeners after walking the pages.
- `e2e/privacy.spec.ts`: secrets never reach the renderer, and neither it nor main reaches anything outside the app (with a fake Jira, nothing but it).
- `e2e/flows/jira.spec.ts`: what reaches Jira. The `test` of `e2e/fake-jira/` starts a fake Jira for the test (`FakeJira`, a Node server on `127.0.0.1`) and launches the app with `RELAY_DEMO_JIRA=<its origin>`: the demo's site points there and it is online, and the fake is the only host main reaches (`src/main/demo/network.ts` guards `fetch`, Electron's `net` and session, Node's `http`/`https`). The fake starts from the seed (read from the demo's database), keeps every write, and records every request (`jira.request(match)` waits for one, `jira.received(match)` lists them). It answers only the routes and JQL the app sends (`routes.ts`, `jql.ts`); anything else is a 501, which fails the test. `failNext`, `dropNext` (done, but the answer is lost) and `rateLimitNext` make the next matching request fail; `screen(statusId, fields)` gives the moves into a status a screen. `goOffline(app)` / `goOnline(app, page)` take the connection away and give it back.

## data-testid

Everything a user can act on or has to read has one. Controls derive theirs from their accessible name (`deriveTestId`, `primitives/testId.ts`: `button-mark-as-done`); presenters name what they draw, `<area>-<thing>`, and the same thing has the same id everywhere: an issue row is `issue-row` on every list, with `data-issue-key`. `expectEveryControlHasTestId` (`src/test/testIds.ts`) fails on a control without one.

## Boundaries

`npm run lint` also fails on what breaks the structure: imports across roles (`.oxlintrc.json`), and the data bridge outside `renderer/data/`, looks in presenter or layout CSS, colour literals outside the tokens, and top-level lowercase functions in a container and ternaries more than two levels deep (`scripts/check-boundaries.mjs`).
