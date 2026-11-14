# Product knowledge

**What Jira and git prove**: for an issue (or an epic, with its issues), the commits that name it, the files they changed, the releases they shipped in and the issues that share that code; for a file, the issues that changed it; and a search over commit messages, docs and file paths. Each link comes with the source that makes it, so you can rely on it.

It has no page of its own: it shows where you already are (an issue's or epic's rail, ⌘K). Topics (epics, components, labels) and their timelines are for MCP clients.

Nothing is inferred. No model and no heuristic reads text and decides what it means. Reading the evidence is left to the person, or to an LLM app through the MCP tools, which return the same links.

Status: **links only (Nov 5)**. This replaces the knowledge base of statements, concepts, conflicts and answers built Nov 4–5; §8 says why.

---

## 1. What it answers

| Question                                                   | Where                                      | From                                                                                                                                 |
| ---------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| What code did this issue change?                           | The issue's rail, **Code**                 | Commits whose subject or body holds its key                                                                                          |
| What code did this epic change?                            | The epic's rail, **Code**                  | The same, for the epic and every issue in it                                                                                         |
| Did it ship, and in what?                                  | A commit row in Code                       | The first release tag holding each commit, and the issue's fix versions                                                              |
| Which other issues touched the same thing?                 | Code › Related by code                     | Issues one names in its description or comments, issues naming it, and issues whose commits changed the same files                   |
| Who changed this file, and why?                            | A file found in ⌘K opens a menu            | Commits that changed it (or a folder, a path ending in `/`), and the issues they name                                                |
| Where is X written down?                                   | ⌘K › Commits, docs and files               | Full-text search over commit messages and repository Markdown; file paths (issue text is ⌘K's Issues already)                        |
| What is in an epic, component or label, and what happened? | MCP: `knowledge_topics`, `knowledge_topic` | Its issues, code, releases; created, status moves, reopenings ("reopened after 2.3.0 shipped"), fix-version moves, commits, releases |

A link is shown only when its source exists, and the source is always one click away (a commit opens on its remote, an issue in the app, a file's history in a menu).

---

## 2. The rules

All pure functions in `src/shared/knowledge/links.ts` over the log, so main, the workers, MCP and tests compute them the same way:

- **Commit → issue:** an issue key in the commit's subject or body (`issueKeysIn`), kept only if the issue is in the log. Branch names aren't in the first-parent history, so a squash merge needs the key in its message.
- **Commit → files:** the files the commit changed. A file is **Gone** when it isn't in the repository's tree at HEAD (the `git.tree` item).
- **Commit → release:** the first tag holding it (`releases.ts`, tags matched by name: `v2.3.0`, `release-2.3.0` → `2.3.0`), else not released. An issue's releases are those and its fix versions.
- **Related issues:** an issue names another (its key in the description or a comment, read from the ADF), is named by it, or their commits changed the same file. A file that more than 20 issues changed (`HUB_ISSUES`: a router, a changelog) relates nothing.
- **Topics:** epics (by the epic link), components and labels of the followed projects; a topic's code is the files its issues' commits changed.
- **Timeline:** from the Jira changelog (status, fix version), commits and releases. A move from done back to not done is a reopening, "after X shipped" when a fix version had been released by then.
- **Search:** SQLite FTS5 over passages (BM25), best first, each hit quoted with what matched and its source; files whose path holds the words, above. With search's embedding model downloaded, fused with the passages nearest in meaning ([hybrid-search.md](hybrid-search.md)).

---

## 3. Engine

```
Sources ─► Source log (relay.db) ─► Passages + search (knowledge.db) ─► Links (pure, on read) ─► Queries · MCP · UI
 Jira       latest version by hash        rebuilt by the builder worker     cached per index run
 Git        (a doc's every version)
```

- **The source log keeps each item's latest version** (`knowledge_items` in `relay.db`; a changed item gets the next version number and its older ones go, since nothing but docs reads them; a doc's snapshots, `doc.page`, keep every version, for what it said before; `0045_drop_unread_data` removed the versions kept until then): Jira issues, comments, versions, components and changelogs; git commits (with the files they changed), tags, Markdown docs at HEAD, and one tree of paths per repository. Reading Jira and git runs in main and appends to it Doc snapshots (`doc.page`, a web page, Jira attachment or local file a project, epic or issue lists) join it the same way: [doc-sources.md](doc-sources.md).
- **The index is a projection** of the log, in its own file `knowledge.db` (`db/knowledge-index.ts`): passages split from issue text, comments, commit messages and docs, and their FTS table. Two **utility processes** (`knowledge/worker.ts`, built as `knowledge-worker.cjs`) own it: one rebuilds it when the log or the extractors change, one answers queries. They read `relay.db`'s log and never write it; this is the one exception to SQLite living in main. A schema change drops and remakes the index (`user_version`).
- **Links are computed on read** from the log (`buildLinkIndex`), cached by the reader per index run, so a query is a lookup.
- **First run** shows progress in the title bar's sync list ("Reading relay-web · 1,240 of 3,900 commits").
- **Kept fast:** building the link index pushes onto lists (never copies them), keeps who names whom both ways, and works topics out once per index; ⌘K asks for commits and docs only after typing pauses (150 ms), filtered by kind in SQL, and never with nothing typed.

Migration `0036_knowledge_docs_only` drops what the old design kept (source files at tags, corrections) from the log.

---

## 4. Where it lives

| Part             | Where                                                                                                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jira source      | `src/main/knowledge/sources/jira.ts`, `jira-items.ts`; calls in `src/main/jira/knowledge.ts`                                                                                                                                             |
| Git source       | `src/main/knowledge/sources/git.ts`, `git-stream.ts`, `git-files.ts` (Markdown docs and the tree only)                                                                                                                                   |
| Secret redaction | `src/shared/knowledge/redact.ts`, on every doc as git ingest reads it                                                                                                                                                                    |
| Passages         | `src/shared/knowledge/project.ts`, `extractors/` (Jira text, commit text, docs)                                                                                                                                                          |
| Links and search | `src/shared/knowledge/links.ts`, `search.ts`, `releases.ts`                                                                                                                                                                              |
| Workers          | `src/main/knowledge/{worker,projector,indexer,protocol,extractors}.ts`                                                                                                                                                                   |
| Queries and MCP  | `src/main/data/knowledge-queries.ts` (`knowledgeIssueCode`, `knowledgeCodeIssues`, `knowledgeTopics`, `knowledgeTopic`, `knowledgeSearch`); `src/main/mcp/tools/knowledge.ts` (`knowledge_*`)                                            |
| Feature          | `src/main/features/knowledge.ts`: `knowledge.sync`, `knowledge.reindex`, `knowledge.stop`, `knowledge.status`; search by meaning's `knowledge.downloadSearchModel`, `knowledge.removeSearchModel` ([hybrid-search.md](hybrid-search.md)) |
| UI               | The rail's Code (`IssueCodeContainer`, in issues' and epics' rails); a file's menu (`useKnowledgeCommands`); ⌘K's found rows (`commandPaletteRows`' `foundRows`)                                                                         |
| Demo             | `src/main/demo/knowledge.ts`: Northwind's issues and a repository whose commits name them                                                                                                                                                |

