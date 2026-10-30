# Relay

Electron + Vite + React + TypeScript desktop app for managing Jira issues: offline-first, local SQLite, Jira Cloud REST v3.

Design mockups live in `reference/` (gitignored, local only). Treat them as the visual spec: replicate their values through tokens, never copy their markup.

## UI: four roles

Every renderer component is exactly one of these. Name the file after its role.

- **`XxxContainer`**: the only place with logic. Calls hooks (UI hooks and data hooks), handles events, picks what to render, wires props.
- **`XxxLayout`**: arranges regions and leaves named slots (`ReactNode` props) to fill. No data, no colours.
- **`XxxPresenter`**: draws one thing from its props. Composes primitives; its CSS only arranges (flex, gap, padding from tokens).
- **Primitives** (`Button`, `Text`, `Surface`, ...): the only components that set colours and sizes, always from CSS variables in `src/renderer/styles/tokens.css`.

Read [docs/ui-structure.md](docs/ui-structure.md) before adding a component, a token, a theme value, or platform-specific window chrome.

Layout comes from structure (grid tracks, flex, stacking alternatives in one cell), not `calc()` or hard-coded sizes; a token only for a real design value.

## Reuse first: new screens behave like the existing ones

- Before adding anything, find the piece that already does it (primitive, presenter, container, hook, data shape, token, helper) and use it or extend it minimally. A near-duplicate (a second tag, chip, group header, person shape, list) is a bug.
- A new page works like My work and Inbox: every list of rows uses the shared virtual components; every action is a command with a palette entry and shortcut; data changes go through `useMutation` and undo; keyboard navigation, key hints and context menus are the same; view state persists through the same mechanisms.
- When delegating to an agent, put this section in its brief with the closest existing feature to copy.

Read [docs/epic-page.md](docs/epic-page.md) before touching the epic page or planning its next parts.

## Commands and stores: everything is piped by name

- Every action is a named **command** in `src/shared/commands.ts`; clicks, shortcuts, menus, the tray, MCP tools and other commands all run it by id (`runCommand` in the renderer, `context.commands.run` in main). No trigger calls a feature directly.
- App-wide live state is a named **store** in `src/shared/stores.ts`, owned by main and read in any window with `useStore`. Renderers change it only by running commands.
- Main-side features live in `src/main/features/`, one `registerXxx(context)` each, composed in `src/main.ts`.

Read [docs/commands.md](docs/commands.md) before adding a command, store, shortcut, menu item, or feature module.

## Data: main process owns it

- SQLite lives in the main process only. It is the single source of truth for every window, view, and the menu bar.
- The renderer never talks to Jira and never holds credentials. It reads and mutates through the preload bridge.
- Reads return local data immediately; Jira refreshes happen in the background and arrive as change broadcasts.
- Writes apply locally first, queue in the outbox, and push to Jira when online.
- React reads data only through dedicated data hooks in `src/renderer/data/` (`useIssue`, `useIssueComments`, ...), called from containers.

Read [docs/data-layer.md](docs/data-layer.md) before touching SQLite, Jira calls, sync, IPC data channels, or data hooks, and [docs/auth-broker.md](docs/auth-broker.md) before touching OAuth sign-in or `server/auth-broker/`.

## Rules: what reaches Inbox

- Every Jira event, issue state and workday is checked against user rules (`src/shared/rules/`, engine in `src/main/rules/`). Only what a rule sends to Inbox shows in the list; everything else is hidden, not deleted.
- One deterministic engine with dry run and apply, used on change, after sync, on schedule and on demand.

Read [docs/rules.md](docs/rules.md) before touching rules, the inbox's levels, notifications, the Rules page, its Preview, or the rule tools of the Assistant and MCP.

## MCP server: another data client

- Main hosts an MCP server (`src/main/mcp/`) so LLM apps can read and change Jira data. Off by default; modes `off` / `read` / `read-write`.
- Tools call the same query and mutation registry as the renderer, so they work offline and their writes go through the outbox.

Read [docs/mcp-server.md](docs/mcp-server.md) before touching MCP tools, its transport or auth, its settings UI, or the stdio bridge.

## Assistant: drafts from the issue and its code

- Main runs a model (local OpenAI-compatible, or Claude / OpenAI with the user's API key) in a utility process with read-only, repo-confined code tools; drafts reach Jira only when the user posts them.
- Any chat's subject can instead open in an outside AI app (Claude Code, Claude, Codex / ChatGPT, ChatGPT web) with a short prompt prefilled, reading the rest through Relay's MCP tools: `agents.open`.

Read [docs/assistant.md](docs/assistant.md) before touching the Assistant, its worker or code tools, the Model settings, linked repositories, or the suggestion card, and [docs/open-in-apps.md](docs/open-in-apps.md) before touching Open in…, its links or the composer's Send menu.

## Updates: a public releases repository

- Builds publish to `nicu/relay-releases` (releases and issues, no source); the app checks its latest release. macOS downloads the zip (no Developer ID yet), Windows installs with Squirrel, Linux opens the release page.

Read [docs/updates.md](docs/updates.md) before touching updates, publishing, or the releases repository.

## Checks

Run `npm run typecheck` and `npm run lint` after every change.
