# Doc sources

**The docs behind the work, kept where you can search them**: the specs, pages and notes a project, an epic or an issue lists, fetched once into a local snapshot, split by heading, and found by ⌘K and MCP clients offline, each passage with its heading path and the date that version was fetched.

It has no page of its own: it shows in an issue's or epic's rail (**Docs**), ⌘K, and MCP.

Nothing is inferred and no model is needed. Fetching, splitting and search are local and deterministic (SQLite FTS5 over the passages product knowledge already keeps), so they work the same with Claude, the built-in local model, or no model at all, and offline once fetched. An LLM app reads the docs through the `docs_*` tools, whose answers are short and structured enough for a small local model.

Status: **first slice (Nov 11)**: web pages, Markdown and text attachments, local files for project docs; a rail section; three MCP tools; demo data.

---

## 1. What it answers

| Question                                              | Where                                         | From                                                                             |
| ----------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------- |
| What documentation applies to this issue?             | The rail's **Docs**; MCP `docs_for`           | Its own web links and text attachments, its epic's web links, its project's docs |
| Where is X written in the docs?                       | ⌘K › Commits, docs and files; `docs_search`   | FTS over the snapshots' passages, best first, with heading path and version date |
| What does the spec say about Y, exactly?              | `docs_read { docId, section }`                | The latest snapshot, whole or the section under a heading, with its outline      |
| Is my copy current?                                   | A doc's row: `Fetched Mon, 3 Nov`, or why not | The doc's last fetch (`doc_fetches`) and its latest snapshot                     |
| Which links in this issue's text are really its docs? | Docs › Found in text, one click to add        | Links found in the description and comments (the same ones Connections shows)    |

---

## 2. The rules

All pure, in `src/shared/docs/`, so main, MCP, the renderer and tests decide the same way:

