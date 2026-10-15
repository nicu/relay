# Commands and stores

Nothing in the app is wired point to point. Every action is a **command** with a name, and every piece of app-wide state is a **store** with a name. Triggers (a click, a shortcut, a menu item, the tray, an MCP tool, another command) run commands by id; views read stores by id. A feature can be driven from anywhere without the caller knowing where its handler lives, and a new trigger never needs a new code path.

```
 triggers                          catalog (src/shared)            handlers
 ─────────                         ────────────────────            ────────
 button click   ─┐                 commands.ts   id → host, title  main:   features/*  (commands.handle)
 key press      ─┤ runCommand(id)  keymap.ts     id → shortcut     window: containers  (useCommandHandler)
 menu item      ─┼───────────────► stores.ts     id → value type
 tray, MCP, ... ─┘                                                 state:  main StoreHub ──broadcast──► useStore(id)
```

## Commands

- **Catalog**: `src/shared/commands.ts` lists every command: its params and result types, its `host`, and its `title` (used for menu labels and a future command palette). Adding a command starts here.
- **Host** decides where the handler runs:
  - `main`: one handler in the main process, registered by a feature module with `commands.handle(id, handler)`. Use it for app-wide effects: Jira, windows, settings, clipboard, the OS.
  - `window`: handled in a renderer with `useCommandHandler(id, handler, enabled?)` (registered only while `enabled`, so ⌘K hides a command that would do nothing), for UI state of one window (panels, focus, navigation). Run from main (a menu item), it goes to the focused window.
