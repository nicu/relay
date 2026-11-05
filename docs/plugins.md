# Plugins

A plugin adds commands and fills places the app already draws, as a Raycast extension does: never its own UI. The plan and what comes next is [plans/plugins.md](plans/plugins.md); this is how it works now.

## Pieces

| piece    | where                                                        | what it does                                                                                                                                                                                                                                                          |
| -------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest | `src/plugins/<id>/plugin.json`, `shared/plugins/manifest.ts` | id, name, version, description, `access` (`read` / `read-write`), `files` (`open`, `save`), `commands` (name, title, ⌘K section), `contributions` (slot, command, title, Lucide icon, priority). `parseManifest` checks it and says what's wrong.                     |
| Slots    | `shared/plugins/slots.ts`                                    | where a plugin may draw, and the context its command gets there. Today only `timesheet.header`: `{ range, date, days }`, the days the view shows (`visibleDaysOn`).                                                                                                   |
| The API  | `shared/plugins/api.ts`                                      | `relay` as a plugin sees it: `query`, `mutate`, `toast`, `files.open`, `files.save`; a module is `definePlugin({ commands: { name: (input, relay) => … } })`.                                                                                                         |
| Bridge   | `main/plugins/bridge.ts`                                     | the one door: every `relay` call is checked against the plugin's grant, then run through the same query and mutation registries as windows and MCP. Electron-free.                                                                                                    |
| Host     | `main/plugins/host.ts`                                       | one utility process per plugin, started on its first command, gone after a minute idle; a command that hangs a minute is cut off with its process. Electron-free.                                                                                                     |
| Worker   | `main/plugins/worker.ts` → `.vite/build/plugin-host.cjs`     | runs the plugin's built code in a `vm` context with `module`, `console`, timers, `URL` and text codecs: no `require`, `process`, file system or network, no `eval`. The process is what a crash or hang stays inside; the bridge is what holds a plugin to its grant. |
| Feature  | `main/features/plugins.ts`                                   | the built-in manifests, store `plugins.list` (manifest, access, last error), commands `plugins.run` and `plugins.setAccess`.                                                                                                                                          |

## Access

- Preference `pluginAccess` (by plugin id; one not named is off). Windows can't set it with `settings.set` (`MAIN_ONLY_PREFERENCES`): `plugins.setAccess` does, never above what the manifest asks (`grantedAccess`). Turning a plugin off stops its process.
- `off`: nothing drawn, no ⌘K rows, `plugins.run` refuses. `read`: queries, toasts, and the file grants its manifest names. `read-write`: also mutations, never recorded for undo (as MCP's).
- Files never name a path. `files.open` writes `userData/exports/<plugin>/<name>` and opens it with `context.outbound.openPath` (the system's default app; recorded in demo mode). When nothing opens it, a plugin with `save` gets the save dialog instead. `files.save` is the save dialog.
- Settings › Plugins (`{ type: 'plugins' }`, `PluginRowPresenter`): each plugin's name, what it does and asks for, its last failure, and Off / Read (/ Read & write).

## Commands and slots

- A plugin's command is `<plugin>.<name>` (`pluginCommandId`), run through the one catalog command `plugins.run { command, context?, params? }`, so clicks, ⌘K, MCP and automation all go the same way. Its result is the handler's; a failure toasts `<Plugin>: <why>` and shows in Settings until it runs again.
- A view fills a slot with `usePluginSlot(slot, context)`: the contributions of plugins that are on (`pluginActions`), and `run(command)`. While mounted, the slot and its context are in the window's `shownSlots`, so ⌘K lists the plugin's commands that have a `palette` section (`pluginPaletteEntries`, `pluginRows`), run with that context.
- `timesheet.header` draws each contribution as a `ToolButton` in a `HeaderItem` (`plugin-action`, `data-command`): `low` is priority −10, below the header's own buttons, so it folds into ⋯ first (`HEADER_PRIORITY`).

## Icons

A contribution's `icon` is a Lucide name; `Icon` takes it as `lucide:<name>` (`primitives/lucide.ts`). Each Lucide icon is its own chunk, loaded the first time it's drawn; an unknown name draws nothing. The app's own glyphs stay as they are.

## Built-in plugins

`src/plugins/<id>/`: `plugin.json`, `index.ts` (imports only `shared/plugins/api` and its own files) and its tests. `vite.plugins.config.mts` builds each to `.vite/build/plugins/<id>.cjs` (an entry in `forge.config.mts` too), and `BUILT_IN` in `features/plugins.ts` lists its manifest.

**Export CSV** (`worklogs-csv`, `read`, files `open` and `save`): the Timesheet header's _Export CSV_ (`file-down`, `low`) and ⌘K's _Export Timesheet as CSV_. It reads `worklogs` for every Monday week the shown days touch (`mondaysOf`), keeps the worklogs on those days, and writes `Issue,Duration`, one `[KEY]: Summary` row per issue, the most time first, then `,<total>` (`csv.ts`), named `worklogs-<day>.csv`, `worklogs-<first>_<last>.csv` or `worklogs-<YYYY-MM>.csv`.

## Tests

Unit: `shared/plugins/__tests__/manifest.test.ts`, `main/plugins/__tests__/bridge.test.ts` (grants), `host.test.ts` (a fake process), `plugins/worklogs-csv/__tests__/csv.test.ts`, `renderer/view-models/__tests__/plugins.test.ts`. End to end: `e2e/flows/plugins.spec.ts` (turn on, export in week and month from the button, from ⋯ when narrow, from ⌘K; off draws nothing).
