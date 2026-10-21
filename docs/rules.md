# Rules

Inbox exists to hide what doesn't need you. Rules decide what does: every event from Jira, every issue's state and every workday is checked against them, and only what a rule sends to **Inbox** shows in the list. Everything else is **Hidden**: kept, visible in an issue's activity, never in the list or the badge.

Rules are plain data evaluated locally and deterministically. No model is needed to run them; _Ask the Assistant_ is one action type, which queues a recipe for the Assistant in the background and never posts anything itself.

## Model (`src/shared/rules/`)

```
Rule = When (when.kind) → What happened (event conditions, change rules only)
                        → On issues where / If (issue or day conditions)
                        → Then (actions) + options
```

- **When** (`rule.when`) is one choice, and it decides everything else: what the rule looks at, its blocks and fields, its actions and options.

| `when.kind`              | Editor                 | Looks at                                                                | Blocks                                                                              | Level actions                                                                     | Other actions                                                                                                                               | Stop |
| ------------------------ | ---------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `change`                 | When something changes | each new event from Jira, and the issue it's on                         | **What happened** (required) and **On issues where** (optional; no _No update for_) | Inbox (with a reason), Hide, Clear from Inbox                                     | Notify, Snooze, Mark read, Ask the Assistant (on each issue or general), Jira (Move to, Comment, Set field, Add to release): once per event | yes  |
| `state`                  | While an issue is…     | each involved issue as it is, checked after each sync                   | **If** (issue fields, at least one row)                                             | Inbox while it holds: one item per rule and issue                                 | Notify, Ask the Assistant, Jira: once, when it starts to hold; Snooze the item                                                              | no   |
| `day`                    | Each workday           | each recent workday (logged time), checked after each sync              | **If** (day fields, at least one row)                                               | Inbox while it holds: one item per rule and day                                   | Notify, Ask the Assistant (general only), Snooze: once, when it starts to hold                                                              | no   |
| `summary` (`days`, `at`) | Every … at …           | at the time (weekdays 0–6, `HH:MM` local), the involved issues matching | **If** (issue fields, at least one row)                                             | optional Inbox: one item per rule listing the matched issues, until the next slot | Notify: one notification per slot; Ask the Assistant: one general run whose scope is the matched issues                                     | no   |

