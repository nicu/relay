# Plugins

A plugin adds commands and fills places the app already draws, as a Raycast extension does: never its own UI. The plan and what comes next is [plans/plugins.md](plans/plugins.md); this is how it works now.

## Pieces

| piece    | where                                                        | what it does                                                                                                                                                                                                                                                                                                          |
| -------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest | `src/plugins/<id>/plugin.json`, `shared/plugins/manifest.ts` | id, name, version, description, `access` (`read` / `read-write`), `files` (`open`, `save`), `commands` (name, title, ⌘K section), `contributions` (slot, command, title, Lucide icon, priority), `settings` (fields, below). `parseManifest` checks it and says what's wrong.                                         |
| Slots    | `shared/plugins/slots.ts`                                    | where a plugin may draw, the context its command gets there, and what the slot draws of what it returns (`PluginSlotResults`, kept to that shape by `slotResultOf`). Below.                                                                                                                                           |
| The API  | `shared/plugins/api.ts`                                      | `relay` as a plugin sees it: `query`, `mutate`, `toast`, `files.open`, `files.save`, `settings.get`; a module is `definePlugin({ commands: { name: (input, relay) => … } })`.                                                                                                                                         |
| Bridge   | `main/plugins/bridge.ts`                                     | the one door: every `relay` call is checked against the plugin's grant, then run through the same query and mutation registries as windows and MCP. Electron-free.                                                                                                                                                    |
| Host     | `main/plugins/host.ts`                                       | one utility process per plugin, started on its first command, gone after a minute idle; a command that hangs a minute is cut off with its process. A crash or a cut-off is reported (`onStopped`). Electron-free.                                                                                                     |
| Sandbox  | `main/plugins/sandbox.ts`                                    | the plugin's code in a `vm` context holding nothing from outside it (below). Electron-free.                                                                                                                                                                                                                           |
| Worker   | `main/plugins/worker.ts` → `.vite/build/plugin-host.cjs`     | the plugin's process: takes its own network away, then loads the plugin's code into the sandbox and passes `relay` calls to main. The process is what a crash or hang stays inside; the bridge is what holds a plugin to its grant.                                                                                   |
| Feature  | `main/features/plugins.ts`                                   | the built-in manifests, store `plugins.list` (manifest, access, last error, why it stopped, settings, which secrets are stored, whether its writes ask), commands `plugins.run`, `plugins.setAccess`, `plugins.restart`, `plugins.setSetting`, `plugins.setSecret`, `plugins.setAskBeforeWrite` and `plugins.copyAs`. |

## Access

- Preference `pluginAccess` (by plugin id; one not named is off). Windows can't set it with `settings.set` (`MAIN_ONLY_PREFERENCES`): `plugins.setAccess` does, never above what the manifest asks (`grantedAccess`). Turning a plugin off stops its process.
- `off`: nothing drawn in any slot, no ⌘K rows, no settings shown, `plugins.run` refuses. `read`: queries, toasts, its own settings, and the file grants its manifest names. `read-write`: also mutations, never recorded for undo (as MCP's).
- **Ask before writing**: before each `relay.mutate`, the bridge awaits `allowWrite`, which asks in main's own dialog (_Let Issue Tools change your Jira data?_, what it wants to change, Allow / Cancel, and _Don't ask again for Issue Tools_). Cancel rejects the call (`You didn't allow Issue Tools to make this change.`) and nothing changes. One command run asks once, however many issues it changes; access is checked again after the answer. _Don't ask again_ puts the plugin in preference `pluginWritesAllowed` (main-only, through `plugins.setAskBeforeWrite`). Settings › Plugins shows the choice as _Ask before writing_ under a plugin that may write; turning it off from a window asks first (`askFromWindow`, docs/security.md), turning it back on doesn't.
- Files never name a path. `files.open` writes `userData/exports/<plugin>/<name>` and opens it with `context.outbound.openPath` (the system's default app; recorded in demo mode). When nothing opens it, a plugin with `save` gets the save dialog instead. `files.save` is the save dialog.
- Settings › Plugins (`{ type: 'plugins' }`, `PluginRowPresenter`): each plugin's name, what it does and asks for, its last failure, and Off / Read (/ Read & write); Restart once it stopped.
- A plugin has no network: nothing in `relay` reaches one, and its process refuses every connection (`net.Socket`'s `connect`, UDP, Node's raw bindings), whatever asks.

## The sandbox

`vm` alone doesn't hold code in: a function made outside a context leads back out (`console.log.constructor` is the process's `Function`, which compiles `return process`). So `createPluginSandbox` hands the context nothing of its own:

