# MCP tools

Every MCP tool of the app (docs/mcp-server.md), by toolset in Settings' order: what it does (its description's first sentence, as the model reads it), its effect, the least level that lists it, and what it runs. A plugin's commands are tools of their own while it's on (`<plugin>_<command>`). Made from the definitions by `npm run docs:reference`; never edited by hand (`npm run lint` fails when it's stale).

## Issues (`issues`)

find and read issues, epics and people

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `list_issues` | Lists the issues in one of the app's local lists, most recently updated first: `assigned` (My work: assigned to the user, open or recently done) or `involved` (assigned, reported or watched; what rules look at to decide Inbox, which get_inbox lists), optionally only those the user worked on in a window. | read | Read |  |  |
| `search_issues` | Full-text search of issues stored locally: every word must appear in the key, summary, description or comments (stemmed, so 'locations' finds 'location'; the last word also matches as a prefix). | read | Read |  |  |
| `search_all` | Searches everything Relay stores, as its Search page does, every kind at once: issues (full-text over key, summary, description and comments, with operators, as search_issues), comments and descriptions (the line holding the most of the words, under its issue) and decision records. | read | Read |  |  |
| `list_epic_issues` | Every issue in an epic, in Jira's order, each with its status, type, assignee, priority, story points, fix versions and due date, and the epic's progress (counts by status category). | read | Read |  |  |
| `search_jira` | Runs a JQL query on Jira and returns the matching issues (they are also stored locally, so get_issue works on them afterwards). | read | Read |  | needs Allow Jira searches |
| `get_issue` | One issue in full: its fields (reporter, fix versions, estimate), the description and comments as Markdown, related issues (parent, subtasks, issue links), web links, Jira's Development info (branches, pull requests, commits, builds; null when none), recent activity (30 days) with each event's level (`needs_me` or `hidden`) and the rules that decided it, and `suggestions`: Triage's suggested epic, assignee and same-words issues with their evidence (get_triage_suggestions). | read | Read |  |  |
| `get_mentions` | An issue's backlinks: every stored place whose text names its key (other issues' descriptions, comments and rich-text fields, newest issue first). | read | Read |  |  |
| `find_people` | People whose name contains `query`, with their account ids: those the app knows first (offline too), then Jira's user search when online. | read | Read | `people.search` |  |
| `get_triage_suggestions` | What the stored record suggests for picking up each issue, as Triage shows it: its epic (from issues it links or names, issues sharing its code, and where the reporter’s similar issues went), its assignee (who has its linked issues, who committed to the files its related issues changed, who resolved the reporter’s similar issues) and issues with the same words in their summary (a search, never a verdict of duplicate). | read | Read |  |  |

## Releases (`releases`)

a release's issues, what's open and whether it's ready

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `get_release_readiness` | A release's readiness, from Jira. | read | Read |  |  |

## Issue changes (`issue-changes`)

