# Design brief: Relay's knowledge graph

You're designing mockups for a new capability in **Relay**, a desktop app (Electron, macOS / Windows / Linux) for managing Jira issues. Relay is offline-first: it keeps a local SQLite copy of the user's Jira work and reads from it instantly. The new capability is a **knowledge graph**. It connects issues to the conversations, code and people around them, across Jira, email, Microsoft Teams, GitHub and Azure DevOps, so the user can see the whole story of a piece of work in one place and find what relates to what.

This brief covers the concept, every surface to mock, the states each needs, and the constraints from Relay's existing design system. Mock everything listed. Where something is marked _tentative_, propose a design and say what you'd change.

---

## 1. The product idea in one paragraph

Today the story of an issue is scattered: the Jira description and comments, an email thread with a customer, a Teams chat where the fix was agreed, a GitHub pull request review, three commits, a meeting on the calendar. Relay pulls these together locally and links them, explaining **why** each link exists ("mentions PAY-12 in the subject", "same thread as…", "similar wording, 0.82"). The user confirms or rejects links with one key, and the graph learns from that. It's not a giant node-and-line picture: the graph shows up **inside the screens people already use** (the issue page, the side panel, ⌘K, Inbox, people). A small visual graph exists, but only on demand.

---

## 2. Concepts the design must express

### 2.1 Nodes (things)

| Kind                                               | Examples                                                                            | Notes for design                                                                                                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Person                                             | Ana Pop                                                                             | One person can have several **identities**: Jira account, email address, Teams (Microsoft) account, GitHub login, Azure DevOps account. Show them merged as one person: "Ana Pop · 4 identities". |
| Issue / Epic / Project                             | PAY-12, PAY-3 (epic), PAY                                                           | Existing Relay objects. Always drawn with their status icon and mono key, as today.                                                                                                               |
| Component / Label / Version                        | Checkout, `payments`, 2.4.0                                                         | Existing Jira fields.                                                                                                                                                                             |
| Repository / Pull request / Commit / Branch / File | `relay-web`, PR #44, `a1b2c3d`, `pay-12-3ds-timeout`, `src/checkout/redirect.ts`    | Code side.                                                                                                                                                                                        |
| Thread / Message                                   | a mail thread, a Teams chat or channel thread, a PR review thread, a Jira comment   | The unit of "conversation".                                                                                                                                                                       |
| Meeting                                            | "Payments sync, Tue 10:00"                                                          | From the calendar Relay already reads.                                                                                                                                                            |
| URL                                                | a linked doc or dashboard                                                           |                                                                                                                                                                                                   |
| Term                                               | "3DS redirect", "checkout timeout"                                                  | A keyphrase found in text. Clickable: it opens everything that uses it.                                                                                                                           |
| Decision, Question                                 | "We'll retry the redirect once, then show the error" · "Can you confirm by Friday?" | Later phase: extracted claims, always with a verbatim quote.                                                                                                                                      |

### 2.2 Edges (connections)

Every connection between two things has:

- **Kind**: mentions, is about, authored, replied to, implements (PR → issue), touches (commit → file), blocks, similar to, decided in, asks (message → person), answered by, same person as.
- **Evidence**: the item and the exact words that produced it. The UI must **always** be able to answer "why is this here?" with a quote and a link to the source.
- **Method**, from most to least certain. The design needs a clear, consistent visual language for these four:
  1. **Explicit**: a real link (a Jira link, a key in a commit message, a URL to the PR, `AB#123`, `Fixes #12`, a reply in the same mail thread, an @mention). Certain.
  2. **Pattern**: found by Relay's text reader (the text names an epic, a component or a version). Very likely.
  3. **Similar**: found by meaning, using a local model on the user's machine. It has a score (0.82). Suggestive.
  4. **AI**: extracted by a language model, opt-in only (decisions, questions). Always carries the verbatim quote it was drawn from.
