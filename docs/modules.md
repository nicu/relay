# Feature modules

Relay starts simple and grows with its user. The **core** is always there: Inbox, My work, the Timesheet and timers, Search, epics and projects, and the Settings they need. Everything else is a **module**. A fresh install turns on the everyday ones (`MODULES_ON_AT_FIRST`: Triage, Releases, Standup and handover, Rules, Assistant, AI apps); Playbooks, Plugins (and with them Invoice) and Activity wait until the user turns them on in Settings › Features or with ⌘K's Turn on rows. There's no setup step choosing them: a switch each is all it takes. A module that's off is hidden, not removed: its data stays, and what runs on its own keeps running.

## The modules

Defined once in `src/shared/modules.ts` (`MODULES`), in the order Settings › Features lists them:

| module      | what it shows                                                                                                                |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `triage`    | the Triage page, `triage.*`                                                                                                  |
| `releases`  | the Releases page and each release's page (`release:`), `releases.*`                                                         |
| `standup`   | My work's Standup view, `standup.*`, `handover.*`                                                                            |
| `rules`     | the Rules page, `rules.*`, `automation.*` for rules, Inbox's Rules link                                                      |
| `playbooks` | the Playbooks page, `playbooks.*`, `automation.*` for playbooks                                                              |
| `assistant` | the Assistant and Skills, Settings › AI model, `assistant.*`, `skills.*`, `agents.*` (Open in)                               |
| `aiApps`    | Settings › Access and Trusted sites, Captures, `mcp.*`, `browser.*`, `captures.*`; the MCP server only listens while it's on |
| `plugins`   | Settings › Plugins, `plugins.*`                                                                                              |
| `activity`  | the Activity page and its place in Settings › Diagnostics (`nav.activity`); `activity.*` stays, as Standup and drafts use it |

A module owns command ids (`prefixes`, `commands`), pages (`pages`, `pagePrefixes`), Settings sections and pages in Settings (`settings`), and the kind of `automation.*` it answers (`automationKind`). Anything not named by a module is the core's.

## State

- Preference `modules` (`ModulesOn`, app-wide: about the user, not the Jira account), changed only by the main commands `modules.enable { module }` and `modules.disable { module }` (`features/modules.ts`), so a plugin or a script turns one on as Settings does.
- Its default is everything on, as before modules (unit tests and fixtures build on it). The first time an install opens with this version, main chooses once (`modulesAtFirstOpen`, `features/settings.ts`): an install that stored preferences or a place before keeps everything; the demo (`RELAY_DEMO`, e2e and the headless test app) has everything; a fresh install gets the core and the everyday modules (`MODULES_NEW`). The choice is stored at once.
- Reset all settings keeps the modules as they are.

## Finding one that's off

- **⌘K**: Turn on <module> for each module that's off, Turn off <module> for each that's on (`modules.enable` / `modules.disable` rows, each its own `section: 'app'` so ⌘K asks of each row; `commandOn` offers them only when they'd change something). Found by the module's name or its `keywords` ("mcp" finds Turn on AI apps, "invoice" Turn on Plugins).
- **Undo**: from a window each is an undo step (`features/modules.ts`, registered once undo is there): "Turned on Triage · Undo ⌘Z".
- **Links into it**: a link that would open a module's page draws as plain text while it's off: a fix version on an issue, its rail and an epic's header, a release group's Open, a calendar's release (`useCommandOffered('releases.open')`).

## The gate

One question, asked where things are offered: `commandOn`, `pageOn`, `settingsOn` (`shared/modules.ts`).

- **Commands**: `runCommand` and `canRunCommand` (`hooks/useCommands.ts`) refuse a command of a module that's off, so ⌘K doesn't list it and its shortcut does nothing. Buttons that run a command directly ask `useCommandOffered(id)` (Inbox's Rules link, My work's Standup switch).
- **Menus**: every menu a window opens drops the rows of commands whose module is off (`entriesOn`, `requestMenu`), in submenus too, with the separators and headers that leaves bare. A row knows its command when it's built with `commandEntry` / `useCommandEntry`. The app menu hides its items the same way (`main/menu.ts`).
- **Pages**: the sidebar leaves out a module's pages (`sidebarPages`), Settings' sidebar and search its sections and pages (`settingsNav`, `settingsResults`). A shown page whose module goes off leaves: to Inbox, or to Settings › Features from a part of Settings (`useWindowPage`). Settings › General › Open to offers only the pages that are on (`pageOptions`, `selectOptions`), keeping the one chosen; a start on a page that's off lands on Inbox the same way.
- **The Assistant**: `assistantOn(prefs)` (`shared/assistant.ts`) is its module on and a model set up; everything that hid the Assistant without a model hides it with the module off.
- **MCP**: a module's tool families are tagged where the toolset is made (`main/mcp/tools/index.ts`); while it's off, its tools that read or draft stay, those that change something aren't served. The server itself listens only while AI apps is on.
- **Main never refuses**: `context.commands.run` runs a module's command whatever its state, so automation, rules and plugins already on keep working.

## Shown when there's something

A feature that's on still shows a row, section or control only while the user's data gives it something to show; an empty one isn't drawn, and comes back as soon as it holds something. What it does stays a command, so its shortcut, menu rows and ⌘K row work all along.

- **Sidebar**: Triage while issues wait there (with how many), Releases while the site has a release (`sidebarPages`); either stays while its page is shown. Neither is read while its feature is off.
- **An issue**: Development once Jira reports a branch, commit or pull request; Connections while it holds something or Add web link…'s field is open; Linked work while it holds something (⌘L links the issue shown, ⌥L a list's row); the Worklogs tab once read with a worklog (Log time is the header's). Details leaves out a row with no value that can't be set: Epic and Sprint without choices, Priority the site won't let you set, Fix version while the project has no release (`issueFieldViews`).
- **Lists**: a group with no issues has no header (`useIssueViewGroups`; a board keeps it as a column). The Filter menu and pinned pills leave out a field with nothing to pick but its none (No release, No epic), unless a filter on it stands.
- **Settings**: Assistant reads their code and Your commit emails once a repository is linked (`shownWhen: 'repositories'`); Errors and Captures in its sidebar once they hold something (their badge and ⌘K open them meanwhile).
- **The status bar**: only while the Assistant is on.

A new row, section or page follows the same rule: if it can be empty, decide what makes it show, and keep its action reachable from ⌘K.

## Adding a feature

A new page, command family or Settings section belongs to the core or to one module: name it in that module's definition, or add a module (its id, title and one-line description for someone who never used it). A new MCP tool family is wrapped with its module in `createMcpToolset`. Tests: `src/shared/__tests__/modules.test.ts`, `src/main/__tests__/flows/modules.test.ts`, `e2e/flows/features.spec.ts`.
