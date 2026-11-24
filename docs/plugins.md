# Plugins

A plugin adds commands and fills places the app already draws, as a Raycast extension does: never its own UI. The plan and what comes next is [plans/plugins.md](plans/plugins.md); this is how it works now.

## Pieces

| piece    | where                                                        | what it does                                                                                                                                                                                                                                      |
| -------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest | `src/plugins/<id>/plugin.json`, `shared/plugins/manifest.ts` | id, name, version, description, `access` (`read` / `read-write`), `files` (`open`, `save`), `commands` (name, title, ⌘K section), `contributions` (slot, command, title, Lucide icon, priority). `parseManifest` checks it and says what's wrong. |
| Slots    | `shared/plugins/slots.ts`                                    | where a plugin may draw, and the context its command gets there. Today only `timesheet.header`: `{ range, date, days }`, the days the view shows (`visibleDaysOn`).                                                                               |
| The API  | `shared/plugins/api.ts`                                      | `relay` as a plugin sees it: `query`, `mutate`, `run`, `toast`, `files.open`, `files.save`; a module is `definePlugin({ commands: { name: (input, relay) => … } })`.                                                                              |
| Bridge   | `main/plugins/bridge.ts`                                     | the one door: every `relay` call is checked against the plugin's grant and the capability table (`shared/access.ts`), then run through the same query and mutation registries and command bus as windows and MCP. Electron-free.                  |
| Host     | `main/plugins/host.ts`                                       | one utility process per plugin, started on its first command, gone after a minute idle; a command that hangs a minute is cut off with its process. A crash or a cut-off is reported (`onStopped`). Electron-free.                                 |
| Sandbox  | `main/plugins/sandbox.ts`                                    | the plugin's code in a `vm` context holding nothing from outside it (below). Electron-free.                                                                                                                                                       |
| Worker   | `main/plugins/worker.ts` → `.vite/build/plugin-host.cjs`     | the plugin's process: takes its own network away, then loads the plugin's code into the sandbox and passes `relay` calls to main. The process is what a crash or hang stays inside; the bridge is what holds a plugin to its grant.               |
| Feature  | `main/features/plugins.ts`                                   | the built-in manifests, store `plugins.list` (manifest, access, last error, why it stopped), commands `plugins.run`, `plugins.setAccess` and `plugins.restart`.                                                                                   |

## Access

