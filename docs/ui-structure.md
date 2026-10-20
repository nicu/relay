# UI structure

How renderer code is organised. The four roles are summarised in `CLAUDE.md`; this file holds the detail.

## Folders

```
src/renderer/
  styles/        tokens.css (design system), base.css (reset, fonts)
  primitives/    styled atoms + index.ts barrel
  presenters/    one visual thing each
  layouts/       region arrangement with named slots
  containers/    logic, hooks, composition
  hooks/         UI hooks: platform, window controls, theme, shortcuts, navigation
  data/          data hooks and the per-window cache (see docs/data-layer.md)
  view/          view-model helpers: shape data into presenter props
```

Each component is `Name.tsx` plus an optional `Name.module.css` beside it.

## Roles in detail

**Container**: owns state and effects. It is the only role that may import from `hooks/` or `data/`, call the preload bridge indirectly through those hooks, or branch on platform, theme, or loading state. It renders a Layout and fills its slots with Presenters (and child Containers). A container may render primitives directly only when a presenter would add nothing.

**Layout**: takes `ReactNode` slot props (`titleBar`, `sidebar`, `main`, ...) plus arrangement flags (`sidebarMode`, `inspectorOpen`). It may use `Surface` for regions that carry a background or separator. Region widths and paddings come from tokens. The right panel is resizable: `useResizableWidth` (in `WindowFrameContainer`) stores only a per-variant override, clamped to `--inspector-min-w` / `--inspector-max-w`, and the layout receives it as `inspectorWidth` plus a `ResizeHandle` in the `inspectorResizer` slot; double-click resets to the token width. The sidebar works the same way in full mode (`sidebarWidth` / `sidebarResizer`, clamped to `--sidebar-min-w` / `--sidebar-max-w`); the layout sets `--sidebar-size` on the frame so the title bar's lead column follows it, and the rail stays fixed.

