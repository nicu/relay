# Assistant v3

Status: Superseded: the Assistant floats (⌘J) instead of living in the side panel. docs/assistant.md is the Assistant as built.

Builds on v2 (recipes, conversations, field tabs, the rule action, repositories). v3 is the designer's redesign: the Assistant moves into the right side panel, the issue's text fields take suggestions in place, and Settings › Assistant replaces profiles. The mockups are local only (`reference/assistant/`), so their decisions are summed up here.

## The designer's decisions

- **The side panel is home.** Every right panel has one segmented switch: `Details · ✦ Assistant` on an issue's page, `Issue · ✦ Assistant` on Inbox and My work, `Epic · PAY-776 · ✦ Assistant` on an epic's page. The designer's separate `Epic` pill and role tag beside the switch were rejected. ⌘J toggles the Assistant. The chat follows the selection (an issue, an epic or an Inbox item). The header has History (this issue's chats) and Open in main area (⇧⌘A).
- **Sidebar, top to bottom:** the scope line (key chip; repo and Code chips only with code controls shown; the chat count), one row of quick-action pills, the messages and the composer `Ask about KEY…` (Ask ⌘↵).
  - Your messages are right-aligned bubbles. A quick action shows as a "ran …" pill.
  - Answers are plain text under a small `✦ Assistant` label, with no card around them. Under each one is a sources line, then Copy and Regenerate on hover.
- **The issue's Assistant tab is gone.** The chat lives only in the side panel or on the Assistant page.
- **The Assistant page is the pop-out.** It has three columns: history (300 px), the chat (content at most 640 px, centred) and context (340 px). Move to sidebar (⇧⌘A) sends the chat back.
  - History is one searchable list (`/`), grouped Issues · Epics · General · Scheduled, with New on ⌘N.
  - The context column follows the open chat. An issue chat shows the issue card, its fields' state and Used in this chat (shown only with code controls). A general chat shows its scope, the issues mentioned, epics with progress and Make it a routine. A new chat shows the scope and recently open issues.
  - The new chat is a centred ask box (`@` scopes it) with four recipe cards.
- **The description stays a plain section; rich-text fields are quiet rows under it.** The designer's one card of tabs (dots, legend, origin footer, dashed empty line) was rejected. The description keeps its heading and Edit; Release instructions, Testing instructions and any other Paragraph field on the screen are a small muted line each (the name and its first words, unfolding in place), or `+ Add <field>` when empty. Edit and ✦ Generate show on hover or focus.
- **Generated text never goes straight to Jira.** It waits in its field's section as an accent-bordered suggestion with Accept, Edit first and Discard, and the note "Writes to Jira on accept". Generation shows once: progress only in the chat's turn row, never "Writing Description…" in the field.
  - The chat's answer is one line, `Suggested in Description · Show`; the designer's card with Accept and Show in issue was rejected, so Accept, Edit first and Discard live only in the field. A settled draft collapses to `Discarded · Restore` or `Accepted into Description`.
  - Activity records the suggestion and its acceptance.
- **No roles.** The designer's roles (Developer, QA, Product, asked at onboarding) were rejected. What they set is plain settings instead.
- **Settings › Assistant** has two groups:
  - **Quick actions**: the recipes you tick and order (drag to reorder), with `needs code` marks and `+ Custom prompt…`. Shipped defaults until changed; Inbox items and the new chat's cards take theirs from the recipes of their scope.
  - **Code**: Use code, Show code controls (on by default), and how each repository was matched. With code controls on, answers show the branch, commits and files; off, one plain `Based on …` sentence.
- **Without repositories, no code is mentioned anywhere.** Answers come from Jira only, and `needs code` actions are hidden. "Based on 0 files" never shows.
- Small fixes: the Settings icon in the left nav is the cog, and each chat's ⋯ menu has its own Use code.

## Built

- **Side panel:**
  - The one switch in every right panel (issue page, epic page with its epic and selected issue, Inbox, My work), ⌘J, ⌥⌘1 / ⌥⌘2 and View › Assistant in Side Panel.
  - `AssistantSidebarContainer` with History, Open in main area, the scope line, quick actions and the composer.
  - The sources line, which follows Show code controls (`sourcesView`).
  - Ask the Assistant ▸ lists the quick actions first.
- **Assistant page:**
  - The history tree, grouped and searchable with `/`.
  - The issue and general chat views, the new chat with `@` scoping, This week (`since: 'week'`) and the starter cards.
  - The context column, and Move to sidebar (a new chat about an issue or epic goes to its panel).
- **Description and fields:**
  - The description section as before, with ✦ Generate on hover; the rich-text fields as folding rows under it, inline edit, ✦ Generate (`assistant.generateField`, then the issue's chat shown).
  - The suggestion block in the field's section, with Accept, Edit first and Discard (undoable).
  - The chat's one line for a suggestion, and its Show, which opens the issue when needed (`showFieldInIssue`).
  - Activity entries.
- **Settings › Assistant:**
  - The quick actions checklist, code switches, repository matches.
  - The cog icon and the recipe editor's Needs code box.
  - The new default recipes, and the default quick actions per place (`DEFAULT_QUICK_ACTIONS`).
- **Answer basis:** each answer records the commits, changed files, comment count and Jira parts it read. These feed the sources line, the suggestion header ("based on 2 commits") and Used in this chat.

## Remaining

- Answer-specific text buttons from the mockups (Reopen in Jira…, Draft a reply, Add as comment). Only a draft's own actions exist, so a note answer can't be posted as a comment.
- Make it a routine → Schedule… opens a blank rule. It should open one filled in with a schedule and Ask the Assistant for the open chat (`rules.new` would need to take a draft).
- Scheduled history rows show the last message, not the schedule (`Every Monday 09:00 · next in 6d`). `ConversationSummary` would need the rule's schedule.
- Used in this chat lists commit hashes without their subjects. `DraftBasis.commits` holds hashes only.
- Existing installs keep their earlier Test instructions recipe (a comment draft) until Restore defaults.