- **Running** from the renderer: `runCommand(id, params)` from `hooks/useCommands`, the same call for both hosts. From main: `context.commands.run(id, params)`. Commands may run other commands, which is how flows compose (`jira.connect` runs `app.openExternal`).
- **Palette**: a command's optional `palette` field offers it in the ⌘K palette. `section` lists a global command under a heading (`PALETTE_SECTIONS`); `appliesTo` (`inboxItem`, `issue`) lists it under the page's selection instead, `single` only for one item. `inboxItem` commands take no params and act on the inbox's ticked rows, else the open item; `issue` commands take `{ key }` and run once per selected issue. `entries` gives one row per fixed params (Go to › a page), `title` a palette-only label. No `palette` field, no palette row.
- **Keymap**: `src/shared/keymap.ts` binds shortcuts to command ids (`KEYMAP`, the defaults). The user can override any binding in Settings → Keyboard shortcuts (`ShortcutsEditorContainer`); overrides are the `shortcuts` preference (store `app.preferences`, a binding or null to unbind) and `effectiveKeymap(overrides)` applies them. Always read bindings through it, never `KEYMAP` directly: in the renderer `usePlatform()` gives `keymap`, `shortcutFor(id)` (labels for hints and tooltips), `keysFor(id)` (⌘K's key caps) and `acceleratorFor(id)` (native menus a view pops up); the app menu rebuilds when the preference changes. `useKeymap` (mounted once per window by `AppContainer`) turns key presses into `runCommand`. Only bindings with Mod are window-wide. Bindings without it (E, H, ⌥U, ⇧⌫, …) are view keys: the keymap lists them so menus, tooltips and ⌘K show them, but only the focused view that owns them runs them (`viewCommandForKeyPress` in its key handler), so a letter typed while no field has focus never changes data. Every list's keys are `LIST_KEYS`, view keys whatever their modifiers (`isViewKey`, skipped by `commandForKeyPress`): X `list.toggleSelect`, Space `issue.peek`, ⌘↵ `issue.openInBrowser`, ⌘C `issue.copyKey`, ⇧⌘C `issue.copyLink`, on the row under the cursor or the selection. Needs me runs them and its own (`INBOX_LIST_KEYS`: E, H, C, U, ⌥U, ⇧⌫); every issue list and board (My work, Searched for, an epic's Issues and Board) runs them through `useIssueListKeys`, which also gives the row menu and the key strip (`useListHints`, `KeyHintsPresenter` in `KeyedListLayout` or the epic page's `keys`). A dry run takes X and ⌘C from the keymap too; its Space and ⌘↵ are its own. The editor keeps that rule: only those view keys may be bare letters, every other shortcut needs Mod; they're under Lists and Needs me. A reserved key (⌘C) may still be recorded for the command it is the default of. Platform extras (Ctrl+Y redo on Windows and Linux) are fixed and not editable.
- **Menus** are built from the catalog (`src/main/menu.ts`): an item is a command id plus params, with its label and accelerator looked up, never a hand-written click handler.

**Issue views' display** (My work, an epic's page; `useIssueDisplay`): the Display menu (`issues.toggleDisplayOptions`: grouping, ordering by Updated, Created, Status or Key, sub-issues, properties) and `issues.toggleSortDirection` (⇧⌘O, ⌘K › View, the ⇅ button beside Display) are window commands handled by the shown view; both change its options in the `issues.display` store (per view: `my-work`, `epic`) through `issues.setDisplay`. Status ordering is workflow order (`compareStatus`: category, then the project's stored status order).

## Stores

- **Catalog**: `src/shared/stores.ts` maps each store id to its value type.
- Main owns every value (`StoreHub` in `src/main/core/stores.ts`). A feature defines its stores at startup and changes them with `stores.set(id, value)`; each change is broadcast to every window and to main-side listeners (the menu rebuilds this way).
- Renderers read with `useStore(id)`: the first read is synchronous, so the first render is already correct, and later changes re-render. Renderers never write a store; they run a command whose handler does.
- Stores hold small live state (connection status, theme, mode switches). Entity data (issues, comments, worklogs) belongs to the data layer in [data-layer.md](data-layer.md), not to stores.

## Issue tabs

Issues open as pages, one tab each (`src/shared/tabs.ts`, feature `src/main/features/tabs.ts`, visual spec `reference/issue-page/`).

- **State**: the `issues.tabs` store (main): tabs in strip order (pinned first, each group's tabs together), groups (name, colour, folded, and the epic of an automatic group), and the 50 most recently opened issues, which ⌘P lists first. Saved in settings; the store adds each tab's stored issue row, refreshed on every data change. Open and recent issues are kept stored through the internal `tabs` issue list, so no list sync prunes them; so are the epics whose page can be shown (the page shown, the sidebar's Epics) and their issues (docs/data-layer.md).
- **Changes** are main commands running the pure transitions in `shared/tabs.ts`: `tabs.open`, `tabs.visit`, `tabs.close`, `tabs.closeOthers`, `tabs.closeAll` (pinned stay), `tabs.setPinned`, `tabs.group` (into a group, or a new one named after the tabs' shared epic), `tabs.ungroup`, `tabs.move` (a drag), `tabs.moveGroup` (a group's tabs together), `tabs.updateGroup`, `tabs.toggleGroup`, `tabs.dissolveGroup`, `tabs.closeGroup`, `tabs.toggleGroupByEpic`. Without a key or group id they act on the tab the window shows (store `app.page`, reported with `nav.shown`) and its group, so each runs from ⌘K, a shortcut (Settings → Keyboard shortcuts → Issue tabs) or MCP (`tabs_*`, docs/mcp-server.md).
- **Undo**: a change the user makes in the app (the command came from a window) is an undo step: opening a new tab (undo closes it, back on the page it was opened from; switching to an open tab isn't a step), closing, pinning, grouping, moving, renaming or recolouring, ungrouping. Undo takes back only what that step touched (`revertChange`: those tabs return next to the tab they followed, those groups as they were), so tabs opened since stay; redo runs the transition again on the tabs as they are then. The view follows: undoing a close that took the shown tab shows it again (`issue.open`); any other undo unfolds the sidebar to the tabs it brought back (`tabs.reveal`). The recent list and folding a group are not steps; MCP changes never are.
- **Opening**: `issue.open { key }` (window) opens or switches to the tab and shows the page `issue:KEY` in the window's history; an epic's is its epic page (docs/ui-structure.md), which a child's breadcrumb opens too. On the epic page, `issues.showList` and `issues.showBoard` (⌘K › View, the header's list / board switch) switch its issues between list and board, and with an issue selected `epic.showEpicPanel` / `epic.showIssuePanel` (Mod+Alt+1 / Mod+Alt+2, ⌘K › View; handled only while there's a selection) switch its right panel between the epic and that issue. An issue the app doesn't hold is looked up in Jira first (it joins Searched for), unless it's the epic of one it holds; one Jira doesn't have opens in the browser. Every issue key, ⌘P, ⌘K's issue rows, and Enter / double-click in issue lists open tabs. `issue.peek` keeps the old behaviour (the issue in the panel of the list that holds it): the key menu's Peek and notifications.
- **Groups**: with _Group tabs by epic_ (preference `tabsGroupByEpic`, on by default) a new tab joins its epic's group, made on demand with the epic's name and colour. A tab moved by hand (`placed`) is never regrouped. Turning the preference on regroups the tabs nobody placed.
- **Window side** (window commands, also in ⌘K): `tabs.editGroup`, `tabs.newInGroup`, `tabs.openGroupLinks`, `issue.openLinks`, `issue.addLink`. ⌘W closes the shown tab (the window when none shows; Close Window moves to ⇧⌘W), ⇧⌘] / ⇧⌘[ step through tabs, `tabs.togglePin` pins the shown issue (placeholder binding ⇧⌘D: the design's ⌘D is Flow's Duplicate). A closed tab leaves the history; closing the shown one goes back to the page before it, else (none left) to the tab beside it.

## Undo and redo

- One app-wide stack, owned by the `undo` feature (`src/main/features/undo.ts`): in memory, 50 steps, not persisted. Any new step clears the redo side.
- `app.undo` (Mod+Z) and `app.redo` (Mod+Shift+Z; also Ctrl+Y on Windows and Linux, an extra binding in `keymap.ts` that menus never show) are main commands. The Edit menu runs them; the `app.undo` store (`canUndo`, `canRedo`, `undoLabel`, `redoLabel`) gives their labels ("Undo Mark ONE-12 as done") and enabled state to the menu and ⌘K.
- **Text-field rule**: when focus is in an editable field, both commands do the field's native undo / redo (`webContents.undo()` / `redo()`), never the app's. So the Edit menu builds Undo / Redo from commands, not `role: 'undo'`. Triggers that own a text field of their own (⌘K) or sit outside it (the toast) pass `{ app: true }` to skip the check.
- **Unsaved-edits rule**: after the text-field check, both commands ask the window for a view's own unsaved edits (`useLocalUndo`: a rule's draft in Flow → Rules or the "Hide changes like this" dialog). While that view has edits to step, ⌘Z / ⇧⌘Z step them; once saved or restored, the app's stack answers again.
- **Origin rule**: only actions the user starts in the app (a click, a shortcut, a menu, ⌘K, the tray) land on the stack. MCP writes are never recorded, so an undo can't silently revert an LLM's change. Writes the user didn't ask for directly (opening an item marks it read) opt out with `useMutation(name, { undoable: false })`.
- Each recorded step, undo and redo shows a toast (`app.toast` store, drawn by `ToastContainer` at the bottom of the main area, above the inbox's bulk bar while it shows): "Marked 3 items as done · Undo ⌘Z", "Undone: Mark 3 items as done · Redo".
- How a write becomes undoable is a data-layer concern: see [data-layer.md](data-layer.md#undo).
- **Undo goes back to where the step was made.** Each step remembers the page the main window showed (store `app.page`, reported by the window with `nav.shown`). Undo and redo first return there (`nav.revisit`, which skips a tab that has closed since), then run the step's own follow-up: the Needs me item that came back (`inbox.reveal`), the rule (`rules.edit`), the tab that was shown. Mark all as read on Needs me, then ⌘Z on an issue tab: back on Needs me, read marks undone.

## Feature modules (main)

A feature is one file in `src/main/features/` exporting `registerXxx(context: AppContext)`. It defines its stores, handles its commands, and may return a service object for other main modules (`registerJiraConnection` returns `JiraService`, which sync and MCP use to reach the live Jira client). `src/main.ts` only composes features; it holds no feature logic.

`AppContext` (`src/main/core/context.ts`) carries the shared services: `commands`, `stores`, `windows`, `settings` (SQLite), `secrets` (OS credential store).

## Adding a capability

1. Add the command(s) to `src/shared/commands.ts` (and a store to `stores.ts` if views need live state; a shortcut to `keymap.ts` if it has one).
2. Implement the handler: in a feature module for `main`, or with `useCommandHandler` in the container that owns the state for `window`.
3. Trigger it from wherever it belongs (`runCommand` in a container, a menu item, a keymap entry). Presenters stay unaware: they receive callbacks, and the container's callback runs the command.

Done when the command works from every trigger it was given, and `npm run typecheck` and `npm run lint` pass.
