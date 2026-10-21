# Settings

One modal over the current screen in the main window (visual spec: `reference/settings/`), with a sidebar of sections, a search across every setting, and pages of single-row settings. Every setting is a row in one registry; the modal, its search, ⌘K and (later) MCP all read that registry.

## Registry (`src/shared/settings.ts`)

- **Sections** in nav order, grouped: App (General, Appearance, Notifications, Keyboard shortcuts) · Jira (Account & sync, Workflow & rules) · Assistant (Assistant, Model, MCP & integrations) · Data (Data & privacy, About).
- **Rows**: `key`, `label`, `description`, `control` (`toggle`, `select`, `segmented`, `time-range`, `schedule`, `themes`, `account`, `keys`, `button`, `danger`, `link`, `value`, `input`, `assistant`, `repos`), its options, and either a preference key (a stored value) or a command id (a button runs it).
- **`available: false`** marks a row whose feature doesn't exist yet. It shows disabled with "Coming soon" and is skipped by ⌘K. Today that covers: menu bar tray, auto-update, project prefix on keys, GitHub, crash reports, release notes, licenses.
- A group can carry a quiet `note` beside its title (Quick actions: "· drag to reorder").
- Search matches label, description, group and section names; results are grouped by section with a breadcrumb, and the nav shows hit counts.

## Values

- **Preferences** live in one main-owned store, `app.preferences` (`Preferences` in `src/shared/settings.ts`), persisted in the `settings` table as one JSON value and normalised on read. Renderers read it with `useStore`; every change goes through the command `settings.set { key, value }`. Defaults keep today's behaviour.
- The theme keeps its own store (`app.theme`, command `app.setTheme`); its row points there.
- Main applies each preference where it matters: login item, sync interval, sync on wake, the involved-issues query, the rules engine, notifications, the dock badge, calendars, the keymap, the Assistant.
- Secrets never go in preferences: the model's API key is in the keychain (`assistant.apiKey`), written by `assistant.setApiKey` and never read back by a renderer.

## Pages

