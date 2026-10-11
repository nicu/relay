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
  - `window`: handled in a renderer with `useCommandHandler(id, handler)`, for UI state of one window (panels, focus, navigation). Run from main (a menu item), it goes to the focused window.
- **Running** from the renderer: `runCommand(id, params)` from `hooks/useCommands`, the same call for both hosts. From main: `context.commands.run(id, params)`. Commands may run other commands, which is how flows compose (`jira.connect` runs `app.openExternal`).
- **Palette**: a command's optional `palette` field offers it in the ⌘K palette. `section` lists a global command under a heading (`PALETTE_SECTIONS`); `appliesTo` (`inboxItem`, `issue`) lists it under the page's selection instead, `single` only for one item. `inboxItem` commands take no params and act on the inbox's ticked rows, else the open item; `issue` commands take `{ key }` and run once per selected issue. `entries` gives one row per fixed params (Go to › a page), `title` a palette-only label. No `palette` field, no palette row.
- **Keymap**: `src/shared/keymap.ts` binds shortcuts to command ids (`KEYMAP`, the defaults). The user can override any binding in Settings → Keyboard shortcuts (`ShortcutsEditorContainer`); overrides are the `shortcuts` preference (store `app.preferences`, a binding or null to unbind) and `effectiveKeymap(overrides)` applies them. Always read bindings through it, never `KEYMAP` directly: in the renderer `usePlatform()` gives `keymap`, `shortcutFor(id)` (labels for hints and tooltips), `keysFor(id)` (⌘K's key caps) and `acceleratorFor(id)` (native menus a view pops up); the app menu rebuilds when the preference changes. `useKeymap` (mounted once per window by `AppContainer`) turns key presses into `runCommand`. Only bindings with Mod are window-wide. Bindings without it (E, H, ⌥U, ⇧⌫, …) are view keys: the keymap lists them so menus, tooltips and ⌘K show them, but only the focused view that owns them runs them (`viewCommandForKeyPress` in its key handler; the Needs me list's are `INBOX_LIST_KEYS`), so a letter typed while no field has focus never changes data. The editor keeps that rule: only those view keys may be bare letters, every other shortcut needs Mod. Platform extras (Ctrl+Y redo on Windows and Linux) are fixed and not editable.
- **Menus** are built from the catalog (`src/main/menu.ts`): an item is a command id plus params, with its label and accelerator looked up, never a hand-written click handler.

## Stores

- **Catalog**: `src/shared/stores.ts` maps each store id to its value type.
- Main owns every value (`StoreHub` in `src/main/core/stores.ts`). A feature defines its stores at startup and changes them with `stores.set(id, value)`; each change is broadcast to every window and to main-side listeners (the menu rebuilds this way).
- Renderers read with `useStore(id)`: the first read is synchronous, so the first render is already correct, and later changes re-render. Renderers never write a store; they run a command whose handler does.
- Stores hold small live state (connection status, theme, mode switches). Entity data (issues, comments, worklogs) belongs to the data layer in [data-layer.md](data-layer.md), not to stores.

## Undo and redo

- One app-wide stack, owned by the `undo` feature (`src/main/features/undo.ts`): in memory, 50 steps, not persisted, emptied on disconnect. Any new step clears the redo side.
- `app.undo` (Mod+Z) and `app.redo` (Mod+Shift+Z; also Ctrl+Y on Windows and Linux, an extra binding in `keymap.ts` that menus never show) are main commands. The Edit menu runs them; the `app.undo` store (`canUndo`, `canRedo`, `undoLabel`, `redoLabel`) gives their labels ("Undo Mark ONE-12 as done") and enabled state to the menu and ⌘K.
- **Text-field rule**: when focus is in an editable field, both commands do the field's native undo / redo (`webContents.undo()` / `redo()`), never the app's. So the Edit menu builds Undo / Redo from commands, not `role: 'undo'`. Triggers that own a text field of their own (⌘K) or sit outside it (the toast) pass `{ app: true }` to skip the check.
- **Origin rule**: only actions the user starts in the app (a click, a shortcut, a menu, ⌘K, the tray) land on the stack. MCP writes are never recorded, so an undo can't silently revert an LLM's change. Writes the user didn't ask for directly (opening an item marks it read) opt out with `useMutation(name, { undoable: false })`.
- Each recorded step, undo and redo shows a toast (`app.toast` store, drawn by `ToastContainer` at the bottom of the main area, above the inbox's bulk bar while it shows): "Marked 3 items as done · Undo ⌘Z", "Undone: Mark 3 items as done · Redo".
- How a write becomes undoable is a data-layer concern: see [data-layer.md](data-layer.md#undo).

## Feature modules (main)

A feature is one file in `src/main/features/` exporting `registerXxx(context: AppContext)`. It defines its stores, handles its commands, and may return a service object for other main modules (`registerJiraConnection` returns `JiraService`, which sync and MCP use to reach the live Jira client). `src/main.ts` only composes features; it holds no feature logic.

`AppContext` (`src/main/core/context.ts`) carries the shared services: `commands`, `stores`, `windows`, `settings` (SQLite), `secrets` (OS credential store).

## Adding a capability

1. Add the command(s) to `src/shared/commands.ts` (and a store to `stores.ts` if views need live state; a shortcut to `keymap.ts` if it has one).
2. Implement the handler: in a feature module for `main`, or with `useCommandHandler` in the container that owns the state for `window`.
3. Trigger it from wherever it belongs (`runCommand` in a container, a menu item, a keymap entry). Presenters stay unaware: they receive callbacks, and the container's callback runs the command.

Done when the command works from every trigger it was given, and `npm run typecheck` and `npm run lint` pass.
