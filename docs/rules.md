# Rules

Needs me exists to hide what doesn't need you. Rules decide what does: every event from Jira, every issue's state and every workday is checked against them, and only what a rule sends to **Needs me** shows in the list. Everything else is **Hidden**: kept, visible in an issue's activity, never in the list or the badge.

Rules are plain data evaluated locally and deterministically. No model is needed to run them; "ask the agent" is one action type, skipped and logged when no model is configured.

## Model (`src/shared/rules/`)

```
Rule = When (triggers) → If (all | any of conditions) → Then (actions) + options
```

- **Triggers**: `change` (an event arrived from Jira), `sync` (after each sync), `demand` (⌘K; later the Runs tab and MCP), `schedule` (a time, e.g. weekdays 9:00). A rule has one or more.
- **Subject** follows from the trigger and the rule's `subject`:
  - `issue` rules on `change` see the **event** and its issue: `Status moved from/to`, `Changed by`, `Mentioned me`, `Commented`, `Assignee changed to`, `Linked issue moved`.
  - `issue` rules on `sync` / `schedule` / `demand` see each issue's **current state**: status, status category, assignee, reporter, watching, labels, epic, fix version, priority, issue type, project, no update for, has field.
  - `day` rules see each recent **workday**: logged time, is working day, days ago.
  - The editor's field list follows the subject; event-only fields are offered only when `change` is among the triggers.
- **Scope**: the involved set: issues where the user is assignee, reporter or watcher. Conditions narrow it.
- **Conditions**: one row each (`field · operator · value`), or a group (`all | any` of rows, one level deep). The rule's top level is `all` or `any`.
- **Statuses** are stored as `{ id, name }` and matched by id. A renamed status shows a warning in the editor. On import: the id when it exists on this Jira site, else the name, else `unknown` and the rule turns off. The status picker lists statuses per project (`GET /rest/api/3/project/{key}/statuses`, no admin needed). Rules are explicit per project: duplicate a rule (⌘D) for another project. Changing a status value offers "Also change it in N other rules" (unchecked by default).
- **Actions**:
  - **Level**: `needs_me` (with a reason) or `hide`.
  - **Side effects**: `notify`, `snooze`, `mark_read`, `run_rule`, `stop`.
  - **Jira**: `transition`, `comment`, `set_field`, `add_to_release`. Until Jira writes exist, each creates an **asks first** item in Needs me; Approve opens the issue in Jira, and the item clears itself once the issue reaches the target.
  - **Agent**: `agent`, skipped and logged while no model is configured.
- **Options**: ask before changing Jira, once per issue per event (side effects at most once per issue in one run; the level still applies to every event), stop other rules on match.
- A rule with _On change_ among its triggers is an event rule: it only ever looks at events. Rules without it look at state. A rule with no conditions never matches.
- **Placeholders** in text: `{key}`, `{title}`, `{actor}`, `{status.from}`, `{status.to}`, `{lastComment}`.

## Built-in rules

Only rules that name no statuses ship with the app. They can be turned off and edited, not deleted; Reset to default restores one.

1. Status changed by someone else → Needs me
2. Mentioned me → Needs me
3. Commented by someone else → Needs me
4. Assigned to me by someone else → Needs me
5. Linked issue changed status, by someone else → Needs me
6. Status category In progress, assigned to me, no update for 3 days → Needs me (after sync)
7. Working day with under 6h logged, last 5 working days → Needs me (day rule, after sync)

The user's own changes match none of these, so they are hidden; they still reset "since you last acted". Team workflows (statuses, testing instructions, handovers) are JSON files imported from Flow → Rules → ⋯, not built in.

## Engine (`src/main/rules/`)

`runRules({ trigger, selection, rules?, dryRun })` returns a `RunResult` (JSON): per subject, the matched rules, each condition's ✓/✗ with the value seen, and each action with a status (`would_run`, `done`, `asks_first`, `skipped`, `failed`) and a reason.

