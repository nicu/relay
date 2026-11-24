# Find in page

Status: Built.

⌘F (Ctrl+F) on any page opens a small find bar; typing highlights every match in what the page shows, ↵ / ⌘G steps to the next, ⇧↵ / ⇧⌘G to the previous, Esc closes and clears. Works on every page (Inbox, My work, an issue, an epic, Timesheet, Activity, Rules, Settings, the Assistant) and the side panel, with no per-page code.

## Approach: in the renderer, CSS Custom Highlight API

Not Electron's `webContents.findInPage`: it matches the find bar's own input, draws Chromium's colours (no tokens), can't be scoped to the page region, and needs a main↔window round trip per keystroke. Instead the window searches its own DOM:

- `findMatches(root, query)` walks text nodes under the page's region (`TreeWalker`, skipping hidden nodes, `inert`, inputs and the find bar), case-insensitive, returning `Range`s. The match itself (normalising, case folding, overlaps) is a pure helper in `src/shared/find-text.ts`, unit tested.
- The ranges go in `CSS.highlights` as `find-match` and `find-current`; `base.css` styles `::highlight(find-match)` / `::highlight(find-current)` from two new tokens (`--find-match-bg`, `--find-current-bg`, light and dark). No DOM is changed, so React never sees it.
- The current match scrolls into view (`scrollIntoView({ block: 'nearest' })` on its start node's element).
- A `MutationObserver` on the region (debounced, rAF) re-runs the search while the bar is open, so navigating, syncing or scrolling a virtual list keeps the highlights right; the current index stays on the same match when it still exists.

## Commands, keys, menu

- `page.find` (window, `Mod+F`): opens the bar or, when open, focuses and selects its text. Palette: section `view`, "Find in Page".
- `page.findNext` (`Mod+G`), `page.findPrevious` (`Shift+Mod+G`): enabled only while the bar is open with a query.
- `page.closeFind`: Esc in the bar; also closes on page change.
- Edit menu: Find › Find…, Find Next, Find Previous (macOS's standard place), built from the commands like every item.
- ⌘F is find's on every page (decided 2026-11-11): Choose people (`epic.choosePeople`) and Search chats (`assistant.find`) move to ⌥⌘F. ⇧⌘G stays the Timesheet's Generate, so Find Previous is ⇧↵ in the bar and has no default key. Settings' ⌘F handles `page.find` itself while it's up.

## UI (four roles)

- `useFindInPage(regionRef)` hook: query, matches, current index, open state (a `createLocalStore`, per window), the observer, the highlights. All logic here.
- `FindInPageContainer`: calls the hook, registers the three command handlers, renders the presenter.
- `FindBarPresenter`: a `Floating`-free bar pinned to the page region's top-right (a new `find` slot on `WindowFrameLayout`, stacked in the main cell, not positioned with calc): `TextField`, "3 of 12" count (`Text muted`), ↑ ↓ `IconButton`s with key hints, ✕. Test ids: `find-bar`, `find-input`, `find-count`, `find-next`, `find-previous`, `find-close`.
- Reuse: the existing text field, icon buttons and key hint primitives; no new primitive.

## Find sources: searching what isn't drawn (added 2026-11-11)

A virtual list only has the rows near the viewport in the DOM, so a DOM search counted only those, and stepping into a row that then scrolled others away renumbered every match (Enter on a long comment thread went nowhere). Content that may not be in the DOM is now a **find source** (`src/renderer/lib/findSources.ts`):

```ts
interface FindSource {
  element(): HTMLElement | null; // its place among the page's matches; its DOM is skipped
  keys(): readonly string[]; // items in the order drawn
  textAt(index): string; // an item's words as drawn, from its view-model
  rowOf(key): HTMLElement | null; // the item's element while it's in the DOM
  reveal(key): void; // scrolls it in (not the list's cursor)
}
```

- A match is `{ range | null, source, key, n }`: known by its item and its place in it, so rows mounting and unmounting never renumber it. An item in the DOM is searched there (what it draws wins; words only the data has mark the whole row); one out of sight counts from its text.
- Stepping to a match out of sight calls `reveal`, and the search that follows the row's arrival paints it and brings it into sight.
- Pages choose: `useVirtualList`'s `findText` option registers the list (`useFindSource`); a `ThreadRow`'s `findText` makes a thread one. Lists without it stay DOM-searched.
- Mounted while off screen → DOM region; can be unmounted (virtual, collapsed, another tab) → source. On the issue page: title, chips, description and the rest are DOM; the Comments thread is a source (`commentFindText`: who, "commented", the body as plain text, made plain once per comment).
- Cost: nothing until the bar is open with a query; a search is plain string matching over items' cached text, debounced as before.
- Next sources, when wanted: My work and Inbox rows (key and summary), the rail's fields (`reveal` opens the section), the Activity and Worklogs tabs (`reveal` switches tab), a long thread's folded earlier comments (`reveal` shows them all).

## Limits

- Virtual lists without `findText` are searched only as far as drawn.
- A long thread's earlier comments, behind "Show N earlier" (over 50), aren't searched until shown.
- Collapsed / folded content (a closed rail section) isn't searched.
- Floating layers (menus, palettes) and the Assistant's float aren't searched; the side panel is.

## Tests

- Unit: `src/shared/__tests__/find-text.test.ts` (case, diacritics stay strict, overlaps, empty query).
- e2e `e2e/flows/find.spec.ts` on demo data: a 12-comment thread in a short window, ↵ walking every match into sight and wrapping; open an issue, ⌘F, type a word from its description, count reads "1 of N", ⌘G moves the current match, Esc clears; on My work, find a demo issue's summary; on the epic page ⌘F still opens Choose people.
- `npm run typecheck`, `npm run lint`.

## Docs

- `docs/commands.md` › Shared keys: add `page.find` to the ⌘F group.
- `docs/ui-structure.md`: a short "Find in page" paragraph (the slot, the highlight tokens, the limits).

## Decided

1. ⌘F is find's everywhere; the pages' own searches moved to ⌥⌘F.
2. The side panel is searched with the page.
3. Virtual lists are searched whole through find sources, page by page (`findText`); the issue page's Comments first.
