# Capture

**What it answers**: "this email / this Teams thread is about one of our issues: get it into Relay, and into Jira, without retyping it." The user selects text in any app (Outlook, Gmail, Teams, Slack), copies it and presses the capture shortcut (or pastes, or drops text or an `.eml` file on Inbox). Relay keeps it as a **capture**, shows it in Inbox, and turns it into plain actions: a quoted comment on an issue, a draft issue, a local link to an issue, a passage product knowledge's search finds.

No mailbox or chat sync, no tenant permissions, no OAuth to Microsoft or Google: only what the user chose reaches Relay. This replaces the intake of [email.md](email.md) (IMAP sync, intake rules) with user-chosen fragments; its later parts (proposals, analysis) become the skill step below.

Status: **first slice (Nov 11)**: capture, Inbox, the four actions, the rail, MCP reads, the seam for skills. Nothing is model-driven yet.

---

## 1. What it answers

| Question                                          | Where                                                       | From                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| "Put what I just copied into Relay"               | The global shortcut (⌥⇧Space), ⌘K, File › Capture Clipboard | `capture.fromClipboard`: the clipboard's text, else its HTML as text    |
| "And this .eml / this text"                       | Drop it on Inbox; ⌘V on Inbox with no field focused         | `capture.create { text \| eml }`                                        |
| What did they say, who, when, about which issue?  | Inbox › Captured, its panel                                 | The capture's text, what was read from it, the keys it names            |
| Tell the issue                                    | Panel: Comment on NW-221 / Comment on issue…                | `capture.comment`: "_From Email · Dana · 10 Nov_" over the words quoted |
| Make it a ticket                                  | Panel: New issue draft                                      | `capture.newDraft`: a `D-…` draft, held until Publish                   |
| Keep it with the issue, without telling Jira      | Panel: Link to issue…; the issue's rail › Captures          | `capture.link` (local only)                                             |
| Find it again later                               | Panel: Save to knowledge; ⌘K › Commits, docs and files      | `capture.saveToKnowledge`: a `capture` item in the knowledge log        |
| What has the user captured? (an LLM app, a skill) | MCP `capture_list`, `capture_get`; `capture.context`        | The capture as `CaptureContext`                                         |

---

## 2. The rules

All pure, in `src/shared/capture.ts` (and `src/main/capture/` for what only main reads), so main, MCP, skills and tests make them the same way:

- **Plain text only.** HTML (the clipboard's, an email's) is read to text in main (`capture/html.ts`: paragraphs, line breaks, list dashes, a link as `words (url)` when its words aren't its address; scripts, styles, images dropped) and never stored or sent to a window. The renderer never reads the clipboard: ⌘V on Inbox runs `capture.fromClipboard` and main reads it.
- **Source from what's detectable** (`readCapture`): an **email** when the text opens with a copied header block (`From:` and one more of `Sent:` / `Date:` / `To:` / `Cc:` / `Subject:`, in English, German or French, Outlook's wrapped `To:` lines too) or came as an `.eml`; a **chat** when at least two lines say who spoke (Teams' `[10:32 AM] Ana Pop: …`, Slack's `Ana Pop  10:32 AM` over the message, `Ana Pop, 10:32`, `Ana Pop: …`); else **other**. A single `Note: …` line is text, not a chat.
- **Metadata**: an email's from, to, cc, subject and date as written; a chat's speakers and their lines (who, time as written, text).
- **Context**: the issue keys the text (and subject) names (`issueKeysIn`, the one key pattern); the issue it's linked to, with that issue's epic and project.
- **Title**: the subject without `Re:`, `Fwd:`, `AW:`, `[EXT]`…; else a chat's first message; else the first line.
- **Attribution**: `From <Email|Chat|Text> · <sender, or up to three speakers> · <its date as written, else the day captured>`.
- **Comment**: the attribution (and the subject) in italics, then the words quoted (`> `), the copied header block left out. Markdown, so it goes through `issueCommentAdd` like any comment.
- **Draft**: the title as its summary, the comment as its description; in the project named (`projectKey`), else the context's, else a named issue's project when it's followed, else the first followed project; type `Task` unless named (never an Epic or Sub-task on its own); the capture's epic when it's in that project.
- **A capture stays in Inbox until Done** (or deleted), like any item: Done, Snooze, read and unread work as for every item (`capture:<id>`, signature: when it was captured).

---

## 3. Engine