- A plugin is one row of Settings › Access, beside the Assistant and each MCP client, with the same Off / Read / Read & write (docs/security.md › Access). Preference `pluginAccess` (by plugin id; one not named is off). Windows can't set it with `settings.set` (`MAIN_ONLY_PREFERENCES`): `plugins.setAccess` does, never above what the manifest asks (`grantedAccess`). Turning a plugin off stops its process.
- Turning a plugin on, or from read to read-write, from a window asks first in main's own dialog (`askFromWindow` in `core/ipc-params.ts`, given store `plugins.list` for its name and manifest; [security.md](security.md) › Settings that widen access). Narrowing, or asking for more than the manifest does (it gets no more), asks nothing.
- `off`: nothing drawn, no ⌘K rows, `plugins.run` refuses. `read`: queries, read commands, toasts, and the file grants its manifest names. `read-write`: also mutations and commands that change things, never recorded for undo (as MCP's).
- Whatever it was granted, a plugin reaches only what the capability table, `shared/access.ts`, lets that level reach directly (`QUERY_ACCESS`, `MUTATION_ACCESS`, one entry for every name, so a new query or mutation is decided there before it type-checks; `COMMAND_ACCESS` for commands; `mayQuery`, `mayMutate`, `mayRunCommand`). A read plugin runs no mutation at all. Reads: Jira data and what the user keeps beside it (issues, lists, search, comments, worklogs, activity, inbox, people, decisions, releases). Never other clients' MCP requests, chats, the error log, captures, settings info, rules, skills, change sets, nor the Assistant's drafts and suggestions. Writes (Read & write): issue, comment, worklog, link and field edits, new issues, timers, decisions and release notes. Never an approval (`mcpRequestApprove`), applying a change set, rules or skills (import, create, delete), Inbox state, drafts to publish or accept, deleting comments, worklogs, attachments, captures or chats. The bridge refuses the rest: the call throws `<Plugin> may not read mcpRequests.`, and a command that lets it through fails, recorded by `plugins.run` in the error log.
- `relay.run(id, params)` runs a main command by id, as automation does (no window), and answers its result: only those `COMMAND_ACCESS` names, at the level their effect needs (read: `people.search`, `playbooks.plan`, `rules.run`, `sync.refreshAll`, `activity.refresh`; read & write: the timer commands and `issues.move`), and `issues.jqlSearch` only while Allow Jira searches (`mcpAllowJql`) is on. Never a window's command, a setting, access, an approval or another plugin's (`plugins.run`): `<Plugin> may not run settings.set.`
- Files never name a path. `files.open` writes `userData/exports/<plugin>/<name>` and opens it with `context.outbound.openPath` (the system's default app; recorded in demo mode). When nothing opens it, a plugin with `save` gets the save dialog instead. `files.save` is the save dialog.
- Settings › Access's list (`{ type: 'access-list' }`, `SettingsAccessListContainer`, `AccessLevelPresenter`): each plugin's name, what it does and asks for, its last failure (`pluginRowView`), and Off / Read (/ Read & write, when it asks to write; `access-level` with `data-access-row="plugin:<id>"`); Restart once it stopped.
- A plugin has no network: nothing in `relay` reaches one, and its process refuses every connection (`net.Socket`'s `connect`, UDP, Node's raw bindings), whatever asks.

## The sandbox

`vm` alone doesn't hold code in: a function made outside a context leads back out (`console.log.constructor` is the process's `Function`, which compiles `return process`). So `createPluginSandbox` hands the context nothing of its own:

- The context's global is made in it (`vm.constants.DONT_CONTEXTIFY`), and code generation from strings and WebAssembly are off, so the context's own `Function` and `eval` compile nothing.
- A bootstrap run inside builds `relay`, `console`, `setTimeout`, `clearTimeout` and `module` as the context's own functions. They close over a `host` (and the `JSON` taken before the plugin runs) that plugin code can't reach.
- Everything crossing is a string or a number: calls and answers as JSON, parsed by the context's own `JSON`; timers by id. The outside functions never throw into the context.
- No `require`, `process`, `Buffer`, `fetch`, `import()`, `URL` or text codecs.

`sandbox.test.ts` tries the ways out (every handed-in function's `constructor`, the global's, an answer's, an error's, `eval`, `import()`); `e2e/privacy.spec.ts` tries them in the built process. `vm` is still no hard boundary (an engine bug can cross it), hence the process's own refusals and the bridge's checks. Electron's utility processes ignore Node's `--permission`.

## When a plugin stops

A process that exits on its own, or a command cut off after a minute, stops the plugin: `stopped` in `plugins.list` says why. Its buttons stay drawn, disabled (and disabled in ⋯), its ⌘K rows go, `plugins.run` refuses, and Settings › Access says why with **Restart** (`plugins.restart`). Turning it off and on again restarts it too. A command that only throws doesn't stop it: that's its last error.

## Commands and slots

- A plugin's command is `<plugin>.<name>` (`pluginCommandId`), run through the one catalog command `plugins.run { command, context?, params? }`, so clicks, ⌘K, MCP and automation all go the same way. MCP's `run_plugin { command?, params? }` runs it for a client at least as trusted as the plugin (`mayRunPlugin`: a read client runs only a read plugin's commands); without `command` it lists those it may run. Its result is the handler's; a failure toasts `<Plugin>: <why>` and shows in Settings until it runs again.
- A view fills a slot with `usePluginSlot(slot, context)`: the contributions of plugins that are on (`pluginActions`), and `run(command)`. While mounted, the slot and its context are in the window's `shownSlots`, so ⌘K lists the plugin's commands that have a `palette` section (`pluginPaletteEntries`, `pluginRows`), run with that context.
- `timesheet.header` draws each contribution as a `ToolButton` in a `HeaderItem` (`plugin-action`, `data-command`): `low` is priority −10, below the header's own buttons, so it folds into ⋯ first (`HEADER_PRIORITY`).

## Icons

A contribution's `icon` is a Lucide name; `Icon` takes it as `lucide:<name>` (`primitives/lucide.ts`). Each Lucide icon is its own chunk, loaded the first time it's drawn; an unknown name draws nothing. The app's own icon names (`cog`, `inbox`, `type-bug`, ...) draw Lucide's icons too, imported up front so they draw at once (`LUCIDE_GLYPHS` in `primitives/Icon.tsx`); only what Lucide has no icon for keeps a glyph of the app's own (`GLYPHS`: the outbox's dashed ring, My work's half circle, Triage, the window's caption buttons, dots).

## Built-in plugins

`src/plugins/<id>/`: `plugin.json`, `index.ts` (imports only `shared/plugins/api` and its own files) and its tests. `vite.plugins.config.mts` builds each to `.vite/build/plugins/<id>.cjs` (an entry in `forge.config.mts` too), and `BUILT_IN` in `features/plugins.ts` lists its manifest.

**Export CSV** (`worklogs-csv`, `read`, files `open` and `save`): the Timesheet header's _Export month as CSV_ (`file-down`, `low`) and ⌘K's _Export Timesheet month as CSV_. Whatever the Timesheet shows (day, week or month), it exports the whole month of the slot's `date` (`monthDays`): it reads `worklogs` for every Monday week the month touches (`mondaysOf`), keeps the worklogs in the month, and writes `Issue,Duration`, one `[KEY]: Summary` row per issue, the most time first, then `,<total>` (`csv.ts`), named `worklogs-<YYYY-MM>.csv`. From outside the header it takes `{ date }`. The toast: `Exported November 2026 · 5 issues · 12h 30m`, or `No worklogs in November 2026`.

## Tests

Unit: `shared/plugins/__tests__/manifest.test.ts`, `shared/__tests__/access.test.ts` (the capability table), `main/plugins/__tests__/bridge.test.ts` (grants, refusals beyond the table, `relay.run` by level and Jira search), `main/core/__tests__/ipc-params.test.ts` (turning one on asks), `host.test.ts` (a fake process, crashes and cut-offs), `sandbox.test.ts` (the ways out), `plugins/worklogs-csv/__tests__/csv.test.ts`, `renderer/view-models/__tests__/plugins.test.ts` (a stopped plugin too). End to end: `e2e/flows/plugins.spec.ts` (turn on; the day, week and month export the same month, from the button, from ⋯ when narrow, from ⌘K; off draws nothing) and `e2e/privacy.spec.ts` (the built plugin process gives its code no way out).
