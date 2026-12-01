# Timesheet steps and days off

Status: Planned.

Two changes to the Timesheet, each its own phase:

1. **Steps.** The Timesheet's drafts are three steps, and its header shows the one you're on: **Create drafts**, adjust them if you want, **Accept**. Today both ends sit inside the Drafts menu (or ⇧⌘G and ⇧A), so the page doesn't say what to do next. Nothing about how drafts are made, kept, changed or logged changes: [activity.md](activity.md) › Timesheet generation stays the reference.
2. **Days off from the calendar.** A day is marked off (or not) where you see it, on the Timesheet, instead of in Settings › Region.

## Phase 1: steps

### Decisions

- **One step tool in the header**, before the Drafts menu (`WeekHeaderPresenter`'s `tools`, the GhostButton Activity's Link Repositories… uses), and only one at a time:
  - **Create drafts** when the range shows nothing to accept: runs `timesheet.generate` for what the Timesheet shows (`generateParams`, as the Drafts menu does). Tooltip: `Create drafts for Week of 30 Nov` and ⇧⌘G.
  - **Accept N** when it does (`Accept N selected` while drafts are selected): runs `timesheet.acceptAllDrafts`, so it takes what ⇧A takes (`acceptScope`: the selection, else all in view; stopped timers' entries count, a running one doesn't) and goes through the same overtime check (`useAcceptTime`). Tooltip: the scope's own label (`Accept all 4 in Week of 30 Nov`) and ⇧A.
  - Never both: once drafts are in view, making them again is a choice, not the next step, so it stays in the menu.
- **Adjusting is optional and gets nothing new.** Drag, resize, Edit… (↵), Pin, Discard (⌫) and the Signals reason bar already cover it; nothing waits for it, and Accept works straight after Create.
- **The Drafts menu keeps every row** (create, accept, discard, Auto-fit), so the menu still lists all a range can do. Its first row reads `Create drafts for …` with nothing in view and `Create drafts again for …` with drafts there, since it replaces the unpinned ones.
- **Out of date stays where it is**: the summary's note with Regenerate (`WeekSummaryPresenter`). It's a note, not a step.
- **Discard stays in the menu** and on ⇧⌫: throwing drafts away is the exception, not a step.
- **The decision is pure**: `draftStepTool(scope, where)` in `view-models/timesheetDraft.ts`, beside `acceptScope`, answers the tool (`{ id, icon, label, tooltip, command, params }`) or the Create one; `WeekPageContainer` passes it to the header, whose click runs the command by id. No new command, query or store, so the reference docs don't change.
- **Same on every range**: Day, Week and Month show the same tool for what they show.

### Changes

- `src/renderer/view-models/timesheetDraft.ts`: `draftStepTool`.
- `src/renderer/containers/WeekPageContainer.tsx`: passes it as the header's `tools`, with the scope `useWeekDrafts` already works out (return it beside the menu).
- `src/renderer/hooks/useDraftMenus.ts`: the first row's label by whether drafts are in view.
- `src/renderer/presenters/WeekSummaryPresenter.tsx`: its comments say Accept is the header's.
- `docs/plans/activity.md` › Drafts on the Timesheet, everywhere: the header's step tool; `docs/ui-structure.md` if it lists the Timesheet header's tools.
- `data-testid`: `week-header-create-drafts`, `week-header-accept-drafts` (through `tools`' `week-header-<id>`).

### Tests

Named here; run when the change is done.

- `src/renderer/view-models/__tests__/timesheetDraft.test.ts`: Create with nothing in view and with only a running timer; Accept N with drafts; Accept N selected with a selection; stopped timers' entries counted.
- `e2e/flows/worklog-drafts.spec.ts`: on demo data, Create drafts from the header; the tool turns into Accept N; drag one (it pins); Accept from the header logs them in one undo step and the tool turns back into Create drafts; undo brings Accept N back.

### You test

A week with no drafts (Create drafts), create them, accept straight away, undo; create again, move and edit one, accept; select two and see `Accept 2 selected`; the same on Day and Month.

## Phase 2: days off from the calendar

Days off are a preference (`daysOff`, start–end ranges, docs/settings.md › Days off) set only in Settings › Region, though the Timesheet is where a missing one shows: a day with a target and no time. The Timesheet already tints days off and names them (`dayOffName`); it should also set them.

### Decisions

- **Two `main` commands** in `features/calendar/operations.ts`, since they change data and need no choosing: `calendar.addDaysOff { start, end }` and `calendar.removeDaysOff { start, end }`. Both go through `normalizeDaysOff` (sorted, merged, no duplicates); removing a day from the middle of a range splits it. Each has a palette entry (`calendar` section, keywords holiday vacation leave), and MCP and plugins can run them as any command (effect `local`).
- **Undo**: from a window, each is one undo step that puts the previous `daysOff` back (the toast: `Marked Mon 7 Dec as a day off · Undo`).
- **Where you set it:**
  - A day's header (Day and Week) and a month's cell get a menu (right-click, the Menu key, ⇧F10): **Mark as day off** or **Not a day off**, and **Days off in Settings…** last.
  - With several days selected (⇧-click or drag across day headers or month cells, as worklogs are selected), the menu reads **Mark N days as days off**.
  - A day off from the calendar feed says **Off from your calendar** in its menu, disabled: the feed owns it, and Settings' list holds only the user's own.
- **What follows is what a day off already does**: the tint and name, the day's target leaves the week's, Create drafts skips it, the rules' working day and the handover's "off tomorrow" see it. Drafts already on a day just marked off stay until the user discards them or creates drafts again (which then skips the day).
- **Settings stays the list**: Settings › Region still shows and edits every day off; this only adds the shortcut where the need is seen.

### Changes

- `src/shared/features/calendar/operations.ts`: the two commands; `src/main/features/calendar-feed.ts` (or a `days-off.ts` beside it) handles them through `normalizeDaysOff` and the preference store.
- `src/shared/calendar.ts`: `withoutDays(daysOff, start, end)`, the pure split, beside `normalizeDaysOff`.
- `src/renderer/presenters/DayHeaderPresenter.tsx`: `onMenu`; `WeekCalendarContainer`, `WorklogMonthContainer`: the day's menu from a hook (`useDayMenus`, its rows `commandEntry`s), and day selection for several days.
- Docs: docs/settings.md › Days off (they're also set from the Timesheet), activity.md › Days off show on the Timesheet; `npm run docs:reference` for the commands.
- `data-testid`: `day-menu`, its rows by command.

### Tests

- `src/shared/__tests__/calendar.test.ts`: `withoutDays` splits, trims and leaves others alone; adding merges with neighbours.
- `src/main/features/__tests__/` (the calendar feature's): add and remove through the commands, and undo.
- `e2e/flows/worklog-drafts.spec.ts` (or a new `timesheet-days-off.spec.ts`): mark a weekday off from its header; it's tinted, the week's target drops by a day, Create drafts leaves it empty, Settings › Region lists it; undo brings it back; a feed day's menu says it's from the calendar.

### You test

Mark tomorrow off from the week's header and check the target and the handover notice in My work; mark three days from the month view; remove one day from the middle of a range in Settings and on the Timesheet; undo each.
