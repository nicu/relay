# Customize toolbar

A header shows the page's daily verbs; the rest waits in its ⋯, one click away, with its shortcut beside it, as Linear's issue page does. Anyone can change which is which: Configure toolbar…, the ⋯ menu's last row (or, on a toolbar with no ⋯, a small settings button at its end, before the panel toggle, only in room the controls leave: it never pushes one into a ⋯; with no room it steps aside and ⌘K's Customize toolbar… is the way), opens a checklist of the controls that bar draws (a project's header: New issue; its filter bar: View and Layouts); Customize toolbar… in ⌘K opens the page's own. A box shows or hides a control at once and the menu stays open; Show all brings every one out. A hidden control's shortcut and ⌘K row keep working. In the ⋯, one that drops a menu (View, Export) is a row with that menu as its submenu.

## Toolbars

`src/shared/toolbars.ts` (`TOOLBARS`) lists each kind of header's controls by id, and those a fresh install keeps in the ⋯ (`hidden`):

| toolbar     | where                                              | controls                                                                                              | in the ⋯ at first                       |
| ----------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `issue`     | an issue's header: its page, a peek, Inbox's panel | Pin, Start timer, Log time, Attach file, Copy link, Open in tab, Open in browser; an epic's New issue | Attach file, Copy link, Open in browser |
| `issues`    | My work, Triage, an epic's and a project's issues  | New issue, View, Layouts, My work \| Standup                                                          | none                                    |
| `inbox`     | Inbox                                              | Rules, View, Filter                                                                                   | none                                    |
| `timesheet` | the Timesheet                                      | Export, Drafts, View                                                                                  | none                                    |

What a table doesn't list can't be hidden: the calendar's Today ‹ › and Day | Week | Month, a draft's Publish and Discard, Inbox's triage, the panel toggle. A control of a feature module (`module`) is listed only while the module is on, and a bar's checklist lists only the controls it draws (its `HeaderItem` ids, sent with Configure). ⌘K opens the shown page's own toolbar, the first of `toolbarsOf`, with the controls that page may draw (`drawnOn`: My work | Standup on My work).

## How it's built

- Preference `toolbars` (app-wide): each toolbar's hidden ids, read with `readToolbars`, changed only by the main command `toolbars.setHidden { toolbar, items, hidden }`, so MCP and plugins can too; from a window each change is an undo step (Hid Copy link · Undo, `features/toolbars.ts`).
- `toolbars.customize { toolbar?, items? }` (window, ⌘K) opens one toolbar's checklist (`toolbarCustomizerRows`, `useToolbarCustomizer`), a live menu as Choose projects… is; a toolbar's Configure names its own.
- A header's container calls `useToolbar(id)` and hands its `ToolbarView` to the presenter, which passes `hidden` and `onCustomize` to `HeaderBar`. Each control is a `HeaderItem` with its `id`; `HeaderBar` keeps those in `hidden` in its ⋯ whatever the room, ends the ⋯'s menu with Configure toolbar…, and draws Configure as a button while nothing is folded, before the `HeaderItem` marked `last` (the panel toggle). A row that isn't a header (an epic's filter bar) uses `ToolbarItems` for the same ⋯.

## Adding a control

Give it a `HeaderItem` `id`, add it to its toolbar's `items` in `TOOLBARS` (with `module` if a feature module owns it), and decide whether a fresh install keeps it in the ⋯. A control on a new kind of header gets a new toolbar here and in `toolbarsOf`.