---

## 5. Screens

- **Rail › Code**, after Development, in an issue's rail and an epic's (the epic's counts its issues' commits), only when a commit names it: its commits, each with its release, or its day. The issues its code ties to it are in the rail's Connections while not linked, then in Linked work (docs/data-layer.md › Mentions), each with why: Mentioned here (↗), Mentions this (↙), Mention each other (⇄), N shared files. Settings › Appearance › Why issues relate shows them as icons and text, icons (words on hover) or text (`reasonStyle`). Its hint says where commits were looked for. My work's and Inbox's issue panel show the commits under Related (`IssueCodeContainer panel`). Files and releases aren't listed: a file list read as a file browser, and a commit's row already says its release.
- **A file's menu** (`knowledge.openFile`, a file found in ⌘K): a sentence over it saying what it is, how many commits changed it and how many issues they name, and what a pick does; Copy path; Issues that changed it (most commits first, each opens); Commits, newest first (the newest 50, each opens on its repository's site).
- **⌘K › Commits, docs and files**, after Issues: files whose path holds what's typed (each opens its menu), then commit messages and docs quoted with the words marked.
- **Sync** (⌥⌘K, ⌘K) and **Rebuild**; indexing is a row in the title bar's sync list.

The Product page (Search and Topics, Nov 5) was dropped the same day: its topics repeated the epic page, and reading a topic's issues one by one froze the app.

---

## 6. Tests

- `src/shared/knowledge/links.test.ts`: every rule in §2 on a built log (`src/test/knowledge/log.ts`).
- `src/main/knowledge/__tests__/pipeline.test.ts`: end to end with nothing faked, a real repository through the git source, the demo's Jira items, the workers' indexer and the queries.
- `src/renderer/containers/__tests__/knowledge.test.tsx`: the rail's Code, a file's menu and ⌘K's found rows.
- `e2e/flows/product.spec.ts`: the packaged app on the demo: an issue's code and related issues, a file's menu, ⌘K finding a commit and a path.

---

## 7. Limits

