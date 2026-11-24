# Assistant v2

Status: Superseded: recipes became skills (docs/skills.md). docs/assistant.md is the Assistant as built.

Builds on v1 (docs/assistant.md: one "Draft test instructions" job, one repo per project, a suggestion card on the issue's Assistant tab). v2 turns it into recipes, conversations and rule actions, over several repositories.

## Repositories

- A list of repositories in Settings › Model › Repositories: name, folder, an optional role (Backend, Web, Backoffice), and the Jira projects it serves. Many-to-many: a repository serves several projects, a project has several repositories.
- Optional mapping from Jira components or labels to repositories, used when no code mentions the issue's key yet.
- Every run and conversation has a **Repositories** picker, **Auto** by default: every linked repository of the issue's project where the key appears in a branch name or commit (one change across several repos is covered). Else the component / label mapping; else all the project's repositories, and the conversation says so. The picker can tick specific repositories instead.
- Code tools see every chosen repository, paths prefixed with its name (`northwind/src/…`), each still read-only and confined.
- The v1 preference `repos` (project → one folder) migrates into the list.

## Recipes

- A recipe is a reusable job for the agent: name, icon, prompt, what it reads (the issue, its comments, its rich-text fields, code), where its result goes (a comment draft, the description, a named field such as Testing instructions, or a note in the conversation), and its scope (one issue, or general).
- Recipes live in the app (local storage), never in repositories. Relay ships defaults (Test instructions, Release notes, Description from code), each editable, deletable, restorable; Start clean removes them all.
- Export and import like rules: a JSON file; import shows the recipes as a checklist, already-present ones (same content) disabled.
- Their own UI: a Recipes list and editor (like the Rules page). On an issue they show as buttons and as quick starts in an empty conversation; each is in ⌘K and the issue's menu.

## Rich-text fields as tabs

- Every rich-text custom field on the issue's edit screen (Jira "Paragraph" fields, such as Testing Instructions and Release Instructions) shows as a tab next to Description, viewable and editable like the description (through the outbox and undo, offline too).
- Recipes read them as context and can write them: a draft whose target is a field offers **Save to field** instead of Post as comment.

## Conversations

- The issue's Assistant tab is a conversation with the agent about that issue: context chips (the issue, its fields, the repositories, the epic; removable, addable), the Repositories picker, recipes as quick starts while empty, follow-ups in plain language.
- A draft is a message with actions: Post as comment, or Save to field; Edit; Regenerate.
- Conversations are stored locally and survive restarts.
- The Assistant page (sidebar) lists every conversation: per issue and general, searchable, filterable (issue, general, scheduled).
- A general conversation has a scope instead of one issue (a set of issues, an epic, My work, a sprint, a JQL query) and reads Relay's data through the MCP server's toolset (search issues, epic progress, worklogs, activity); writes stay drafts until approved.

## Rules

- A rule action **Ask the Assistant: \<recipe\>**, beside Notify. Example: when the status changes to Code Review, changed by me → Ask the Assistant: Test instructions, send to Inbox, notify.
- The draft lands in the issue's conversation; an Inbox item ("Test instructions ready to review") opens it. Nothing is posted automatically.
- Runs queue in the background (one at a time for a local model). In the rule editor's dry runs (Heads-up) it is an action like any other; the model never runs there.
- Scheduled general recipes come from the rules' Schedule trigger ("every Monday 9:00, summarize what moved in my epics"), landing on the Assistant page with a notification.

## Order

1. Repositories list and picker (Auto by default).
2. Recipes: storage, defaults, editor, export and import.
3. Rich-text field tabs, read and write.
4. Conversations: storage, multi-turn runs, the issue's Assistant tab.
5. Rule action, Inbox item and notification.
6. The Assistant page with general and scheduled conversations.

## Designs wanted

The Recipes list and editor; recipe buttons on an issue; the conversation (messages, a draft message, context chips, the Repositories picker); the field tabs and their edit state; the Assistant page (list, filters, starting a general conversation).

## Status

Built (type-checked and bundled; not yet run against Jira and a model):

- Repositories list, Auto picker (key, then mapping, then project), prefixed multi-repository code tools; `repos` migrates into the list.
- Recipes: storage, three defaults, editor, export and import checklist, Restore defaults and Start clean, ⌘N / ⌘D / ⌘⌫ on the Recipes page.
- Rich-text field tabs, read (editmeta, offline) and write (outbox, undo), `issue.editField`.
- Conversations: storage, the queue of turns, the issue's Assistant tab, drafts (Post, Save to field, Edit, Regenerate, Discard).
- Rule action Ask the Assistant, its Inbox item and notification, shown in the rule editor's Preview.
- The Assistant page with general conversations (MCP read tools) and scheduled ones.

Remaining:

- Designs for the Recipes page, recipe buttons, the conversation, field tabs and the Assistant page; the icon picker is wide for a narrow panel.
- A `conversation` palette selection on the Assistant page (Delete and Rename by ⌘K).
- MCP `get_issue` doesn't return rich-text fields; Paragraph fields aren't in full-text search.
- A rule keeps the recipe's name from when it was picked.
