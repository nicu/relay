# Feature modules

Relay starts simple and grows with its user. A fresh install shows the **core**: Inbox, My work, the Timesheet and timers, Search, epics and projects, and the Settings they need. Everything else is a **module** that the user turns on in Settings › Features as they get comfortable with Relay. A module that's off is hidden, not removed: its data stays, and what runs on its own keeps running.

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
- Its default is everything on, as before modules (unit tests and fixtures build on it). The first time an install opens with this version, main chooses once (`modulesAtFirstOpen`, `features/settings.ts`): an install that stored preferences or a place before keeps everything; the demo (`RELAY_DEMO`, e2e and the headless test app) has everything; a fresh install gets the core (`MODULES_NEW`). The choice is stored at once.
- Reset all settings keeps the modules as they are.

## Roles

A fresh install asks once, right after connecting, **How will you use Relay?** (setup step `roles`, `SetupRolesContainer`): a box per role, several at once, then Continue or Skip. Each role turns on the modules its work needs (`ROLES`, `src/shared/roles.ts`), only ever on, so several add up and every switch stays the user's. Every role turns on Rules, so anyone can shape their Inbox:

| role          | turns on                                                                         |
| ------------- | -------------------------------------------------------------------------------- |
| Developer     | Rules                                                                            |
| Contractor    | Rules, Plugins, and the Invoice plugin to read (asks first, as its switch would) |
| Tech lead     | Rules, Standup and handover, Assistant, AI apps                                  |
| Product owner | Rules, Triage, Releases                                                          |
| Everything    | every module                                                                     |

- Continue runs `modules.applyRoles { roles }`: one undo step for the modules it turned on; a role's plugin gets its access (`plugins.setAccess`) only where it has none, after the window's ask (`askFromWindow`). Continue or Skip, the step is remembered and isn't asked again.
- Asked only while every module is off (a fresh install's core); an install from before has them all on. Settings › Features › Choose by role, and ⌘K's Choose features by role… (`setup.chooseRoles`), open the step again; Run Setup… offers it too.
- Playbooks is in no role but Everything: its switch turns it on. Skipping the step leaves Rules off too, as on any fresh install.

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

## Adding a feature

A new page, command family or Settings section belongs to the core or to one module: name it in that module's definition, or add a module (its id, title and one-line description for someone who never used it). A new MCP tool family is wrapped with its module in `createMcpToolset`. Tests: `src/shared/__tests__/modules.test.ts`, `src/main/__tests__/flows/modules.test.ts`, `e2e/flows/features.spec.ts`.
