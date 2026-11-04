# Product knowledge

A knowledge base of **how the product behaves and how it should**, built from evidence in Jira and Git, so that anyone can ask a question like _which brands use 3DS?_, _did we roll the new checkout out to everyone, or is it still behind a flag?_ or _when we sell travel protection, does the client get an email or only the payment receipt?_ and get an answer that cites its sources, or learn plainly that there is none.

Everything here is **deterministic**: no model reads, decides or writes. Mail and Teams join later as more evidence through the same engine. Agents come last and work from the same evidence and citations instead of replacing them.

Inputs: the _Product knowledge_ mocks (01 how it works, 02 topic Now, 03 History, 04 fact evidence, 05 Ask, 06 references) and [knowledge-graph-design-brief.md](knowledge-graph-design-brief.md).

Status: **direction agreed (Nov 4)**; decisions in §13, still open in §14.

---

## 1. The idea

Product knowledge is scattered: acceptance criteria in a ticket from June, a comment that changed the plan, a commit that did something slightly different, a follow-up ticket still in To do. Nobody can say "how does it work now" without reading all of it.

Relay reads all of it, locally, and keeps three things:

- **Concepts**: the product's nouns (_travel protection_, _payment receipt_, _3DS_, _Amex_, _checkout_). The nodes of the graph.
- **Passages**: every piece of text, split along its own structure, each knowing where it came from, who wrote it, when, and the state of what it belongs to.
- **Statements**: sentences in those passages that say what the product does or should do ("Amex cards must go through 3DS"), kept word for word and tied to their concepts. Plus what the **code** shows it does.

A question is matched to concepts and words, the evidence is gathered and ranked by fixed rules, and the answer is put together by templates. Every answer is one of:

| Result            | When                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------- |
| **Answered**      | An explicit statement (or code) answers it, and the current sources agree                    |
| **Conflicting**   | Current sources disagree: the ticket says one thing, the code does another; two specs differ |
| **Evidence only** | Related passages exist, but none states the answer                                           |
| **No evidence**   | Nothing found, with exactly what was searched                                                |

The result is never hidden and never softened. "No evidence" is a useful answer: it shows a gap in what the team wrote down.

---

## 2. Examples

All from the demo data (project PAY, plus TRV for travel). Numbers in brackets are citations that open the exact passage, commit or line.

**Which brands use 3DS?** → **Answered**

> Visa, Mastercard and Amex.
> Code: `brands` in `config/payments.yaml`, since 2.3.2 [1]. Spec: PAY-7's acceptance criteria, "Amex cards must go through 3DS", Done in 2.3.2 [2].
> Before 2.3.2: Visa and Mastercard [3]. Code and spec agree.

**Did we roll the new checkout out to all users, or is it still behind a flag?** → **Conflicting**

> Jira: PAY-38 "Roll out new checkout to 100%" Done Oct 3 [1]; PAY-40 "Remove the newFlow flag" To do [2].
> Code: `CheckoutPage` still checks `checkout.newFlow` [3].
> Rolled out according to Jira; still behind a flag in the code. The flag's live value is in a flag service Relay can't see.

**When we sell travel protection, does the client get an email or only the payment receipt?** → **Answered, change planned**

> Today: only the payment receipt.
> Spec: TRV-52's acceptance criteria, "The customer receives the payment receipt; no separate travel protection email", Done in 2.2.0 [1]. Code: `TravelProtectionService.complete()` calls `sendPaymentReceipt()` and no other email [2].
> Planned: a policy email, TRV-61, To do, in 2.5.0 [3], after Sofia's comment on TRV-52: "the insurer requires a policy email" [4].

The same question with nothing written down:

> **No evidence.** Searched 1,240 issues in PAY and TRV, 3 repositories at HEAD and their history, commit messages, `docs/`. No passage mentions _travel protection_ with _email_ or _receipt_.
> Closest: TRV-50 "Travel protection pricing". Component lead: Sofia Reyes.
> **Record an answer…**