1. Every enabled rule whose trigger fits is evaluated, in list order.
2. An event's **level** is Needs me if any matching rule says so, otherwise Hidden (no match means Hidden).
3. **Side effects** of every matching rule run in list order, whatever the level: "notify me, but keep it out of the list" is valid. _Stop other rules_ skips the rules below it.
4. Each event's level, and the rules that set it, are **stored when it arrives**. Editing a rule changes nothing already shown. When an edit would change stored levels, the editor shows "Would move N into Needs me and hide M · Re-sort · Leave". Re-sorting never re-runs side effects and never undoes Done or Dismiss.
5. Every run is logged with what started it: `change`, `sync`, `schedule`, `catch-up`, `⌘K`.

**Hooks**: new events from a sync run `change`; a finished sync runs `sync`; the in-app scheduler runs `schedule` (missed runs while the app was closed merge into one catch-up run at launch); ⌘K runs `demand`.

**State and day rules** give one Needs me item per rule and subject (`rule:<ruleId>:<subject>`), separate from the issue's event item. Cleared, it comes back when its condition goes false and then true again (for a day, when another day qualifies).

**Testing instructions unfilled** = the field was never edited since creation (changelog), or its text equals the template, learned as the most common value across the user's issues.

## Needs me

- The list shows only issues with Needs me events, and state/day rule items.
- The detail panel's "What happened" covers events since the user last acted on the issue. Runs of hidden events fold into "N hidden changes", which expands in place and names the rule that hid each one (or "no rule matched").
- The detail panel shows "Rule: _name_ — _reason_"; its Edit link opens that rule in Flow → Rules.

## Notifications

At most one desktop notification per sync. One event: its notification opens that issue or event. Several: one summary ("6 updates") that opens **Notification history**, a sidebar page listing everything that notified, each linking to its issue or event.

## UI: Flow → Rules

- A flat, ordered list (order matters only for side effects and _Stop_), with a filter: All / Needs me / Hide / Act for me. Each row: on/off switch, the rule as a sentence, when it runs, matches in the last 30 days. Drag to reorder.
- The right panel is the editor: name, When, If (All / Any on the heading, one segmented row per condition, groups as one row with a popover), Then (one segmented row per action), Options, the last 30 days of matches (the audit path for over-eager Hide rules), Dry run and Delete. Changes save automatically.
- "Start from" templates, and ⋯ → Import (preview: new / replaces / unchanged, per-rule checkbox) and Export.
- Keyboard: J/K, Space toggles, ↵ edits, ⌘R dry run, ⌘D duplicate, ⌘⌫ delete. ⌘K: run, dry run, edit, toggle, import, export.

## Dry run

A modal over Flow → Rules that looks like Needs me (visual spec: `reference/dry-run/`), built from the same pieces: list rows, group headers, the detail panel, the key-hint footer. It shows only what would change against Needs me now.

- **What runs**: ⌘R on the list runs every enabled rule; the editor's Dry run runs that rule. Always over every synced issue, no scope picker.
- **How**: main (`rules.preview`) runs the engine as a dry run, builds the inbox it would give with the same builder Needs me uses, and compares it with today's. Items that would enter Needs me are grouped exactly as Needs me groups them; items that would leave are in a final "Leaves Needs me" group; new Jira asks are in "Asks first".
- **Detail**: the Needs me detail panel, plus "Why it matched" (each condition ✓/✗ with the value seen) and "What it would do" (each action and its status), and a JSON tab with the engine's result.
- **Apply**: every row is included until left out (Space). "Apply N changes" (⌘↵) or "Apply to KEY" runs `rules.applyPreview` on a fresh preview with the same rules and makes only the kept items' changes: event levels, state-rule matches, asks. Past events never notify again.

## Not yet

The Runs tab, MCP `rules_*` tools, Jira writes through the outbox, the Settings page (until then: re-sort asks, the testing instructions field is found by name, notifications are on), pull request state, a global "Also watch" JQL, and stages / the Map.
