# Plugins

Plugins add behaviour to Relay the way Raycast extensions add it to Raycast: they hook into what the app already does and fill places the app already draws, and never draw UI of their own. A plugin names commands, queries and mutations, as rules and MCP do (CLAUDE.md › Headless first), and contributes buttons, menu rows and palette entries that the app draws with its own primitives. The first plugin is also the example: **Export CSV** on the Timesheet, which exports the shown day, week or month as one row per issue with a total.

## Why

Every action is already a named command, every read a named query, and every write a mutation with undo and the outbox. Rules, MCP and the Assistant drive the app through those names. A plugin is one more client of the same names. What's missing is a way to load code that isn't Relay's, give it only what it was allowed, and let it put a button where the user works. The Plugin guide (docs/plans/docs-site.md, phase 4) documents what this system exposes, so its API is that guide's reference.

## Decisions

- **No custom UI, only slots.** A plugin contributes to **slots** the app defines (`timesheet.header` first), and each slot says what it draws: a header slot draws a `HeaderItem` with a `ToolButton` (icon, title, shortcut hint) that folds into ⋯ like the header's own buttons. The plugin supplies data (title, icon name from `Icon`, priority, the command it runs), never components, CSS or HTML. So a plugin's button looks, folds, gets a `data-testid` and works by keyboard exactly as the app's own do. More slots (an issue's menu, a row's context menu, the palette, Settings rows, list views with the shared virtual components) come later, one at a time, each named in `src/shared/plugins/slots.ts`.
- **Everything a plugin does is a command.** A contribution names a command the plugin registers (`worklogsCsv.export`), with host `main`. Clicking the button, its ⌘K row, its shortcut and MCP all run it by id (`runCommand`, `context.commands.run`). Plugin command ids are namespaced by the plugin's id, so one can't take over or shadow an app command.
- **A slot hands the command its context.** A slot has a typed context the window fills in when the command runs. `timesheet.header` gives `{ range: 'day' | 'week' | 'month', date, days: string[] }`, where `days` are the YYYY-MM-DD dates the view shows (`visibleDaysOn`, as `useWorklogsInView` computes them). The command takes explicit targets, so a caller without a window (⌘K with no Timesheet open, MCP, a test) passes them itself. A plugin never reads the window's selection or state.
- **Plugins run in a utility process, one per plugin**, forked as the Assistant's and knowledge's workers are (`utilityProcess.fork`, a `vite.plugin-host.config.mts` entry). They have no Node `fs`, `net` or `child_process` of their own, and no Electron. Everything goes through the host bridge (`src/main/plugins/`), which checks each call against the plugin's grants before it runs. A plugin that throws, hangs or exits takes only itself down: its commands answer with the error and its contributions stay drawn, disabled, until it restarts.
- **The bridge is the plugin API** (`relay` in a plugin's code, typed in `src/shared/plugins/api.ts`):
  - A plugin's commands are the handlers its module exports (`definePlugin({ commands })`), one per command its manifest names. `relay.commands.run(id, params)`, for the app's commands its grant allows, comes with phase 2.
  - `relay.query(name, params)`, from the same query registry as the renderer and MCP (`shared/data/queries.ts`). It reads local data, so it works offline.
  - `relay.mutate(name, params)` only with `read-write`. It goes through the outbox and is recorded for undo when it came from a window, as `main` commands are (docs/commands.md › Undo from main).
  - `relay.toast({ title, detail, tone })`, the app's toast.
  - `relay.files.open({ name, contents })` and `relay.files.save({ name, contents })`, below.
  - The handler's context: the slot's context, and `origin` (window, palette, shortcut, MCP).
- **Access works like MCP's.** Each plugin is `off`, `read` or `read-write` (setting `pluginAccess: Record<pluginId, 'off' | 'read' | 'read-write'>`, `src/shared/settings.ts`), and new plugins are `off` until the user turns them on in Settings › Plugins. A manifest says the most it needs (`access: 'read'`), and the user can grant that or less. The app's queries, mutations and commands are classed once, as MCP tools are (`mode: 'read' | 'local' | 'write'`, `src/main/mcp/types.ts`), and the bridge refuses what the grant doesn't cover, with the reason. `read-write` asks before a Jira write when MCP's _Ask before writing_ does (`mcpAskBeforeWrite`, to be shared).
- **Files are a grant of their own** (`files: ['open', 'save']` in the manifest, shown in Settings beside the access level). A plugin never names a path:
  - `files.open` writes the contents to the app's exports folder (`userData/exports/<plugin>/<name>`, the name cleaned), then opens it with the system's default app through `context.outbound.openPath` (Numbers for a CSV on a Mac). When no app takes the file (`openPath` returned an error), it offers the save dialog instead. It returns `{ opened: true } | { saved: path } | { cancelled: true }`.
  - `files.save` shows the save dialog (`dialog.showSaveDialog`, as recipes do) with the name and returns the same.
  - Demo mode (`RELAY_DEMO`) records both in `outbound.records()` instead (`openPath`, and a new `savePath` kind), so e2e tests see what would have opened (docs/security.md).
- **A manifest declares, the code does** (`plugin.json` beside `index.js`): `id`, `name`, `version`, `description`, `access`, `files`, `commands` (id, title, palette section, shortcut) and `contributions` (slot, command, title, icon, priority). The app reads the manifest without running the plugin, so Settings, ⌘K and the slots show it before its process starts. The process starts on its first command.
- **Icons are Lucide's, by name.** A contribution's `icon` is a Lucide icon name (`file-down`), drawn by the `Icon` primitive at the app's sizes and stroke (tokens), so a plugin picks from about 1,500 icons and still draws none. The `lucide` data is bundled with the app and each icon loads on first use, so nothing is fetched and the window's start isn't slower (`e2e/performance.spec.ts`). The app's own glyphs stay as they are. A new app icon may come from Lucide too, and moving the rest over is its own decision.
- **Priority is a word, not a number**: `high`, `normal`, `low`. The slot maps it to `HeaderItem`'s `priority`, below the header's own buttons for `low`, so a plugin's button folds into ⋯ first when the window narrows.
- **Built-in plugins ship in the repo** (`plugins/<id>/`, bundled into the app's resources) and load exactly as an installed one would. Installing from elsewhere (a folder the user picks, then a directory) is a later phase.

## The example: Export CSV

`plugins/worklogs-csv/`, manifest `access: 'read'`, `files: ['open', 'save']`.

- **Contribution**: slot `timesheet.header`, command `worklogsCsv.export`, title _Export CSV_, icon `file-down` (Lucide), priority `low`. Palette row _Export Timesheet as CSV_ under the calendar section.
- **What it exports is what the view shows**: the slot's `days` (`visibleDaysOn`): the day; the week's working days plus any other day with a worklog; or every day of the month, not the neighbouring months' days the month grid also draws. Worklogs are stored by ISO Monday week, so it reads `worklogs` for every week those days touch (`isoWeeksCovering`, as `useWorklogsInView` does): a month's first and last weeks start or end in the next or previous month, and a week that starts on Sunday spans two ISO weeks. It then keeps only the worklogs started on `days` and sums `seconds` by `issueKey`.
- **The CSV**, as the Raycast `jira-worklogs-2` export writes it: a header `Issue,Duration`, then one row per issue, `[KEY]: Summary` (quoted when it has a comma, quote or newline) and its duration (`4h`, `30m`, `12h 30m`), the most time first, then a last row with an empty first cell and the total. File name `worklogs-<from>.csv` for a day, `worklogs-<from>_<to>.csv` for a week, `worklogs-<YYYY-MM>.csv` for a month.
- **Then** `relay.files.open`, then a toast: `Exported 5 issues · 12h 30m`, or `Saved to …` or nothing on cancel. An empty view still exports the header and a `0m` total, and says `No worklogs in this view`.
- **The CSV-making is a pure function** in the plugin (`buildCsv(worklogs, days)`), unit tested without the host.

## Tests

- Unit: the bridge's grant checks (read refuses a mutation and a write command; off refuses everything), manifest validation, command namespacing, `buildCsv` (grouping, total, quoting, empty).
- E2E (`e2e/plugins.spec.ts`, demo data): turn on Export CSV in Settings › Plugins; on the Timesheet in week, month and day views, Export CSV records an `openPath` of a file whose rows match the seeded worklogs and total; with the window narrowed, the button is in ⋯ before the header's own buttons and the menu row exports too; with the plugin off, the button and its palette row are gone. `e2e/privacy.spec.ts` covers that the plugin process reaches nothing outside.

## Phases

1. **Host and one slot** (**built**, docs/plugins.md): manifest loading, the plugin process and bridge, read access and its checks, `files.open` and `files.save` through outbound, Settings › Plugins (on/off and access per plugin, what each asks for), the `timesheet.header` slot, the Export CSV plugin, Lucide icons by name in `Icon`, the tests above.
2. **Write access and more slots**: `read-write` with Ask before writing, an issue's menu and the selection's menu (context: the issue keys), the palette's own section per plugin.
3. **Plugin views**: a page or panel a plugin fills with the shared list components (rows of issues, groups, key hints), Raycast's `List`, reading its rows from a plugin query.
4. **Installing**: a plugin from a folder the user picks, signature or hash pinned per version, updates; the Plugin guide's how-tos built from these example plugins (docs/plans/docs-site.md).

## Out of scope

A plugin's own React, HTML or CSS; network access from a plugin (later, as a grant naming hosts, through outbound); reading the database or Jira directly; plugins in the renderer.