- The context's global is made in it (`vm.constants.DONT_CONTEXTIFY`), and code generation from strings and WebAssembly are off, so the context's own `Function` and `eval` compile nothing.
- A bootstrap run inside builds `relay`, `console`, `setTimeout`, `clearTimeout` and `module` as the context's own functions. They close over a `host` (and the `JSON` taken before the plugin runs) that plugin code can't reach.
- Everything crossing is a string or a number: calls and answers as JSON, parsed by the context's own `JSON`; timers by id. The outside functions never throw into the context.
- No `require`, `process`, `Buffer`, `fetch`, `import()`, `URL` or text codecs.

`sandbox.test.ts` tries the ways out (every handed-in function's `constructor`, the global's, an answer's, an error's, `eval`, `import()`); `e2e/privacy.spec.ts` tries them in the built process. `vm` is still no hard boundary (an engine bug can cross it), hence the process's own refusals and the bridge's checks. Electron's utility processes ignore Node's `--permission`.

## When a plugin stops

A process that exits on its own, or a command cut off after a minute, stops the plugin: `stopped` in `plugins.list` says why. Its buttons stay drawn, disabled (and disabled in ⋯), its ⌘K rows go, `plugins.run` refuses, and Settings › Plugins says why with **Restart** (`plugins.restart`, `plugin-row-restart`). Turning it off and on again restarts it too. A command that only throws doesn't stop it: that's its last error.

## Settings (`settings.page`)

A manifest's `settings` are fields, each `{ key, label, type }`: `text` (`default`, `placeholder`), `toggle` (`default`), `choice` (`options: [{ value, label }]`, `default`) and `secret`. Settings › Plugins draws them under the plugin's row while it's on (`PluginSettingsContainer`, `plugin-setting` with `data-plugin` and `data-key`), with the app's own controls: `SettingsTextContainer`, `Switch`, `SettingsSelectContainer`, `SettingsSecretContainer`.

- Values are preference `pluginSettings` (by plugin, then key; main-only), set through `plugins.setSetting`, which checks the value against the field (`checkPluginSetting`). `pluginSettingValues` gives each field what's stored or its default, and that is what `plugins.list` carries.
- A secret goes to the system keychain (`main/secrets.ts`, `plugin.<id>.<key>`) through `plugins.setSecret`, and is never shown again: `plugins.list` says only which are stored (`secrets`). The secret's value reaches only its own plugin's process, through `relay.settings.get(key)`, never a window.
- A plugin reads only its own fields: `relay.settings.get` refuses a key its manifest doesn't name.

## Commands and slots

- A plugin's command is `<plugin>.<name>` (`pluginCommandId`), run through the one catalog command `plugins.run { command, context?, params? }`, so clicks, ⌘K, MCP and automation all go the same way. Its result is the handler's; a failure toasts `<Plugin>: <why>` and shows in Settings until it runs again.
- A view fills a slot with `usePluginSlot(slot, context)`: the contributions of plugins that are on (`pluginActions`), and `run(command)`. While mounted, the slot and its context are in the window's `shownSlots`, so ⌘K lists the plugin's commands that have a `palette` section (`pluginPaletteEntries`, `pluginRows`), run with that context.
- ⌘K lists each plugin's rows under a section of its own, named after the plugin (`sectionTitle`, `paletteGroups` puts these after the app's sections). Besides the slots a view shows, ⌘K's selection fills `issue.menu` (one issue), `selection.menu` (several) and `copy.transform` with its keys (`selectionSlots`), so a plugin's issue commands run on the selection.

### The slots

| slot               | context                 | what Relay draws                                                                                                                                                                                                                                                                                   |
| ------------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `timesheet.header` | `{ range, date, days }` | a `ToolButton` in a `HeaderItem` (`plugin-action`, `data-command`): `low` is priority −10, below the header's own buttons, so it folds into ⋯ first (`HEADER_PRIORITY`).                                                                                                                           |
| `issue.menu`       | `{ keys }` (one)        | a row in every issue's menu (`issueMenu`), after Notify me, before the surface's own actions.                                                                                                                                                                                                      |
| `selection.menu`   | `{ keys }`              | a row in the menu of several selected issues (`issuesMenu`).                                                                                                                                                                                                                                       |
| `issue.rail`       | `{ key }`               | a section on the issue's rail, after Links (`PluginSectionsContainer`, `plugin-section`): the command returns `{ fields: [{ label, value }], rows: [{ title, detail?, issueKey?, tone? }], empty? }`, drawn as the rail's fields and a `RailListContainer` of rows (a row with an issue opens it). |
| `list.rowBadge`    | `{ keys }`              | a `StatePill` on issue rows after Blocked (`plugin-badge`, `data-command`): the command returns `{ [key]: { text, tone } }`. Rows ask as they're drawn, so only the rows shown are read, in one call per plugin a frame (`usePluginBadges`).                                                       |
| `statusBar`        | `{}`                    | an item at the sidebar's foot, above Settings (`nav-row`, `data-item-id` the command): its title and icon; a click runs it.                                                                                                                                                                        |
| `today.section`    | `{ date }`              | a section on the Today page, the same as `issue.rail`'s (`<PluginSectionsContainer slot="today.section" context={{ date }} />`); the page draws it once it's built.                                                                                                                                |
| `copy.transform`   | `{ keys }`              | _Copy as ▸_ beside Copy key and Copy link in both issue menus, and ⌘K's selection: `plugins.copyAs { command, keys }` runs the command and copies the text it returns.                                                                                                                             |