```
 clipboard / paste / drop / .eml / MCP-less callers
        │  capture.fromClipboard · capture.create            (main commands)
        ▼
 captureCreate (mutation) ── html.ts · eml.ts · readCapture ──► captures (relay.db, 0041)
        │                                                          │
        ▼                                                          ├─► buildInbox: `capture:<id>` items, group `capture`
 capture.comment / newDraft / link / saveToKnowledge / delete      ├─► queries `captures`, `capture` (window, MCP)
        │  issueCommentAdd · issueCreate (D-…) · captureLink …     └─► capture.context (skills)
        ▼
 outbox (Jira, when online)       knowledge_items (`capture`) ─► knowledge.reindex ─► passages (search)
```

- **Writes are mutations** (`captureCreate`, `captureLink`, `captureDelete`, `data/capture-mutations.ts`): local only, undoable (the rows put back as they were); topics `captures` and `inbox`.
- **Actions are main commands** taking a capture's id and explicit targets (`capture/commands.ts`, Electron-free). The comment and the draft are the ordinary `issueCommentAdd` / `issueCreate` (outbox, offline, undo); what was made rides in the same undo step (`WriteAlso`), so undoing a comment also takes back "Commented on NW-221" and the link it made. From a window they're undo steps; from MCP or automation they aren't (docs/commands.md › Undo).
- **The shortcut** is `outbound.registerShortcut` (preference `captureShortcut`), kept in step with the preference as the spotlight's; demo mode records it and holds nothing.
- **The clipboard** is read in `features/capture.ts` (Electron's async `clipboard.read()`); demo mode (`RELAY_DEMO`) reads a fixed Teams thread instead (`demoClipboard`), so the shortcut and ⌘K behave the same in tests and guides and never read the computer's clipboard.
- **Save to knowledge** appends a `capture` item (`capture:<id>`, `source: 'capture'`) to the log, its text without the header block and with secrets redacted (`redactSecrets`, as docs are), scoped to its linked issue; then `knowledge.reindex` runs in the background. The extractor `knowledge.capture` (`shared/knowledge/extractors/capture-text.ts`) makes a title passage and one per paragraph, kind `capture`; `passageSource` names it `Capture · <title>` with its `captureId`, and ⌘K's found rows open it in Inbox.
- **Errors** (a shortcut run that failed, indexing a saved capture) go through `context.errors.record` with source `capture`.

---

## 4. Where it lives

| Part                  | Where                                                                                                                                                                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pure rules and shapes | `src/shared/capture.ts` (`Capture`, `CaptureSummary`, `CaptureContext`, `readCapture`, `captureComment`, `captureDraft`, `captureContext`, …)                                                                                                                                                     |
| HTML and .eml reading | `src/main/capture/html.ts`, `src/main/capture/eml.ts` (no dependency: headers, encoded words, multipart, QP, base64, charsets)                                                                                                                                                                    |
| Table                 | `0041_captures.sql`; `src/main/db/captures.ts`                                                                                                                                                                                                                                                    |
| Mutations, queries    | `src/main/data/capture-mutations.ts`, `capture-queries.ts`; specs in `shared/data/mutations.ts`, `queries.ts`; topic `captures`                                                                                                                                                                   |
| Commands              | `src/main/capture/commands.ts` (headless), `src/main/features/capture.ts` (clipboard, shortcut, showing it); catalog in `shared/commands.ts`                                                                                                                                                      |
| Inbox                 | `buildInbox` (`main/data/inbox.ts`) and `inbox-data.ts`; group `capture` ("Captured")                                                                                                                                                                                                             |
| Knowledge             | `CaptureContent` and kind `capture` (`shared/knowledge/types.ts`), `extractors/capture-text.ts`, `passageSource`, the log's projected kinds                                                                                                                                                       |
| MCP                   | `src/main/mcp/tools/captures.ts`: `capture_list`, `capture_get` (read)                                                                                                                                                                                                                            |
| Window                | `useCaptureCommands` (`capture.show`; the open capture's commands), `useCaptureDrop` (⌘V, drop), `CaptureContainer` / `CapturePresenter`, `IssueCapturesContainer` / `IssueCapturesPresenter`                                                                                                     |
| Demo                  | `src/main/demo/captures.ts`: an email linked to NW-221 (its rail's Captures) and a Teams thread naming NW-121, both already Done in Inbox so the seed's Inbox stays as the flows expect; `demoClipboard`, a Teams thread naming NW-221, which ⌘K › Capture Clipboard turns into a visible capture |

---

## 5. Screens

- **Inbox › Captured**, second after Asks first: one row per capture, its key column the source (`Email`, `Chat`, `Text`) or, when linked, the issue's key; its title; who and its first words. The shared virtual list, keys, multi-select and triage (Done, Snooze, Not mine, read) are Inbox's own.
- **Its panel**: "Here because: you captured it…", then the facts (Source, From / People, To, Subject, Date), the words quoted (a chat's messages under `who · time`), the keys it names (each an issue link with its menu), what was made of it ("Commented on NW-221", "Drafted D-4", "Saved to knowledge"), and the buttons: **Comment on NW-221** (linked) or **Comment on issue…**, **New issue draft** (opens it), **Link to issue…** (Unlink inside), **Save to knowledge**, **Done**. A linked capture's panel is its issue's below that, so the comment shows in its thread at once.
- **Choosing an issue**: a menu with the linked issue and those the text names first, then the recently open and My work's; typing finds any stored issue (`useIssueCandidates`, the `#` menu's rows).
- **⌘K**: Capture Clipboard (Inbox section, anywhere); with a capture open in Inbox, Comment on Issue…, Link Capture to Issue…, New Issue Draft from Capture, Save Capture to Knowledge, Delete Capture. A row's right-click menu has the same.
- **An issue's rail › Captures**, after Code, only while a capture is linked: each row its title, then source, who, age; it opens the capture in Inbox.
- **Settings › General › Capture from anywhere**: Off, ⌥⇧Space (default), ⌃⇧Space, ⌥⇧⌘C.

---

## 6. Tests

- `src/shared/capture.test.ts`: reading Outlook headers, Teams and Slack lines, titles, attribution, the comment's and draft's words, the project a draft goes in, the skill's context.
- `src/main/capture/__tests__/eml.test.ts`: HTML to text, `.eml` headers (encoded words, folding), quoted-printable, base64, multipart, attachments skipped.
- `src/main/capture/__tests__/commands.test.ts`: every command on the real schema with the real capture mutations and undo, Jira's writes faked: create (text, HTML, .eml), link, comment, draft, save to knowledge (redacted, scoped, reindexed), context, delete; captures as Inbox items until Done.
- `src/main/mcp/__tests__/capture-tools.test.ts`: `capture_list`, `capture_get`, and `knowledge_search` finding a saved capture through the real extractors and index.
- `src/renderer/containers/__tests__/capture.test.tsx`: the panel, the rail, Inbox's row and group, Draft and Comment from the open capture, ⌘V on the page.
- No end-to-end spec yet (not run here).

---

## 7. Limits

- **Detection is pattern-based**: a chat copied without names and times reads as text; an email client that copies headers in another language reads as text. Nothing is lost: its words are kept whatever the source.
- **The `.eml` reader** handles what mail clients write (multipart, QP, base64, the charsets `TextDecoder` knows); an 8-bit Latin-1 body dropped as a file is read as UTF-8 (the window reads the file as text). `postal-mime` is the upgrade if real files show gaps.
- **Undo of Save to knowledge**: the knowledge log is append-only, so a saved capture stays searchable after it's deleted, until a later version replaces it.
- **A capture linked to a draft** (`D-…`) doesn't follow it to its Jira key; links to Jira keys are fine.
- **One capture per shortcut press**; the clipboard's images and files are ignored.
- Captures aren't pruned by "Keep history for" (they stay until deleted); Clear data doesn't list them.
- Reads run in main, not the read worker (they're small, as `errors` is).
- **The demo's seeded captures are Done**, so Inbox's flows (`e2e/flows/inbox.spec.ts` counts its rows) are unchanged: in the demo, Captured shows once you capture (⌘K › Capture Clipboard, ⌥⇧Space is recorded, not held).

---

## 8. Later

- **Extract tickets / Possible bugs / Decisions** (the next step): skills that read a capture (`capture.context` / `capture_get`, `CaptureContext.prompt`: short plain fields and the text) and propose a reviewable **change set** (another branch's `src/shared/change-sets/`: typed ops to propose and apply), e.g. three draft issues, a comment, a link. Schema-constrained output so the built-in local model answers as well as Claude (short structured tool answers), offline too; nothing applies until the user reviews it. ⌘K and the panel get "Extract tickets…" etc. once skills can target a capture.
- Thread captures (the same subject or speakers) into one Inbox item; "Not mine" rules for captures.
- Attach the `.eml` itself to the issue on comment (the outbox's attachments).
- A share-sheet / browser extension entry for Gmail and Teams web, sending the selection over Relay's URL scheme.
