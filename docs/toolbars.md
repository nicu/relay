# Customize toolbar

A header shows the page's daily verbs; the rest waits in its ⋯, one click away, with its shortcut beside it, as Linear's issue page does. Anyone can change which is which: right-click a header, or Customize toolbar… in ⌘K, opens a checklist of the page's controls. A box shows or hides a control at once and the menu stays open; Show all brings every one out. A hidden control's shortcut and ⌘K row keep working.

## Toolbars

`src/shared/toolbars.ts` (`TOOLBARS`) lists each kind of header's controls by id, and those a fresh install keeps in the ⋯ (`hidden`):

| toolbar     | where                                              | controls                                                                         | in the ⋯ at first                       |
| ----------- | -------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------- |
| `issue`     | an issue's header: its page, a peek, Inbox's panel | Pin, Start timer, Log time, Attach file, Copy link, Open in tab, Open in browser | Attach file, Copy link, Open in browser |
| `issues`    | My work, Triage, an epic's and a project's issues  | New issue, View, Layouts, My work \| Standup                                     | none                                    |
| `inbox`     | Inbox                                              | Rules, View, Filter                                                              | none                                    |
| `timesheet` | the Timesheet                                      | Export, Drafts, View                                                             | none                                    |

What a table doesn't list can't be hidden: the calendar's Today ‹ › and Day | Week | Month, a draft's Publish and Discard, Inbox's triage, the panel toggle. A control of a feature module (`module`) is listed only while the module is on. A page's checklist has its own toolbar first, then the issue it shows (`toolbarsOf`), each under its name when there are two.

## How it's built

- Preference `toolbars` (app-wide): each toolbar's hidden ids, read with `readToolbars`, changed only by the main command `toolbars.setHidden { toolbar, items, hidden }`, so MCP and plugins can too; from a window each change is an undo step (Hid Copy link · Undo, `features/toolbars.ts`).
- `toolbars.customize` (window, ⌘K) opens the checklist (`toolbarCustomizerRows`, `useToolbarCustomizer`), a live menu as Choose projects… is.
- A header's container calls `useToolbar(id)` and hands its `ToolbarView` to the presenter, which passes `hidden` and `onCustomize` to `HeaderBar`. Each control is a `HeaderItem` with its `id`; `HeaderBar` keeps those in `hidden` in its ⋯ whatever the room. A row that isn't a header (an epic's filter bar) uses `ToolbarItems` for the same ⋯.

## Adding a control

Give it a `HeaderItem` `id`, add it to its toolbar's `items` in `TOOLBARS` (with `module` if a feature module owns it), and decide whether a fresh install keeps it in the ⋯. A control on a new kind of header gets a new toolbar here and in `toolbarsOf`.