- **Commits must name the key.** A commit that names no issue links to nothing; a typo'd key links to nothing (or to the wrong issue, if it exists).
- **The default branch only**, first-parent: work on unmerged branches isn't seen.
- **Every index run projects every passage, but writes only what changed**: a passage whose JSON is unchanged keeps its row, and its FTS row shares its rowid, so a changed one is replaced in place. Rewriting all of them (206k passages from ~75k items on a real account) wrote ~200 MB to the WAL per run, and with no size limit the WAL grew to 7 GB; now a run truncates the WAL after it (`wal_checkpoint(TRUNCATE)`, `journal_size_limit` 64 MB). Links are rebuilt per run on read.
- **Deleted** comments, versions and components stay as their last version; a deleted tag stays in the log.

---

## 8. Why not a knowledge base (Nov 4–5)

The first design read statements out of text ("Amex cards must go through 3DS"), proposed concepts, and answered questions from them, with conflicts between statements. On real data the inference wasn't reliable enough to act on: concepts grouped unrelated issues by a shared word, and most conflicts were false ("do not share my personal information" against "which confirmation email is sent"). Rules piled on rules cut 937 conflicts to 99, still mostly wrong. It also needed every source file at many tags (66k file versions, 641 MB) and froze the app until the index moved to workers.

Links are what Jira and git record, so they're right by construction. Interpretation (what does the product do, do these disagree) goes to an LLM app reading the same links through MCP, where a person reads the answer with its sources.

---

## 9. Later

- **Mail and Teams** as more searchable passages, linked to an issue when they name its key.
- **Google Docs / Drive** specs as passages, linked from the issues that link them.
- **Pull requests** (their branch and description) as one more commit → issue link.

---

## 10. Evidence on code (Nov 14)

Facts read from the same links, each with the evidence that makes it (`Evidence` in `src/shared/evidence.ts`: a sentence and the keys, commits and files it rests on). Pure functions in `src/shared/knowledge/evidence.ts` over the link index; nothing is read from wording, and weak evidence shows nothing. Visual spec: board 3 of the evidence canvas.

- **Possible regression of X** (`possibleRegressions`): on a bug, a closed issue that shares one of its components, whose own commits changed files the bug's commits change (not hubs, `HUB_ISSUES`), and that shipped at most `REGRESSION_DAYS` (30) before the bug was created: its release's date (the first tag holding a commit, or a released fix version), else when it was resolved (the changelog). A component alone, or files alone, is nothing. The bug's creation date is relay.db's (the log doesn't keep it). Files the bug's text names aren't indexed, so they don't count yet.
- **May affect closed work** (`closedWork`): the closed issues whose own commits changed the files this issue's commits change, newest first (resolved, else last committed).
- **No test changes** (`testChanges`, `noTestsAsk`): a move to QA or done (`movesToTesting`: done's category, or QA / testing / verification by name) of an issue whose commits changed no test file (`TEST_PATH_PATTERNS`: `*.test.*`, `*.spec.*`, `__tests__/`, `e2e/`, `test/`). `issue.move` returns it in `asks` (`MoveAsks.noTests`, missing `withoutTests`); the window's move dialog says so and its button is Move anyway (`withoutTests: true`).

| Part     | Where                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Queries  | `knowledgeIssueEvidence { key }` (the rail's) and `knowledgeRegressions { keys }` (rules'), in product knowledge's utility process with the cached link index (`KNOWLEDGE_QUERIES`), reading relay.db's creation dates and dismissals beside the log (`createEvidenceFacts`, `db/evidence.ts`)                                                                                                                                                     |
| Commands | `evidence.linkRegression { key, cause }` (the site's "is caused by", else Relates: `regressionLink`, through `issue.linkMention`), `evidence.dismissRegression` (Not related: mutation `regressionDismiss`, table `evidence_dismissals`, local and undoable), `evidence.copyRetestList`; the window's `issue.linkRegression` ⌥⇧⌘R, `issue.dismissRegression` ⌥⇧⌘N, `issue.copyRetestList` ⌥⇧⌘C, `issue.commentForQa` ⌥⇧⌘Q (⌘K, on the issue shown) |
| UI       | `IssueEvidenceContainer`: the issue's rail (first, after what leads) and the issue panel (My work, Inbox; IssuePanelLayout's `evidence`); Comment for QA… drafts the comment in its box (`issue.comment { key, text }`)                                                                                                                                                                                                                            |
| Rules    | Issue field **Possible regression** (`possibleRegression`, yes / no): a state rule on it is "a possible regression was found"; the evidence feature (`features/evidence.ts`) reads the involved bugs' again with each index run and checks state rules when they move                                                                                                                                                                              |
| MCP      | `knowledge_issue_evidence`                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Demo     | NW-250 (a Suppliers bug) changes the emails NW-247 changed and shipped in 4.1.1; NW-248 (Orders) changed them too                                                                                                                                                                                                                                                                                                                                  |