move, assign, set fields on and link issues

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `transition_issue` | Moves an issue to a status, by name or id: one of the issue's `statusChoices` from get_issue (where its workflow leads). | jira | Read & write | `issues.move` |  |
| `assign_issue` | Assigns an issue to someone (an account id from find_people, or "me"), or unassigns it (null). | jira | Read & write | `issueAssign` |  |
| `set_field` | Changes one field of an issue: `summary` (the title), `description` (Markdown), `labels` (a list, or one string split on spaces and commas), `duedate` (YYYY-MM-DD), `priority` (name or id, from get_issue's `priorityChoices`), `points` (story points, a number), `epic` (key or name, from `epicChoices`) or `sprint` (an open sprint's name or id; null: the backlog), `startDate` (YYYY-MM-DD), `reporter` (an account id, from find_people) or `fixVersions` (a list of the project's version names or ids; replaces them); or a rich-text field by its name or id (Testing instructions, Acceptance criteria: Markdown). | jira | Read & write | `issueSetField`, `issues.sprintChoices` |  |
| `set_fields` | Changes several fields of one issue in one call, each as set_field takes it (title, description, labels, priority, points, epic, sprint, dates, reporter, fix versions, rich-text fields by name). | jira | Read & write | `issueSetField`, `issues.sprintChoices` |  |
| `link_issues` | Links two issues: `relation` is how `key` relates to `other`, one of the site's ("Blocked by", "Blocks", "Relates to", "Duplicates"…; get_issue's `related` lists an issue's links). | jira | Read & write | `issueRelationAdd` |  |
| `unlink_issues` | Removes an issue link: `id` is the link's `linkId` in get_issue's `related` (the parent and subtasks aren't links). | jira | Read & write | `issueRelationRemove` |  |
| `add_web_link` | Adds a web link to an issue's Links, in Relay only: it doesn't reach Jira. | jira | Read & write | `issueLinkAdd` |  |
| `remove_web_link` | Removes a web link added in Relay, by its `id` in get_issue's `links` (`local:…`). | jira | Read & write | `issueLinkRemove` |  |
| `remove_attachment` | Removes a file from an issue, by its `id` in get_issue's attachments. | jira | Read & write | `issueAttachmentRemove` |  |
| `propose_changes` | Proposes Jira changes for the user to review in Relay instead of making them: new issues (as drafts), comments, field changes (status, fix versions, due date, labels, priority…), links and decisions (kept in an epic's decision record in Relay, never Jira), each with the words of sourceText that justify it. | draft | Read |  |  |

## Comments (`comments`)

read an issue's comments; write, edit and delete them

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `get_issue_comments` | The newest comments on an issue, oldest of them first, with each one's author, date and Markdown body. | read | Read |  |  |
| `list_comments` | Stored comments across issues, newest first, each whole: the issue, who wrote it (`author`), who it @-mentions (`mentions`, never its writer), when, and its Markdown body. | read | Read |  |  |
| `add_comment` | Comments on an issue as the user. | jira | Read & write | `issueCommentAdd` |  |
| `edit_comment` | Replaces the text of one of the user's own comments. | jira | Read & write | `issueCommentEdit` |  |
| `delete_comment` | Deletes one of the user's own comments. | jira | Read & write | `issueCommentDelete` |  |

## Inbox (`inbox`)

what rules sent to the user's Inbox, and marking it

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `get_inbox` | The user's inbox, as the app shows it: `items` (what needs the user now, newest first), `snoozed`, and `clearedToday`. | read | Read |  |  |
| `get_notifications` | Desktop notifications the app has shown (or held for quiet hours), newest first, each with its title, body, issue and the rule behind it. | read | Read |  |  |
| `mark_read` | Marks Inbox items read up to their newest event. | local | Read & write | `inboxMarkRead` |  |
| `mark_unread` | Marks Inbox items unread again, from their first event. | local | Read & write | `inboxMarkUnread` |  |
| `mark_done` | Marks Inbox items done: they leave Inbox until something new happens on them. | local | Read & write | `inbox.done` |  |
| `mark_not_mine` | Marks Inbox items Not mine: they leave Inbox until something new happens on them, logged as not mine rather than done. | local | Read & write | `inbox.dismiss` |  |
| `snooze` | Hides Inbox items until a time, until something happens on the issue, or both (whichever comes first). | local | Read & write | `inbox.snooze` |  |
| `bring_back` | Brings snoozed Inbox items back now. | local | Read & write | `inbox.wake` |  |

## Worklogs (`worklogs`)

time logged on issues; logging, editing and deleting it

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `get_worklogs` | The user's own worklogs for one week (Monday to Sunday), by start time, with the issue and seconds logged. | read | Read |  |  |
| `add_worklog` | Logs time on an issue as the user (1 minute to 24 hours), starting now unless `startedAt` says when. | jira | Read & write | `worklogAdd` |  |
| `edit_worklog` | Changes one of the user's own worklogs: its duration, start or comment (what isn't given stays). | jira | Read & write | `worklogEdit` |  |
| `delete_worklog` | Deletes one of the user's own worklogs. | jira | Read & write | `worklogDelete` |  |

## Timesheet (`timesheet`)

the user's activity, standup, handover, timesheet drafts and days off

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `get_activity` | What the user did, as the Activity page shows it and timesheet drafts are made from: their Jira changes (status moves, comments, assignments, hand-offs, field edits, issues created), their worklogs and their commits in every linked repository, oldest first, each with its issue. | read | Read | `activity.refresh` |  |
| `get_standup` | The user's standup notes for a day (today by default), made from their activity the same way every time, no model. | read | Read |  |  |
| `get_timesheet_drafts` | The user's timesheet drafts in a range (this month by default), by start: worklogs the app proposes from their activity (commits, comments, status moves), not logged yet. | read | Read |  |  |
| `generate_timesheet_drafts` | Makes timesheet drafts from the user's activity for the working days in a range (this month by default; days to come left out), replacing the drafts there: each day filled to its working hours less what's logged. | draft | Read | `worklogDraftsGenerate` |  |
| `add_timesheet_drafts` | Adds timesheet drafts as given, for time no activity shows (the user says what they worked on): each on an issue, from a local start time, for some minutes (rounded to the user's worklog step), with why. | draft | Read | `worklogDraftsAdd` |  |
| `accept_timesheet_drafts` | Logs timesheet drafts as worklogs (they sync to Jira in the background) and drops them. | jira | Read & write | `worklogDraftsAccept` |  |
| `discard_timesheet_drafts` | Drops timesheet drafts without logging them. | draft | Read | `worklogDraftsDiscard` |  |
| `get_handover` | The handover before the user's own day off, from stored facts only. | read | Read |  |  |
| `set_days_off` | Marks days as the user's days off, or makes them working days again (`off: false`), from `start` to `end` (both counted; one day without `end`), as Settings › Schedule › Days off and the Timesheet's day menu do. | local | Read & write | `calendar.addDaysOff`, `calendar.removeDaysOff` |  |

## Draft issues (`draft-issues`)

new issues as drafts that stay in Relay until published

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `create_issue_draft` | Makes a draft issue: shown in the app (My work's Drafts) under a `D-…` (D-1, D-2) key, nothing sent to Jira until the user publishes it, so any agent may make one, read-only too. | draft | Read | `issueCreate`, `issueAssign` |  |
| `list_issue_drafts` | The draft issues the app holds (made in the app or by agents, not in Jira yet), newest last: each one's `D-…` (D-1, D-2) key, type, title, assignee and epic. | read | Read |  |  |
| `publish_issue_drafts` | Publishes draft issues: each goes to Jira as a new issue with the fields set on it (its comments, files and status after), and gets its Jira key. | jira | Read & write | `issueDraftPublish` |  |
| `discard_issue_drafts` | Discards draft issues and everything on them (the user can undo it). | draft | Read | `issueDraftDiscard` |  |

## Rules (`rules`)

the user's rules: read, preview, draft and check them

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `list_rules` | The user's rules in list order (they run top to bottom), each with id, name, whether it's on, its `when` and any problem. | read | Read |  |  |
| `get_rule` | One rule in full (`when`, event and issue conditions, actions, options), in the same JSON shape save_rule takes and export_rules writes. | read | Read |  |  |
| `export_rules` | The rules as an export file's JSON (`{ app, kind: 'rules', version, exportedAt, rules }`), the format import_rules reads and the app's Import accepts. | read | Read |  |  |
| `get_rule_history` | Recent rule runs, newest first: when, what triggered them (`change`: new changes; `sync`: state and day rules after a sync; `schedule`: summary rules at their time, `catch-up` for slots missed while the app was closed), whether it was a dry run, and counts of subjects, matches and actions. | read | Read |  |  |
| `preview_rules` | A dry run of the rules over the stored data: change rules over the stored changes, state and day rules over the issues and workdays as they are now, summary rules as if their time had come. | read | Read | `rules.run` |  |
| `find_status` | Matches a spoken status ("ready to test dev") against the statuses stored for the user's projects, ignoring case, spaces and punctuation, best first. | read | Read |  |  |
| `draft_rule` | Builds a change rule ("when something changes") from a short description, through the app's rule factory, and returns it with its sentence; never write a rule's JSON yourself. | read | Read | `rules.draft` |  |
| `check_rule` | Checks a drafted rule against the saved ones before it is saved, over the draft's examples and the last 30 days. | read | Read | `rules.check` |  |
| `save_rule` | Adds a rule (at the top of the list) or replaces the one with the same id, from a rule object as draft_rule or get_rule returns it; omit `id` to add a new one. | setup | Read & write | `ruleCreate`, `ruleSave`, `rulesImport` | not the Assistant's: The Assistant proposes rules as a card the user saves (`propose_rule`). |
| `delete_rules` | Deletes rules. | setup | Read & write | `ruleDelete` | not the Assistant's: The Assistant proposes rules as a card the user saves (`propose_rule`). |
| `set_rules_enabled` | Turns rules on or off. | setup | Read & write | `ruleToggle` | not the Assistant's: The Assistant proposes rules as a card the user saves (`propose_rule`). |
| `reorder_rules` | Sets the order rules run in (top first), by id. | setup | Read & write | `ruleReorder` | not the Assistant's: The Assistant proposes rules as a card the user saves (`propose_rule`). |
| `import_rules` | Adds rules from an export file's content (export_rules's `file`, as an object or a JSON string, or just an array of rules), replacing rules with the same id; only `ids` of them when given. | setup | Read & write | `rulesImport` | not the Assistant's: The Assistant proposes rules as a card the user saves (`propose_rule`). |
| `apply_rules` | Re-check Inbox: re-decides the stored changes with the current rules (normally rule changes apply to new changes only). | setup | Read & write | `rulesResort` | not the Assistant's: The Assistant proposes rules as a card the user saves (`propose_rule`). |

## Tabs (`tabs`)

Relay's open tabs: list, open, close and pin them

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `list_tabs` | The pages the user keeps open as tabs in the app's title bar, in order (pinned first): each tab's id, the page it shows (an issue's `issue:ONE-12`, `my-work`, `epic:ONE-5`…, with the issue's key and status), and the pages viewed most recently. | read | Read |  |  |
| `open_tabs` | Opens issues as tabs in the user's title bar, one new tab each. | local | Read & write | `tabs.open` |  |
| `close_tabs` | Closes tabs: those showing these issues (`keys`), or by id (`ids`, as list_tabs returns them). | local | Read & write | `tabs.close` |  |
| `pin_tabs` | Pins issues (opening a tab on each if none shows it) or unpins their tabs. | local | Read & write | `tabs.setPinned` |  |

## Assistant (`assistant`)

the user's skills and chats

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `list_skills` | Lists the Assistant's skills: what each one asks and reads, where it's offered and where its answer goes. | read | Read |  |  |
| `save_skill` | Saves a skill, shaped as list_skills returns one: updates the one with its id, or adds a new one when the id is left out or unknown. | setup | Read & write | `skillCreate`, `skillSave` |  |
| `delete_skills` | Deletes skills by id. | setup | Read & write | `skillDelete` |  |
| `list_chats` | Lists the user's chats with the Assistant, most recently updated first: each one's title, group (chats, or scheduled: started by a rule), the issues it tags (`conversation.tags`; `target`: the one its skills and drafts are for), its scope and its last message. | read | Read |  |  |
| `get_chat` | One chat with the Assistant and its messages, by id from list_chats. | read | Read |  |  |
| `delete_chats` | Deletes chats by id. | setup | Read & write | `conversationDelete` |  |

## Decision record (`decisions`)

an epic's decisions: what was decided, and why

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `list_decisions` | An epic's decision record, newest first: what was decided, when, by whom, and where (a comment on an issue, an issue). | read | Read |  |  |
| `add_decision` | Records a decision in an epic's decision record: one sentence of what was decided, with where it was made (an issue, and the comment's id when it was a comment: get_issue_comments lists them), so its date and who decided default to that comment's. | local | Read & write | `decisionAdd` |  |

## Timers (`timers`)

timers running on issues: start and stop them

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `list_timers` | The user's timers today: one per issue, when it was first started, the time it holds and whether it runs now. | read | Read |  |  |
| `start_timer` | Starts the timer on an issue for the work you are doing on it now; if it ran earlier today, it resumes. | local | Read & write | `timers.switch`, `timers.start` |  |
| `stop_timer` | Stops running timers: the one on `key`, or every running timer when `all` is true. | local | Read & write | `timers.stopAll`, `timers.stop` |  |

## Playbooks (`playbooks`)

the user's playbooks: plan a run and run one

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `list_playbooks` | The user's playbooks: named lists of steps they run on an issue (move it along its route to a status, assign it to them, start or stop its timer, comment, ask the Assistant, open it in an outside app, run another playbook). | read | Read |  |  |
| `plan_playbook` | What running a playbook on an issue would do, without doing it: each step, run or skipped and why, and the statuses its moves would go to (or the ones to pick from, when the project names them otherwise). | read | Read |  |  |
| `run_playbook` | Runs a playbook on issues, as the user's own run from Relay: each step in turn (a move along its route to a status, assigning, a timer, a comment, a skill, another playbook), skipping those whose condition doesn't hold and the optional ones named in `skip`. | jira | Read & write | `playbooks.run` |  |

## Browser (`browser`)

pages open in the user's browser, and their own tools

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `browser_tabs` | The tabs open in the user's browser on sites Relay's extension is turned on for, the active ones first: each tab's id, URL, title and the WebMCP tools its page exposed when last read (name, description, input schema). | read | Read | `browser.tabs` |  |
| `browser_page_tools` | A tab's WebMCP tools, read from the page now: each tool's name, description, input schema and annotations. | read | Read | `browser.pageTools` |  |
| `browser_open` | Opens a URL in the user's browser: in `tab`, or without one in a new tab. | browser | Read & write | `browser.open` |  |
| `browser_back` | Goes back a page in a tab, as the browser's Back does, and returns that page's WebMCP tools. | browser | Read & write | `browser.back` |  |
| `browser_wait_for_user` | Hands a step to the user, in their browser: a payment, a 3-D Secure check, a captcha, a sign-in, anything you mustn't or can't do. | read | Read |  |  |
| `browser_page_call` | Runs one of a page's WebMCP tools with `input` (an object fitting its input schema), as the site's own code does it. | external | Read & write | `browser.pageCall` |  |
| `browser_snapshot` | Reads a tab's page as an outline of its accessibility tree: a line per element that means something (`- button "Book" [ref=12]`, its value and states), indented by depth, each with the ref browser_click, browser_type and the rest act on. | read | Read | `browser.snapshot` |  |
| `browser_click` | Clicks an element of the page, as the user does. | browser | Read & write | `browser.act` |  |
| `browser_type` | Types text into a field (clicked and focused first), as the user does; `submit` presses Enter after. | browser | Read & write | `browser.act` |  |
| `browser_press_key` | Presses a key on the page (where focus is): Enter, Tab, Escape, Backspace, Delete, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Home, End, PageUp, PageDown, Space, or one character. | browser | Read & write | `browser.act` |  |
| `browser_scroll` | Scrolls the page (or the element `ref`) down by `down` pixels; negative scrolls up. | browser | Read & write | `browser.act` |  |
| `browser_hover` | Moves the pointer over an element (a menu that opens on hover). | browser | Read & write | `browser.act` |  |
| `attach_capture` | Attaches a capture (a screenshot, a recording's HAR and console, a video: the `capture` id browser_screenshot, browser_record_stop and browser_video_stop return) to an issue as files, through Relay's outbox, as evidence for a bug. | jira | Read & write | `captures.attach` |  |
| `browser_wait_for_tools` | Waits until a tab's page exposes WebMCP tools (other than those named in `except`, the ones it had), up to `timeoutSeconds` (10 by default, at most 60): for a page still loading or changing step on its own. | read | Read |  |  |
| `browser_screenshot` | A picture of a tab: what it shows (its viewport) by default, the whole page with `fullPage`, or one element by CSS `selector` or by `text` (the smallest element showing those words). | read | Read |  |  |
| `browser_record_start` | Starts recording a tab's network (every request and response) and console (messages, uncaught exceptions, Chrome's own errors) until browser_record_stop. | browser | Read & write | `browser.recordStart` |  |
| `browser_record_stop` | Stops recording a tab and keeps a HAR of its network and its console in Relay's captures folder (`path`, `consolePath`, on the user's computer). | read | Read |  |  |
| `browser_video_start` | Starts a video of what a tab shows, until browser_video_stop (or the user stops it in the extension, or 10 minutes pass): to record a walkthrough or a bug as it happens, whoever acts on the page (you through its tools, a script, the user). | browser | Read & write | `browser.videoStart` |  |
| `browser_video_stop` | Stops a tab's video and keeps it in Relay's captures folder as MP4 (`path`, on the user's computer): its length, size in pixels and in megabytes. | read | Read |  |  |

## App (`app`)

Relay's sync, errors, settings and approval requests

| tool | what it does | effect | level | calls | notes |
| --- | --- | --- | --- | --- | --- |
| `get_sync_status` | Whether Jira is reachable, and each synced topic's state (`idle`, `syncing`, `error`, `offline`) with `lastSyncedAt` (epoch ms) and any error; `pausedUntil` (epoch ms) while Jira's rate limit pauses all of it. | read | Read |  |  |
| `get_errors` | The app's error log, as its Errors page shows it, newest first: changes Jira refused (`outbox`, with the change, its HTTP status and attempts), sync failures (`sync`, by topic), plugin failures and crashes, Assistant turns that failed, MCP tool calls that failed, and links refused (`outbound`). | read | Read |  |  |
| `refresh` | Asks the app to sync whatever of its lists, Inbox and this week's worklogs is older than the user's Sync every interval, and waits for it; what's newer stays cached, so calling it again does nothing more. | read | Read |  |  |
| `get_settings` | The user's calendar and sync preferences: week start, time format, working hours, break, working days, days off, sync interval, how many days data is kept, whether rules run after sync, and what notifies. | read | Read |  |  |
| `get_request` | The state of a write that waits for approval (the `requestId` a write tool returned with `status: "pending"`): `pending` while it waits in Relay's review ("N to review" at the foot of its sidebar), then `approved` (with its `result`, or an `error`), `denied` or `expired` (after 24 hours). | read | Read |  |  |
