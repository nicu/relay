# Rules

Inbox exists to hide what doesn't need you. Rules decide what does: every event from Jira, every issue's state and every workday is checked against them, and only what a rule sends to **Inbox** shows in the list. Everything else is **Hidden**: kept, visible in an issue's activity, never in the list or the badge.

Rules are plain data evaluated locally and deterministically. No model is needed to run them; _Ask the Assistant_ is one action type, which queues a recipe for the Assistant in the background and never posts anything itself.

## Model (`src/shared/rules/`)

```
Rule = When (triggers) → What happened (event conditions, On change only)
                       → On issues where / If (issue or day conditions)
                       → Then (actions) + options
```

- **Triggers**: `change` (an event arrived from Jira), `sync` (after each sync), `demand` (⌘K; later the Runs tab and MCP), `schedule` (a time, e.g. weekdays 9:00). A rule has one or more.
- **Subject** follows from the trigger and the rule's `subject`:
  - `issue` rules on `change` see the **event** (what happened) and the issue it happened on (its current state).
  - `issue` rules on `sync` / `schedule` / `demand` see each issue's **current state** only.
  - `day` rules see each recent **workday**: logged time, is working day, days ago.
- **Fields** come in three scopes, and each block offers only its own:
  - **Event** (_What happened_): `The change is` (Status change, Comment, Mention, Assigned to me, Created assigned to me, Linked issue moved, Other field change, or **Any change**), `Status moved from/to`, `Changed by`, `New assignee` (whom the event made the assignee).
  - **Issue** (_On issues where_ / _If_): **my role** (assignee, reporter, watcher: _is_ any of, _is not_ any of), status, status category, assignee, reporter, labels, epic, fix version, priority, issue type, project, no update for, testing instructions.
  - **Assigned, three ways**: _The change is Assigned to me_ is an event that made you the assignee (from the changelog); _Created assigned to me_ is an issue someone else created straight onto your plate (no assignee change in its history); _New assignee_ is whom any assignee change went to; _Assignee_ (an issue field) is who holds it now, whatever happened. _My role is Assignee_ is the same as _Assignee is me_.
  - **Day** (_If_ on day rules): logged time, is working day, working days ago.
- **Two blocks on On change rules**, so a condition always says what it reads:
  - **What happened** (`rule.event`): which events count. Required: at least one finished row. "Every change" is never implied; it is the explicit value _Any change_.
  - **On issues where** (`rule.if`): which issues those events must be on. Optional: empty means any involved issue.
  - The rule matches an event when _What happened_ matches **and** _On issues where_ matches (or is empty). Each block has its own All / Any.
  - Example: "Assignee is me" under _On issues where_ with _What happened: Any change_ is every change on your issues. "Assigned to me" is _What happened: The change is Assigned to me_ (or _New assignee · me_), with no issue rows.
  - Rules without On change have one block, **If**, which must have at least one row (a rule with no conditions never matches).
