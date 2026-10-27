# Settings

One modal over the current screen in the main window (visual spec: `reference/settings/`), with a sidebar of sections, a search across every setting, and pages of single-row settings. Every setting is a row in one registry; the modal, its search, ⌘K and (later) MCP all read that registry.

## Registry (`src/shared/settings.ts`)

- **Sections** in nav order, grouped: App (General, Appearance, Notifications, Keyboard shortcuts, Search) · Jira (Account & sync, Workflow & rules, Timesheet, Repositories) · Assistant (Assistant, Model, MCP & integrations) · Data (Data & privacy, About).
- **Rows**: `key`, `label`, `description`, `control` (`toggle`, `select`, `segmented`, `time-range`, `weekdays`, `days-off`, `schedule`, `themes`, `account`, `keys`, `button`, `danger`, `link`, `value`, `input`, `assistant`, `repos`, `licenses`), its options, and either a preference key (a stored value) or a command id (a button runs it).
- **`available: false`** marks a row whose feature doesn't exist yet. It shows disabled with "Coming soon" and is skipped by ⌘K. Today that covers: menu bar tray, auto-update, project prefix on keys, GitHub, crash reports, release notes.
- A group can carry a quiet `note` beside its title (Quick actions: "· drag to reorder").
- Search matches label, description, group and section names; results are grouped by section with a breadcrumb, and the nav shows hit counts.

## Values

- **Preferences** live in one main-owned store, `app.preferences` (`Preferences` in `src/shared/settings.ts`), persisted in the `settings` table as one JSON value and normalised on read. Renderers read it with `useStore`; every change goes through the command `settings.set { key, value }`. Defaults keep today's behaviour.
- The theme keeps its own store (`app.theme`, command `app.setTheme`); its row points there.
- Main applies each preference where it matters: login item, sync interval, sync on wake, the involved-issues query, the rules engine, notifications, the dock badge, calendars, the keymap, the Assistant.
- Secrets never go in preferences: the model's API key (`assistant.apiKey`) and the calendar feed's URL (`calendar.feedUrl`) are in the keychain, written by `assistant.setApiKey` and `calendar.setFeedUrl` and never read back by a renderer. Both fields are `SettingsSecretContainer`.

## Pages

