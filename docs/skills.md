# Skills

A skill is a reusable job for the Assistant (docs/assistant.md): what it is asked to do, what it reads, and where its answer goes. Skills live in the app's database, never in repositories, and travel between machines as JSON files.

## Model (`src/shared/skills.ts`)

| Part                   | What                                                                                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                 | Shown on buttons, menus, ⌘K and the list                                                                                                                                                                                       |
| `icon`                 | An `Icon` primitive name from `SKILL_ICONS`                                                                                                                                                                                    |
| `prompt`               | The instructions, in Markdown: the system prompt of a run                                                                                                                                                                      |
| `reads`                | Any of `issue`, `comments`, `fields` (the issue's rich-text fields), `code` (the chosen repositories)                                                                                                                          |
| `target`               | `comment` (a comment draft), `description`, `field` (a rich-text field, by id and name), `namedField` (a rich-text field found on the issue by its name, any case), or `note` (an answer in the conversation, nothing to post) |
| `reads` › `text`       | The text it runs on (a selection in an issue), quoted under the request in the chat (`askWithText`)                                                                                                                            |
| `target` › `changeSet` | Changes to review: the answer is JSON operations, proposed as a change set reviewed in its dialog (docs/plans/change-sets.md)                                                                                                  |
| `scope`                | `issue` (runs on one issue: buttons, menus, ⌘K, quick starts) or `general` (runs on a scope such as an epic or My work; its answer is always a note)                                                                           |
| `needsCode`            | It only makes sense with code (What's left in code?): marked `needs code` in Edit quick actions…, left out of quick actions while no repository is linked                                                                      |
| `builtIn`              | On a default: which one it is, so Restore defaults finds it                                                                                                                                                                    |

Fields are per Jira site, so a shipped skill can't know a field's id: its target is a `namedField`. `resolveTarget(target, issueRichFields)` settles it when the answer is written, to that field on the issue, else a comment draft; a draft's target (`DraftTarget`) is never a named field.

`normalizeSkill` coerces anything untrusted (stored rows, files, IPC) into a skill, dropping what it doesn't know. `skillContent` is a skill without its id, default marker and time: two skills with the same content are the same skill.

## Defaults

Relay ships these (`DEFAULT_SKILLS`); their ids are their `builtIn` names.

- On one issue: **Description from code** (the description; needs code), **Release notes** (a comment draft), **Testing instructions** (id `test-instructions`; the issue's Testing instructions field, by name), **What’s left in code?** (needs code), **What changed since last test?**, **Steps to reproduce**, **Reproduce** (walks the bug in the browser and leaves a change set: a comment with the steps taken and what it saw, its captures as `attachCapture` ops, a status move only if the issue asks; starts with the `browser` and `issue-changes` toolsets, `Skill.toolsets`, and runs beside the chat, `Skill.beside`: its own chat and lane, so the chat it was started from stays free; an MCP client reads its prompt with `list_skills` and walks the same tools), **Edge cases**, **Summary**, **Release note, plain language** (a comment draft), **What’s blocking it?**, **Ready to ship?**, **Why is this here?**, **Draft a reply** (a comment draft), **Was it shipped?**
- Change sets, on one issue, reading the selected text (else the issue): **Extract tickets** (new issues, checked against stored ones), **Possible bugs** (a comment on the matching issue, else a Bug draft), **Decisions and changes of plan** (comments and field changes). Their answer is JSON the built-in model's grammar holds to a schema; docs/plans/change-sets.md.
- General: **Weekly summary**, **What’s blocked?**, **Timesheet gaps**. Standup notes were one until they were built in (docs/plans/standup.md): `RETIRED_SKILLS` keeps it as last shipped, and seeding drops a stored copy still like it; one the user changed stays as their own skill (no `builtIn`).

Those without a target named here answer as a note. An install that already holds the earlier Test instructions (a comment draft) keeps it until Restore defaults.

- Seeded once as the account opens (`account/open.ts`, announcing topic `skills` when it changed anything), never by a read: every default that is neither in the list nor removed joins the end, so a default added in a later version appears once.
- **Delete** a default and it is remembered as removed (`skill_defaults_removed`), so it isn't seeded again.
- **Start clean** removes every default, edited or not, and remembers them all; your own skills stay.
- **Restore defaults** resets every default to its shipped content, adds back the missing ones at the end, and forgets the removed list.

## Storage and changes

- Tables `skills` (id, position, built_in, body as JSON, updated_at) and `skill_defaults_removed` (0021_skills.sql), read and written by `src/main/db/skills.ts`.
- Query `skills` returns the list in order (topic `skills`); a pure read, answered by the read worker too.
- Mutations, local only and undoable by restoring the whole stored state (list and removed defaults): `skillCreate`, `skillSave`, `skillDelete`, `skillDuplicate`, `skillReorder`, `skillRestoreDefaults`, `skillStartClean`, `skillsImport`. Undoing a change to one skill opens it again (`automation.edit { kind: 'skill', id }`).
- `skillSave` only updates: a save for a skill deleted meanwhile is skipped. It never changes which default a skill is.

## Export and import

- `skills.export { ids? }` writes a `SkillsFile` (`{ app: 'relay', kind: 'skills', version: 1, exportedAt, skills }`) to a file the user picks, through `outbound.writeFiles` (demo mode records it), as rules' and playbooks'; without `ids`, every skill. Which default a skill came from is left out.
- A file holds at most 200 skills; an id is letters, digits, `_` and `-` (at most 100), a name is cut at 120 characters and instructions at 50,000.
- `skills.readImport` reads a file and marks each skill against the list: **new**, **replaces** (same id, other content) or **unchanged** (the same content is already here, under any id).
- The checklist (`ImportChecklistPresenter`) ticks new and replacing ones; unchanged ones show, disabled. `skillsImport { skills, ids }` adds the ticked ones at the end or replaces by id; a replaced default stays that default.

## The Skills page

Page `skills`, not in the sidebar: **Skills** beside Chats at the status bar's end (`ChatRunsPresenter`), or **Go › Skills** (`nav.skills`). It works like the Rules page:

- The list (`SkillsPageContainer`): a virtual list, skills on one issue first, then the general ones under a **General** heading (`skillListRows`, the `GroupHeaderPresenter` as on the Rules page); each row shows the name, the instructions as plain text on its second line, and a `→ Comment` (etc.) tag only when the result isn't a note. Drag to reorder, a row menu (Duplicate, Export…, Delete), and the header's **Skills** menu: Import…, Export ▸ All Skills… / This Skill…, Restore Default Skills, Start Clean… (asks first).
- The editor in the right panel (`SkillEditorContainer`): name, an **Icon** pick button whose menu lists `SKILL_ICONS` (`skillIconEntries`), Runs on, Instructions, Result. What a skill reads isn't asked: a new one reads everything (`blankSkill`: the issue, comments, rich-text fields, code and selected text; what isn't there, code with no repository or no selection, is left out), and the shipped ones keep their own `reads` and `needsCode`, set in their definitions. A skill edited before keeps what it had. Edits stay unsaved until **Save** (⌘S `automation.save { kind: 'skill' }` → `skillSave`, undoable), as on the Rules page: the editor keeps a draft per skill with its edit history (`hooks/useSkillDrafts.ts`, over the same `hooks/draftStore.ts` as rules'), which survives switching skills or pages; while edited the header's toolbar reads `Delete … Restore Save ⌘S` (Duplicate is the row menu's and ⌘D), ⌘Z / ⇧⌘Z step through the edits (`useLocalUndo`), and **Restore** (`automation.restore { kind: 'skill' }`) drops them. Choosing **General** makes the result a note. The Result picker lists the site's rich-text fields (query `richTextFields`).
- Commands: `automation.new { kind: 'skill' }` (⌘N), `automation.import { kind: 'skill' }`, `automation.exportSelected { kind: 'skill' }`, `automation.duplicate { kind: 'skill' }` (⌘D), `automation.delete { kind: 'skill' }` (⌘⌫, asks first), `automation.save { kind: 'skill' }` (⌘S), `automation.restore { kind: 'skill' }`, `skills.restoreDefaults`, `skills.startClean` (asks first), handled by the page; the keys are shared with the Rules page's (`SHARED_KEYS`), each page handling its own. The page publishes the open skill to ⌘K as a `skill` selection, so Duplicate, Export and Delete list under it. `skills.edit { id }` opens the page on a skill from anywhere (`useSkillCommands`, in the window frame).
- Import's checklist is `ImportChecklistPresenter`, shared with the Rules page.

## On an issue

The Assistant part of every issue menu (`issueSkillEntries`) lists the quick actions first (`quickActionsFor`), then the other `issue`-scope skills under More skills ▸. ⌘K lists every `issue`-scope skill for the issue in focus. Both leave out skills that need code while no repository is linked. Each runs `issues.runSkill { key, skillId, text? }`; a skill that reads `text` gets the selection as the menu opened (or as the command ran), quoted in its request.

## Quick actions

The pills at the top of a side panel's Assistant: a few skills that run at once.

Each place takes its quick actions from the skills of its scope (`QuickActionPlace`: `issue`, `inbox`, `general`), with shipped defaults per place (`DEFAULT_QUICK_ACTIONS`):

- On an issue or an epic: the quick actions the user ticked and ordered in Edit quick actions… (`quickActions.edit`: the skills menus and ⌘K; preference `quickActions`, docs/assistant.md › Quick actions). Until the list is changed (null) the defaults stand: Description from code, Testing instructions, Release notes, Summary.
- On an Inbox item: Why is this here?, Summarise, Draft a reply, Was it shipped? (Summarise is the Summary skill under Inbox's own word, `INBOX_PILL_LABELS`, while it keeps its shipped name). If none of those remain, the first `issue`-scope skills.
- The Assistant page's new chat: the `general`-scope skills as starter cards (Weekly summary, What’s blocked?, Timesheet gaps), else the first general skills, custom ones included.
- `quickActionRows(stored, skills)` gives Settings' checklist (the stored or default rows, then every other issue skill unticked; skills no longer there are dropped); `quickActionsFor(place, stored, skills, hasRepos)` gives the pills and cards, without skills that need code while no repository is linked.

`needsCode` is only in a skill's definition (the shipped ones that are about code, and an imported file's), never in the editor. Only such a skill asks for a repository when none is linked, or stops at No change found; any other that reads code reads it when there is some and answers from Jira otherwise (docs/assistant.md › Repository questions).

## Adding a default

Add it to `DEFAULT_SKILLS` with a new stable id equal to its `builtIn`. Existing installs get it on their next start; one the user removed with Start clean stays removed until Restore defaults.