**Presenter**: takes plain props (strings, numbers, callbacks, already-shaped items). It never fetches, never reads storage, never knows which platform it is on unless told by a prop. Its CSS module holds arrangement only, never colour values, and is its own: an arrangement several presenters share is a primitive (`HeaderBar`'s `actions`, `controls` for labelled buttons and switches; `EntryRow` for Inbox and Snoozed entries) or a layout, never another presenter's module.

**Primitive**: the design system in component form. Sets colour, size, radius, typography, and states (hover, active, disabled). Variants are props (`tone`, `variant`, `compact`), never caller-supplied colours. Export new primitives from `primitives/index.ts`.

**View-model helpers** (`view/`, e.g. `inboxShape.ts`, `dryRunShape.ts`): plain functions and maps that turn data into presenter props: a row's lines, a group's icon, an action's tone, a menu's entries. No React, no state, no hooks; containers call them. Anything without an icon, tone or menu (sentences, grouping, rule factories, date math) goes in `src/shared` instead, so main and the MCP tools can reuse it.

The test for placement: if it decides something, it is a container; if it positions things, a layout; if it draws one thing, a presenter; if it defines how something looks everywhere, a primitive.

## Design tokens

`src/renderer/styles/tokens.css` is the single source of truth for every visual value.

- Themes: `graphite` (dark) and `paper` (light), set as `data-theme` on `<html>` by `useTheme`. Every colour token has a value in both themes.
- Colour means one thing: blue `--sel` selected/primary/unread/AI citation; orange `--turn` your turn; green `--ok` ready/done; red `--bad` failed/at risk; violet `--rev` waiting on review/drafts. Epic colours mark identity only.
- Surfaces, from deepest to highest: `--desk`, `--sep`, `--inset`, `--win`, `--side`, `--area`, `--region`, `--card`, `--widget`.
- Spacing tokens are named by pixel value (`--sp-8` is 8px). Radii: 4, 5, 6, 8. Controls 26px, rows 28px, base text 13px, page gutter 24px.
- A list's gutters (`--list-pad-l`, `--list-pad-r`) are every list's edge: its rows, the header over it, its filter bar, a chart over it (an epic's burn-up, as wide as the list) and its key strip all start and end there.
- The sidebar's headings, tab groups and rows share one box and padding (so a focus ring never crosses its edge); a chevron takes the lead's slot, and a group's issues start under its name's swatch.
- Lines are `--hairline`, focus rings `--focus-ring` / `--focus-offset`, a row's selection bar `--sel-bar`. Stacking uses the `--z-*` scale (sticky, float, toast, resizer, anchored, sheet, dialog, popover, viewer), never a raw z-index.
- Modal layers compose `Overlay` (scrim plus panel, `level` sheet or dialog); a popover under its anchor sits in `PopoverBelow`; a bare clickable region is `Pressable`.
- A new visual value goes into tokens first, then a primitive uses it.

## Window chrome

Title bar behaviour differs per platform; `src/shared/window-frame.ts` defines the contract.

- `captions: 'overlay'`: the OS paints window controls over our title bar (macOS traffic lights, Windows `titleBarOverlay`). Presenters render a ghost spacer; it is sized from the `env(titlebar-area-*)` variables so it follows the real controls (on macOS `titlebar-area-x`, on Windows the width right of `titlebar-area-x + titlebar-area-width`), never a fixed guess. In the title bar the search is the only track that shrinks, so the sidebar toggle and sync status always stay clear of the controls.
- `captions: 'drawn'`: we paint them (GNOME header bar, or any frame previewed on another host).
- `captions: 'frame'`: the OS draws a full frame (Linux native/KDE option); we render no controls.
- Drag regions are set in `TitleBarLayout.module.css`; interactive elements inside it are `no-drag`.
- Dev builds have **Develop › Window Frame** to preview every platform's frame on any host.

## Lists, trees and boards

Every scrolling collection of rows uses the shared virtual components, never a plain `.map` in a scroll box:

- `VirtualListContainer<T>`: windowed rows (fixed heights, or measured with `measure` for wrapping content like cards), one focusable viewport with `aria-activedescendant`, and desktop selection from `hooks/useListNavigation`: a focus cursor separate from the selection, an anchor for ranges, ↑↓ Home End PgUp PgDn (⌘↑↓ on macOS), Shift to extend, Mod+click / Ctrl+Space to toggle, Ctrl+arrows to move the cursor only (Windows, Linux), Mod+A, Esc, Enter / double-click to activate, type-to-find.
- `VirtualTreeContainer<T>`: the same plus outline keys (→ expand / step in, ← collapse / step out, ⌥ for all levels), group rows that take focus but not selection, and sticky root headers. A grouped list is a two-level tree.
- Selection is always controlled by the owning container (`selection` + `onSelectionChange`), so several lists can share one (the board's columns) and it survives switching views.
- A list can scroll with its page instead of a box of its own (`outerScroll` on `VirtualListContainer`, `VirtualTreeContainer`, `IssueListContainer`): it sits in the nearest scrolling ancestor below other content, as tall as its rows. Its window is that scroller's viewport from the list's top (measured with `getBoundingClientRect` on every scroll, and again when the scroller or its children resize), less the top a sticky bar covers (`--virtual-sticky-top`, set by the layout; pinned group headers stick under it). Cursor scrolling keeps the cursor between that bar and the scroller's bottom.
- Row heights in JS come from tokens through `useTokenPx`, never literals. Rows draw with `ListRow` / `Tile`, which show `selected` and `focused`.
- Shared lists built on them, for what isn't a list of issues:
  - `ThreadListContainer`: a thread (an issue's Comments and Activity, a dry run's What happened): measured rows, a cursor and no selection, `outerScroll` in its panel, `reveal` to scroll to the event Inbox opened (the handle's `reveal`). `EventBlock` rows draw the cursor; a hairline separates entries (`separated`).
  - `RailListContainer`: a rail section's items (Releases, Development, Links, Related), at most 8 rows tall; click or Enter opens, the menu from right-click or ⇧F10. `RailItem` is its row.
  - `PickerListContainer`: a popover's checklist (a rule's values, Rule to run, Runs) under optional headings, at most `--rule-picker-max-h`; click, Space or Enter toggles; the checked options are its selection. `PickerItem` is its row.
  - `BoundedListLayout`: a virtual list among other content, as tall as the rows it shows (rail sections, pickers, Inbox's Cleared today).
- Left as plain lists, short and fixed or not rows: rail Details fields, Timesheet's time by epic, a dry run's condition traces, an MCP request's rules, Settings' MCP clients and Clear data choices, the rules import dialog's checkboxes (one file, native checkbox controls), the shortcuts editor (the command catalog, each row a key recorder that Settings search scrolls to), attachment tiles (a grid), calendars, palettes (below).

## Issue links and context menus

- Every Jira key on screen is an `IssueLink` primitive, wired by `useIssueLinks()`: click runs `issue.open` (in the app), ⌘/Ctrl-click opens the browser, and its menu offers Open, Open in browser, Copy <key>, Copy link. Every other menu about an issue builds those entries with `useIssueEntries()` (each runs its command: `issue.openInBrowser` / `issue.copyLink` take a `commentId` for a comment) and adds its own around them; `issueUrl` (`shared/jira-connection.ts`) is the one place a Jira URL is built. Keys in rows are quiet and out of the tab order; keys in sentences and comments are inline (accent) and focusable. `LinkedTextPresenter` turns keys inside plain text into links.
- Everything that floats is in the window's top layer (`Floating`, an HTML popover): menus, popovers, the @ list and the palettes (⌘K, ⌘P). Nothing can crop it or stack over it, whatever the `overflow` or z-index around where it opened. It opens under its anchor (an element, measured live, or a point), over it when there's no room below, slides in from the window's edges, scrolls when it's taller than the room it has, and places itself again when the window, the panel or the anchor resizes (sidebars toggled, window resized). Nothing under it scrolls while it's open (the wheel and touch scrolling outside it are ignored, and its own rows stop at their ends), as with a native menu. A press outside (the title bar too: drag regions are off while anything floats, `data-floating` on the root) or the window losing focus dismisses it, and so does its anchor leaving the page. The topmost float has the keys and clicks first: window-wide handlers (a dialog's Esc, `useDismiss`, the dry run's and the viewer's keys) leave events inside another float to it (`floatingLayerOf`), so Esc in a menu over a dialog closes the menu only. A field in it that asks for focus (`data-autofocus`, set by the input primitives with `autoFocus`) gets it once it's open. Only the app menu bar and the tray menu are native.
- Menus are drawn in the page, as the palette's rows (`PaletteItem` with `menu`): a checked entry tinted (`--row-chosen`) with its check mark at the end, a `lead` (the label's dot: `PropDotMark`, a face, a type icon), an issue key, the label, a `meta`, and the shortcut's key caps (from `accelerator`). `useContextMenu()` opens one (`menuHost` keeps the window's one open menu, `MenuHostContainer` draws it, mounted once per window) and runs the chosen entry after it closes and focus is back where it was. An entry with a `submenu` opens it beside its row (to the right, or left when there's no room), loaded when it first opens; the pointer resting on the row, → or ↵ open it, ← or Esc go back. The keyboard: ↑ ↓ (stopping at the first and last rows), Home, End, Page Up/Down, ↵ or Space to run, Esc to close a level, Tab to close the menu. Typing in any menu searches it, as Linear's menus do: a field appears with what's typed, and the rows become every match in it and in its submenus, each with its path (`Status › Todo`, the path dimmed); Esc clears the search first. A menu with `search` keeps its field from the start, and `find` looks rows up as you type (people in Jira).
- **One order for every issue menu** (`issueMenu` in `hooks/useIssueLinks.ts`): a key's, a row's or card's, a sidebar tab's, an Inbox item's, a dry run row's, the rail's Related. Every one starts with the same block, so each shared entry is in the same place wherever the menu opens:
  1. The header (the key).
  2. Fields: Status ▸, Priority ▸, Assignee ▸, Epic ▸, Sprint ▸, Fix versions ▸, Reporter ▸.
  3. Open in tab, Open in browser, Peek.
  4. Copy key, Copy link (then more to copy: a dry run's JSON).
  5. Draft test instructions.

  Only after the block come the surface's own entries: Inbox's read, Snooze, Done, Not mine, Hide changes like this…; a dry run's Include, Apply, the rule's; a tab's Pin and groups, then its Close, Close other tabs, Close all tabs; a list's extras. A surface may change what a shared entry does or its shortcut (Inbox's and the dry run's Peek open the item, on Enter), never where it is. A new shared entry joins the block for every menu at once; a new surface entry goes after it. A comment's or change's menu keeps the same rule for what it has: Open in browser, Copy link, then its own. Several selected: their actions, then copy.

- An issue's menu starts with its fields as submenus: Status, Priority, Assignee, Epic, Sprint, Fix versions, Reporter. They're the same menus a label or a Details row opens (`useIssueFieldMenus`, behind the `issue.change*` commands), so typing `todo` in a row's menu finds `Status › To Do`. The status menu offers only where Jira says the issue can move (`issues.transitions`: its moves as read for its status in the last 5 minutes, else read now), grouped like the board's columns (To do, In progress, Blocked, In review, Done) in the project's workflow order, each with its status glyph, the status it's in checked in its group. It never guesses: while a status change of it waits for Jira it says so, and when Jira can't be asked (offline, never read) too. A menu a command opens (a label's, a Details row's) drops under the focused button it came from (`menuOrigin`), else at the pointer. Menus show shortcuts as text and are as wide as their rows; the palettes keep their sheet. Menus and pickers share one look: the same rows, the same boxed search field (`InlineInput`'s look), the same inset (`--menu-pad`) and headings. Menus, popovers and the palettes share one frosted glass (`--palette-bg`, `--palette-blur`, `--palette-shadow`). Every row you pick from (menus, pickers like the epic's people, the @ list, ⌘K, ⌘P) shares one scale and one highlight: `--text-row`, `--row-pad-x`, `--radius-row`, and the accent (`--row-active`, white text) on the row under the pointer or the keys. All are `--row-h` tall. A button that drops a menu (Snooze, View, ⋯, filters) uses `useMenuButton()`, which anchors the menu under the button, reports `open` for its pressed state, and closes it on a second click. A ⋯ inside a presenter is the `MenuButton` primitive, which hands `onMenu` the same anchor (`menuAnchor`); presenters never measure. Comments and changes in a thread are `ActivityEntryContainer` → `ThreadEntryPresenter`, rows of a `ThreadListContainer`; its menu comes from `useActivityMenu`, so ⇧F10 on the list's cursor opens the same one. A prose field's change (the description, or any long or multi-line value: `textChangeOf` in `shared/inbox-text.ts`) says "changed / set / cleared <Field>" with a `ChangeCount` ("+1 −1" words, "+38 lines" when set from empty) and quotes the whole text, a change as a word diff (`DiffText`, from `diffWords` in `shared/text-diff.ts`); it never folds. `Popover` is for editors that need inputs (the rule editor's pickers, the epic's people, a tab group, the changes not in Jira); it floats from an `anchor` like a menu. Right-click, the Menu key and ⇧F10 open the same menu (`menuTriggers`, or `onItemContextMenu` on virtual lists, which opens under the cursor's row for the keyboard).
- Selection follows Linear: the open item, the keyboard cursor and the ticked set are three separate states. A click or J/K opens a row and never ticks it. X, the row checkbox (on hover in the lead slot, on every row once anything is ticked), Shift-click / Shift+arrows (range from the last tick) and ⌘A tick; Esc clears the ticks and keeps the open item. A floating bar offers bulk actions only while something is ticked, and actions apply to the ticked rows, else the open item. No always-on toolbar. Issue lists and boards keep one selection (the open issue is its last row): X adds the row under the cursor to it or takes it out, Space peeks, ⌘↵ and ⌘C act on the selection, and their strip and row menu are Inbox's where they apply (`useIssueListKeys`, docs/commands.md › Keymap).

## Rich text editing

`RichTextEditor` (primitive) is Tiptap's editor with the app's tokens: the composer's box, a comment edited in place, the description. It takes Tiptap JSON and hands it back on change; ⌘↵ submits, Esc cancels. Inside it, ⌘Z and ⇧⌘Z are the editor's own history (the app's undo sees a contenteditable as text, as with inputs), and view keys stay quiet. Its content is styled like `Prose`, so editing looks like reading. An image in the text (an ADF `mediaSingle`) is drawn from the attachment scheme (`imageOf`, `view/richImages.ts`: a file added in the app by its local id, Jira's by file name among the issue's attachments); other carried-through nodes are chips. Containers convert with `shared/rich-text.ts` (ADF ↔ Tiptap). The `@` mention list is a presenter (`MentionListPresenter`) over the existing person row and avatar; the container supplies the candidates.

An issue's title is text until clicked (`InlineInputText`: the input's box, one line cut with an ellipsis, whole on hover); a click or `issue.rename` swaps in the `InlineInput`, where Enter or leaving saves and Esc puts it back.

Read-only rich text (comments, also inside Activity events, and the description) is `RichTextPresenter`: a plain walk over the stored ADF into the same `Prose` primitives `MarkdownPresenter` uses, with no editor instance, so long threads stay cheap and virtual lists measure ordinary elements. Mentions are `ProseMention` (the editor's mention nodes share its class), task items `ProseItem` with their box, panels and quotes `ProseQuote`, status lozenges (tinted by tone) and dates `ProseChip`, emoji their character, smart links and inline cards links. Links go through `RichLinkPresenter` (a `/browse/KEY` link is the issue's key, a safe URL opens with `onOpenUrl`, anything else is its text) and embedded files through `renderAttachment` by file name, both shared with `MarkdownPresenter`; issue keys in text become links with `LinkedTextPresenter`. A row stored without ADF draws its Markdown with `MarkdownPresenter`.

## Header bars

Every view and panel header is a `HeaderBar`: the title (`children`), `tabs` (a switch such as a switched panel's pills) and `actions`. Each child of `actions` (fragments opened) is one item. When the items don't fit beside the title (its truncating text at its shortest) and the tabs at full width, they fold from the first into a ⋯ at the row's end, measured with `ResizeObserver`; they come back one at a time as space returns, sliding in (none with reduced motion). Folded items stay mounted out of sight, and the ⋯ menu (`HeaderMenuContext`, the window's menu host) has a row for each of their buttons, read from what they draw: a button's accessible name, its `data-icon`, `data-shortcut` and pressed state; a `Segmented` or inline `PanelTabs` becomes a submenu of checked rows. A row presses the real button, so a menu button's menu opens from the ⋯. Only once everything has folded do the tabs scroll sideways and the title truncate further. An item wrapped in `HeaderItem` folds by its `priority` (lower first; unwrapped ones are 0), else the order of `actions` is their priority: the last ones stay longest. An issue's header keeps Done and Not mine longest, then read and Snooze, then its tools, and folds the way out (Copy link, Open in tab, Open in browser) first.

Headers group by intent, in this order:

- **Pages**: the title and count (Timesheet: Today ‹ › before the title, so the stepper never moves), then New, the page's menu (View; Flow's Rules), and the switch always last (`All | Unread`, Flow's rule filter, Timesheet's range, List | Board). A page has no ⋯ of its own: its other actions are submenus of that menu (Inbox's View › Show Snoozed, Mark All, Clear; My work's View › Sync; Flow's Rules › Export). Menus choose through submenus (View › Grouping, Ordering, Show), each naming what's chosen.
- **Issue lists** (`IssueViewControlsPresenter`, each part when given): everything that acts on the list sits in the bar right over it: View (grouping, ordering and its direction, what rows show; the name macOS's View Options use) and the layout switch (`ViewModeSwitchPresenter`) last. A filter stays out of the menu (its state must show), the sort direction goes in (the list shows its order). New issue is the page's. On My work (and Inbox, Flow, Timesheet) the header is right over the list, so it is that bar; an epic's page has a head between, so its list controls are in its filter bar, after the assignee filter and the count, and New issue stays in its header.
- **An issue** (its page, the inspector, Inbox's item, a switched panel): the item's triage on Inbox (read, Snooze, Done, Not mine, Hide changes like this…), its tools (Pin, Log time, Copy link), then after a divider the way out: Open in tab, Open in browser (`DetailHeaderLeaveButtons`). The key's menu has the rest (Copy key, the tab's actions).

Every one-of-several switch is a `Segmented` (Inbox's `All | Unread` track: icons or labels); a switched panel's inline `PanelTabs` draw the same track.

Status groups and board columns are always in workflow order (`groupIssues` sorts any column set with `workflowColumns`: To do, In progress, Blocked, In review, Done).

## Sidebar and issue tabs

- The sidebar is one `VirtualTreeContainer` (`SidebarContainer`): the pages, then **Pinned** and **Open** issues (open ones inside their groups), then **Epics**. Sections fold (kept per window in local storage); a group's fold is part of the tabs store. Rows draw with `SideRow`; a section heading's box is just its title, at the bottom of a taller slot, with its chevron hanging left of the rows' edge. The rail shows icons, with a hairline for each heading.
- Issues drag (native drag and drop, its own data type): the top or bottom quarter of an issue row drops beside it (taking its group, or none), the middle into it (its group, or a new group of the two); a group row, Pinned (pins) or Open (out of any group) take it whole. A group row drags too, all its tabs together: the top or bottom half of a tab or group row drops it before or after that block (never inside another group), Open sends it to the end (`tabs.moveGroup`). Each drop is a `tabs.move`, `tabs.group` or `tabs.moveGroup`, so it undoes.
- Tab and group menus come from `useTabs`, and every entry is a command with its shortcut. The group editor (name and colour) is the one popover; it opens beside the group's row.
- An issue's page (`IssuePageContainer`): breadcrumb and actions over the issue panel's content in a centred column (`IssuePanelLayout` with `page`). The right panel is `IssueRailContainer`: Details, Development, Links (Open all, + adds a local link), Related. ⌘⌥\ hides it and its width is its own.
- An epic's page (`EpicPageContainer`, visual spec `reference/epic/epic-page/`) is the same tab for an epic-type issue: opening its key, or the epic in a child's breadcrumb (the sidebar's **Epics** rows still show My work's issues in that epic). `EpicPageLayout` keeps the breadcrumb fixed over one scroll: the title (two lines at most, `--epic-title-lines`) and summary (the description's first paragraph), labels (`IssueLabelsPresenter`) and progress bar (`ProportionBar` and `Swatch` in status tones) scroll away, then its issues. The header (`IssuePageHeaderPresenter` `view`) adds New issue after a divider; its View and list / board / timeline switch (`ViewModeSwitchPresenter`) are in its filter bar, view commands: timeline (`issues.showTimeline`: `EpicTimelineLayout`, the burn-up `EpicBurnupPresenter` over `LineChart`, then the Gantt, an `IssueListContainer` whose rows are `TimelineRowPresenter` on `TimelineTrack` / `TimelineBar` under `TimelineHeadPresenter`, a `ListRow` `head`; see docs/epic-page.md), list (`issues.showList`: `IssueListContainer` with `outerScroll`, in the page's scroll, grouped by `EPIC_COLUMNS`, which split Blocked out of To do and In progress by status name), board (`issues.showBoard`: `IssueBoardContainer`, the same columns; the scroll box's height, so once the head has scrolled away its columns scroll on their own). Rows and cards are My work's (`toViewItem`, `IssueRowPresenter`, `IssueCardPresenter`), plus the PR (`PullRequestLink`), points (`Label`) and assignee (`Avatar`) an epic's issues carry; keys, selection, ⌘K's selection commands and the row and card menus (`issueMenu`) work as in other issue lists. Its right panel is a switched panel (`EpicPanelContainer`, on the shared `PagePanelContainer`, as the Timesheet page's `WeekPanelContainer`: the week's summary, and the selected worklog's issue while exactly one is selected, its issue cursor view `week`) at My work's detail-panel width (`widthKind` `detail`, not the issue page's narrower rail): Epic, and the selected issue while the list or board has one (its selection is the issue cursor, `epicCursorView`). Its rail: Releases (its issues' fix versions in a `RailListContainer`; the diamond fills once all are done), Details (Lead, Start, Target, Labels, each only with a value), Development, Links.

## Switched side panels

A right panel that shows one of a few panes behind pills in its header (the epic page's `■ Epic | ◐ KEY`) is configured by a list of panes, not built per view:

- `panes`: `PanelTab`s (`value`, `label`, `lead` mark). An issue's pill label is its key as `Text` `issueKey` (mono); inside a tab the key takes the tab's colour (`--key-ink`). Offer a pane only while it has something to show (the issue pane while something is selected), so the first pane keeps the row's shape.
- `useSwitchedPane(ids, { preferred, reset })` says which pane shows: the one chosen lasts until `reset` changes (a new selection, even back to an earlier one), then `preferred`, else the first. Nothing is kept per selection.
- `SwitchedPanelHeaderPresenter` draws the pills (`PanelTabs` `inline`) and the shown pane's actions (`DetailHeaderTool`s, then Open in browser) in a `HeaderBar`; `DetailPanelLayout` `bare` puts the shown pane's body under it. The header isn't keyed by the selection, so a new selection swaps only the body.
- Bodies are existing panels: `IssueInspectorContainer` `bare` (My work's issue panel without its header), with the issue's actions from `useIssueTools`; the epic's `IssueRailContainer` sections.

## Loading

One mark for waiting, the `Loader` primitive (reference/loader), in three sizes:

- `page` (the main area): three rows growing in turn, the middle dot in accent, a short label ("Loading issue"), and a quieter `detail` line only for slow, first-time fetches ("Fetching from Jira").
- `panel` (the right panel): the same, smaller, "Loading…".
- `inline` (a tab, a row, a button): three dots pulsing in turn in the text's colour, beside a short label.

Every use goes through `useLoaderVisible(loading, subject?)`: `blank` for the first `--loader-delay` (150 ms), so fast loads never flash; then `loader`, held at least `--loader-min` (400 ms); then `content`. A `subject` keeps one loader across a remount while the same thing loads (the issue page becoming the epic page). Reduced motion: no growth, only a slow pulse. Never a full-screen overlay, and never a loader over content that can already be read: loaders stand in for data that isn't stored yet; refreshes stay quiet.

## Command palette

- ⌘K (`view.focusSearch`) or a click on the title-bar search field opens `CommandPaletteContainer` (mounted once per main window by `AppContainer`) over the window; Esc or a click on the scrim closes it and gives focus back. Every layer that takes focus (⌘K, ⌘P, `Dialog`, `Viewer`, `useReturnFocus`) gives it back with `holdFocus()`, which brings the focus ring back only if it showed before, so a clicked tab gets no ring after ⌘K.
- Pages publish what they have selected with `usePaletteContext(selection | null)` (`hooks/usePaletteContext.ts`): Inbox its ticked rows, else the open item; issue lists and boards their selection; the Timesheet page its selected worklogs. The palette shows it as a chip and lists the commands whose `palette.appliesTo` matches; ⌫ in the empty field drops it. A page that publishes nothing gets only global commands.
- Rows come from the catalog's `palette` fields (see [commands.md](commands.md)), never a list in the palette; window commands with no handler mounted are hidden (`canRunCommand`). A typed query also searches local issues (`useIssueSearch`). Recently run global commands lead when the query is empty.
- ⌘P (`view.quickOpen`, `QuickOpenContainer`) is the same sheet for issues only: recent issues first (marked open or pinned), then My work; typing searches stored issues, then Jira's text (`issues.textSearch`, once typing pauses), with All / Mine / Open tabs / Pinned filters. A number alone jumps to that key in the last project used. ↵ opens, ⌘↵ opens a tab in the background, ⌥↵ opens Jira, the pin binding pins.
- Drawn with the `Palette*` primitives and `Kbd variant="cap"`; their lists are short and driven from the input (`aria-activedescendant`), so they are the only scrolling lists that are not virtual.

## Windows

Each window has a kind (`main`, `setup`) set by `WindowManager` in main and read by the renderer from `usePlatform().kind`; `AppContainer` renders the matching screen. One renderer bundle serves every kind. The setup window is a fixed 720×500 dialog with a 40px centred-title bar (`DialogTitleBarLayout`).

## Shortcuts and menus

Shortcuts, menu items and buttons all run commands by id; see [commands.md](commands.md). Bindings live in `src/shared/keymap.ts` (Mod = ⌘ on macOS, Ctrl elsewhere). Menus show them with `registerAccelerator: false`, so the renderer's `useKeymap` is the one place keys are handled, and the same action works from the macOS menu bar, the ≡ menu on Windows/Linux, and the keyboard.

Back and forward (`nav.back`, `nav.forward`) also follow the trackpad and the mouse: a three-finger swipe on macOS (BrowserWindow `swipe`, handled in the app feature; it needs System Settings › Trackpad › Swipe between pages set to three fingers, or two or three) and a mouse's side buttons (`useMouseNavigation`).

## Content Security Policy

The renderer runs under a CSP that `vite.renderer.config.mts` writes into `index.html`: scripts and styles from the bundle only, no remote connections, frames, workers or objects. Images may come from the bundle, `jira-attachment:` (attachments, served by main; see [data-layer.md](data-layer.md#attachments-srcmainfeaturesattachmentsts)) and the avatar hosts. Media (`<video>`) may come from `jira-attachment:` only. A new remote source is a change to that policy, made on purpose. Dev builds also allow Vite's inline preamble and HMR socket.
