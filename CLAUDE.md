# Relay

Electron + Vite + React + TypeScript desktop app for managing Jira issues: offline-first, local SQLite, Jira Cloud REST v3.

Design mockups live in `reference/` (gitignored, local only). Treat them as the visual spec: replicate their values through tokens, never copy their markup.

## UI: four roles

Every renderer component is exactly one of these. Name the file after its role.

- **`XxxContainer`**: wiring. Calls hooks (UI hooks and data hooks), picks what to render, passes props. A view's logic lives in the hooks it calls; a pure decision in `src/shared` or `view-models/`.
- **`XxxLayout`**: arranges regions and leaves named slots (`ReactNode` props) to fill. No data, no colours.
- **`XxxPresenter`**: draws one thing from its props, and decides nothing. Composes primitives; its CSS only arranges (flex, gap, padding from tokens).
- **Primitives** (`Button`, `Text`, `Surface`, ...): the only components that set colours and sizes, always from CSS variables in `src/renderer/styles/tokens.css`.

Read [docs/ui-structure.md](docs/ui-structure.md) before adding a component, a token, a theme value, or platform-specific window chrome.

Layout comes from structure (grid tracks, flex, stacking alternatives in one cell), not `calc()` or hard-coded sizes; a token only for a real design value.

A header's control is a `HeaderItem` with an `id` listed in its toolbar (`src/shared/toolbars.ts`), so the user can keep it in the ⋯: read [docs/toolbars.md](docs/toolbars.md).

`.oxlintrc.json` enforces the direction: presenters, layouts and `view-models/` never reach hooks, data or containers, primitives nothing above them, `src/main` never the renderer, `src/shared` neither.

## Headless first: everything runs without a UI

The same functionality runs from a click, a command, an MCP tool, automation, and later plugins. The UI is one client of it, connected through hooks, callbacks and selectors.

- Behaviour lives behind a named query, mutation or `main` command, and returns a result. Only a choice or a dialog is the window's: it shows what the command returned (`issues.move` returns `asks`; the window opens the dialog).
- A `window` command is for what has no meaning without a window: focus, panels, menus, navigation, the page's selection. If it changes data and needs no choosing, it's a `main` command (`features/write-commands.ts`). One that acts on the selection only resolves it, then runs something that takes explicit targets.
- Decisions are pure functions in `src/shared` (`planColumnMove`), so main, MCP and the renderer all make them the same way.
- Judge a new API by whether a plugin could call it unchanged.

Read [docs/commands.md](docs/commands.md) › Commands (Host).

## Reuse first: new screens behave like the existing ones

- Before adding anything, find the piece that already does it (primitive, presenter, container, hook, data shape, token, helper) and use it or extend it minimally. A near-duplicate (a second tag, chip, group header, person shape, list) is a bug.
- A new page works like My work and Inbox: every list of rows uses the shared virtual components; every action is a command with a palette entry and shortcut; data changes go through `useMutation` and undo; keyboard navigation, key hints and context menus are the same; view state persists through the same mechanisms.
- When delegating to an agent, put this section in its brief with the closest existing feature to copy.

Read [docs/epic-page.md](docs/epic-page.md) before touching the epic page or planning its next parts.

## Feature modules: start simple

- The core (Inbox, My work, Timesheet, Search, epics, projects) is always there; everything else is a module with a switch in Settings › Features (`src/shared/modules.ts`). A fresh install turns on the everyday ones (`MODULES_ON_AT_FIRST`); Playbooks, Plugins and Activity start off. Off is hidden, never removed.
- A new page, command family, Settings section or MCP tool family belongs to the core or to one module, named in its definition.

Read [docs/modules.md](docs/modules.md) before adding a page, a command family, a Settings section or an MCP tool family.

## Commands and stores: everything is piped by name

- Every action is a named **command** in `src/shared/commands.ts`; clicks, shortcuts, menus, the tray, MCP tools and other commands all run it by id (`runCommand` in the renderer, `context.commands.run` in main). No trigger calls a feature directly.
- App-wide live state is a named **store** in `src/shared/stores.ts`, owned by main and read in any window with `useStore`. Renderers change it only by running commands.
- Main-side features live in `src/main/features/`, one `registerXxx(context)` each, composed in `src/main.ts`.

Read [docs/commands.md](docs/commands.md) before adding a command, store, shortcut, menu item, or feature module.

## Tests

Write tests for what you change. Read [docs/testing.md](docs/testing.md) before adding one.

- User flows in `e2e/` run the real app on seeded demo data (`RELAY_DEMO`), which can't reach Jira. Test what a user does across steps, not implementation details.
- Everything a user can act on or read has a `data-testid`, the same one wherever it's drawn.
- The same thing is the same component everywhere: `e2e/reuse.spec.ts` says so; a new place that shows an issue row joins it.
- Build test data with the typed builders (`MockIssue({ ... })`, `npm run mocks`), naming only what the test cares about.
- Budgets for speed, memory and secrets are `e2e/performance.spec.ts` and `e2e/privacy.spec.ts`.