A tone is a meaning (`neutral`, `good`, `warn`, `bad`, `info`), drawn in the app's colours (`PLUGIN_TONES`). What a command returns never reaches a view as it is: `slotResultOf` keeps the slot's shape (at most 50 rows, text trimmed and cut, badges at most 24 characters, issue keys checked, unknown tones neutral).

Sections and badges are cached as reads are (`usePluginResults.ts`): under the issue's topic, so a change to the issue (a label a plugin added) reads them again, and under the plugin's access, settings and stored secrets, so changing those does too.

## Icons

A contribution's `icon` is a Lucide name; `Icon` takes it as `lucide:<name>` (`primitives/lucide.ts`). Each Lucide icon is its own chunk, loaded the first time it's drawn; an unknown name draws nothing. The app's own glyphs stay as they are.

## Built-in plugins

`src/plugins/<id>/`: `plugin.json`, `index.ts` (imports only `shared/plugins/api` and its own files) and its tests. `vite.plugins.config.mts` builds each to `.vite/build/plugins/<id>.cjs` (an entry in `forge.config.mts` too), and `BUILT_IN` in `features/plugins.ts` lists its manifest.

**Export CSV** (`worklogs-csv`, `read`, files `open` and `save`): the Timesheet header's _Export Month as CSV_ (`file-down`, `low`) and ⌘K's _Export Timesheet Month as CSV_. Whatever the Timesheet shows (day, week or month), it exports the whole month of the slot's `date` (`monthDays`): it reads `worklogs` for every Monday week the month touches (`mondaysOf`), keeps the worklogs in the month, and writes `Issue,Duration`, one `[KEY]: Summary` row per issue, the most time first, then `,<total>` (`csv.ts`), named `worklogs-<YYYY-MM>.csv`. From outside the header it takes `{ date }`. The toast: `Exported November 2026 · 5 issues · 12h 30m`, or `No worklogs in November 2026`.

**Issue Tools** (`issue-tools`, `read-write`): the example of every slot but the Timesheet's.

- _Add follow-up label_ in `issue.menu` and `selection.menu` (and ⌘K's selection): adds the `label` setting to each issue that hasn't it, through `relay.mutate('issueSetField')`, so Ask before writing asks once; toasts `Added follow-up to 2 issues`.
- _Age_ on the issue rail: Created, Open for, Last change, and _Secret: Stored_ when its example secret is set.
- Row badges: _Follow up_ (info) on an issue with the label, else _Stale_ (warn) when it hasn't changed for `staleDays`; none with `badges` off.
- _My open issues_ in the status bar: toasts how many are assigned to you and how many are stale.
- _Gone stale_ for the Today page: your stale issues as rows.
- _Copy as ▸ Markdown list_: `- [KEY] Summary` per issue.
- Settings: _Follow-up label_ (text), _Stale after_ (choice), _Badge follow-ups and stale issues_ (toggle), _Example secret_ (secret). Its decisions are pure (`tools.ts`), tested without the host.

## Tests

Unit: `shared/plugins/__tests__/manifest.test.ts` (settings fields too), `slots.test.ts` (`slotResultOf`, settings values), `main/plugins/__tests__/bridge.test.ts` (grants, Ask before writing, a plugin's own settings only), `host.test.ts` (a fake process, crashes and cut-offs), `sandbox.test.ts` (the ways out), `plugins/worklogs-csv/__tests__/csv.test.ts`, `plugins/issue-tools/__tests__/tools.test.ts`, `renderer/view-models/__tests__/plugins.test.ts` (a stopped plugin, every slot on and off, ⌘K's selection, settings views), `shared/__tests__/palette.test.ts` (a plugin's own section). End to end: `e2e/flows/plugins.spec.ts` (Export CSV: turn on; the day, week and month export the same month, from the button, from ⋯ when narrow, from ⌘K; off draws nothing. Issue Tools: its settings and a secret; the status bar; Ask before writing refused, allowed, asked once for a selection, and not asked again; the row badge after the label; Copy as; ⌘K's own section; the rail; a Today section from its command; off, every slot empty) and `e2e/privacy.spec.ts` (the built plugin process gives its code no way out).