- **General**:
  - Startup: open at login; open to (Where you left off, the default: the page and what was open on it, the Inbox item or a list's issue; or Inbox, My work, Timesheet, Flow); show in menu bar (coming soon); dock badge (Inbox / unread / off).
  - Region: week starts on; time format (24h / 12h); working hours.
  - Updates: auto-update and version check (coming soon).
- **Appearance**: theme cards (System, Graphite, Paper); accent (Indigo / Mint: `data-accent` on `<html>`, each a block of the accent tokens per theme at the end of `tokens.css`; a new accent is one more block and one more option); density (compact / comfortable); font size (12 / 13 / 14); show epics in the sidebar; show counts in the sidebar; group tabs by epic; open issues in preview (one slot, no tab until Open in tab; off by default); project prefix on keys (coming soon).
- **Notifications**:
  - Notify for (Inbox items, the default / Only Notify rules / Nothing; docs/rules.md › Notifications); sound (off / subtle / default).
  - Quiet hours (a time range, optionally all weekend): notifications wait and arrive as one summary when they end.
  - Morning digest (days + time): overnight notifications become one summary at that time.
  - A link to Flow → Rules.
- **Keyboard shortcuts**: Show key hints (`keyHints`, the bar of keys under lists and boards and the palettes'; also `view.toggleKeyHints`, ⌘/ and View → Show Key Hints), then the real keymap, grouped. Click a shortcut to record a new one; Esc cancels, Backspace clears, and "Reset" restores the default. A clash with another command is shown and must be resolved. Overrides are a preference, and menus, tooltips and ⌘K follow them. A search on top filters by command name or by keys typed as text (`cmd k`, `⇧⌘K`, `ctrl+shift+p`); its keyboard toggle (Record keys) takes a key press instead and shows only the command it runs. Esc clears the search or leaves Record keys.
- **Account & sync**:
  - The account card: avatar, name, site, "Connected", Reconnect, Disconnect.
  - Sync every (1 / 5 / 15 / 30 / 60 min), sync when the computer wakes, projects (read-only: the involved issues'), keep history for (7 / 14 / 30 / 90 days; the one window for everything kept, never Inbox's items: docs/data-layer.md › Issue sets), last sync + Sync now.
- **Workflow & rules**:
  - Run rules after sync. (Run history is kept for _Keep history for_, under Account & sync.) (Asking before Jira changes is per rule. Rule changes apply to new events; Flow → Rules → ⋯ → Apply rules to existing events applies them to stored ones.)
  - Testing instructions field (picked from the site's fields; auto by default) and its template text (learned, editable).
  - Import… / Export….
- **Assistant** (visual spec: `reference/assistant/04-settings-assistant`; what the Assistant offers by default, everything changeable per chat):
  - Quick actions (`quickActions`): a checklist of every issue recipe, the shipped defaults ticked first (`DEFAULT_QUICK_ACTIONS.issue` in shared/recipes.ts: Description from code, Testing instructions, Release notes, Summary; `quickActionRows`), dragged to reorder; recipes that need code are marked `needs code`. Ticking or dragging saves the whole list; null means the defaults still stand. "+ Custom prompt…" makes a recipe, ticks it and opens it in Recipes. The title's note says "drag to reorder".
  - Code: Use code from repositories (`useCode`; off, a new chat starts without its Code chip); then each linked repository and how Auto finds it ("matched for INSURANCE, PAY · auto", or "not matched yet" when it serves no project), each opening Model › Repositories, or "Add a repository…" while there is none.
- **Model** (the Assistant, docs/assistant.md; preference `assistant`):
  - Provider: Off (the Assistant doesn't run; its draft entries say to choose a model) or OpenAI-compatible (any server with that API, local or remote).
  - Connection: endpoint URL; model (picked from the endpoint's list once a test has listed it, typed otherwise); API key (write-only: typed, saved to the keychain on Enter or blur, then shown only as "Stored in the keychain", with Remove); status with Test (`assistant.testConnection`: `GET {endpoint}/models`, Connected with the number of models, or why not, such as "Can't reach … Is the server running?"). The page tests once when shown while the Assistant is on, and again after the key changes; a new endpoint clears the last result.
  - What leaves this computer: nothing while off or when the endpoint is local (localhost, 127.x); otherwise the issue and excerpts of its repositories go to the endpoint when the Assistant runs.
  - Repositories (preference `repositories`; docs/assistant.md): one row per local clone, many-to-many with Jira projects. Each row: its name (renamed in place; unique in any case, it prefixes the repository's paths for the Assistant, `storefront/src/…`), the folder and its state (Git repository, Not a git repository, Folder missing; `assistant.repositoryStatus`), a role (Backend, Storefront, Backoffice, Frontend, Mobile, or none), Change… (`assistant.pickRepositoryFolder`, a folder dialog) and Remove (`assistant.removeRepository`, confirmed). Under it: Projects (a menu of the stored issues' projects and its own, ticked; Other project… to type a key), and the Components and Labels that point to it when no branch or commit names the issue yet (comma-separated). Every change runs `assistant.updateRepository`. Add a repository… (`assistant.addRepository`) offers the projects no repository serves yet, another project typed in, or none, then asks for the folder; a folder already in the list gains the project instead of a second row.
  - A stored `repos` preference (one folder per project, from earlier versions) is read as the list until the list is first saved: one repository per folder, serving every project that pointed to it.
- **MCP & integrations**: the local MCP server (mode, status, ask before write tools, Jira searches, port), its clients, GitHub (coming soon).
- **Data & privacy**: local database size + Show in Finder; Clear data… (a checklist like a browser's "Clear site data": copies of Jira data — issues, descriptions and comments, attachment images, worklogs, activity history — are ticked and download again; your own data — Searched issues, "New" markers, Inbox with its marks, tabs and pins (every tab, pinned too, their groups and recent issues: `TabsFeature.clear`), Assistant chats (every conversation and its drafts; running turns stop), run history (rule runs and notifications), and rules (reset to defaults: the user's go, the built-in set comes back) — is unticked; settings and the connection always stay; `CLEAR_DATA` in shared/settings.ts, `settings.clearData`); crash reports (coming soon); reset all settings (keeps the Jira connection and rules); sign out and remove all data.
- **About**: version and build date; logs (Show in Finder); release notes and licenses (coming soon).

## Opening it

The command `settings.open { section? }` (window host) opens the modal, from:

- ⌘, and the app menu ("Settings…");
- the sidebar footer button (the cog);
- ⌘K ("Settings", plus a "Settings › <row>" entry for every available row);
- links elsewhere in the app (Flow → Rules).

Esc or the × button closes it; ⌘F focuses its search.

## Drawing it

Lists a setting holds (MCP clients, repositories) share `SettingsListPresenter`: a row per item with its controls and actions, an optional line of more settings under it (a repository's projects and mapping, `SettingsRepoMappingPresenter`), then an add button. Live states (the MCP server, Test connection) share `SettingsStatusPresenter`. Settings uses the general primitives: `ModalSheet size="settings"` (under `SettingsSheet`, which adds the ×), `NavRow` with `hits` and `dimmed`, `Card variant="list"`, `Button size="control"` (`raised`, `raisedDanger`, `pick`), `InlineInput` (`control`, `number`, `time`, `name`) and `Text` (`status`, `detailMuted`, `detailFaint`). `primitives/Settings.tsx` holds only what exists nowhere else: the page title, group title, rows and blocks (search highlight, Coming soon, flash), theme cards, the account's identity and "Connected", and the empty search.

## Not yet

Every row marked coming soon.