- **Status**: **proposed** (Relay thinks so), **confirmed** (the user said yes, or it's explicit), **rejected** (the user said no; it never comes back). The ✓ / ✕ on a proposed link is the main interaction of the whole feature.
- **Confidence**: a score for Similar and AI links.
- **Time**: a connection has a start and, possibly, an end ("Ana owned Checkout until March"). Old facts aren't deleted, they're closed. Design for a time filter and for showing "was / until" on a fact.

### 2.3 Sources

| Source                         | What comes in                                                                | Connection notes (to show in Settings)                                                                                                                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jira                           | issues, descriptions, comments, links, epics, remote links, development info | Already connected. Gives most explicit links for free.                                                                                                                                                                                                                                  |
| Git (local repos)              | commits, branches, files changed                                             | Already linked in Relay's Repositories settings.                                                                                                                                                                                                                                        |
| Calendar                       | meetings                                                                     | Already read by Relay.                                                                                                                                                                                                                                                                  |
| Mail (IMAP)                    | the folders the user picks, filtered by intake rules                         | App password. Envelopes are read first, bodies only for what intake rules pick. **Mail is always shown as plain text, never HTML.** Relay never sends, moves, flags or deletes mail.                                                                                                    |
| Microsoft 365: Outlook + Teams | mail, Teams chats, Teams channel messages                                    | **One Microsoft sign-in covers both.** Chats and mail are usually allowed by the user. Channel messages usually need the organisation's admin to approve, so design the state "Teams chats connected · channels need your admin's approval" with a way to copy a request for the admin. |
| GitHub                         | issue comments, PR reviews and review comments for linked repositories       | A token. Repositories are inferred from the linked local repos.                                                                                                                                                                                                                         |
| Azure DevOps                   | work item comments, PR threads                                               | A personal access token. `AB#123` links are native.                                                                                                                                                                                                                                     |

Sources sync in the background. Each has a status: connected / syncing (with progress) / up to date (last sync time) / offline / error (with what to do) / needs consent.

---

## 3. Surfaces to mock

Mock each in **light and dark**, at the window sizes Relay uses (a laptop window ~1280×800 and a wide one ~1680×1000), with the side panel open where relevant.

### 3.1 Story tab on an issue and an epic (the most important screen)

"The whole story of PAY-12" in one chronological list.

- Lives in the issue's tab bar beside the existing `Comments 5 · Activity 3 · Worklogs` tabs: `Story 23`. On an epic page, Story spans the epic and its issues.
- One row per event, oldest-first or newest-first (the existing order toggle): Jira comments, mail messages, Teams messages, PR reviews and review comments, commits, status changes, meetings, all interleaved.
- Each row: a **source badge** (Jira, Mail, Teams, GitHub, Azure DevOps, Git, Calendar; design a small consistent set of source marks, each with its own hue that works in both themes), the author (avatar + name, a merged person), the time, a one-line summary or the first lines of the text, and where it lives ("in _Re: Checkout failing for EU cards_", "PR #44 · `relay-web`").
- Rows from linked threads that aren't directly about the issue, but connected by a proposed link, show that they're proposed and why, with ✓ / ✕ inline.
- Expanding a row shows the message in full (plain text, quoted replies and signatures folded away, with "show quoted text").
- Filter chips over the list: by source, by person, "Only confirmed", and a time range.
- Folding consecutive events from the same thread ("4 more in this Teams chat").
- Keyboard: it's a normal Relay list (↑↓, Enter to open, type-to-find), with a key hint strip under it.
- States: loading (Relay's three-dot loader, never a full overlay), empty ("Nothing outside Jira yet. Connect Mail, Teams or GitHub" with a button to Settings › Sources), partially synced ("Teams still syncing · 2 of 5 chats"), offline (shows what's stored, notes it's offline).

### 3.2 "Connected" section in the issue's right rail and side panel

The issue page's right rail today has Details, Development, Links, Related. Add **Connected**, grouped:

- **Conversations**: mail threads, Teams chats, PR review threads (count per group).
- **Code**: PRs, branches, commits, the files most touched.
- **People**: who's been talking about this, across sources, with how much ("Ana Pop · 6 messages · Teams, Mail").
- **Similar**: similar issues and likely duplicates, each with its score.
- **Terms**: the issue's keyphrases as chips.

Each row says **why** in a quiet second line ("mentions PAY-12 in the subject", "same thread as the customer's email", "similar 0.82", "commit message names PAY-12"). Proposed rows show ✓ / ✕. ✕ asks nothing and just removes the row, with Undo in the usual undo toast. Hovering or focusing the "why" shows the **evidence popover**: the quoted sentence with the matched words highlighted, the source, the time, the method, and Open source.

Mock the section collapsed (counts only), expanded, with proposed and confirmed rows mixed, and the evidence popover open.

### 3.3 Evidence and method language (a small spec sheet)

A single sheet that defines how every screen shows:

- the four methods (Explicit, Pattern, Similar, AI) and the three statuses (Proposed, Confirmed, Rejected). Rejected only shows in a "Show rejected" view,
- confidence for Similar and AI,
- "was / until" for facts that ended,
- the ✓ / ✕ controls, their hover, focus and pressed states, and their keyboard keys (_tentative_: `Y` / `N` on the focused row),
- the evidence popover,
- the source badges and their hues.

### 3.4 Unlinked mentions → proposals in Inbox

The pattern from note apps: "This Teams thread says _checkout timeout_; 3 issues use that phrase. Link?"

- They arrive in **Inbox** as items, only when the user's rules send them there. Inbox shows only what a rule sends; everything else is hidden, not deleted.
- The Inbox item's detail shows the message (plain text), the candidate issues ranked, each with why and ✓ Link / ✕ Not related, plus "Link to another issue…" (the issue picker).
- Triage works like other Inbox items (read, Snooze, Done, "Hide proposals like this…").
- Also mock a **bulk review** view: a list of proposals for one issue or one source, reviewed with the keyboard only (↑↓, Y, N), with a counter ("12 to review").

### 3.5 Person page

Opened from any avatar or name, from ⌘K, or from the People group.

- Header: name, avatar, the merged identities as chips (Jira, `ana@acme.com`, Teams, `@anapop` GitHub) and "4 identities ▾" to see and edit them.
- **Open asks, both ways**: "Ana asked you 2 things · unanswered 3d" (each with the quoted ask, the source, and Open), and "You asked Ana 1 thing".
- Shared work: issues you both touch, the epics they're active in.
- Recent activity across sources, as the same row style as the Story tab, filterable by source.
- **Identity merging**: Relay merges identities on strong evidence only (the same email address, a Microsoft account matching an email, a commit email). A matching display name only produces a **proposed merge**: "Ana Pop (GitHub `@apop`) may be Ana Pop. Merge?" with the evidence and ✓ / ✕. Also a manual Merge… and Split identity. Mock the proposed-merge card and the identities editor.

### 3.6 Term page

Click any term chip. It shows the term, where it appears (counts per source), the issues that use it, the conversations that use it, the people who use it most, and "Search everywhere for '3DS redirect'".

### 3.7 Local graph (on demand only)

A small ego graph, **not** a global "everything" graph.

- Opens in the side panel (or popped out) from the Connected section's menu or ⌘K "Show graph around PAY-12".
- Depth 1 by default, 2 on request. Filters by node kind and source. A **time slider** to scrub when connections existed.
- Node shapes and colours by kind (an issue keeps its status icon and key). Edge styles by method (for example solid for Explicit, dashed for Similar, ✦ for AI) and faded for proposed.
- Clicking a node selects it and shows its card; double-click or Enter re-centres the graph on it; the keyboard moves between neighbours.
- Must stay readable with ~40 nodes: show how it clusters or collapses ("12 commits" as one node that expands).
- Reduced motion: no physics animation, a stable layout.

### 3.8 "How is this connected?"

Pick two things (two issues, you and an issue, a person and an epic) and get the shortest path as a **breadcrumb**: `You → Ana's email "Re: EU cards" → PR #44 → PAY-9`. Each hop is clickable and shows its evidence. Offer alternatives ("2 other paths"). Entry points: ⌘K, the context menu on an issue ("How is this connected to…"), the person page.

### 3.9 ⌘K and search

- ⌘K results include every kind of node, not only issues: people, threads, PRs, terms, meetings. Each result type has its own row look (reuse the issue row's structure) and a section heading.
- New search operators to show in the palette's operator suggestions and Settings › Search: `about:PAY-12` (anything connected to it), `source:teams` / `source:mail` / `source:github` / `source:ado`, `with:ana` (anything involving that person, across identities).
- Results come from combined keyword + meaning search. A result found by meaning only says so ("similar meaning") and shows its excerpt.
- Mock ⌘K with a mixed query ("3ds timeout"), with operators (`about:PAY-12 source:teams`), and the empty state.

### 3.10 Rules that use the graph

The Rules page's editor (Relay's existing rule builder, which decides what reaches Inbox) gets new conditions:

- "Mail about an issue assigned to me"
- "Teams message in a thread linked to my epic"
- "Someone asked me something, unanswered for more than 2 days"
- "A proposed link to an issue I'm watching"

Mock how these conditions read in the editor, and the rule's Preview showing matching items with their evidence. Inbox items have a "Why is this here?" that should quote the evidence.

### 3.11 Assistant answers from the graph

Relay's Assistant (a chat docked in the side panel, floating, or as its own page) can answer "What's the status of the 3DS timeout and who decided what?" using the graph.

- The answer card cites its sources inline (numbered or as chips) that open the exact message, commit or comment.
- The answer card's sources row (existing: mono, faint, under a hairline) lists what was read: "Based on 4 Teams messages, 2 emails, PR #44, 3 comments".
- Later phase: **Decisions** and **Open questions** extracted per epic, as a "Decision log" section on the epic page. Each entry has the verbatim quote, who and when, the source, and ✓ / ✕ / Edit. AI-extracted entries are clearly marked ✦ and proposed until confirmed. An entry whose quote isn't found in the source is never shown.

### 3.12 Settings › Sources (connecting everything)

One page listing every source with its status:

- **Microsoft 365**: Sign in with Microsoft (one sign-in for Outlook and Teams); then toggles for Mail, Teams chats and Teams channels; the "needs admin approval" state with "Copy request for your admin"; which chats and channels to include.
- **Mail (IMAP)**: host, port (993), user name, app password, folders to watch, "Read back 30 days", and the intake rules link. TLS only, so no "accept invalid certificates".
- **GitHub**: token, the repositories found from linked repos (toggle each), what to read (issue comments, PR reviews).
- **Azure DevOps**: organisation, token, projects and repositories.
- **Jira, Git, Calendar**: shown as already connected, linking to their own settings.
- Per source: last sync, "Sync now", "Pause", "Disconnect" (with a confirm that says everything Relay stored from that source is deleted locally and nothing changes in the source itself).
- A **Privacy** block: "Similar links use a model on this computer; nothing leaves it" with a toggle **per source** (decision pending, see §6); "AI extraction (decisions, questions)" off by default, per source, naming the model in use; retention ("Keep conversations for…").

### 3.13 Sync status in the title bar

Relay's title bar already shows Jira sync status. Extend it to sources: one indicator, and a popover listing each source's state (syncing with progress, up to date, offline, error with Fix…). Don't add a second indicator.

### 3.14 Onboarding

A first-run card on the Story tab and in Connected when no outside source is connected: what the user gets, with Connect buttons per source. After the first sync: "Found 38 conversations linked to your issues. Review 12 proposals". The first sync never notifies and never floods Inbox.

---

## 4. Relay's design system: constraints

- **Tokens only.** Every colour, size, radius and spacing comes from Relay's design tokens. One theme in light and dark, derived from a single seed colour, with surface styles _neutral_, _warm_ and _tinted_, and a _clay_ shape variant (soft raised and sunken shadows instead of hairlines). The mockups should work in all of them; show at least neutral light, neutral dark, and one tinted or clay variant. New colours (the source hues, the method styles) must be expressible as tokens derived from the theme, not fixed brand colours. Avoid copying the services' own logos or brand colours; design neutral source marks.
- **Reuse existing pieces; don't invent near-duplicates.** Lists are Relay's virtual lists with its row (`ListRow`), group headers, focus cursor and selection; headers are `HeaderBar` (title, tabs, actions folding into ⋯); switches are `Segmented`; a panel's tabs are `PanelTabs` (`Comments 5 · Activity 3`); the right rail uses `RailSection`s; fields show as `PropChip` pills; a status is always its status icon; people are `Avatar`; keys are mono text; waiting is the `Loader` (page, panel, inline sizes, never a full-screen overlay); popovers and dialogs are the existing `Dialog` and menus. A new kind of row (thread, person, PR) should be a variation of the issue row, not a new component.
- **Keyboard first.** Every action is a command with a ⌘K entry and a shortcut. Show the shortcuts in menus and tooltips, and show the key hint strip under lists. Propose shortcuts as _tentative_.
- **Layout from structure.** Grid tracks, flex and stacking. No hard-coded sizes beyond real design values.
- **Untrusted text.** Mail, Teams and comment text is shown as plain text (links shown but opened only through Relay's checked link opener). Show what a link looks like when it isn't allowed.
- **Offline.** Everything shown is local; design how stale or offline data looks without alarming the user.
- **Accessibility.** Visible focus rings, readable contrast in both themes, reduced-motion variants (especially the graph and loaders), nothing told by colour alone (method and source need a shape or icon too).

## 5. Demo data to use

Fictional but realistic, consistent across every mock:

- Project **PAY** (Payments). Epic **PAY-3** "EU card checkout reliability". Issue **PAY-12** "Checkout times out on 3DS redirect" (In progress, assigned to you). **PAY-9** "Retry policy for payment provider calls" (similar to PAY-12, 0.82). **PAY-15** "Duplicate: 3DS timeout on Safari" (likely duplicate).
- People: **Ana Pop** (backend; Jira, `ana@acme.example`, Teams, GitHub `@apop`: one proposed merge), **Liam Chen** (support; emails customers), **Sofia Reyes** (product manager; decides in Teams), **you**.
- Mail thread "Re: Checkout failing for EU cards" (Liam and a customer, 6 messages; subject mentions PAY-12).
- Teams chat "Payments squad" where Sofia writes: "Let's retry the redirect once, then show the error. Ana, can you confirm by Friday?" (a decision and a question to Ana).
- GitHub PR **#44** "Retry 3DS redirect once" in `relay-web` by Ana, 2 reviews, branch `pay-12-3ds-timeout`, 3 commits touching `src/checkout/redirect.ts`.
- Meeting "Payments sync", Tuesday 10:00.
- Terms: "3DS redirect", "checkout timeout", "EU cards".

## 6. Open decisions (design both where marked)

1. **May the local similarity model read mail and Teams?** Today the plan says no model ever reads mail. Design the Sources privacy block both ways: per source on and off, and how "Similar" looks when it only covers Jira.
2. **Teams channels:** design for "chats only" as the common case and channels as an extra that needs the admin's approval.
3. **Retention:** do conversations follow Inbox's "Keep history for" or stay like Relay's kept activity? Design the setting and how expired items show in a Story ("3 older messages no longer kept").

## 7. Phases (so you know what ships first)

1. **Graph over what Relay already has** (Jira, git, calendar, local links; explicit links only): Story tab, Connected section, evidence language, ⌘K with `about:`.
2. **Identities + GitHub and Azure DevOps comments**: person page, identity merging, Sources settings for both.
3. **Mail (IMAP), then one Microsoft sign-in for Outlook and Teams**: sync status, onboarding, Teams consent states.
4. **Local similarity**: Similar group, duplicates, unlinked-mention proposals in Inbox, bulk review, rules conditions.
5. **Opt-in AI extraction**: decision log, open questions, Assistant answers citing the graph, local graph view and "How is this connected?" (these last two can come earlier if cheap).

Mock all phases. Mark on each screen which phase it belongs to.

## 8. Deliverables

- One folder per surface (`story-tab/`, `connected/`, `evidence-spec/`, `proposals/`, `person/`, `term/`, `local-graph/`, `path/`, `palette/`, `rules/`, `assistant/`, `sources/`, `sync-status/`, `onboarding/`), each with the screens and states listed above, in light and dark.
- The evidence and method spec sheet (§3.3) as its own page, since everything else refers to it.
- A short note per surface on interactions (hover, focus, keyboard, what each click does) and anything you deliberately left out or would change in this brief.