- **General**:
  - Startup: open at login; search from anywhere (`spotlightShortcut`: ⌥Space, ⌃Space, ⇧⌘Space or Off; Go to issue over any app, docs/ui-structure.md › Windows); open to (Where you left off, the default: the page and what was open on it, the Inbox item or a list's issue; or Inbox, My work, Timesheet, Rules); show in menu bar (coming soon); dock badge (unread in Inbox, the default / all of Inbox / off; the sidebar's Inbox row always shows the unread).
  - Region: week starts on; time format (24h / 12h); working hours (`workingHours`); break (`breakMinutes`: none, 30 min, 45 min, 1h or 1h 30, 1h by default; taken within working hours); working days (`workingDays`, a chip per weekday in week order, Monday to Friday by default; the last one can't be unticked).
  - Days off (`daysOff`): holidays and leave, one row per day or range (`{ start, end }` ISO dates, end included) with how many days and `past` once over, and Remove; Add days off… shows a start–end pair of dates, then Add or Cancel. Stored sorted, without duplicates, an end before its start swapped (`normalizeDaysOff`).
  - Calendar feed (`features/calendar-feed.ts`, parsing in `main/calendar/ics.ts` with `ical.js`): the private iCal address of the user's calendar (Google's Secret address in iCal format, an Outlook published calendar's ICS link; `webcal://` reads as https), write-only like the model's key. Main reads it at startup, hourly, when it or the working hours change, and on Refresh (`calendar.refreshFeed`, ⌘K › Calendar), a year either side of today, recurring events and their exceptions included. An event is out of office when Outlook marks it so (`X-MICROSOFT-CDO-BUSYSTATUS:OOF`) or its title says so (out of office, OOO, vacation, holiday, leave, PTO, time off, day off, sick: Google's feed carries no event type), and not cancelled; it takes out a day when it is all-day or covers all of that day's working hours, so a half day or a dentist's hour doesn't. The days found are kept (setting `calendar.feed`, store `calendar.feed`: days, when read, the last error) and hold offline. Out of office: a status line (`3 days off found · read 5 min ago`, Reading…, or why it failed, the days read before kept) with Refresh. They show on the Timesheet, not in the Days off list (which holds only the user's own): see docs/plans/activity.md.
  - Working days and days off are read only through `shared/calendar.ts`, with the feed's days added to `daysOff` first (`withFeedDaysOff`: `workPreferences(stores)` in main, `useCalendarPrefs` in windows): `isWorkingDay(day, prefs)` (a working weekday that isn't a day off), `isDayOff`, `countWorkingDays`, `workingDaysInMonth` and `workingHoursPerDay(prefs)` (a working day's hours: the working hours range less the break, 09:00–18:00 with 1h → 8; a range that ends before it starts runs past midnight). That one length is the Timesheet's daily target and the rules' _a working day_ (docs/rules.md). The Timesheet shows a week's working days plus any other day with worklogs, and its target is that length times the working days in view.
  - Updates: auto-update and version check (coming soon).
- **Appearance**: theme cards (System, the default, Light, Dark; store `app.theme`); the theme's colour (`seed`: presets and any colour), surfaces (Neutral / Warm / Tinted) and Clay (docs/ui-structure.md › Design tokens); colour the app icon (`tintAppIcon`, on by default: the Dock and window icons in the theme's colour while Relay runs; off, the bundle's black and white icon, docs/ui-structure.md); density (compact / comfortable); font size (12 / 13 / 14); show epics in the sidebar; show counts in the sidebar; group tabs by epic; open issues in preview (one slot, no tab until Open in tab; off by default); project prefix on keys (coming soon).
- **Notifications**:
  - Notify for (Inbox items, the default / Only Notify rules / Nothing; docs/rules.md › Notifications); sound (off / subtle / default).
  - Quiet hours (a time range, optionally all weekend): notifications wait and arrive as one summary when they end.
  - Morning digest (days + time): overnight notifications become one summary at that time.
  - A link to the Rules page.
- **Keyboard shortcuts**: Show key hints (`keyHints`, the bar of keys under lists and boards and the palettes'; also `view.toggleKeyHints`, ⌘/ and View → Show Key Hints), then the real keymap, grouped. Click a shortcut to record a new one; Esc cancels, Backspace clears, and "Reset" restores the default. A clash with another command is shown and must be resolved. Overrides are a preference, and menus, tooltips and ⌘K follow them. A search on top filters by command name or by keys typed as text (`cmd k`, `⇧⌘K`, `ctrl+shift+p`); its keyboard toggle (Record keys) takes a key press instead and shows only the command it runs. Esc clears the search or leaves Record keys.
- **Search**: the issue search operators (`SEARCH_OPERATORS`, docs/data-layer.md › Search) by group (Words, People, Fields, State, Dates), each with its syntax, what it finds and examples; a search on top filters them. An example closes Settings and runs it in ⌘K; Open search opens ⌘K empty. Nothing to set.
- **Account & sync**:
  - The account card: avatar, name, site, "Connected", Reconnect, Disconnect.
  - Sync every (1 / 5 / 15 / 30 / 60 min), sync when the computer wakes, keep history for (7 / 14 / 30 / 90 days; the one window for everything kept, never Inbox's items: docs/data-layer.md › Issue sets), last sync + Sync now.
- **Workflow & rules**:
  - Run rules after sync. (Run history is kept for _Keep history for_, under Account & sync.) (A rule's Jira actions always ask first, as Inbox items. Rule changes apply to new events; saving asks whether to re-decide the stored ones too, and Rules → ⋯ → Re-check Inbox does it for every rule.)
  - Testing instructions field (picked from the site's fields; auto by default) and its template text (learned, editable).
  - Import… / Export….
- **Timesheet** (timesheet drafts, docs/plans/activity.md):
  - Drafts: worklog steps (`worklogStepMinutes`: any minute, 5, 10, 15 or 30 min, 15 by default: a worklog logged or changed in the app, from any trigger, MCP too, rounds its duration to the nearest step, one at least, and timesheet drafts come in steps; an edit that keeps the duration keeps it as it is, so worklogs already in Jira keep theirs); Never draft time for (`draftExcluded`, comma-separated projects or issue keys, any case: `SUPPORT` is every SUPPORT issue, `PAY-12` that one; empty by default); Ignore changes to (`draftIgnoredFields`, comma-separated field names, any case; `Rank, Sprint` by default).
  - Signal weights: Commit, Comment, Status move, Created, Assigned to you, Hand-off, Other field change (`weightCommit` … `weightField`: None, ×0.25, ×0.5, ×1, ×2 or ×3; defaults `SIGNAL_WEIGHTS` in shared/timesheet.ts). Changing them leaves drafts already made as they are.
- **Repositories** (its own section, after Timesheet: Activity and drafts use them too, not only the Assistant):
  - Linked (preference `repositories`, kept per account like every preference; docs/assistant.md): one row per local folder, read and never changed: Activity and timesheet drafts read your commits in them, the Assistant their code; nothing more (no roles, projects, components or labels: a chat that can't tell which to read asks, with the last pick ticked). Each row: its name (renamed in place, `assistant.updateRepository`; unique in any case, it prefixes the repository's paths for the Assistant, `storefront/src/…`), the folder and its state (Git repository, Not a git repository, Folder missing; `assistant.repositoryStatus`), Change… (`assistant.pickRepositoryFolder`, a folder dialog) and Remove (`assistant.removeRepository`, confirmed). Add a repository… (`assistant.addRepository`) asks for the folder; a folder already in the list isn't added twice. Fields of earlier versions (role, projects, components, labels) are dropped when preferences load.
  - A stored `repos` preference (one folder per project, from earlier versions) is read as the list until the list is first saved: one repository per folder.
- **Assistant** (visual spec: `reference/assistant/04-settings-assistant`; what the Assistant offers by default, everything changeable per chat):
  - Quick actions (`quickActions`): a checklist of every issue recipe, the shipped defaults ticked first (`DEFAULT_QUICK_ACTIONS.issue` in shared/recipes.ts: Description from code, Testing instructions, Release notes, Summary; `quickActionRows`), dragged to reorder; recipes that need code are marked `needs code`. Ticking or dragging saves the whole list; null means the defaults still stand. "+ Custom prompt…" makes a recipe, ticks it and opens it in Recipes. The title's note says "drag to reorder".
  - Changes: Assistant can Read (the default) or Read & write (`assistantAccess`); Ask before changes (`assistantAskBeforeWrite`, on by default). Timesheet drafts need neither: they stay in Relay until accepted (docs/assistant.md › Access).
  - Code: Use code from repositories (`useCode`; off, a new chat starts without its Code chip). The repositories themselves are in Settings › Repositories.
- **Model** (the Assistant, docs/assistant.md; preference `assistant`):
  - Provider: Off (the Assistant doesn't run; its draft entries say to choose a model) or OpenAI-compatible (any server with that API, local or remote).
  - Connection: endpoint URL; model (picked from the endpoint's list once a test has listed it, typed otherwise); API key (write-only: typed, saved to the keychain on Enter or blur, then shown only as "Stored in the keychain", with Remove); status with Test (`assistant.testConnection`: `GET {endpoint}/models`, Connected with the number of models, or why not, such as "Can't reach … Is the server running?"). The page tests once when shown while the Assistant is on, and again after the key changes; a new endpoint clears the last result.
  - What leaves this computer: nothing while off or when the endpoint is local (localhost, 127.x); otherwise the issue and excerpts of its repositories go to the endpoint when the Assistant runs.
- **MCP & integrations**: the local MCP server (mode, status, ask before write tools, Jira searches, port), its clients, GitHub (coming soon).
- **Data & privacy**: local database size + Show in Finder; Clear data… (a checklist like a browser's "Clear site data": copies of Jira data — issues, descriptions and comments, attachment images, worklogs, activity history — are ticked and download again; your own data — Searched issues, "New" markers, Inbox with its marks, tabs and pins (every tab, pinned too, their groups and recent issues: `TabsFeature.clear`), Assistant chats (every conversation and its drafts; running turns stop), kept activity (older Jira changes, your own activity and your commits, for the Activity page), timesheet drafts (with what they were made from), run history (rule runs and notifications), and rules (reset to defaults: the user's go, the built-in set comes back) — is unticked; settings and the connection always stay; `CLEAR_DATA` in shared/settings.ts, `settings.clearData`); crash reports (coming soon); reset all settings (keeps the Jira connection and rules); sign out and remove all data.
- **About**: version and build date; logs (Show in Finder); release notes (coming soon); Licenses › Show.
- **Licenses** (section `licenses`, opened from About, not in the nav, which keeps About lit): every open-source package that ships in the app, grouped by license (most used first), with a filter; Show opens a package's LICENSE / COPYING / NOTICE text in place. The list is `virtual:licenses`, built by `scripts/vite-licenses.mts` from package-lock.json on every renderer build: production packages installed here (another platform's binaries aren't), plus Electron; loaded only when the page opens. Chromium's notices are Electron's own `LICENSES.chromium.html`, which packaging puts beside the app.

## Opening it

The command `settings.open { section? }` (window host) opens the modal, from:

- ⌘, and the app menu ("Settings…");
- the sidebar footer button (the cog);
- ⌘K ("Settings", plus a "Settings › <row>" entry for every available row);
- links elsewhere in the app (the Rules page).

Esc or the × button closes it; ⌘F focuses its search.

## Drawing it

Weekday chips (Working days, the morning digest's days) share `SettingsDaysPresenter`; start–end pairs (working hours, quiet hours, a day-off range) share `SettingsTimeRangePresenter` (`variant` `time` or `date`). Lists a setting holds (MCP clients, repositories, days off) share `SettingsListPresenter`: a row per item with its controls and actions, an optional line of more settings under it, then an add button (a menu of kinds for MCP clients, a plain button for repositories). Live states (the MCP server, Test connection) share `SettingsStatusPresenter`. Settings uses the general primitives: `ModalSheet size="settings"` (under `SettingsSheet`, which adds the ×), `NavRow` with `hits` and `dimmed`, `Card variant="list"`, `Button size="control"` (`raised`, `raisedDanger`, `pick`), `InlineInput` (`control`, `number`, `time`, `date`, `name`) and `Text` (`status`, `detailMuted`, `detailFaint`). `primitives/Settings.tsx` holds only what exists nowhere else: the page title, group title, rows and blocks (search highlight, Coming soon, flash), theme cards, the account's identity and "Connected", and the empty search.

## Not yet

Every row marked coming soon.