- **Summary rules** fire at every slot that has matches: a reminder, not a change. A slot with no matching issue does nothing, and its rule's item leaves Inbox (the next slot replaces it either way). Slots missed while the app was closed merge into one catch-up run at launch.
- **Fields** come in three scopes, and each block offers only its own:
  - **Event** (_What happened_): `The change is` (Status change, Comment, Mention, Assigned to me, Created assigned to me, Linked issue moved, Other field change, or **Any change**), `Status moved from/to`, `Changed by`, `New assignee` (whom the event made the assignee).
  - **Issue** (_On issues where_ / _If_): **issue** (_Issue is_ PAY-12, PAY-40: a rule for specific issues, see [Rules for specific issues](#rules-for-specific-issues)), **my role** (assignee, reporter, watcher: _is_ any of, _is not_ any of), status, status category, assignee, reporter, labels, epic, fix version, priority, issue type, project, no update for (state and summary rules: a change always bumps its issue's update time), testing instructions.
  - **Assigned, three ways**: _The change is Assigned to me_ is an event that made you the assignee (from the changelog); _Created assigned to me_ is an issue someone else created straight onto your plate (no assignee change in its history); _New assignee_ is whom any assignee change went to; _Assignee_ (an issue field) is who holds it now, whatever happened. _My role is Assignee_ is the same as _Assignee is me_.
  - **Day** (_If_ on day rules): logged time, is working day, working days ago.
- **Two blocks on change rules**, so a condition always says what it reads:
  - **What happened** (`rule.event`): which events count. Required: at least one finished row. "Every change" is never implied; it is the explicit value _Any change_.
  - **On issues where** (`rule.if`): which issues those events must be on. Optional: empty means any involved issue.
  - The rule matches an event when _What happened_ matches **and** _On issues where_ matches (or is empty). Each block has its own All / Any.
  - Example: "Assignee is me" under _On issues where_ with _What happened: Any change_ is every change on your issues. "Assigned to me" is _What happened: The change is Assigned to me_ (or _New assignee · me_), with no issue rows.
  - The other kinds have one block, **If**, which must have at least one row (a rule with no conditions never matches).
- **Scope**: the involved set, always all three roles: issues where the user is assignee, reporter or watcher, open or done within _Keep history for_ (`shared/involvement.ts`; docs/data-layer.md › Issue sets), plus the issues of Inbox's items, which stay in scope whatever else lets go. What reaches Inbox from it is only what rules say: there is no setting for watched issues; _My role_ narrows a rule instead. My work (assigned to me) is a separate list and never decides Inbox.
- **Conditions**: one row each (`field · operator · value`), or a group (`all | any` of rows, one level deep), in either block.
- **Statuses** are stored as `{ id, name }` and matched by id; an empty id matches by name. A renamed status shows a warning in the editor. On import: the id when it exists on this Jira site, else the name, else `unknown` and the rule turns off (name-only refs stay name-only). The status picker is one flat list, one row per name across every project's statuses (`GET /rest/api/3/project/{key}/statuses`, no admin needed), To do → In progress → Done. They are fetched for the projects in the issue lists (topic `statuses`), again whenever a list changes (new projects; ones read within the hour are skipped), and at launch when none are stored. A name that is one status saves its id; a name shared by several (team-managed projects) saves the name only, so it matches in every project. Changing a status value offers "Also change it in N other rules" (unchecked by default).
- **Actions**:
  - **Level**: `needs_me` (with a reason), `hide`, or `clear` (the event clears its issue's item, as Done would, and is itself hidden; anything newer brings the item back). Hide and Clear decide an event, so only change rules have them.
  - **Side effects**: `notify`, `snooze`, `mark_read`.
  - **Jira**: `transition`, `comment`, `set_field`, `add_to_release`. Until Jira writes exist, each always creates an **asks first** item in Inbox; Approve opens the issue in Jira, and the item clears itself once the issue reaches the target.
  - **Ask the Assistant**: `assistant { recipeId, recipeName, scope? }`, beside Notify. See [Ask the Assistant](#ask-the-assistant). Rules saved with the older `agent` action (a free prompt, never run) read as Ask the Assistant with no recipe picked, which skips until one is.
- **Options**: **Stop other rules on match** (`options.stopOnMatch`), on change rules only: the rules below don't run for that event. A rule's actions run once per event it matches, never more. Whether a saved rule also re-decides stored changes is asked at Save, not an option ([Saving: stored changes](#saving-stored-changes)).
- **Placeholders** in text, per kind (`PLACEHOLDERS` in model.ts; the editor's hint lists the rule's own): change `{key}`, `{title}`, `{actor}`, `{status.from}`, `{status.to}`, `{lastComment}`; state `{key}`, `{title}`, `{status}`; day `{day}`, `{logged}`; summary `{count}` (a number), `{keys}`. A new Notify starts with the kind's title (`NOTIFY_TITLES`): `{key} {title}`, `{logged} logged on {day}`, `{count} matching: {keys}`.
- **One coherence step** (`normalizeRule`, `coherentRule` in normalize.ts) reads every rule, wherever it comes from (storage, the editor, Import, MCP `rules_save`, the Assistant's `rules_propose`), and every write stores its result: what the rule's When doesn't allow is dropped (What happened on other kinds, fields of another block or kind, _No update for_ in On issues where, Hide and Clear off change rules, Jira and Mark read on day rules, Stop on other kinds), and unknown fields, operators and actions are dropped, never guessed at.
- **Rules in the older shape** (`subject` and `on` triggers, as older exports have them) read as one kind: an issue rule with _On change_ (whatever else) is a change rule; with _After sync_ or _On demand_, a state rule; with only a schedule, a summary at that time; a day rule stays a day rule. One with no trigger keeps its natural kind (a change rule if it has What happened rows, else a state rule; a day rule) and is turned off with the problem "Had no trigger; pick When". A _Stop_ action becomes _Stop other rules on match_; _Run rule_, _Ends_, _Ask before changing Jira_ and per-action _Ask first_ are dropped. Rules with _I'm watching_ (yes / no) read as _My role is (not) Watcher_. One `if` list mixing both scopes is split: event rows and all-event groups move to _What happened_ with the old All / Any; the rest stays in _On issues where_. A change rule left with no event rows gets _The change is Any change_, so it keeps matching what it did and now says so. (A mixed rule on _Any_ would read differently once split; it becomes All across the two blocks.)

## Built-in rules

Only rules that name no statuses ship with the app. They can be turned off and edited, not deleted; Reset to default restores one.

1. Status changed by someone else, on issues I'm assigned to or reported → Inbox (change)
2. Mentioned me → Inbox (change)
3. Commented by someone else, on issues I'm assigned to or reported → Inbox (change)
4. Assigned to me by someone else → Inbox (change)
5. Linked issue changed status, by someone else, on issues I'm assigned to or reported → Inbox (change)
6. My own change (not a linked issue's move) → Clear from Inbox (change)
7. While status category In progress, assigned to me, no update for 3 days → Inbox (state)
8. Working day with under 6h logged, last 5 working days → Inbox (day)

Each change built-in is _What happened: The change is … · Changed by is not me_. Status changed, Commented and Linked issue moved add _On issues where: My role is Assignee, Reporter_, so watched-only issues stay hidden; Mentioned me and Assigned to me count wherever you're involved. Installs from before My role get that row on those three built-ins once, if their conditions are still as shipped (a rename, other actions or turning one off don't count; `upgradeBuiltIns`, recorded in the `rules.upgrades` setting). The user's own changes match none of these; _My own change clears the item_ clears the item instead, so acting on an issue (a comment, a status change) takes it out of Inbox until someone else does something. Turn it off to keep items until Done or Not mine. Installs from before it re-decide their stored own changes once with it (`upgradeBuiltIns`), so items they cleared stay cleared. Team workflows (statuses, testing instructions, handovers) are JSON files imported from Rules → ⋯, not built in.

## Engine (`src/main/rules/`)

`runRules({ trigger, selection, rules?, dryRun })` returns a `RunResult` (JSON): per subject, the matched rules, each condition's ✓/✗ with the value seen, and each action with a status (`would_run`, `done`, `asks_first`, `skipped`, `failed`) and a reason. A run's `trigger` says which kinds it looks at: `change` (change rules over new events), `sync` (state and day rules over the issues and workdays as they are), `schedule` (the summary rules due), `check` (every kind, as a dry run).

1. Every enabled rule of those kinds is evaluated, in list order.
2. An event's **level** is Inbox if any matching rule says so, else Clears if any says Clear from Inbox, otherwise Hidden (no match means Hidden). Inbox wins over clearing, clearing over hiding.
3. **Side effects** of every matching rule run in list order, whatever the level: "notify me, but keep it out of the list" is valid. _Stop other rules_ skips the rules below it for that event only; other events on the same issue still meet every rule (a closed issue's status change can be hidden while an @mention on it still reaches Inbox, under Comments and mentions).
4. Each event's level, and the rules that set it, are **stored when it arrives**. Changing rules applies to events from then on; stored changes are re-decided only when the user says so, at Save ([Saving: stored changes](#saving-stored-changes)) or with **Re-check Inbox** (`rules.resort`: Rules → ⋯, ⌘K, MCP `rules_resort`). Either way, an item in Inbox leaves only when a rule explicitly hides or clears its events, never because no rule matches them any more.
5. Every applied run is logged with what started it: `change`, `sync`, `schedule`, `catch-up`.

**Hooks**: new events from a sync run `change`; a finished sync runs `sync`; the in-app scheduler runs `schedule` for the summary rules whose slot came (missed slots while the app was closed merge into one catch-up run at launch). MCP `rules_run` (`rules.run`) is a `check`: a dry run that stores nothing and never notifies; applying rules to the stored changes is Re-check Inbox.

**State and day rules** give one Inbox item per rule and subject (`rule:<ruleId>:<subject>`, stored in `rule_matches`), separate from the issue's event item. Their side effects fire once, when the rule starts to hold for a subject; while it keeps holding they're skipped ("Already held before this run"). Cleared, the item comes back when its condition goes false and then true again (for a day, when another day qualifies). Saving, toggling, reordering or importing rules re-checks state and day rules at once, silently (`recheckState`): what holds then shows in Inbox and counts as already holding, so an edit never notifies; what starts to hold at a later sync fires its side effects then. Summary rules aren't re-checked: they wait for their slot.

**Summary rules** give one Inbox item per rule (`rule:<ruleId>:<slot time>`, its issue keys kept with the match), labelled _Summary_, titled with the rule's name, reading "3 issues: PAY-1, PAY-4, PAY-9". Each slot replaces the previous one.

**Testing instructions unfilled** = the field was never edited since creation (changelog), or its text equals the template, learned as the most common value across the user's issues.

## Ask the Assistant

A rule asks the Assistant to run a recipe (docs/assistant.md, docs/recipes.md); the draft lands in a conversation and an Inbox item says it's ready. Nothing is posted automatically: posting or saving happens in the conversation, by the user.

- **Picking**: the action's popover lists the recipes (`useRecipes`): on a change or state rule, _On each issue_ (issue recipes) and _General_; on a day or summary rule, General only. A general recipe also picks what it looks at: **Matched issues** (not on day rules: the issues this run matched), **My work**, **Sprint** or **JQL**. The recipe's name is kept with the action, shown if the recipe is later deleted.
- **What runs**: an issue recipe runs once per matched issue, in that issue's conversation. A general recipe runs once per rule and run, as a general conversation with its scope; _Matched issues_ gathers every issue the run matched. A day rule with no scope reads My work; a summary rule's run is one general run over the issues its slot matched, unless it picked another scope.
- **Origin**: a day or summary rule runs with origin `{ kind: 'schedule', ruleId }` (the Assistant page's _Scheduled_); a change or state rule with `{ kind: 'rule', ruleId }`.
- **Once per match**: like other side effects, a state or day rule asks only when it starts to hold, a change rule once per event, a summary rule once per slot with matches. A first (full) sync never drafts: every stored change is new to the app then, not to the user, so those actions are skipped and logged ("Not on a first sync"). A dry run (MCP `rules_run`) never drafts either ("Not on a manual run"). A run with no recipe picked skips with "Pick a recipe".
- **Running**: the engine returns `assistant` effects; once the run is stored, `features/rules.ts` runs `assistant.runRecipe { recipeId, issueKey | scope, origin }` for each. It needs no window; turns queue one at a time in the Assistant (store `assistant.turns`).
- **Ready**: `features/rules.ts` watches store `assistant.turns`. A turn with a rule or schedule origin that ends `done` with a draft becomes an Inbox item, "_Recipe_ ready to review" (id `assistant:<turnId>`, group Asks first, the issue's item or, for a general conversation, an **Assistant** row titled with its scope). One that ends `failed` becomes "_Recipe_ failed" with the reason; one whose recipe reads code and found no branch or commit for the issue (reason `no-change`, the model never asked) becomes "Couldn’t draft _Recipe_ for PAY-12: no change found" (`review.noChange`). Stored with the Jira asks (`rule_asks`, the action's JSON carrying `review { conversationId, messageId, title?, error?, noChange? }`).
- **The item**: **Open conversation** runs `issue.openConversation { key }` (the issue's chat in the side panel's ✦ Assistant) or `assistant.openConversation { id }`; Done clears it. It clears itself once the draft is posted, saved or discarded, or the conversation is deleted (checked whenever conversations change; `settledReviews`).
- **Notifying**: when a draft is ready (not when it starts): with Notify for _Inbox items_ always; with _Only Notify rules_ when the rule also has a Notify action.

## Inbox

- The list shows only issues with Inbox events, state, day and summary rule items, Jira asks, MCP requests and Assistant drafts to review.
- The detail panel shows "Here because: _reason_" above the description; its Edit link opens that rule on the Rules page. Rules decide what reaches the list, not what the panel shows: every change is in the Activity tab.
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

## UI: Rules

The page is **Rules** (sidebar and ⌘K: Go › Rules, page `rules`, `nav.rules`).

- A flat, ordered list (order matters only for side effects and _Stop_), with a filter: All / Inbox / Hide / Act for me. Rules for specific issues sit in their own section, **For specific issues**, under the rest ([Rules for specific issues](#rules-for-specific-issues)). Each row: on/off switch, the rule as a sentence, when it runs, and its match count within _Keep history for_ (a number; the tooltip says what it counts; empty at 0). When it runs reads _On change_, _While it holds_, _Each workday_ or the summary's time (_Weekdays at 9:00_). Drag to reorder.
- The right panel is the editor: name; **When**, one menu of the four kinds (_When something changes_, _While an issue is…_, _Each workday_, _Every … at …_) with the chosen one's description under it and, for a summary, its weekdays and time; then for change rules **What happened** and **On issues where** (for the other kinds one **If**), each with All / Any on its heading, one segmented row per condition and groups as one row with a popover, offering only the kind's fields; then Then (one segmented row per action; `+ Add action` offers only the kind's actions, grouped App · Notify · Jira; text fields hint the kind's placeholders); for change rules Options (_Stop other rules on match_, with **Test a change…** on its heading, [Test a change](#test-a-change)); then **Heads-up** when there is something to say ([Heads-up](#heads-up)).
- **Switching kind** is deliberate: when the new kind can't keep some rows or actions, a confirm names them first ("Switching drops: What happened (2 rows), Hide"), then the rule is made coherent with it (`switchWhen` in factory.ts: a change rule starts What happened with an unfinished row; a Notify title still as made follows the kind). A rule turned off for having no When is settled by picking one.
- The rule as a sentence (`ruleSentence`) opens by kind: "When the change is …", "While status is …", "On a workday with …", "Weekdays at 9:00, issues where …". Footer: Delete, and while edited Restore and Save ⌘S, with the stored-changes question above them when it applies. Edits stay unsaved until Save; ⌘Z steps through them.
- ⋯ → Re-check Inbox, Import (preview: new / replaces / unchanged, per-rule checkbox) and Export.
- Keyboard: J/K, Space toggles, ↵ edits, ⌘D duplicate, ⌘⌫ delete. ⌘K: edit, toggle, test a change, re-check Inbox, import, export.

## Heads-up

Rules are clear enough on their own; what the editor adds is what a rule's own words don't show: how it sits among the other rules and the stored changes. Under the rule, the **Heads-up** section lists one line per finding, and is absent when there is nothing to say: no examples, no list of matches, no "all good".

It is computed in main by `rules.check { rule, replaces? }` (`replaces`: the saved rule the draft edits; else the saved rule with its id, if any; a new rule goes first), the same command the Assistant and MCP use. Main places the draft in the list, runs the engine as a dry run over examples built from its conditions (`src/main/rules/examples.ts`: a change that matches and one near miss per condition, on real issues where they fit) and over the stored changes of the last 30 days, and compares it with every other rule (`src/main/rules/warnings.ts`). Nothing is stored and the model never runs.

Each line has a tone (a warning when the rule likely doesn't do what was meant, info when it's worth knowing), one sentence (`warningText` in `shared/rules/text.ts`, the same words everywhere), and where it helps a link: **Open rule** (`rules.edit { id }`) for the other rule, or a one-click fix.

| Kind            | When                                                                                                                                                                                                                                                                                                                                               | Words                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `neverMatches`  | No change can satisfy the conditions: two rows that must both hold contradict each other (_Changed by is me_ and _is not me_, _Status moved from X_ and _to X_, a _more than_ above a _less than_), or no matching example can be built. Shown alone (with `unknownIssues`): nothing else matters until it can match. Unfinished rows say nothing. | "This can never match: …"                                              |
| `duplicate`     | Another rule matches the same changes with the same actions.                                                                                                                                                                                                                                                                                       | "Same as “X”"                                                          |
| `extends`       | A rule for specific issues has the same conditions and actions for other keys (info).                                                                                                                                                                                                                                                              | "“X” does the same for PAY-3: add PAY-12 there instead"                |
| `covered`       | Another rule already gives every change this one matches the same level; this one only adds its other actions.                                                                                                                                                                                                                                     | "“X” already does this; this only adds Notify"                         |
| `blocked`       | A rule above with _Stop_ hides or clears these changes first, so this one never sees them.                                                                                                                                                                                                                                                         | "“X” above hides these first (Stop other rules)"                       |
| `noEffect`      | A _Hide_ or _Clear_ rule whose changes an Inbox rule still sends to Inbox: Inbox wins. One-click **Turn on Stop** when that rule is below; when it is above, the rule must also move above it.                                                                                                                                                     | "Inbox wins: “X” still sends these to Inbox. Turn on Stop other rules" |
| `shadows`       | This rule has _Stop_ and hides or clears changes a rule below would send to Inbox (info).                                                                                                                                                                                                                                                          | "Stops “X” for these changes: they won’t reach Inbox"                  |
| `unknownIssues` | _Issue is_ names keys that aren't stored or involved: the rule never sees their changes.                                                                                                                                                                                                                                                           | "PAY-99 isn’t one of your issues: this won’t see its changes"          |
| `noisy`         | It would have sent more than 20 changes to Inbox in the last 30 days (state, day and summary rules: the issues and workdays it holds for now) (info).                                                                                                                                                                                              | "Would have sent 43 changes to Inbox in the last 30 days"              |

`noEffect` and `shadows` read the rules that send the draft's changes to Inbox with the draft's own _Stop_ turned off, over its examples and the last 30 days. Not connected, only what the conditions alone say shows. A rule naming a renamed or unknown status keeps its problem notice above the name.

In the renderer: `RuleHeadsUpContainer`, last in `RuleFormContainer`, reads `useRuleCheck(draft, replaces)` (`data/useRuleCheck.ts`), which runs again once edits rest and when rules or Inbox change, keeping the last result while the next runs; `RuleHeadsUpPresenter` draws a `Note` per line. The check's examples aren't shown; they start the Test a change… form on a real issue.

## Test a change

**Test a change…** (`rules.test` → `rules.testChange`, ⌘K and the link on a change rule's Options heading; it tests changes, so other kinds don't show it). A dialog: pick an issue (any stored one, or the example issue), a kind of change and its values (status from / to, who, field). It runs every rule, the open draft in its place, and lists each in order: ✓ / ✗ per condition with the value seen, _Stop_, the actions it would take and the final level. It answers "why didn't this reach Inbox?". The same check is the tool `rules_test` ([From the Assistant and MCP](#from-the-assistant-and-mcp)).

`RuleHeadsUpContainer` handles `rules.test` (the newest mounted editor's, so the Rule from an event dialog's wins over the Rules page's editor) and opens `RuleTestContainer`, whose verdict comes from `useRuleTest`; the verdict draws with `RuleVerdictPresenter`, each rule's conditions and actions with `RuleOutcomesPresenter`.

## Saving: stored changes

A rule decides changes as they arrive. Changes that already arrived are re-decided only when the user says so, and the question is asked where the rule is saved.

- **What is compared**: the stored changes of the last 30 days (the keep window's default; all of them when _Keep history for_ is shorter), decided by the rules as saved and again with the edit (`rules.saveImpact { rules }`: the whole list as it would be).
- **What can move**:
  - **Comes in**: a change that would reach Inbox and isn't there.
  - **Leaves**: an item in Inbox whose events a rule now explicitly hides or clears (a _Hide_ or _Clear from Inbox_ action matching them). Inbox never expires: an item stays until the user removes it (Done, Not mine) or a rule explicitly takes it out. A rule that just stops matching (edited, turned off, deleted) never removes an item.
- **The question**: only when something would move, above the Save button: "Also changes Inbox now: 3 come in, 1 leaves", with a checkbox **Apply to these** (off). Nothing would move: no question.
- **Where it is asked**: the editor's Save, the "Hide changes like this" dialog's Create rule, and the Assistant's rule card. List actions (toggle, delete, reorder, import) apply to new changes only; the page's footer strip then offers the same question for them until it is answered or another change replaces it.
- **Applying**: one undo step with the save (⌘Z restores the rule and the levels it changed). It never re-notifies, never drafts, never re-runs side effects, never undoes Done or Not mine.
- **Re-check Inbox** (`rules.resort`, Rules → ⋯ and ⌘K) asks the same question for every rule at once: for repairs, or after list changes whose question was dismissed.

## Rules for specific issues

A rule with _Issue is_ in _On issues where_ ("Notify me when PAY-12 moves to Ready to test - dev") is a rule for specific issues. It is an ordinary rule: same editor, same engine, same Heads-up. Only its place differs: the list shows these under **For specific issues**, and their sentence leads with the keys.

- **One rule per intent**: a second issue for the same intent joins the existing rule's _Issue is_ list instead of copying the rule. The editor and `rules_check` find it.
- **Notify me when…** (`rules.forIssue { key }`): in every issue menu (after the shared block) and in ⌘K on the shown issue. Opens the same dialog as [Rule from an event](#rule-from-an-event), titled "Notify me when…", pre-filled: When something changes; What happened The change is Status change · Status moved to _(empty, focused)_; On issues where Issue is _key_; Then Inbox with reason "Moved to _status_" and Notify.

## From the Assistant and MCP

Rules can be asked for in words ("notify me when PAY-12 moves to ready to test dev"). The Assistant and MCP clients share one set of rule tools, in main's query and mutation registry, so they work offline and see the same rules. The model never writes a rule's JSON; it describes the rule and the tools build and check it.

| Tool                                    | Mode       | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules_list`, `rules_get`               | read       | The rules in order; one rule's conditions and actions.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `rules_find_status { query, project? }` | read       | Matches a spoken status ("ready to test dev") against the stored statuses, ignoring case, spaces and punctuation, best first: each `StatusRef` with its projects and category. Several statuses of one name are one result saved by name (as the picker does); unrelated close matches come back as candidates for the model to ask about.                                                                                                                       |
| `rules_draft { … }`                     | read       | Builds a rule from a short description through the rule factory: `issues?`, `projects?`, `change` (a change kind), `statusFrom?`, `statusTo?` (names, resolved as `rules_find_status` does), `field?`, `by?` (`others`, `me`, `anyone`, a person), `role?`, `then` (`inbox` with a reason, `hide` or `clear`, `notify?`). It builds change rules only; the other kinds are made in the editor. Returns the rule, its sentence, and anything it couldn't resolve. |
| `rules_check { rule }`                  | read       | The [Heads-up](#heads-up): `warnings`, each with its `kind`, data and `text` (empty when there is nothing to say), plus the examples and the stored-changes count of [Saving](#saving-stored-changes).                                                                                                                                                                                                                                                           |
| `rules_test { issue, change }`          | read       | [Test a change](#test-a-change): every rule's verdict on one real or made-up change.                                                                                                                                                                                                                                                                                                                                                                             |
| `rules_save { rule, apply? }`           | read-write | Creates or updates a rule, made coherent with its When; `apply` answers the stored-changes question. Approval when "Ask before write tools" is on.                                                                                                                                                                                                                                                                                                               |

**In the Assistant** (docs/assistant.md): these tools are offered in every conversation beside the code tools, except `rules_save`. In its place the Assistant has `rules_propose { rule }`, which saves nothing: it puts a **rule card** in the conversation, like a draft card. The card shows the rule as a sentence, the heads-up `rules_check` gave (the editor's lines, same words), and the stored-changes question; its buttons are **Create rule** (`ruleCreate`, undoable), **Edit…** (the rule in the "Notify me when…" dialog) and **Dismiss**. Nothing reaches the rules until the user clicks.

**The model's steps** (in the tools' descriptions and the system prompt): resolve every status with `rules_find_status` and ask when it is ambiguous; `rules_draft`; `rules_check`; when it warns of a duplicate or **extends**, propose changing that rule instead of a new one, when **covered**, say what already does it, and when it **never matches** or has **no effect**, fix the rule first; then propose (or, over MCP, save). Specific issues by default when the user names issues; a general rule when they speak of every issue ("whenever anything of mine moves to …").

## Rule from an event

Gmail's "Filter messages like this" for Jira changes: from one event, make a rule that hides the next ones like it, without opening the Rules page. "Notify me when…" ([Rules for specific issues](#rules-for-specific-issues)) is the same dialog with another draft.

**Where it starts**

- An event's menu in the Inbox detail: **Hide changes like this…**.
- A Inbox row's menu, and ⌘K on the open item: the same, for the item's latest event.
- One command, `rules.fromEvent { itemId, eventId? }` (window; the item's latest event when `eventId` is absent), so every trigger runs it by id.

**The modal** (`RuleFromEventContainer`)

- A `Dialog`, "Hide changes like this", whose body is the **same editor** as the right panel (`RuleFormContainer`: the editor over a `rule` and `onChange`, no saving). Both keep an unsaved draft per rule with its edit history (`hooks/useRuleDrafts.ts`; the right panel's survives switching rules): ⌘Z / ⇧⌘Z step through the edits (`hooks/useLocalUndo.ts`, which `app.undo` asks after text fields and before the app's stack), until Save or Restore clears them. The right panel's footer reads `Delete` and, while edited, `Delete … Restore Save ⌘S`: Save is `rules.save` → `ruleSave { apply }` (undoable; `apply` is the answer to the stored-changes question), Restore is `rules.restore`.
- The editor includes its **Heads-up**, for the draft in the rule's place at the top of the list.
- Footer: the stored-changes question when it applies, then **Cancel**, **Create rule**.
- **Create rule** runs `ruleCreate { rule, apply }` (the rule goes to the top of the list). With _Apply to these_ ticked, the same step re-decides the stored changes, so one ⌘Z removes the rule and puts their levels back.

**The draft, pre-filled from the event** (every row is editable or removable before Create)

- Name: "Hide " + what happened ("Hide status changes to Approved for Development", "Hide comments by Misi Reman").
- When: When something changes.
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

The Runs tab, Jira writes through the outbox, pull request state, a global "Also watch" JQL, and stages / the Map. Decided against for now: a "Mute issue" that silences every event on one issue (Stop stays per event; snooze until status changes covers most cases). MCP exposes rules through the `rules_*` tools ([From the Assistant and MCP](#from-the-assistant-and-mcp); docs/mcp-server.md).
