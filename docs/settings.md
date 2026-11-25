# Settings

One modal over the current screen in the main window (visual spec: `reference/settings/`), with a sidebar of sections, a search across every setting, and pages of single-row settings. Every setting is a row in one registry; the modal, its search, ⌘K and (later) MCP all read that registry.

## Registry (`src/shared/settings.ts`)

- **Sections** in nav order, grouped (`SETTINGS_NAV`): App (General, Appearance, Keyboard, Notifications) · Work (Schedule, Timesheet) · Connections (Jira, Repositories, AI model, Access) · Data (Data & privacy, About). Licenses opens from About.
- **Rows**: `id` (`<section>.<name>`), `label`, `paletteLabel`, `description`, `control` (`toggle`, `select`, `segmented`, `text`, `number`, `time-range`, `weekdays`, `days-off`, `calendar-feed`, `quiet-hours`, `schedule`, `themes`, `seed`, `background`, `frame`, `slider`, `account`, `shortcuts`, `licenses`, `update`, `mcp-server`, `access-list`, `mcp-tools`, `attachment-cache`, `button`, `danger`, `clear-data`, `assistant`, `repos`), its options, and either a preference key (a stored value) or a command id (a button runs it).
- **`shownWhen`**: a row shown only then (`rowShown`): while the custom frame is on, where the window can show glass, on Linux, or for the provider in use (`endpoint`, `apiKey`, `builtin`, `model`). SettingsContainer leaves the others out, its search too.
- **Moved**: `MOVED_ROWS` and `MOVED_SECTIONS` map ids that went to where their rows are now, so `settings.open` with an old id (a link saved before) opens there (`currentRowId`, `currentSectionId`).
- A group can carry a quiet `note` beside its title.
- Search matches label, ⌘K label, description, group and section names; results are grouped by section with a breadcrumb, and the nav shows hit counts.

## Values

- **Preferences** live in one main-owned store, `app.preferences` (`Preferences` in `src/shared/settings.ts`), persisted in the `settings` table as one JSON value and normalised on read. Renderers read it with `useStore`; every change goes through the command `settings.set { key, value }`. Defaults keep today's behaviour.
- **Access, from before** (`accessPreferences` in `normalizePreferences`; never widening anything): the server's level `mcpMode` becomes `mcpServer` (on unless it was off), and while it was Read or Off the account's `mcpClientsCap` is `read`: main lowers that account's read-write clients to read once as the account opens (`capToRead`) and clears it (a window can't, `MAIN_ONLY_PREFERENCES`). The two ask toggles (`mcpAskBeforeWrite`, `assistantAskBeforeWrite`) become `askBeforeChanges`, on if either was. `assistantAccess` keeps Read or Read & write. The old keys are read through `LEGACY_SCOPE` and never saved again.
- Gone preferences are dropped on load: the signal weights, `tabsKeptAlive`, `showInMenuBar`, `crashReports`.
- The theme keeps its own store (`app.theme`, command `app.setTheme`); its row points there.
- Main applies each preference where it matters: login item, sync interval, sync on wake, the involved-issues query, the rules engine, notifications, the dock badge, calendars, the keymap, the Assistant.
- Secrets never go in preferences: the model's API key (`assistant.apiKey`) and the calendar feed's URL (`calendar.feedUrl`) are in the keychain, written by `assistant.setApiKey` and `calendar.setFeedUrl` and never read back by a renderer. Both fields are `SettingsSecretContainer`.

## Pages

### App

- **General**:
  - Startup: open at login; open to (Where you left off, the default: the page and what was open on it, the Inbox item or a list's issue; or any sidebar page: Inbox, My work, Timesheet, Activity, Releases, Rules, Skills, Playbooks); dock badge (unread in Inbox, the default / all of Inbox / off; the sidebar's Inbox row always shows the unread).
  - Updates (docs/updates.md): check for updates automatically (`autoUpdate`, on by default: at startup and every 6 hours, from the public releases repository; nothing downloads until asked); Version, with the build date, the update's state (store `app.update`: Up to date · checked 5 min ago, Relay 1.2.0 is available, Downloading… 42%, in Downloads, ready) and what to do about it (Check now, Download or Open release, What's new, Show in Finder or Restart to update). The only Version row: About has none.