## Data: main process owns it

- SQLite is written by the main process only. It is the single source of truth for every window, view, and the menu bar. Utility processes may read it on read-only connections: the read worker (`src/main/reads/`), which answers windows' heavy reads off main's thread.
- A read never writes (no lazy indexing inside a query): it may run in the read worker. A query that is a function of what's stored alone joins `WORKER_QUERIES`.
- The renderer never talks to Jira and never holds credentials. It reads and mutates through the preload bridge.
- Reads return local data immediately; Jira refreshes happen in the background and arrive as change broadcasts.
- Writes apply locally first, queue in the outbox, and push to Jira when online.
- React reads data only through dedicated data hooks in `src/renderer/data/` (`useIssueDetails`, `useIssueField`, ...), called from containers and hooks.
- Every error goes through `context.errors.record(...)` (redacted, kept for the Errors page and `get_errors`): see docs/data-layer.md › Error log.

Read [docs/data-layer.md](docs/data-layer.md) before touching SQLite, Jira calls, sync, IPC data channels, or data hooks, and [docs/auth-broker.md](docs/auth-broker.md) before touching OAuth sign-in or `server/auth-broker/`.

## Rules: what reaches Inbox

- Every Jira event, issue state and workday is checked against user rules (`src/shared/rules/`, engine in `src/main/rules/`). Only what a rule sends to Inbox shows in the list; everything else is hidden, not deleted.
- One deterministic engine with dry run and apply, used on change, after sync, on schedule and on demand.

Read [docs/rules.md](docs/rules.md) before touching rules, the inbox's levels, notifications, the Rules page, its Preview, or the rule tools of the Assistant and MCP.

## MCP server: another data client

- Main hosts an MCP server (`src/main/mcp/`) so LLM apps can read and change Jira data. The server is on or off (off by default); each client has its own level, `off` / `read` / `read-write` (Settings › Access).
- Tools call the same query and mutation registry as the renderer, so they work offline and their writes go through the outbox.

Read [docs/mcp-server.md](docs/mcp-server.md) before touching MCP tools, its transport or auth, its settings UI, or the stdio bridge.

## Assistant: drafts from the issue and its code

- Main runs a model (local OpenAI-compatible, or Claude / OpenAI with the user's API key) in a utility process with read-only, repo-confined code tools; drafts reach Jira only when the user posts them.
- Any chat's subject can instead open in an outside AI app (Claude Code, Claude, Codex / ChatGPT, ChatGPT web) with a short prompt prefilled, reading the rest through Relay's MCP tools: `agents.open`.

Read [docs/assistant.md](docs/assistant.md) before touching the Assistant, its worker or code tools, the Model settings, linked repositories, or the Assistant's drafts, and [docs/open-in-apps.md](docs/open-in-apps.md) before touching Open in…, its links or the composer's Send menu.

## Plugins: Relay's own UI, a plugin's commands

- A plugin (`examples/<id>/` for those Relay ships, off until turned on; a manifest and `definePlugin`) adds commands and fills slots the app draws (`shared/plugins/slots.ts`), never UI of its own. It runs in its own utility process, and reaches the app only through `relay`, checked against what the user granted (`off` / `read` / `read-write`, files `open` / `save`), like MCP.

Read [docs/plugins.md](docs/plugins.md) before touching plugins, a slot, the plugin API, or Lucide icons.

## Security: nothing leaves unchecked

- Everything main hands the system or another app (links, AI apps, files shown, login item, global shortcut, notifications, relaunch, downloads, file writes, registry values, the trash) goes through `context.outbound` (`src/main/outbound/`); links only through `checkLink`'s allow-list. Demo mode records them instead.

Read [docs/security.md](docs/security.md) before touching opening links, windows' webPreferences or navigation, the app's schemes, or anything that launches another app.

## Updates: releases of this repository

- Builds publish to this public repository, `nicu/relay` (`nicu/relay-releases` up to 1.1.0); the app checks its latest release. macOS downloads the zip (no Developer ID yet), Windows installs with Squirrel, Linux opens the release page.

Read [docs/updates.md](docs/updates.md) before touching updates, publishing, or the docs site's deploy.

## Guide videos: tutorials on the docs site

- The docs site's tutorials are short narrated videos of the real app (`e2e/guides/*.clip.ts`), each a persona's real story. A new one starts by working out the feature as a user would, from the code and the app's own words, then a caption script the user agrees to before any code.

Read [docs/clip-spec.md](docs/clip-spec.md) before planning, scripting or recording a Guide video.

## Checks

Run `npm run typecheck` and `npm run lint` after every change. `docs/reference/` is made from the definitions: after changing a command, query, mutation, store, settings row or MCP tool, run `npm run docs:reference` (lint fails until you do).