- **Scope**: the involved set, always all three roles: issues where the user is assignee, reporter or watcher, open or done within _Keep history for_ (`shared/involvement.ts`; docs/data-layer.md › Issue sets), plus the issues of Inbox's items, which stay in scope whatever else lets go. What reaches Inbox from it is only what rules say: there is no setting for watched issues; _My role_ narrows a rule instead. My work (assigned to me) is a separate list and never decides Inbox.
- **Older rules** with _I'm watching_ (yes / no) read as _My role is (not) Watcher_ (`normalizeRule`).
- **Conditions**: one row each (`field · operator · value`), or a group (`all | any` of rows, one level deep), in either block.
- **Older rules** (one `if` list mixing both scopes) are split when read (`normalizeRule`): event rows and all-event groups move to _What happened_ with the old All / Any; the rest stays in _On issues where_. An On change rule left with no event rows gets _The change is Any change_, so it keeps matching what it did and now says so. (A mixed rule on _Any_ would read differently once split; it becomes All across the two blocks.)
- **Statuses** are stored as `{ id, name }` and matched by id; an empty id matches by name. A renamed status shows a warning in the editor. On import: the id when it exists on this Jira site, else the name, else `unknown` and the rule turns off (name-only refs stay name-only). The status picker is one flat list, one row per name across every project's statuses (`GET /rest/api/3/project/{key}/statuses`, no admin needed), To do → In progress → Done. They are fetched for the projects in the issue lists (topic `statuses`), again whenever a list changes (new projects; ones read within the hour are skipped), and at launch when none are stored. A name that is one status saves its id; a name shared by several (team-managed projects) saves the name only, so it matches in every project. Changing a status value offers "Also change it in N other rules" (unchecked by default).
- **Actions**:
  - **Level**: `needs_me` (with a reason), `hide`, or `clear` (On change rules only: the event clears its issue's item, as Done would, and is itself hidden; anything newer brings the item back).
  - **Side effects**: `notify`, `snooze`, `mark_read`, `run_rule`, `stop`.
  - **Jira**: `transition`, `comment`, `set_field`, `add_to_release`. Until Jira writes exist, each creates an **asks first** item in Inbox; Approve opens the issue in Jira, and the item clears itself once the issue reaches the target.
  - **Ask the Assistant**: `assistant { recipeId, recipeName, scope? }`, beside Notify. See [Ask the Assistant](#ask-the-assistant). Rules saved with the older `agent` action (a free prompt, never run) read as Ask the Assistant with no recipe picked, which skips until one is.
- **Options**: ask before changing Jira (enabled only when the rule has a Jira action), stop other rules on match, also apply to existing events (saving or creating the rule re-decides stored events, as Apply rules to existing events does, in the same undo step). A rule's actions run once per event it matches, never more.
- A rule with _On change_ among its triggers is an event rule: it only ever looks at events, through the two blocks above. Rules without it look at state.
- **Placeholders** in text: `{key}`, `{title}`, `{actor}`, `{status.from}`, `{status.to}`, `{lastComment}`.

## Built-in rules

Only rules that name no statuses ship with the app. They can be turned off and edited, not deleted; Reset to default restores one.

1. Status changed by someone else, on issues I'm assigned to or reported → Inbox
2. Mentioned me → Inbox
3. Commented by someone else, on issues I'm assigned to or reported → Inbox
4. Assigned to me by someone else → Inbox
5. Linked issue changed status, by someone else, on issues I'm assigned to or reported → Inbox
6. My own change (not a linked issue's move) → Clear from Inbox
7. Status category In progress, assigned to me, no update for 3 days → Inbox (after sync)
8. Working day with under 6h logged, last 5 working days → Inbox (day rule, after sync)

Each On change built-in is _What happened: The change is … · Changed by is not me_. Status changed, Commented and Linked issue moved add _On issues where: My role is Assignee, Reporter_, so watched-only issues stay hidden; Mentioned me and Assigned to me count wherever you're involved. Installs from before My role get that row on those three built-ins once, if their conditions are still as shipped (a rename, other actions or turning one off don't count; `upgradeBuiltIns`, recorded in the `rules.upgrades` setting). The user's own changes match none of these; _My own change clears the item_ clears the item instead, so acting on an issue (a comment, a status change) takes it out of Inbox until someone else does something. Turn it off to keep items until Done or Not mine. Installs from before it re-decide their stored own changes once with it (`upgradeBuiltIns`), so items they cleared stay cleared. Team workflows (statuses, testing instructions, handovers) are JSON files imported from Flow → Rules → ⋯, not built in.

## Engine (`src/main/rules/`)

`runRules({ trigger, selection, rules?, dryRun })` returns a `RunResult` (JSON): per subject, the matched rules, each condition's ✓/✗ with the value seen, and each action with a status (`would_run`, `done`, `asks_first`, `skipped`, `failed`) and a reason.

1. Every enabled rule whose trigger fits is evaluated, in list order.
2. An event's **level** is Inbox if any matching rule says so, else Clears if any says Clear from Inbox, otherwise Hidden (no match means Hidden). Inbox wins over clearing, clearing over hiding.
3. **Side effects** of every matching rule run in list order, whatever the level: "notify me, but keep it out of the list" is valid. _Stop other rules_ skips the rules below it for that event only; other events on the same issue still meet every rule (a closed issue's status change can be hidden while an @mention on it still reaches Inbox, under Comments and mentions).
4. Each event's level, and the rules that set it, are **stored when it arrives**. Changing rules (in the editor or the list) applies to events from then on; nothing already in Inbox moves. To apply the current rules to stored events now, run **Apply rules to existing events** (`rules.resort`: Flow → Rules → ⋯, or ⌘K). It re-decides every stored event's level, never re-runs side effects, never undoes Done or Dismiss, and is undoable (⌘Z restores the levels it changed). Dry run → Apply does the same for the items you keep, with a preview first.
5. Every run is logged with what started it: `change`, `sync`, `schedule`, `catch-up`, `⌘K`.

**Hooks**: new events from a sync run `change`; a finished sync runs `sync`; the in-app scheduler runs `schedule` (missed runs while the app was closed merge into one catch-up run at launch); ⌘K runs `demand`.

**State and day rules** give one Inbox item per rule and subject (`rule:<ruleId>:<subject>`), separate from the issue's event item. Cleared, it comes back when its condition goes false and then true again (for a day, when another day qualifies).

**Testing instructions unfilled** = the field was never edited since creation (changelog), or its text equals the template, learned as the most common value across the user's issues.

## Ask the Assistant

A rule asks the Assistant to run a recipe (docs/assistant.md, docs/recipes.md); the draft lands in a conversation and an Inbox item says it's ready. Nothing is posted automatically: posting or saving happens in the conversation, by the user.

- **Picking**: the action's popover lists the recipes (`useRecipes`): on an issue rule, _On each issue_ (issue recipes) and _General_; on a day rule, General only. A general recipe also picks what it looks at: **Matched issues** (issue rules only: the issues this run matched), **My work**, **Sprint** or **JQL**. The recipe's name is kept with the action, shown if the recipe is later deleted.
- **What runs**: an issue recipe runs once per matched issue, in that issue's conversation. A general recipe runs once per rule and run, as a general conversation with its scope; _Matched issues_ gathers every issue the run matched. A day rule with no scope reads My work.
- **Origin**: a day rule or a Schedule trigger runs with origin `{ kind: 'schedule', ruleId }` (the Assistant page's _Scheduled_); otherwise `{ kind: 'rule', ruleId }`.
- **Once per match**: like other side effects, a state rule asks only when it starts to hold, and an event rule once per event. A first (full) sync never drafts: every stored change is new to the app then, not to the user, so those actions are skipped and logged ("Not on a first sync"). Nor does a run on demand (⌘K Run rules, MCP `rules_run`): it looks at the stored changes again, which aren't new, and could repeat ("Not on a manual run"). A run with no recipe picked skips with "Pick a recipe".
- **Running**: the engine returns `assistant` effects; once the run is stored, `features/rules.ts` runs `assistant.runRecipe { recipeId, issueKey | scope, origin }` for each. It needs no window; turns queue one at a time in the Assistant (store `assistant.turns`).
- **Ready**: `features/rules.ts` watches store `assistant.turns`. A turn with a rule or schedule origin that ends `done` with a draft becomes an Inbox item, "_Recipe_ ready to review" (id `assistant:<turnId>`, group Asks first, the issue's item or, for a general conversation, an **Assistant** row titled with its scope). One that ends `failed` becomes "_Recipe_ failed" with the reason; one whose recipe reads code and found no branch or commit for the issue (reason `no-change`, the model never asked) becomes "Couldn’t draft _Recipe_ for PAY-12: no change found" (`review.noChange`). Stored with the Jira asks (`rule_asks`, the action's JSON carrying `review { conversationId, messageId, title?, error?, noChange? }`).
- **The item**: **Open conversation** runs `issue.openConversation { key }` (the issue's chat in the side panel's ✦ Assistant) or `assistant.openConversation { id }`; Done clears it. It clears itself once the draft is posted, saved or discarded, or the conversation is deleted (checked whenever conversations change; `settledReviews`).
- **Notifying**: when a draft is ready (not when it starts): with Notify for _Inbox items_ always; with _Only Notify rules_ when the rule also has a Notify action.

## Inbox

- The list shows only issues with Inbox events, state/day rule items, Jira asks, MCP requests and Assistant drafts to review.
- The detail panel shows "Here because: _reason_" above the description; its Edit link opens that rule in Flow → Rules. Rules decide what reaches the list, not what the panel shows: every change is in the Activity tab.
- **Not time-boxed**: an item stays until the user clears it (Done or Not mine, through its signature) or a rule does (an event a rule made clear it, by default the user's own change; a state rule stops holding; an ask resolves). It never expires. Pending MCP requests are the one exception: they expire after their time limit, so an old request is never approved by accident.

### Retention

Stored events are pruned after each inbox sync, once rules have decided the new ones: events older than _Keep history for_ (`keepDays`, default 30) go, except those of issue items still in Inbox, live or snoozed (`openItemEvents`: the item's events since its last clearing event, and a snoozed item's events since it was snoozed, which its wake condition reads). So only events of cleared items, hidden events outside an open item, and clearing events older than an open item's thread are dropped; their levels go with them. The Activity tab and `issueActivity` still show the keep window only. Rule history (runs, hits, resolved asks, matches no longer holding) and notifications are pruned after the same window; none of them decides or explains an open item (its reason comes from the event's level and the rule).

Inbox never expires, like an email inbox: an item stays until the user clears it. Nothing else removes it:

- **Clear data** keeps it unless "Inbox" is ticked: "Activity history" drops only events outside open items (`forgetClosedEvents`), and item states (read, done, snoozed) stay.
- **Signing out** forgets nothing: each account keeps its own folder (docs/data-layer.md › Accounts), and re-entering a token or signing back in finds everything as it was.
- **Its issues stay stored**: the `needs-me` list holds every live or snoozed item's issue, so neither the involved set letting go of an issue (unassigned, unwatched, done long ago) nor the keep window removes its row, and rules still see it.
- **A sync from scratch** (first setup, a new account, after Clear data, or a longer _Keep history for_) is a rebuild: every unresolved involved issue is read whatever its age, with its whole history, plus resolved issues changed within the keep window with that window's events (`fetchInboxActivity` with `rebuild`). Later syncs are incremental.

## Notifications

**Notify for** (`notifyFor`, Settings → Notifications) says what shows a desktop notification:

- **Inbox items** (the default): every new event a change run sends to Inbox, worded as its Inbox row (`KEY Summary`, then "Misi Reman changed status: A → B"), plus rules with a Notify action. An event a Notify rule already announces isn't announced twice. Not on a first (full) sync, where every waiting item is new to the app rather than to the user, nor while rules don't run after sync.
- **Only Notify rules**: just rules with a Notify action (and Ask the Assistant drafts from such a rule, once ready).
- **Nothing**: none; what was held for quiet hours is dropped.

At most one desktop notification per sync. One event: its notification opens that issue's Inbox item. Several: one summary ("6 updates") that opens Inbox. Every notification is kept (store `notifications`, for _Keep history for_), read by MCP's `get_notifications`; the app has no page for it.

## UI: Flow → Rules

- A flat, ordered list (order matters only for side effects and _Stop_), with a filter: All / Inbox / Hide / Act for me. Each row: on/off switch, the rule as a sentence, when it runs, and its match count within _Keep history for_ (a number; the tooltip says what it counts; empty at 0). Drag to reorder.
- The right panel is the editor: name, When, then for On change rules **What happened** and **On issues where** (for other rules one **If**), each with All / Any on its heading, one segmented row per condition and groups as one row with a popover; then Then (one segmented row per action), Options, then Delete … Dry run (Restore and Save ⌘S while edited). What a rule matched is checked with Dry run, not listed in the editor. Edits stay unsaved until Save; ⌘Z steps through them.
- ⋯ → Apply rules to existing events, Import (preview: new / replaces / unchanged, per-rule checkbox) and Export.
- Keyboard: J/K, Space toggles, ↵ edits, ⌘R dry run, ⌘D duplicate, ⌘⌫ delete. ⌘K: run, dry run, edit, toggle, import, export.

## Dry run

A modal over Flow → Rules that looks like Inbox (visual spec: `reference/dry-run/`), built from the same pieces: list rows, group headers, the detail panel, the key-hint footer. It shows only what would change against Inbox now.

- **What runs**: ⌘R on the list runs every enabled rule; the editor's Dry run runs that rule. Always over every synced issue, no scope picker.
- **How**: main (`rules.preview`) runs the engine as a dry run, builds the inbox it would give with the same builder Inbox uses, and compares it with today's. Items that would enter Inbox are grouped exactly as Inbox groups them; items that would leave are in a final "Leaves Inbox" group; new Jira asks are in "Asks first"; what Ask the Assistant would draft is in "Would draft", one row per issue (or per general run), as its Inbox item will read. A dry run never runs the model.
- **Detail**: the Inbox detail panel, plus "Why it matched" (each condition ✓/✗ with the value seen, under _What happened_ and _On issues where_ for On change rules) and "What it would do" (each action and its status), and a JSON tab with the engine's result.
- **Apply**: every row is included until left out (Space). "Apply N changes" (⌘↵) or "Apply to KEY" runs `rules.applyPreview` on a fresh preview with the same rules and makes only the kept items' changes: event levels, state-rule matches, asks. Past events never notify again, and applying never drafts: "Would draft" rows can't be applied (a new match drafts them). Apply and Leave out act on this run only; they never create or change rules.

### Planned redesign (decided, not built; a designer is redoing the screen)

- The list shows only the issues that change, laid out like Inbox (its sections), each marked **New**, **Removed** or **Moved** (to another section). The All / Left out filter goes; the right panel stays.
- The per-issue Apply / Leave out buttons go.
- An issue that stays but whose events change (some hidden or shown) is marked **Changed**, with the reason Inbox would show: the first rule that matches. Today such a rule reads "Nothing would change", the same as a rule that matched nothing.

## Rule from an event

Gmail's "Filter messages like this" for Jira changes: from one event, make a rule that hides the next ones like it, without opening Flow → Rules.

**Where it starts**

- An event's menu in the Inbox detail: **Hide changes like this…**.
- A Inbox row's menu, and ⌘K on the open item: the same, for the item's latest event.
- One command, `rules.fromEvent { itemId, eventId? }` (window; the item's latest event when `eventId` is absent), so every trigger runs it by id.

**The modal** (`RuleFromEventContainer`)

- A `Dialog`, "Hide changes like this", whose body is the **same editor** as the right panel (`RuleFormContainer`: the editor over a `rule` and `onChange`, no saving). Both keep an unsaved draft per rule with its edit history (`hooks/useRuleDrafts.ts`; the right panel's survives switching rules): ⌘Z / ⇧⌘Z step through the edits (`hooks/useLocalUndo.ts`, which `app.undo` asks after text fields and before the app's stack), until Save or Restore clears them. The right panel's footer reads `Delete … Dry run` and, while edited, `Delete … Dry run Restore Save ⌘S`: Save is `rules.save` → `ruleSave { apply }` (undoable; `apply` is the rule's own option, Also apply to existing events), Restore is `rules.restore`, and Dry run runs the draft as it stands (read-only until saved, in the rule's place in the list), or the saved rule when the only edit is that option.
- Footer: **Dry run**, **Cancel**, **Create rule**. Also apply to existing events is the rule's own option, under Options (off by default: rule changes apply to new events).
- **Dry run** opens the dry-run modal for the draft (`rules.preview { draft }`: the unsaved rule, first in the list, alone in the run). It is read-only there: no Apply, since the rule doesn't exist yet. Closing it returns to the modal.
- **Create rule** runs `ruleCreate { rule, apply }` (the rule goes to the top of the list). With _Also apply_, the same step re-sorts stored events, so one ⌘Z removes the rule and puts their levels back.

**The draft, pre-filled from the event** (every row is editable or removable before Create)

- Name: "Hide " + what happened ("Hide status changes to Approved for Development", "Hide comments by Misi Reman").
- When: On change. Subject: issue.
- What happened, from the event's kind:
  - status: The change is Status change · Status moved from _from_ · Status moved to _to_.
  - comment / mention: The change is Comment (or Mention).
  - assigned / created: The change is Assigned to me (or Created assigned to me).
  - link: The change is Linked issue moved.
  - field: The change is Other field change · **Field is _name_** (event field `field`, text).
  - Then Changed by is _actor_, when someone else made it.
- On issues where: Project is _KEY_.
- Then: **Hide**. Options: **Stop other rules on match**. Inbox wins over Hide, so without it a built-in such as "Status changed by someone else → Inbox" would still send the event to Inbox; at the top of the list with Stop, the rules below don't run for it.

## Not yet

The Runs tab, Jira writes through the outbox, pull request state, a global "Also watch" JQL, and stages / the Map. Decided against for now: a "Mute issue" that silences every event on one issue (Stop stays per event; snooze until status changes covers most cases). MCP exposes rules through the `rules_*` tools (docs/mcp-server.md).
