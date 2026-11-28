# Copy

How Relay's words read: the glossary, casing and punctuation, the patterns
every page repeats, and how commands are named. New text follows it; a
string that doesn't is a bug.

## Glossary

One name per thing, in the window, in commands, in MCP descriptions and in
test ids.

| Say                           | Not                                 | Notes                                                                                                                                                                                |
| ----------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| issue                         | ticket, task (unless it's the type) |                                                                                                                                                                                      |
| chat                          | conversation                        | An Assistant chat. Test ids start `chat-` (`chat-window-…` for the floating one). Code identifiers (`conversationId`) can stay. "Conversation" is fine for a comment thread in Jira. |
| Fix version                   | Release, Versions                   | The Jira field ("Change fix version…"). The Releases page keeps its name; a release page is about one. ⌘K finds "fix version" too.                                                   |
| web link                      | link                                | "Add web link…": a URL on the issue.                                                                                                                                                 |
| issue link                    | link, relation                      | "Link to issue…": blocks, relates to, duplicates. "Remove link" removes either, in its own section.                                                                                  |
| side panel                    | right panel, inspector              | The panel beside a page ("Show/hide side panel").                                                                                                                                    |
| worklog                       | work log, time entry                | The thing logged. The action is "Log time…".                                                                                                                                         |
| Not mine                      | dismiss                             | Inbox’s triage verb (`inbox.dismiss`).                                                                                                                                               |
| Bring back                    | wake, unsnooze                      | A snoozed or cleared item.                                                                                                                                                           |
| Mark as read / Mark as unread | Mark read, Mark Read                | A toggle's menu row says the one it will do; its catalog title is "Mark as read/unread".                                                                                             |
| Show/hide X                   | Toggle X, Show or hide X            | A view or a part of the window.                                                                                                                                                      |
| Turn X on/off                 | Toggle X, Enable X                  | A setting or a rule.                                                                                                                                                                 |
| issue draft                   | draft, new issue                    | An issue made in Relay, not in Jira yet (`D-3`): "Publish issue draft", `issues.*Draft`.                                                                                             |
| reply draft                   | draft, the Assistant’s draft        | What the Assistant wrote for an issue's comment, description or field, to post or save: "Discard reply draft", `assistant.*ReplyDraft*`.                                             |
| timesheet draft               | draft, proposed worklog             | A worklog Relay proposes on the Timesheet: "Accept timesheet drafts", `timesheet.*Drafts`.                                                                                           |

Page names are names: Inbox, My work, Timesheet, Activity, Releases, Rules,
Skills, Playbooks, Assistant, Triage, Errors, Captures, Settings. They keep
their capital mid-sentence ("Show timer in Timesheet"). The things on those
pages don't ("Export skills…", "New rule").

## Casing

Sentence case everywhere: command titles, ⌘K rows, in-app menus, the menu
bar, buttons, headings, tabs, page names. Only proper nouns are capitalised:
Jira, Relay, Claude, Claude Code, ChatGPT, Codex, GitHub, Git, MCP, JQL,
API, the page names above, people's names and Jira's own values (statuses,
issue types, link types).

- A title inside a sentence loses its capital (`midSentence`): "Undo delete
  worklog", not "Undo Delete worklog".
- Groups use one separator, `›`, with sentence case on both sides: "Theme ›
  Dark", "Fetch for offline › Images", "Settings › Theme". The menu bar draws
  a group as a submenu instead (View › Timesheet › Day).
- Spelling is -ize: Minimize, Summarize, Organize (as the OS window captions).

## Punctuation

- `…` (one character), only when the action asks for more before it does
  anything: a dialog, a picker, a field. "Delete playbook" deletes (and asks
  through undo); "Rename…" asks.
- Curly quotes and apostrophes in all user-facing text: ’ “ ”. Straight ones
  only in code, keys and JSON.
- No em dashes. Use ':' to explain, ' · ' to list facts side by side
  ("Fetching everything · images 12 of 85").
- Empty states, menu rows, buttons and headings have no final period.
  Sentences (descriptions, toasts, errors) do.

## Voice

- Commands are in the user's own voice, as if they said them: "Assign to
  me", "Open {key} in my default AI app", "Edit my last question to the
  Assistant".
- Descriptions, empty states and errors speak to the user: "you", "your".

## Patterns

| What             | Pattern                               | Example                                          |
| ---------------- | ------------------------------------- | ------------------------------------------------ |
| Empty            | No X yet                              | No rules yet                                     |
| No match         | No X match “q”                        | No issues match “refund”                         |
| Nothing selected | No X selected                         | No error selected                                |
| Error            | Couldn’t <verb> X: <reason>           | Couldn’t publish NW-12: the summary is required. |
| Offline          | Can’t reach X. Check your connection. | Can’t reach Jira. Check your connection.         |
| Toast            | Past tense, with a period             | Copied NW-12. · Logged 1h 30m on NW-12.          |
| Loading          | Loading X…                            | Loading worklogs…                                |
| Progress         | X of Y                                | Images 12 of 85                                  |

Numbers go through `shared/format.ts`: `plural` ("1 rule", "3 rules"),
`listed` ("a, b and c"), `formatDuration` ("1h 05m", "2 days"), dates and
clock times (the 12h/24h preference). Never write `${n} things`.

## Platform text

What differs by OS is computed, never written:

- Keys: `bindingLabel` / `bindingKeys` for a binding, `acceleratorLabel`
  for an Electron accelerator, and `keysIn` for copy with keys in it:
  `'Paste a link, then press {Enter}'` reads ↵ on macOS and Enter elsewhere.
  No literal ⌘, ⌥, Esc, Enter or Cmd in copy or a `shortcut` prop.
- Files: `revealLabel(platform)` says "Show in Finder", "Show in Explorer" or
  "Show in file manager". Command titles stay platform-free ("Show log
  files"); Settings' buttons say `label: 'reveal'`.
- The palette is "the command palette" in sentences; ⌘K only as a
  keyboard hint, through `bindingLabel`.

## Where titles come from

A command's title is in `COMMANDS` (`shared/commands.ts`) and nowhere else.

- In-app menus build command rows with `commandEntry(id, run, extra)`
  (`view-models/commandEntry.ts`) or `useCommandEntry()`: the title, and a
  test id from the command id (`menu-item-timers-stop`), so rewording never
  breaks a test and the same action has the same id everywhere. A label in `extra`
  only for a toggle's state or a count ("Mark as unread", "Copy 3 keys").
- Rows that are values (a status, a person, a grouping, a playbook) keep
  their label-derived test ids.
- Toolbar buttons that run a command carry it (`DetailHeaderTool.command`),
  which tests find as `data-tool`.
- The menu bar (`main/menu.ts`) uses the titles as they are; only live
  state changes a label (Undo's change, the update's version).

## Command naming

Ids are renamed to this in Phase 9 (through the table of renamed ids, `src/shared/renamed.ts`); new commands
follow it now.

| Rule                                                                                                   | Example                                                                     |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Namespaces are plural                                                                                  | `issues.*`, `rules.*`, `skills.*`, `playbooks.*`, `timers.*`, `decisions.*` |
| Acting on the page's selection ends in `Selected`; the same with explicit targets takes them as params | `errors.deleteSelected` → `errors.delete { ids }`                           |
| delete                                                                                                 | Gone from Relay and Jira, undoable through undo                             | `worklogs.delete`, `comments.delete`                                                       |
| remove                                                                                                 | Taken out of a list or relation; the thing stays                            | `issues.removeRelation`, `timers.hide`                                                     |
| discard                                                                                                | Something not yet sent or kept: a draft, a waiting change, a suggestion     | `timesheet.discardDrafts`, `outbox.discard`                                                |
| edit                                                                                                   | Opens an editor; changing data is `set…`, `change…`, `save`                 | `automation.edit { kind: 'rule', id }` opens it, `automation.save { kind: 'rule' }` writes |
| Toggles say what they toggle                                                                           | `toggle…`, titled "Show/hide X" or "Turn X on/off"                          | `view.toggleSidebar`                                                                       |
| Variants are params                                                                                    | `accounts.switchTo { n }`, `issues.openInAgent { target }`                  |                                                                                            |
