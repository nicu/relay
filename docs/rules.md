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
  - **Issue** (_On issues where_ / _If_): **issue** (_Issue is_ PAY-12, PAY-40: a rule for specific issues, see [Rules for specific issues](#rules-for-specific-issues)), **my role** (assignee, reporter, watcher: _is_ any of, _is not_ any of), status, status category, assignee, reporter, labels, epic, fix version, priority, issue type, project, no update for, testing instructions.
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
- **Options**: ask before changing Jira (enabled only when the rule has a Jira action), stop other rules on match, and **Ends** (`rule.ends`): never (the default), after its first match, once the issue is done (status category Done; rules with _Issue is_ only), or on a date. An ended rule turns itself off and its row reads "Ended _date_"; turning it back on starts it again. A rule's actions run once per event it matches, never more. Whether a saved rule also re-decides stored changes is asked at Save, not an option ([Saving: stored changes](#saving-stored-changes)).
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

Each On change built-in is _What happened: The change is … · Changed by is not me_. Status changed, Commented and Linked issue moved add _On issues where: My role is Assignee, Reporter_, so watched-only issues stay hidden; Mentioned me and Assigned to me count wherever you're involved. Installs from before My role get that row on those three built-ins once, if their conditions are still as shipped (a rename, other actions or turning one off don't count; `upgradeBuiltIns`, recorded in the `rules.upgrades` setting). The user's own changes match none of these; _My own change clears the item_ clears the item instead, so acting on an issue (a comment, a status change) takes it out of Inbox until someone else does something. Turn it off to keep items until Done or Not mine. Installs from before it re-decide their stored own changes once with it (`upgradeBuiltIns`), so items they cleared stay cleared. Team workflows (statuses, testing instructions, handovers) are JSON files imported from Rules → ⋯, not built in.

## Engine (`src/main/rules/`)

`runRules({ trigger, selection, rules?, dryRun })` returns a `RunResult` (JSON): per subject, the matched rules, each condition's ✓/✗ with the value seen, and each action with a status (`would_run`, `done`, `asks_first`, `skipped`, `failed`) and a reason.

1. Every enabled rule whose trigger fits is evaluated, in list order.
2. An event's **level** is Inbox if any matching rule says so, else Clears if any says Clear from Inbox, otherwise Hidden (no match means Hidden). Inbox wins over clearing, clearing over hiding.
3. **Side effects** of every matching rule run in list order, whatever the level: "notify me, but keep it out of the list" is valid. _Stop other rules_ skips the rules below it for that event only; other events on the same issue still meet every rule (a closed issue's status change can be hidden while an @mention on it still reaches Inbox, under Comments and mentions).
4. Each event's level, and the rules that set it, are **stored when it arrives**. Changing rules applies to events from then on; stored changes are re-decided only when the user says so, at Save ([Saving: stored changes](#saving-stored-changes)) or with **Re-check Inbox** (`rules.resort`: Rules → ⋯, or ⌘K). Either way, an item in Inbox leaves only when a rule explicitly hides or clears its events, never because no rule matches them any more.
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

- A flat, ordered list (order matters only for side effects and _Stop_), with a filter: All / Inbox / Hide / Act for me. Rules for specific issues sit in their own section, **For specific issues**, under the rest ([Rules for specific issues](#rules-for-specific-issues)). Each row: on/off switch, the rule as a sentence, when it runs, and its match count within _Keep history for_ (a number; the tooltip says what it counts; empty at 0); an ended rule reads "Ended _date_". Drag to reorder.
- The right panel is the editor: name, When, then for On change rules **What happened** and **On issues where** (for other rules one **If**), each with All / Any on its heading, one segmented row per condition and groups as one row with a popover; then Then (one segmented row per action, _Run rule_ and _Stop_ under **Order**), Options (with **Test a change…** on its heading, [Test a change](#test-a-change)), then **Heads-up** when there is something to say ([Heads-up](#heads-up)). Footer: Delete, and while edited Restore and Save ⌘S, with the stored-changes question above them when it applies. Edits stay unsaved until Save; ⌘Z steps through them.
- ⋯ → Re-check Inbox, Import (preview: new / replaces / unchanged, per-rule checkbox) and Export.
- Keyboard: J/K, Space toggles, ↵ edits, ⌘D duplicate, ⌘⌫ delete. ⌘K: run, edit, toggle, test a change, re-check Inbox, import, export.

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
| `noisy`         | It would have sent more than 20 changes to Inbox in the last 30 days (state and day rules: the issues and workdays it holds for now) (info).                                                                                                                                                                                                       | "Would have sent 43 changes to Inbox in the last 30 days"              |

`noEffect` and `shadows` read the rules that send the draft's changes to Inbox with the draft's own _Stop_ turned off, over its examples and the last 30 days. Not connected, only what the conditions alone say shows. A rule naming a renamed or unknown status keeps its problem notice above the name.

In the renderer: `RuleHeadsUpContainer`, last in `RuleFormContainer`, reads `useRuleCheck(draft, replaces)` (`data/useRuleCheck.ts`), which runs again once edits rest and when rules or Inbox change, keeping the last result while the next runs; `RuleHeadsUpPresenter` draws a `Note` per line. The check's examples aren't shown; they start the Test a change… form on a real issue.

## Test a change

**Test a change…** (`rules.test` → `rules.testChange`, ⌘K and the link on the editor's Options heading). A dialog: pick an issue (any stored one, or the example issue), a kind of change and its values (status from / to, who, field). It runs every rule, the open draft in its place, and lists each in order: ✓ / ✗ per condition with the value seen, _Stop_, the actions it would take and the final level. It answers "why didn't this reach Inbox?". The same check is the tool `rules_test` ([From the Assistant and MCP](#from-the-assistant-and-mcp)).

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

- **Ends**: never by default; after its first match, once the issue is done, or on a date when chosen.
- **One rule per intent**: a second issue for the same intent joins the existing rule's _Issue is_ list instead of copying the rule. The editor and `rules_check` find it.
- **Notify me when…** (`rules.forIssue { key }`): in every issue menu (after the shared block) and in ⌘K on the shown issue. Opens the same dialog as [Rule from an event](#rule-from-an-event), titled "Notify me when…", pre-filled: When On change; What happened The change is Status change · Status moved to _(empty, focused)_; On issues where Issue is _key_; Then Inbox with reason "Moved to _status_" and Notify.

## From the Assistant and MCP

Rules can be asked for in words ("notify me when PAY-12 moves to ready to test dev"). The Assistant and MCP clients share one set of rule tools, in main's query and mutation registry, so they work offline and see the same rules. The model never writes a rule's JSON; it describes the rule and the tools build and check it.

| Tool                                    | Mode       | What it does                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules_list`, `rules_get`               | read       | The rules in order; one rule's conditions and actions.                                                                                                                                                                                                                                                                                                                                               |
| `rules_find_status { query, project? }` | read       | Matches a spoken status ("ready to test dev") against the stored statuses, ignoring case, spaces and punctuation, best first: each `StatusRef` with its projects and category. Several statuses of one name are one result saved by name (as the picker does); unrelated close matches come back as candidates for the model to ask about.                                                           |
| `rules_draft { … }`                     | read       | Builds a rule from a short description through the rule factory: `issues?`, `projects?`, `change` (a change kind), `statusFrom?`, `statusTo?` (names, resolved as `rules_find_status` does), `field?`, `by?` (`others`, `me`, `anyone`, a person), `role?`, `then` (`inbox` with a reason, `hide` or `clear`, `notify?`), `ends?`. Returns the rule, its sentence, and anything it couldn't resolve. |
| `rules_check { rule }`                  | read       | The [Heads-up](#heads-up): `warnings`, each with its `kind`, data and `text` (empty when there is nothing to say), plus the examples and the stored-changes count of [Saving](#saving-stored-changes).                                                                                                                                                                                               |
| `rules_test { issue, change }`          | read       | [Test a change](#test-a-change): every rule's verdict on one real or made-up change.                                                                                                                                                                                                                                                                                                                 |
| `rules_save { rule, apply? }`           | read-write | Creates or updates a rule; `apply` answers the stored-changes question. Approval when "Ask before write tools" is on.                                                                                                                                                                                                                                                                                |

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

The Runs tab, Jira writes through the outbox, pull request state, a global "Also watch" JQL, and stages / the Map. Decided against for now: a "Mute issue" that silences every event on one issue (Stop stays per event; snooze until status changes covers most cases). MCP exposes rules through the `rules_*` tools ([From the Assistant and MCP](#from-the-assistant-and-mcp); docs/mcp-server.md).