- **Appearance**: theme cards (System, the default, Light, Dark; store `app.theme`); the theme's colour (`seed`: presets and any colour); Dark background and Light background (`darkBackground`, `lightBackground`: presets drawn as that mode's sidebar and page, any colour from the system's picker, or its hex typed; docs/plans/single-theme.md); Clay (docs/ui-structure.md › Design tokens); font size (12, the default, or 14; a saved 13 reads as 12; tokens.css states each size at both); show epics in the sidebar. Its Window frame group: Custom window frame and, while it's on, its rows; on Linux also Title bar (`windowFrame`: Automatic, Relay's or the system's, for new windows). Side panel tone (`panelTone`: darker, same or lighter). The sidebar always shows its counts, and Connections each reason as its icon and words.
- **Keyboard**: Search from anywhere (`spotlightShortcut`: ⌥Space, ⌃Space, ⇧⌘Space or Off; the main window in front with ⌘K open, from any app, docs/ui-structure.md › Finders), then the real keymap, drawn bare, grouped. No bar of keys shows under lists, boards or the palettes: menus, tooltips and ⌘K rows carry the keys. Click a shortcut to record a new one; Esc cancels, Backspace clears, and "Reset" restores the default. A clash with another command is shown and must be resolved. Overrides are a preference, and menus, tooltips and ⌘K follow them. A search on top filters by command name or by keys typed as text (`cmd k`, `⇧⌘K`, `ctrl+shift+p`); its keyboard toggle (Record keys) takes a key press instead and shows only the command it runs. Esc clears the search or leaves Record keys.
- **Notifications**:
  - Notify for (Inbox items, the default / Only Notify rules / Nothing; docs/rules.md › Notifications); sound (off / subtle / default).
  - Quiet hours (a time range, optionally all weekend): notifications wait and arrive as one summary when they end.
  - Morning digest (days + time): overnight notifications become one summary at that time.

### Work