**What do we know about travel protection?** (the concept page, §8)

> **Shipped** · 6 statements: sold at checkout as an add-on [1], priced at 4% of the booking [2], payment receipt only [3], …
> **Planned** · 2: policy email in 2.5.0 [4], refunds within 14 days [5].
> **Discussed** · 3 comments not tied to a decision. **Rejected** · 1: bundled by default (TRV-48, Won't Do) [6].
> **Conflicts** · 1: TRV-55 says the refund window is 14 days; `REFUND_WINDOW_DAYS = 30` in code [7, 8].

**How did checkout change since 2.2.0?** → the statements on _checkout_ and its child concepts that started, changed or ended in each release, with the issues and commits behind each.

**Not answerable deterministically**, and labelled so: _why_ we chose something, whether an approach is good, a summary of a debate. The answer shows the closest evidence and says this needs an agent.

---

## 3. What "deterministic" means here

**Same sources + same extractor versions + same user corrections → same knowledge → same answer, word for word.**

- **Allowed:** parsers (ADF, Markdown, YAML/JSON/`.env`, tree-sitter), fixed sentence patterns, lexical statistics over the local corpus (BM25, TF-IDF, YAKE), fixed ranking rules, templates.
- **Not in the answer path:** language models, embeddings, the network.
- **Suggestions** (an alias, a concept for an issue, a possible conflict) never become knowledge until a person confirms them. A confirmation is stored as an input, so determinism holds.
- **The limit, said plainly:** matching is by words and the glossary. A paraphrase the glossary doesn't know ("insurance add-on" for travel protection) is missed until someone adds the alias. Embeddings may later _suggest_ aliases; they never answer.

---

## 4. The model

### 4.1 Passages

Every source item is split along its own structure, never into fixed-size chunks:

| Source                     | Passages                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| Jira description (ADF)     | One per paragraph, list item and table row, carrying its heading path (`Acceptance criteria › 3`) |
| Jira comment               | One per paragraph                                                                                 |
| Jira fields                | Summary; status, resolution, fix versions, components, labels as structured context               |
| Commit                     | Subject and body                                                                                  |
| Pull request (when linked) | Title, description; review comments later                                                         |
| Repo docs (`*.md`)         | One per section                                                                                   |
| Code                       | Doc comments of exported symbols; plus code evidence (§4.4)                                       |
| Later: mail, Teams         | One per message paragraph, quotes and signatures removed (the analyzer's cleaning)                |

Each passage keeps: source and locator, author, written at, and its **context**: the issue (status, resolution, fix versions, released or not), the commit (which release first contains it), the heading it sits under.

### 4.2 Status: from where a passage lives

A passage's status is computed from its context at query time, not stored:

| Passage                                                                                | Status               |
| -------------------------------------------------------------------------------------- | -------------------- |
| Spec (description, acceptance criteria) of an issue **Done** in a **released** version | **Shipped**          |
| Spec of an issue Done in an unreleased version, or merged code not yet in a release    | **Pending**          |
| Spec of an issue not Done, or in a future version                                      | **Planned**          |
| Spec of an issue resolved **Won't Do / Duplicate / Cancelled**                         | **Rejected**         |
| Comment, PR review, later mail and chat                                                | **Discussed**        |
| Code at HEAD of the default branch                                                     | **Does** (what runs) |

Planned work is a first-class part of the knowledge: it shows where the product is going, and lets a proposal be weighed against what's already shipped and decided.

### 4.3 Concepts and the glossary

Concepts are found deterministically, then curated:

- **From Jira structure:** components, labels, epic names, issue types that name features.
- **From text:** recurring noun phrases across issues (the YAKE keyword scorer from `feature/mail-analysis`, weighted by how distinctive a phrase is in this corpus).
- **From code:** identifiers split into words (`TravelProtectionService` → _travel protection_, `sendPaymentReceipt` → _payment receipt_), folder names.

A phrase seen in two or more of those becomes a **proposed** concept. Accepting the proposed list happens once, at first run; after that, new concepts are proposed quietly.

The **glossary** holds each concept's name, aliases ("3-D Secure", "3DS2"), parent concepts (_3DS_ under _cards_ under _checkout_, with more than one parent allowed) and the code paths it owns. It's editable, and edits survive re-indexing. Concepts become the Assistant's `#tags` once `assistant-tags` merges: `#travel-protection does the client get an email?`.

Links in the graph (each with evidence and validity in time): concept ↔ passage (mentions), concept ↔ issue, concept ↔ code symbol and file, concept ↔ release, concept ↔ person (writes about it, commits to it), concept ↔ concept (parent, co-mentioned).

### 4.4 Statements

A **statement** is a passage sentence that says what the product does or should do. It's found by fixed patterns, and keeps the sentence verbatim:

- **Modal sentences:** _must / should / will / shall / needs to / is required to / can / cannot / never / always / only_.
- **Behaviour verbs with a concept as subject or object:** _sends, shows, charges, refunds, redirects, retries, blocks, requires, uses, supports_.
- **Given / When / Then** in acceptance criteria, kept as one statement.
- **List items under a heading** like _Acceptance criteria_, _Requirements_, _Rules_, _Behaviour_, _Out of scope_ (the last flips polarity).
- **`Decision:`** lines in comments and commits, ADR files, Jira decision blocks: statements whose kind is _decision_.

Each statement is parsed into a small frame: **concepts** (subject, object), **behaviour words**, **modality** (must · should · will · does · may), **polarity** (negations: _not, no, never, without, only_ as restriction), **quantities** (values with units: 14 days, 4%, 20 s). The frame is for matching and comparing; the verbatim sentence is what's shown.

A later statement on the same concepts and behaviour, from a later source, **supersedes** the earlier one for "now". Both are kept: "until 2.3.2: Visa and Mastercard".

**Code evidence** shows what the product does, at HEAD and at each release tag:

- **Calls from a concept's code:** within symbols and files tied to a concept, which functions are called (`TravelProtectionService.complete()` → `sendPaymentReceipt()`), via tree-sitter (already used in `src/main/assistant/tools/outline.ts`).
- **Values:** literal lists and constants (`brands: [visa, mastercard, amex]`, `REFUND_WINDOW_DAYS = 30`), config keys.
- **Guards:** a code path wrapped in a flag check (`if (flags.isOn('checkout.newFlow'))`): that's how "is it still behind a flag" is answered from code.
- **Messages:** email templates and user-facing strings tied to a concept (a `travel-protection-policy` template existing or not).

**Languages:** TypeScript and TSX (front end) and C# (back end), plus JSON, YAML and `.env` for config. Grammars for all of them are already in `tree-sitter-wasms`. Each language gets its own small set of tree-sitter queries for calls, values, guards and templates; adding a language is adding queries, not changing the engine.

**Flags are inferred from code, not configured.** A guard is a condition that calls something flag-like with a constant name, found by:

- **Known libraries:**
  - TypeScript: OpenFeature `getBooleanValue('x')`, LaunchDarkly `variation('x')`, Unleash `isEnabled('x')`.
  - C#: `Microsoft.FeatureManagement`, both `IsEnabledAsync("x")` and `[FeatureGate("x")]`; LaunchDarkly `BoolVariation("x")`; the `FeatureManagement` section of `appsettings.*.json`.
- **The team's own wrappers,** found by shape: a function or method whose name says flag, feature, toggle or enabled, called with a string literal or a constant, inside a condition. Its other call sites then count as guards too. A wrapper found this way is proposed once, and it counts after one confirmation.

Where the value lives follows from the code:

- **Config in the repo** (`appsettings.Production.json`, `.env.production`): value and history are known, per environment.
- **A flag service SDK:** the live value is outside Relay, and the answer says "value held in LaunchDarkly; not visible".
- **Neither:** the code guard and the Jira tickets are the evidence, and the answer says the live value is unknown.

### 4.5 Conflicts

Two current statements conflict when they share concepts and behaviour and differ in **polarity**, **quantity** or **value**, or when a spec statement and code evidence disagree:

- spec says _14 days_, code says `30`;
- shipped spec says _no separate email_, a later shipped spec says _sends a policy email_ without superseding it;
- Jira says rollout Done, code still has the flag guard.

Detected conflicts are **proposed** and shown with both quotes. The user confirms one ("yes, these disagree"), dismisses it ("not the same thing"), or resolves it by recording which is right. False positives are expected; the frame is simple on purpose, and each one dismissed is remembered.

### 4.6 Recorded answers

When the answer is **No evidence** or **Evidence only**, the user can **record an answer**: a statement with a source they name ("Sofia confirmed in Teams, Nov 4"), concepts, and a status. It's a statement with method _recorded_, shown as such, and it answers the next person who asks. This fills gaps before agents can, and later lets agents propose answers the same way: proposed, quoted, confirmed by a person.

---

## 5. Answering

1. **Read the question.** Match words against the glossary (names and aliases) for **concepts**; recognise **behaviour words**, a **time** ("now", "in 2.2.0", "before June", "since 2.3.0"), and the **kind** of question: does / should / which / when / who / what changed. The reading is shown as chips above the answer (as in mock 05) and can be edited; editing the chips re-runs the query, never re-reads the text. Two concepts that fit equally → a one-line chooser, never a guess.
2. **Gather.** Statements whose frames match, then passages that mention the concepts and behaviour words (BM25 over passages, filtered by concept), then code evidence for the concepts.
3. **Rank by fixed rules**: what's current beats what's superseded; for _does_ questions code at HEAD and shipped specs lead, for _should_ questions specs and decisions lead; then explicit statement over mere mention, recency, and the source's place (acceptance criteria over description over comment).
4. **Decide the result** (Answered / Conflicting / Evidence only / No evidence) by fixed rules over the top evidence.
5. **Write it with templates.** A lead line only when the result is _Answered_ (built from the agreeing statements' frames, or quoting the top statement); then evidence grouped as **Code · Spec · Decisions · Planned · Discussed**, each with its citation; then a short **timeline** when statements changed; then **what was searched**.

Every answer carries an **answer id** (a hash of the evidence ids and template version): the same evidence always gives the same answer, and a question can be **watched**, so when its answer changes the user hears about it through the existing rules engine and Inbox.

The queries behind this are MCP tools from day one (`knowledge.ask`, `knowledge.concept`, `knowledge.statements`, `knowledge.evidence`, `knowledge.conflicts`, `knowledge.changes`). That's how agents arrive: they call the same tools and add reasoning on top of cited evidence.

---

## 6. Time

- **Valid time:** when something was true in the product. Taken from the first of these that's known, and the UI says which:
  1. **release**: the issue's fix version, or the first tag containing the commit, matched by name (`v2.3.0`, `2.3.0`, `release-2.3.0` → `2.3.0`);
  2. **merge**: when the commit reached the default branch, for teams without releases;
  3. **written**: when the passage was written, for comments and other discussion.

  The clock is detected per project (released fix versions → tags → merges); an override can pin it.

- **Recorded time:** when Relay learned it. For audit only.
- **History is kept.** Jira text gets edited: each version of a description is stored, so "what did the spec say in June" works. Knowledge is rebuilt from the stored sources (§7), so nothing is ever overwritten in place.
- **Plans move.** An issue's fix-version changes are in its Jira changelog, so slips can be recovered ("TRV-61: 2.4.0 → 2.5.0 on Oct 2"). A version's own date has no history in Jira, so Relay records it on every sync; that history starts when indexing starts, and the UI says so.

---

## 7. Engine

```
Sources ─► Ingest ─► Source log ─► Split ─► Passages ─► Extract (pure, versioned) ─► Concepts · Statements · Code evidence · Links ─► Queries ─► Answers
 Jira       incremental  append-only,          by structure   patterns, parsers, tree-sitter           rebuilt from the log            fixed SQL    templates
 Git        cursor / sha  every version                       + user corrections (glossary, confirms)                                              + citations
 later: mail, Teams
```

- **The source log is append-only** (every version of every item, with a content hash). **Everything else is a projection** rebuilt from it: `knowledge = extract(log, extractors@version, corrections)`. Determinism is testable: rebuild and compare.
- **User corrections** (glossary edits, confirmed or dismissed conflicts, recorded answers) key on concepts and source locators, never on generated ids, so they survive an extractor upgrade.
- **Where it runs:** Jira ingest as new `SyncEngine` topics in main; Git reading, splitting, tree-sitter and pattern extraction in a new **indexer utility process** (the Assistant worker's pattern), returning batches that main writes, so SQLite stays in main. Parsing is cached by git blob sha, so an unchanged file is never parsed twice.
- **First run** shows progress in the existing sync indicator ("Reading relay-web · 1,240 of 3,900 commits"), fills concepts in as they resolve, and never floods Inbox.

### 7.1 Store (sketch)

```sql
source_item(id, source, kind, version, occurred_at, ingested_at, hash, raw)        -- the log
passage(id, item_id, locator, heading_path, text, author_id, written_at, context)   -- context: issue status, versions, release, commit
concept(id, name, origin)                                                            -- stable ids; names can change
concept_alias(concept_id, text, origin)
concept_parent(child_id, parent_id)
concept_path(concept_id, repo, glob)                                                 -- code a concept owns
mention(passage_id, concept_id, start, end)
statement(id, passage_id, sentence, kind, modality, polarity, behaviour, quantities, frame_version)
statement_concept(statement_id, concept_id, role)                                   -- subject | object
code_evidence(id, repo, rev, path, symbol, kind, detail, line)                      -- call | value | guard | template
supersedes(newer_id, older_id, basis)
conflict(id, a_id, b_id, reason, state)                                             -- proposed | confirmed | dismissed | resolved
correction(id, kind, target, value, by, at)                                         -- glossary, conflict decisions, recorded answers, clock pins
release(id, project, name, tag, date, released)
person(id, name) · identity(person_id, kind, value)                                 -- Jira account, commit email
passage_fts USING fts5(text, heading_path)                                          -- BM25 over passages
index_run(id, extractors_hash, log_hash, started_at, finished_at)
```

Status (§4.2) is computed at query time from `passage.context` and `release`, so a version being released or unreleased in Jira needs no rewrite.

---

## 8. Screens

What changes from the mocks:

- **Product** in the sidebar (mock 02), opening **Ask** and the **concept list**. Concepts use the sidebar's existing tree rows; more than one parent is allowed, with one shown as primary.
- **Concept page** (replaces mock 02's topic page): header with name, aliases, parents, code paths and counts. Tabs:
  - **Now**: current statements grouped **Shipped · Pending · Planned**, each with its quote and source chips, plus code evidence. "Conflicts 1" shows in the header and opens them.
  - **History** (mock 03, kept): what changed per release, with ~~old~~ → new for superseded statements, plus what was planned and when it moved.
  - **Discussed**: comments and later mail and chat about the concept that aren't specs.
  - **Issues** and **Code**: existing lists, filtered.
- **Evidence panel** (replaces mock 04's fact panel) in Relay's **side panel**, not a fourth column: the statement, its passage in context (the heading path and surrounding sentences), the source with status and release, what it superseded, conflicts, and actions **Open source**, **Not about this concept**, **Wrong status**.
- **Ask** (mock 05, kept): question box, "Read as" chips, the answer card with its result (Answered / Conflicting / Evidence only / No evidence), evidence grouped by kind, citations, and **what was searched**. **Record an answer…** on the last two results. Also reachable from ⌘K: a question that parses shows **Ask** first.
- **Glossary**: concepts, aliases, parents, paths; the proposed concepts to accept.
- **Conflicts**: one list across concepts, reviewed with the keyboard (↑↓, Y confirm, N dismiss).
- **Dropped from the mocks:** the "Deterministic · no model" badge on every screen (everything is; when agents arrive, their items get ✦ instead), and the watch list.

As built (stream G), where it differs from the above:

- **Product** (⌘9) is one page with **Ask · Concepts · Glossary · Conflicts** in its header, the indexing line (`Indexed 14:05 · 42 concepts`, or the run's progress with the loader) and Sync (⌥⌘K). The concept tree is the Concepts section's left column (the sidebar's rows, `SideRow` with a depth), the concept or a release (`knowledge.openRelease`) beside it; the app's sidebar has only the Product row, with the concept count. Before anything is indexed every section says "Nothing indexed yet: follow a project and link a repository, then Sync".
- **Keys take ⌥**, since a bare letter or digit is never a binding: ⌥1–⌥9 open Ask's citations in the side panel, ⌥O opens the shown evidence's source, ⌥↵ edits the reading (every chip as a submenu), ⌥Y / ⌥N accept or reject the focused concept and confirm or dismiss the focused conflict, ⌥A / ⌥B say which side is right, ⌥⇧C copies the answer as Markdown, ⌥⇧R records an answer. ⌘⇧K is Ask from anywhere.
- **Evidence panel:** Wrong status isn't there, and Not about this concept shows disabled: no correction takes one piece of evidence off one concept yet.
- **Concept page** tabs are Now · History · Discussed · Issues · Code; Issues are the shared issue rows.

---

## 9. Data we don't have yet

| Need                                                                             | Today                                                                                                       | Add                                                                                                      |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Every issue in the chosen projects, with description as ADF, comments, changelog | Lists, the user's own issues and details on demand; changelog only for Inbox (`src/main/jira/inbox.ts:106`) | A knowledge sync per chosen project: issues by `updated >=` cursor, ADF bodies, comments, full changelog |
| Every version of a description                                                   | Latest only (`issue_details.description_md`)                                                                | Kept in the source log by hash                                                                           |
| Fix versions with dates and `released`                                           | Only unreleased, in settings (`src/main/sync/site-data.ts:248`)                                             | All versions per project, recorded every sync                                                            |
| Components and leads                                                             | None                                                                                                        | Per project                                                                                              |
| Git: history of the default branch, tags, files at each tag and at HEAD          | The user's own commits, 92 days, no tags or diffs (`src/main/activity/git-commits.ts:44`)                   | First-parent history, tags, files changed; file contents through the blob cache                          |
| People across Jira and git                                                       | Jira accounts only; commit emails unmapped (`src/main/db/people.ts`)                                        | `person` + `identity`, merged on strong evidence only                                                    |

---

## 10. From `feature/mail-analysis`

The branch has 35 commits not on main. Bring now:

- **`src/shared/analysis/**`** at the branch tip (not commit 28dc1a7 alone, which later commits changed): sentence segmentation, cleaning (quotes, signatures, code), the date grammar, key and name references, YAKE keywords, TF-IDF main ideas, and 30 fixture cases. Used for splitting passages, proposing concepts, references in text, and dates.
- **The `text_analyses` cache** (`0034_text_analyses.sql`, `db/analyses.ts`, `main/analysis/{service,vocabulary}.ts`), renumbered after main's migrations.
- **The `MailSource` / `MailCore` split** as the pattern for every source: a thin adapter over a source-neutral core. Jira and Git get the same shape, and mail and Teams plug in later.

Leave on the branch: Gmail sync, threading, mail tables and the Mail UI.

---

## 11. Build plan

**Step 0, first, in one place:** the contract. Shared types (`SourceItem`, `Passage`, `Concept`, `Statement`, `CodeEvidence`, `Correction`, extractor signature), the migration, the projection runner, and a golden-test harness (a fixture Jira export and a fixture repo produce an exact knowledge set; each example question in §2 has a golden answer and answer id).

Built (Nov 4):

- **Contract:** `src/shared/knowledge/types.ts`. Every source item kind, passages, concepts, statements, code evidence, the three extractor kinds (item, passage, code linker) and corrections.
- **Pure core in `src/shared/knowledge/`:**
  - `project.ts`: the projection, with the inputs hash and the knowledge hash.
  - `concepts.ts`: the glossary built from candidates and corrections.
  - `status.ts`: a passage's status.
  - `hash.ts`: stable ids and canonical JSON.
- **Storage:** migration `0034_knowledge` and `src/main/db/knowledge.ts`: the append-only log, corrections, and writing and reading the projection, with FTS over passages.
- **Runner:** `src/main/knowledge/indexer.ts` rebuilds the projection only when the log, the extractors or the corrections changed.
- **Golden harness:**
  - `src/test/knowledge/fixture.ts`: the demo's travel protection and 3DS as Jira and git items, plus naive stand-in extractors.
  - `fixture.golden.json`: the exact projection.
  - Tests check that the projection doesn't depend on input order, that ids stay stable, that corrections survive an extractor upgrade, and that extractor contract violations fail.

  Golden answers for §2 arrive with stream F.

Then in parallel:

| Stream                         | Owns                                                                                                | Needs              |
| ------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------ |
| A · Jira ingest                | Knowledge sync per project: issues with ADF, comments, changelog, versions, components → source log | Step 0             |
| B · Git ingest                 | Indexer utility process: history, tags, files, blob cache → source log                              | Step 0             |
| C · Analyzer import            | `src/shared/analysis/**` and its cache from the mail branch, tests green on main                    | nothing            |
| D · Splitting and statements   | Passages from ADF, Markdown, commits; statement patterns and frames; fixtures                       | Step 0 types, C    |
| E · Concepts and code evidence | Concept proposals, glossary, tree-sitter calls, values, guards, templates                           | Step 0 types       |
| F · Answering                  | Question reading, gathering, ranking, results, templates, conflicts; MCP tools                      | D, E               |
| G · UI                         | Product, concept page, evidence panel, Ask, glossary, conflicts, on demo data (`RELAY_DEMO`)        | Step 0 query types |

### 11.1 As built (Nov 4)

All seven streams are merged. Where each part lives:

| Part                | Where                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Jira source         | `src/main/knowledge/sources/jira.ts`, `jira-items.ts`; calls in `src/main/jira/knowledge.ts`                 |
| Git source          | `src/main/knowledge/sources/git.ts`, `git-stream.ts`, `git-files.ts`                                         |
| Secret redaction    | `src/shared/knowledge/redact.ts`, applied to every file as git ingest reads it                               |
| Text extractors     | `src/shared/knowledge/extractors/` (Jira text, commits, docs, mentions, statements, phrases)                 |
| Code extractors     | `src/main/knowledge/code/` (TS/TSX/JS, C#, JSON, YAML, `.env`; tree-sitter through `src/main/tree-sitter/`)  |
| Text analyzer       | `src/shared/analysis/` (from `feature/mail-analysis`, with its 32 fixtures)                                  |
| Projection worker   | `src/main/knowledge/{worker,projector,protocol,extractors}.ts`, built as `knowledge-worker.cjs`              |
| Answering and views | `src/shared/knowledge/{question,relate,answer,views,history,releases}.ts`                                    |
| Queries and MCP     | `src/main/data/knowledge-queries.ts`, `src/main/mcp/tools/knowledge.ts`                                      |
| Feature             | `src/main/features/knowledge.ts`: `knowledge.sync`, `knowledge.reindex`, `knowledge.status`                  |
| UI                  | Product page, Ask, concepts, glossary, conflicts, evidence panel (`src/renderer/**/Product*`, `Concept*`, …) |
| Demo                | `src/main/demo/knowledge.ts`: Northwind's specs and matching (or not) code                                   |

Rules found while integrating, now part of answering:

- **A question with no concept** is anchored on the last pair of adjacent words some passage holds ("does the order page show _shipping insurance_"); only evidence holding it counts. How often a pair occurs says nothing (a topic is mentioned more, not less).
- **A rejected spec answers** when nothing current does: "Rejected: … (NW-236, Won't Do)".
- **Code joins the lead** only when it matches the question's words or its identifier echoes the top statement (`sendPaymentReceipt` and "…the payment receipt…"); a dotted key is read by its last part.
- **Listed values keep the spec's spelling** ("CSV and XLSX"), and work Done in an unreleased version reads "pending 4.2.0".

Tested end to end with nothing faked (`src/main/knowledge/__tests__/pipeline.test.ts`): a real repository through the git source, the demo's Jira items, every extractor, the queries; each demo question is asserted word for word. `e2e/flows/product.spec.ts` runs it in the packaged app.

Known limits, for review:

- **Not about this concept** and **Wrong status** have no correction kind yet; the evidence panel shows them disabled.
- **Statements** are found by patterns without part-of-speech tagging; behaviour verbs come from a fixed table (`extractors/lexicon.ts`). A sentence naming no concept and outside a requirements heading isn't a statement.
- **Flags:** a guard counts only inside a condition; a flag constant's string value isn't resolved; a wrapper found by shape counts at once (no confirmation step yet).
- **`asOf`** filters evidence by effective time; it doesn't recompute statuses as they stood then.
- **Deleted** comments, versions and components stay as their last version; a moved or deleted tag isn't tracked.
- **Releases:** only reachable through `knowledge.openRelease`; no list of releases in the UI yet.
- **Shortcuts** are tentative (`⌘9` Product, `⌘⇧K` Ask, `⌥⌘K` Sync; ⌥ for view keys).

---

## 12. Later

- **Mail and Teams:** their messages become passages with status _Discussed_, unless a message is tied to an issue (its key, a reply in a linked thread), in which case it carries that issue's context. Statements and `Decision:` lines are found the same way.
- **Agents:** read passages to propose statements the patterns missed, reasons ("why did we move to v2?"), and conflicts between paraphrases. Everything they propose carries a verbatim quote, is marked ✦, and is proposed until a person confirms it; a quote not found word for word in its source is dropped. They answer through the same tools, so their answers cite the same evidence.
- **Embeddings:** to suggest aliases and related concepts, never to answer.
- **The knowledge-graph brief** (Story tab, Connected section, people) reads the same store: links between issues, passages, people and code are already here.

---

## 13. Decided (Nov 4)

1. **Scope:** the Jira projects the user chooses, full history; first run reads it all, then incremental.
2. **Flags:** inferred from code, never asked (§4.4). The code is TypeScript (front end) and C# (back end), so both languages are first-class from the start.
3. **Ownership:** Relay owns the glossary, corrections and recorded answers, in its local SQLite, for now. Later, the knowledge base is **published** to a docs site (a Docusaurus repository or similar): concept pages with their statements, history and citations, generated as Markdown by the same templates, so the published page and the in-app answer always agree.
4. **Sources:** Jira and repos for v1. **Google Docs / Drive** is the next source of specs: documents enter as passages split by heading, with status _Discussed_ unless linked from an issue, whose context they then carry.

## 14. Still open

- Which repository holds the published docs, and whether publishing is by hand or on every index run. (Publishing writes outside Relay, so it is always an explicit action.)