- **Where a doc is listed** (`DocScope`): an **issue** or an **epic** lists its web links — attached in Jira (remote links) or added in Relay (local links, `issueLinkAdd`, with undo) — and its Markdown or text attachments (`isTextAttachment`); a **project** lists its docs in Relay only (`project_docs`).
- **Inheritance** (`resolveDocs`, `issueDocsOf`): an issue sees its own docs (**Attached**), then its epic's, then its project's (**Inherited**). An epic's own docs have the epic scope and it inherits no epic. A doc listed at several levels shows once, at the nearest.
- **A doc's id is its address** (`normalizeDocUrl`): https/http with the fragment dropped and the host lower case, `file:///…` for a path, `jira-attachment:<id>`. No credentials in the address, no other schemes.
- **What is read** (`docAddressKind`): web pages, Markdown and text. PDFs, Word, slides, images and archives are _unsupported_ (shown as Not readable).
- **Found in text**: a link Jira's text holds that isn't a doc yet. Adding it makes it a local web link of the issue (or the project's, from its menu).

---

## 3. Engine

```
docs.add / docs.refresh ─► fetch (main) ─────────────► snapshot ───────────► knowledge log ─► index run ─► passages + FTS
   (a click, ⌘K, MCP)      outbound.download            redacted, one          `doc:<url>`     (knowledge     (knowledge.db,
                           Jira client (attachments)    version per            items, append   worker)        shared with
                           fs (a project's local file)  content hash           only                           vector search)
```

- **Fetching** (`main/docs/fetch.ts`): a web page through `context.outbound.download` (Chromium's network stack, no cookies), every redirect checked; demo mode records it and fetches nothing (`recorded`). A host on this machine or the local network, credentials in the URL, and anything over 4 MB are refused. A page asking for a password is _unsupported_ (a sign-in page, not the doc). A Jira attachment comes through the Jira client; a local file is read only when it's a project's doc the user added in Relay, never because Jira's text or links name it.
- **HTML to Markdown** (`shared/docs/html.ts`): a small, linear reducer, not a browser or a dependency: the page's `<article>`, else `<main>`, else `<body>`; scripts, styles, navigation, headers, footers, sidebars and forms dropped; headings, paragraphs, lists (nested), tables, code blocks and links written as Markdown.
- **Snapshots** (`main/docs/snapshots.ts`): redacted (`redactSecrets`, as git docs are), hashed, and appended to the knowledge log as a `doc.page` item only when the text or title changed, so each version is kept once and the log's history is the doc's. Every fetch's outcome goes to `doc_fetches` (relay.db, migration `0040_doc_sources`); a failed refresh keeps the snapshot it had.
- **Passages** (`shared/knowledge/extractors/doc-pages.ts`): the same heading-aware split as a repository's Markdown (`markdownPassages`), located under the doc's address, kind `doc`, written at the fetch's time. They live in the existing passage tables, so ⌘K's search and the vector search built beside them find them too.
- **Search** (`knowledgeDocSearch`, in product knowledge's reader process): FTS5 over `doc` passages, optionally only some docs (`docIds`), each hit with its doc's title, heading path, section anchor and version date.
- **Fetched only when asked**: on `docs.add`, on Refresh (a doc's menu, the section's ↻, `docs.refresh`), never in the background, so no doc site sees a request the user didn't make. A new version runs `knowledge.reindex` once per batch.
- **Errors**: a failed fetch is recorded through `context.errors` (source `outbound`, `ref docs:<url>`, the URL redacted) and resolved by the next fetch that works.

---

## 4. Where it lives

| Part                  | Where                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules                 | `src/shared/docs/model.ts` (scopes, ids, `resolveDocs`, `issueDocsOf`), `sections.ts` (outline, a section), `html.ts`, `reads.ts`                 |
| Storage               | `src/main/db/docs.ts`, migration `0040_doc_sources` (`project_docs`, `doc_fetches`); snapshots in `knowledge_items`                               |
| Fetch and snapshot    | `src/main/docs/fetch.ts`, `snapshots.ts`                                                                                                          |
| Passages and search   | `src/shared/knowledge/extractors/doc-pages.ts`; `knowledgeDocSearch` in `src/main/data/knowledge-queries.ts`                                      |
| Queries and mutations | `src/main/data/doc-queries.ts` (`docSources`, `issueDocs`, `docRead`), `doc-mutations.ts` (`projectDocAdd`, `projectDocRemove`)                   |
| Commands              | `src/main/features/docs.ts`: `docs.add`, `docs.remove`, `docs.refresh`; window: `docs.addToIssue`, `docs.addToProject` (⌘K)                       |
| MCP                   | `src/main/mcp/tools/docs.ts`: `docs_for`, `docs_search`, `docs_read` (read)                                                                       |
| UI                    | `IssueDocsContainer` (both rails, via `IssueRailSectionsContainer`), `useIssueDocs`, `useDocSources`, `view-models/docs.ts`, `IssueDocsPresenter` |
| Demo                  | `src/main/demo/docs.ts`: NW-100's spec (a Jira remote link), NW-112's CSV format, project NW's handbook, already fetched                          |

---

## 5. Screens

- **Rail › Docs**, after Code, in an issue's rail and an epic's, folded until opened like Connections. Groups: **Attached**, **Inherited**, **Found in text**, each a group heading over link rows (`LinkRowPresenter`, the same row as Connections and Linked work). A doc's row: its title (the snapshot's, once fetched), then where it's listed and how its copy stands: `Epic NW-100 · Fetched Mon, 3 Nov`, `This issue · Couldn’t fetch`, `Project NW · Not fetched`. A found link's row has its own **Add** button. A click opens a web doc in the browser; the menu: Open in browser, Copy link, Refresh, Add to project docs, Remove (for one added in Relay; a doc attached in Jira is removed there).
- **Header actions**: ↻ Refresh (the docs this issue sees), 📎 Add to project, + Add doc. Each opens the same inline field as Connections' Add link; Enter adds and fetches.
- **⌘K**: Add Doc to Issue…, Add Doc to Project…, Refresh Docs; doc passages show under Commits, docs and files, and open their page.

---

## 6. Tests

- `src/shared/docs/model.test.ts`: addresses, what is read, inheritance, the nearest scope winning, attachments, found links.
- `src/shared/docs/html.test.ts`, `sections.test.ts`: the reducer on a real-shaped page; outline and sections, code fences skipped.
- `src/main/docs/__tests__/docs.test.ts`: fetching (local hosts and redirects refused, error statuses, sign-in pages, PDFs, demo mode, local files only for project docs, attachments), snapshots kept once and redacted, a failed refresh keeping the copy, the index run and search by heading, `docRead` by section, project doc undo, the demo's docs searchable without fetching.
- `src/main/mcp/__tests__/doc-tools.test.ts`: the three tools over the demo's docs, read mode, scopes.
- `src/renderer/containers/__tests__/docs.test.tsx`: the rail's groups and states, one-click add, the project field, refresh, opening.
- No end-to-end spec yet.

---

## 7. Limits

- **Public pages only.** Fetches carry no cookies or sign-in: a Confluence, Google Docs or Notion page behind a login reads as a sign-in page (Not readable). Intranet hosts on a private address are refused on purpose (a link in Jira's text must not make Relay probe the local network).
- **An issue's added docs are Relay-only links**, as `issueLinkAdd` is today: they don't reach Jira as remote links.
- **Removing a doc keeps its snapshots** in the log (append-only); they stay searchable until the log is cleared. `docs_search` without a scope searches them too.
- **No PDF, Word or slides**: no small, maintained parser fit this slice.
- **The reducer is not a browser**: pages that draw their text with scripts (single-page apps) have nothing to read.
- **Attachment titles**: a fetched attachment's snapshot is titled by its first heading; the rail shows its filename.

---

## 8. Later

- **Confluence** through Jira's own sign-in: needs new OAuth scopes (`read:confluence-content.all`), so a separate change with its own consent.
- **Google Docs / Drive and Notion** through their APIs, with their own sign-in.
- **PDF and DOCX** when a small parser fits (text only, in a utility process).
- **Push an issue's doc to Jira** as a remote link through the outbox, once remote-link writes exist.
- **Changed since you read it**: show what moved between two snapshot versions (`text-diff.ts`) on the doc's row.
- **MCP `docs_add`** (read-write, approval when on), and docs in the Assistant's context.
- **Scheduled refresh** of docs a followed project lists, opt-in.
