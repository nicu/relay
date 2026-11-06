# Plugins

A plugin adds commands and fills places the app already draws, as a Raycast extension does: never its own UI. It returns data (a form's fields, a view's rows, a toast's action) and Relay draws it with its own components. The plan and what comes next is [plans/plugins.md](plans/plugins.md); this is how it works now.

## Pieces

| piece    | where                                                        | what it does                                                                                                                                                                                                                                                                                                                                        |
| -------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest | `src/plugins/<id>/plugin.json`, `shared/plugins/manifest.ts` | id, name, version, description, `access` (`read` / `read-write`), `files` (`open`, `save`), `commands` (name, title, ⌘K section), `contributions` (slot, command, title, Lucide icon, priority), `settings` (fields, below), `views` (name, title, Lucide icon, the command that fills it; below). `parseManifest` checks it and says what's wrong. |
| Slots    | `shared/plugins/slots.ts`                                    | where a plugin may draw, the context its command gets there, and what the slot draws of what it returns (`PluginSlotResults`, kept to that shape by `slotResultOf`). Below.                                                                                                                                                                         |
| The API  | `shared/plugins/api.ts`                                      | `relay` as a plugin sees it: `query`, `mutate`, `toast` (text, or `{ message, action }`), `progress`, `files.open`, `files.save`, `settings.get`; a module is `definePlugin({ commands: { name: (input, relay) => … } })`, `input` being `{ params, context, answers, origin }`.                                                                    |
| Bridge   | `main/plugins/bridge.ts`                                     | the one door: every `relay` call is checked against the plugin's grant, then run through the same query and mutation registries as windows and MCP. Electron-free.                                                                                                                                                                                  |
| Host     | `main/plugins/host.ts`                                       | one utility process per plugin, started on its first command, gone after a minute idle; a command that hangs a minute is cut off with its process. A crash or a cut-off is reported (`onStopped`). Electron-free.                                                                                                                                   |
| Sandbox  | `main/plugins/sandbox.ts`                                    | the plugin's code in a `vm` context holding nothing from outside it (below). Electron-free.                                                                                                                                                                                                                                                         |
| Worker   | `main/plugins/worker.ts` → `.vite/build/plugin-host.cjs`     | the plugin's process: takes its own network away, then loads the plugin's code into the sandbox and passes `relay` calls to main. The process is what a crash or hang stays inside; the bridge is what holds a plugin to its grant.                                                                                                                 |
| Feature  | `main/features/plugins.ts`                                   | the built-in manifests, store `plugins.list` (manifest, access, last error, why it stopped, settings, which secrets are stored, whether its writes ask), commands `plugins.run`, `plugins.view`, `plugins.setAccess`, `plugins.restart`, `plugins.setSetting`, `plugins.setSecret`, `plugins.setAskBeforeWrite` and `plugins.copyAs`.               |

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

## Forms

A command that needs more than it was given returns `{ asks: { title, submit, fields, errors? , error? } }` (`shared/plugins/forms.ts`), as `issue.move` returns `asks`: nothing has happened yet.

- Fields, each `{ key, label, type, required?, hint?, default? }`: `text` (`placeholder`), `multiline`, `choice` (`options: [{ value, label }]`), `toggle`, `date` (YYYY-MM-DD), `issue` (a key) and `person` (an account id). `pluginAsksOf` keeps only that shape (20 fields at most, keys camelCase and unique, unknown types dropped).
- `plugins.run` returns `{ asks }` checked. Run from a window, main also runs the window command `plugins.ask`, which opens Relay's dialog (`PluginFormContainer`, `plugin-form`): the move dialog's fields (`FormFieldsPresenter`, which `MoveIssuePresenter` draws too; `plugin-form-field` with `data-field-id`), a choice as the settings' select, an issue from the `#` menu's issues and search, someone from the people menu (`MenuPickContainer`), the plugin's name under the title.
- Submitting checks what Relay can (`checkPluginAnswers`: required, a date, an issue key, a choice among its options; `plugin-form-field-error`) and runs the command again with `answers` (`input.answers`, by key). A plugin that refuses an answer returns its `asks` again with `errors` by key (or `error`): the dialog opens anew with them and what was typed. Anything else it returns closes it; a throw stays open, saying why.
- A caller without a window (MCP, automation, a test) gets `{ asks }` back and runs `plugins.run` again with `answers` itself.

## Views

A manifest's `views` are pages a plugin fills, as Raycast's `List` (`shared/plugins/views.ts`): `{ name, title, icon, command }`, page `plugin:<id>.<name>` (`pluginViewPage`, `viewOfPage`).

- **Where**: the sidebar lists each view of a plugin that's on after the app's pages (`pluginViewItems`, `sidebar-nav` with `data-nav-id`); ⌘K lists it under the plugin's own section, Go to (`nav.open`); `nav.open { page }` opens it from anywhere. A page left on a view whose plugin is off says so.
- **Reading**: `plugins.view { view, filter? }` runs the view's command with `{ filter }` as its context and returns its rows kept to their shape (`pluginViewOf`: 20 sections, 500 rows, ids unique, issue keys checked, unknown tones neutral) with the stored issues they name (`issues`, read in main). The window keeps it as a read (`usePluginView`), under every issue list and each issue it names, so a change to one (a label an action added) reads it again.
- **What a command returns**: `{ sections: [{ id?, title?, rows }], empty?, search?, filter? }`, or `{ rows }` for one section. A row is `{ id?, title, subtitle?, issueKey?, badge?: { text, tone }, keywords?, actions?, detail? }`; an action `{ title, command, params?, key? }` (one of the plugin's own commands; `key` a letter); a detail `{ markdown?, fields?: [{ label, value }] }`; the filter `{ label, options: [{ value, label }], value? }`.
- **Drawn** (`PluginViewPageContainer`, `usePluginViewPage`): the view's header, a bar with its search (`plugin-view-search`, filtering as typed: `searchPluginView`, every word in the title, subtitle, key, keywords or the stored issue's summary), its filter (the settings' select; picking runs the command again, kept per view) and the count; then its rows in the shared virtual tree (`PluginViewListContainer`): a titled section is a group header that folds (kept per view), an untitled one's rows are roots. A row whose issue the app holds is My work's `IssueRowPresenter`, with its link, the row badges and the plugin's pill (`e2e/reuse.spec.ts`); any other row is a `PluginViewRowPresenter` (`plugin-view-row`, `data-row-id`) of the same height.
- **Keys and menus**: an issue row has every issue list's (`useIssueListKeys`: ⌥X, Space, ⌥S…, ⌘C, the issue's menu), and ↵ opens it. A plain row's ↵ runs its first action; its menu is its actions. On any row ⌥ and an action's letter runs it (a letter an issue list already has, ⌥S or ⌥L, stays the list's on an issue row); the key strip names the cursor's row's. An issue row's menu adds its actions unless the plugin already adds them to every issue's menu (`issue.menu`). An action runs `plugins.run` with the row as its context (`{ view, row, keys }`, `actionCall`) and its params, then the view reads again.
- **The right panel** (`PluginViewPanelContainer`) follows the cursor (`pluginViewCursor`): the row's detail (`PluginDetailPresenter`: the plugin's Markdown as the app's rich text, every link's host shown, then its fields) and, for an issue row, that issue as My work's panel shows it, under the panel's switch; the issue first when the row has no detail.
- A sectioned page fits it: a Today page as a plugin view would be sections of issue and plain rows with their details.

## Toasts

- `relay.toast(text)`, or `relay.toast({ message, action: { title, command, params? } })`: the app's toast, with a button that runs one of the plugin's own commands with those params (checked by the bridge, `pluginToastOf`; anything else is refused). Toast `action` `{ command: 'plugins.run', params: { command, params } }`.
- `relay.progress({ message, done?, total? })`: a toast that stays while the command runs, a bar when `total` is known (`done` of it), else a spinner (`toast-progress`). The command ending takes it away, unless a toast came since (its result).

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
- _Follow up…_ in `issue.menu` (and ⌘K, and a Follow-ups row's ⌥F): a form (a choice, a note, a due day, a related issue, someone to hand it to, a toggle for the label). A due day before today comes back as its error; then it comments, sets the due date, assigns and labels, as answered.
- _Add follow-up label_ toasts with _Remove_ (`unfollow`), and shows its progress over several issues.
- _Follow-ups_, a view: your open issues (or those you're involved in, its filter) in Follow up, Stale and Fresh, each with _Follow up…_ (⌥F) and _Add follow-up label_ (⌥T) and a detail of its age; then a plain row per project (_Count open issues_, ⌥C, and _Follow up n stale_).
- Settings: _Follow-up label_ (text), _Stale after_ (choice), _Badge follow-ups and stale issues_ (toggle), _Example secret_ (secret). Its decisions are pure (`tools.ts`), tested without the host.

## Tests

Unit: `shared/plugins/__tests__/manifest.test.ts` (settings fields too), `slots.test.ts` (`slotResultOf`, settings values), `main/plugins/__tests__/bridge.test.ts` (grants, Ask before writing, a plugin's own settings only), `host.test.ts` (a fake process, crashes and cut-offs), `sandbox.test.ts` (the ways out), `plugins/worklogs-csv/__tests__/csv.test.ts`, `plugins/issue-tools/__tests__/tools.test.ts`, `renderer/view-models/__tests__/plugins.test.ts` (a stopped plugin, every slot on and off, ⌘K's selection, settings views), `shared/__tests__/palette.test.ts` (a plugin's own section). End to end: `e2e/flows/plugins.spec.ts` (Export CSV: turn on; the day, week and month export the same month, from the button, from ⋯ when narrow, from ⌘K; off draws nothing. Issue Tools: its settings and a secret; the status bar; Ask before writing refused, allowed, asked once for a selection, and not asked again; the row badge after the label; Copy as; ⌘K's own section; the rail; a Today section from its command; off, every slot empty) and `e2e/privacy.spec.ts` (the built plugin process gives its code no way out). Forms, views and toasts: `shared/plugins/__tests__/forms.test.ts`, `views.test.ts`, the manifest's views, the bridge's toasts and progress, `renderer/view-models/__tests__/pluginView.test.ts` (the tree, actions and keys), Issue Tools' form and view; end to end, Issue Tools' Follow-ups (the sidebar, rows with keys, menus and the panel, an action and its toast's Remove, a plain row, search, the filter, ⌘K, `nav.open`, off) and its Follow up… form (Relay's check, the plugin's, the pickers, the change; a caller without a window gets `asks`), and the view's row in `e2e/reuse.spec.ts`.