- **Schedule** (your working time, in one place):
  - Week and working time: week starts on; time format (24h / 12h); working hours (`workingHours`); break (`breakMinutes`: none, 30 min, 45 min, 1h or 1h 30, 1h by default; taken within working hours); working days (`workingDays`, a chip per weekday in week order, Monday to Friday by default; the last one can't be unticked).
  - Days off (`daysOff`): holidays and leave, one row per day or range (`{ start, end }` ISO dates, end included) with how many days and `past` once over, and Remove; Add days off… shows a start–end pair of dates, then Add or Cancel. Stored sorted, without duplicates, an end before its start swapped (`normalizeDaysOff`).
  - Calendar feed (`features/calendar-feed.ts`, parsing in `main/calendar/ics.ts` with `ical.js`): the private iCal address of the user's calendar (Google's Secret address in iCal format, an Outlook published calendar's ICS link; `webcal://` reads as https), write-only like the model's key. Main reads it at startup, hourly, when it or the working hours change, and on Refresh (`calendar.refreshFeed`, ⌘K › Calendar), a year either side of today, recurring events and their exceptions included. An event is out of office when Outlook marks it so (`X-MICROSOFT-CDO-BUSYSTATUS:OOF`) or its title says so (out of office, OOO, vacation, holiday, leave, PTO, time off, day off, sick: Google's feed carries no event type), and not cancelled; it takes out a day when it is all-day or covers all of that day's working hours, so a half day or a dentist's hour doesn't. The days found are kept (setting `calendar.feed`, store `calendar.feed`: days, when read, the last error) and hold offline. Out of office: a status line (`3 days off found · read 5 min ago`, Reading…, or why it failed, the days read before kept) with Refresh. They show on the Timesheet, not in the Days off list (which holds only the user's own): see docs/plans/activity.md. One row: the address, its status line and Refresh together.
  - Working days and days off are read only through `shared/calendar.ts`, with the feed's days added to `daysOff` first (`withFeedDaysOff`: `workPreferences(stores)` in main, `useCalendarPrefs` in windows): `isWorkingDay(day, prefs)` (a working weekday that isn't a day off), `isDayOff`, `countWorkingDays`, `workingDaysInMonth` and `workingHoursPerDay(prefs)` (a working day's hours: the working hours range less the break, 09:00–18:00 with 1h → 8; a range that ends before it starts runs past midnight). That one length is the Timesheet's daily target and the rules' _a working day_ (docs/rules.md). The Timesheet shows a week's working days plus any other day with worklogs, and its target is that length times the working days in view.
- **Timesheet** (timesheet drafts, docs/plans/activity.md):
  - Drafts: worklog steps (`worklogStepMinutes`: any minute, 5, 10, 15 or 30 min, 15 by default: a worklog logged or changed in the app, from any trigger, MCP too, rounds its duration to the nearest step, one at least, and timesheet drafts come in steps; an edit that keeps the duration keeps it as it is, so worklogs already in Jira keep theirs); Never draft time for (`draftExcluded`, comma-separated projects or issue keys, any case: `SUPPORT` is every SUPPORT issue, `PAY-12` that one; empty by default); Ignore changes to (`draftIgnoredFields`, comma-separated field names, any case; `Rank, Sprint` by default). Each signal weighs `SIGNAL_WEIGHTS` (shared/timesheet.ts), no longer a setting.

### Connections

- **Jira**:
  - The account card: avatar, name, site, "Connected", Reconnect, Disconnect.
  - Sync every (5 / 15 / 30 / 60 min, a saved 1 reads as 5: also how long what's synced stays cached, docs/data-layer.md › Freshness), sync when the computer wakes, last sync + Sync now.
- **Repositories** (Activity and drafts use them too, not only the Assistant):
  - Linked (preference `repositories`, kept per account like every preference; docs/assistant.md): one row per local folder, read and never changed: Activity and timesheet drafts read your commits in them, the Assistant their code; nothing more (no roles, projects, components or labels: a chat that can't tell which to read asks, with the last pick ticked). Each row: its name (renamed in place, `assistant.updateRepository`; unique in any case, it prefixes the repository's paths for the Assistant, `northwind/src/…`), the folder and its state (Git repository, Not a git repository, Folder missing; `assistant.repositoryStatus`), Change… (`assistant.pickRepositoryFolder`, a folder dialog) and Remove (`assistant.removeRepository`, confirmed). Add a repository… (`assistant.addRepository`) asks for the folder; a folder already in the list isn't added twice. Fields of earlier versions (role, projects, components, labels) are dropped when preferences load.
  - Your commit emails (`commitEmails`, comma-separated, as typed; read with `commitEmailsOf`, lower case, addresses only): Activity and drafts count a repository's commits by these as well as by its git `user.email`, which Relay never changes (docs/plans/activity.md). Set by the commit email setup step (`repos.setCommitEmails`, docs/plans/setup.md) or typed here.
  - A stored `repos` preference (one folder per project, from earlier versions) is read as the list until the list is first saved: one repository per folder.
  - Assistant reads their code (`useCode`; off, a new chat starts without its Code chip). Branch name (`branchName`).
- **AI model** (section `model`; the Assistant, docs/assistant.md; preference `assistant`): only the provider in use's rows (`shownWhen`, `rowShown`).
  - Provider: Off (the Assistant doesn't run; its draft entries say to choose a model), Claude or OpenAI (GPT, Codex models) with your API key, OpenAI-compatible (any server with that API, local or remote), or Built-in (an experiment: a small Gemma model Relay downloads and runs itself, [plans/builtin-model.md](plans/builtin-model.md); Model lists the catalog with sizes, Download is its download). Picking one resets the model to its default (Claude's `claude-opus-5-5`, Built-in's Gemma 4 E2B) or to none, and tests it. Beside it, the one status line with Test (`assistant.testConnection`).
  - Claude / OpenAI: API key, model. OpenAI-compatible: endpoint, model, and an API key only for an endpoint that isn't local (`isLocalEndpoint`). Built-in: model, Download, Keep loaded (`builtinKeepLoadedMinutes`). The API key is write-only: typed, saved to the keychain on Enter or blur, then shown only as "Stored in the keychain", with Remove. A test is `GET {endpoint}/models`: Connected with the number of models, or why not. The page tests once when shown while the Assistant is on, and again after the key changes; a new endpoint clears the last result.
  - What leaves this computer: nothing while off or when the endpoint is local (localhost, 127.x); otherwise the issue and excerpts of its repositories go to Anthropic, OpenAI or the endpoint when the Assistant runs.
- **Access** (docs/security.md › Access, docs/mcp-server.md, docs/plugins.md, docs/assistant.md › Access):
  - Local MCP server: On / Off (`mcpServer`) with its status beside it; Port (`mcpPort`). There's no server level: each client carries its own.
  - One list of everything that can act on your data (`access-list`): Relay's Assistant (`assistantAccess`), each MCP client of the account (its ⋯: Copy config, Copy token, Regenerate token…, Remove…), each plugin, each with the same Off / Read / Read & write; then Add client. Giving any row more asks first (security.md › Settings that widen access).
  - Ask before changes (`askBeforeChanges`, on by default): changes to Jira, rules and skills, and actions on web pages wait for the user's OK in the review dialog, for every row alike. Allow Jira searches (`mcpAllowJql`), for every row, the Assistant included.
  - Tools (`mcpDisabledTools`): folded under Choose tools…, with how many are on; what's ticked off is offered to no client and not to the Assistant.
  - Open in (docs/open-in-apps.md): Default app (`agentDefault`), Claude Code opens in (`claudeCodeIn`).

### Data

- **Data & privacy**: local database size + Show in Finder (`revealLabel`: Explorer, file manager elsewhere); keep history for (`keepDays`: 7 / 14 / 30 / 90 days; the one window for everything kept, never Inbox's items: docs/data-layer.md › Issue sets); attachment cache: one row with on or off (`cacheAttachments`), the limit (`attachmentsMaxMB`: 250 MB to 2 GB, the least recently viewed go first), the size cached now, and a menu to clear older than 7 days, over 5 MB, or all; Clear data… (a checklist like a browser's "Clear site data": copies of Jira data — issues, descriptions and comments, attachment images, worklogs, activity history — are ticked and download again; your own data — Searched issues, "New" markers, Inbox with its marks, tabs and pins (every tab, pinned too, their groups and recent issues: `TabsFeature.clear`), Assistant chats (every conversation and its drafts; running turns stop), kept activity (older Jira changes, your own activity and your commits, for the Activity page), timesheet drafts (with what they were made from), run history (rule runs and notifications), and rules (reset to defaults: the user's go, the built-in set comes back) — is unticked; settings and the connection always stay; `CLEAR_DATA` in shared/settings.ts, `settings.clearData`); reset all settings (keeps the Jira connection and rules); sign out and remove all data.
- **About**: release notes (the running version's release page, `updates.openReleaseNotes`); logs (Show in Finder, `revealLabel`); report an issue (the releases repository's new issue page, `app.reportIssue`); Licenses › Show. Errors are on their own page.
- **Licenses** (section `licenses`, opened from About, not in the nav, which keeps About lit): every open-source package that ships in the app, grouped by license (most used first), with a filter; Show opens a package's LICENSE / COPYING / NOTICE text in place. The list is `virtual:licenses`, built by `scripts/vite-licenses.mts` from package-lock.json on every renderer build: production packages installed here (another platform's binaries aren't), plus Electron; loaded only when the page opens. Chromium's notices are Electron's own `LICENSES.chromium.html`, which packaging puts beside the app.

### Left Settings

Each stays reachable by a command and its ⌘K entry; its preference key stays:

- Run rules after sync (`rulesRunAfterSync`): Rules › ⋯ › Run Rules After Sync (`rules.toggleRunAfterSync`); importing and exporting rules are that menu's too.
- Testing instructions field and template (`testField`, `testTemplate`): the Testing instructions condition's editor (`rules.editTestingInstructions`, docs/rules.md).
- On a new branch / On a merge (`branchPlaybook`, `mergePlaybook`): each playbook's "Offered when" on the Playbooks page (`playbooks.setTrigger`, docs/plans/playbooks.md › Triggers).
- Quick actions (`quickActions`): the composer's Edit quick actions… (`quickActions.edit`, docs/assistant.md).
- Dropped, defaults kept in code: signal weights; Tabs kept ready (fixed at 1, only the shown tab stays loaded); Answer times; Show in menu bar and Send crash reports (until they exist); About's Version and Errors; Jira's Last sync (the status bar's sync mark); Notifications' link to the Rules page.

## Opening it

The command `settings.open { section? }` (window host) opens the modal, from:

- ⌘, and the app menu ("Settings…");
- the sidebar footer button (the cog);
- ⌘K ("Settings", plus a "Settings › <row>" entry for every row);
- links elsewhere in the app (the Rules page).

Esc or the × button closes it; find (`page.find`, ⌘F) focuses its search, the page's find waiting while it's up.

## Drawing it

Weekday chips (Working days, the morning digest's days) share `SettingsDaysPresenter`; start–end pairs (working hours, quiet hours, a day-off range) share `SettingsTimeRangePresenter` (`variant` `time` or `date`). Lists a setting holds (Access's list, repositories, days off) share `SettingsListPresenter`: a row per item with its controls and actions, an optional line of more settings under it, then an add button (a menu of client kinds for Access, a plain button for repositories); Access's rows each draw their level with `AccessLevelPresenter`. Live states (the MCP server, Test connection, the calendar feed) share `SettingsStatusPresenter`. Settings uses the general primitives: `ModalSheet size="settings"` (under `SettingsSheet`, which adds the ×), `NavRow` with `hits` and `dimmed`, `Card variant="list"`, `Button size="control"` (`raised`, `raisedDanger`, `pick`), `InlineInput` (`control`, `number`, `time`, `date`, `name`) and `Text` (`status`, `detailMuted`, `detailFaint`). `primitives/Settings.tsx` holds only what exists nowhere else: the page title, group title, rows and blocks (search highlight, flash), theme cards, the account's identity and "Connected", and the empty search.
