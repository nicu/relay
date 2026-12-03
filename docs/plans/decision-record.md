# Decision record

Status: Built (merged into main).

**Why is it like this?** Each epic keeps a short list of decisions: a sentence of what was decided, the day, who decided, and a link to the comment or issue it came from. In a real Jira (12 projects, ~9.8k issues) decisions are made in comments and descriptions are edited afterwards, so the why, the when and the who get lost. The record keeps them where someone managing the product looks: the epic.

Kept **in Relay only** (relay.db, written by main): nothing goes to Jira, and Relay is personal. **Nothing goes to Inbox**: Inbox is for Jira issues only.

---

## 1. What it answers

| Question                                | Where                                                                         | From                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| What was decided on this epic, and why? | The epic's rail › **Decisions**, newest first; `decisions_list`               | Decisions recorded by hand or applied from a change set                 |
| Who decided it, and when?               | Each row: `12 Nov · Priya Nair`                                               | The comment it came from (its author and time), else what the user gave |
| Where was it decided?                   | A click on the row opens its issue; its menu opens the comment in the browser | Its source: a comment (issue and comment id), an issue, or none         |

---

## 2. The model

`src/shared/decisions.ts`, pure, so main, MCP, change sets and the window decide the same way.

- **A decision** (`Decision`): id, epic key, text (at most 2,000 characters), `decidedAt` (the source comment's time, else when it was recorded, else a day the user picked), `decidedBy` (a `Person`, the shape the app keeps people in; null when unknown), `source` (`{ kind: 'comment', issueKey, commentId }`, `{ kind: 'issue', issueKey }`, or null) and `createdAt`.
- **Its epic** (`decisionEpicOf`): the issue's epic, or the issue itself when it's an epic. An issue in no epic has nowhere to keep one: refused with why.
- **Prefilled** (`decisionDraft`): the text selected (else the comment's words, as plain text), the comment's author and time, the comment as source; from an issue without a comment, the issue as source and now; from the epic itself, no source.

---

## 3. Storage

- Table `decisions` (migration `0044_decisions`): `epic_key`, `text`, `decided_at`, `decided_by` (a person as JSON), `source_kind` / `source_issue` / `source_comment`, `created_at`; indexed by epic and day. Repository `src/main/db/decisions.ts`.
- **Reads**: query `decisions { epicKey }` (topic `decisions`), newest first by day decided, then recorded. A function of what's stored alone, so the read worker answers it too (`WORKER_QUERIES`). Hook `useDecisions`.
- **Writes**: mutations `decisionAdd` (its id the caller's, so redo puts back the same row; from a comment, who and when default to its author and time), `decisionEdit` (text, day, who), `decisionRemove`, local only like a project's docs (`data/decision-mutations.ts`). Each is undoable: its plan puts the row back as it was or takes it away.

---

## 4. The flows

```
 comment's menu ─┐                                       ┌─ rail › Decisions (useDecisions)
 selected text ──┤ decisions.record ─► dialog ─► decisions.add ─► decisionAdd ─► decisions ─┤
 ⌘K, rail's + ───┘   (window: prefill)  (edit)   (main)         (relay.db)      topic      └─ MCP decisions_list
 skill / MCP ──► changes.propose (addDecision) ─► review dialog ─► changes.apply ─► decisionAdd (one undo step)
 MCP decisions_add ─────────────────────────────────────────────────────────────► decisionAdd
```

- **By hand, no model needed**: a comment's menu (right-click, its ⋯, ⇧F10) has **Record as Decision…**, on the text selected as the menu opens, else the whole comment; ⌘K's _Record a decision from KEY…_ on the shown issue; the rail's **+** on the epic. Each runs the window command `decisions.record { key, commentId?, text? }`, which reads the issue and comment and opens the decision dialog (`DecisionDialogContainer` › `DecisionDialogPresenter` on the `Dialog` primitive with `TextField`s): the words to edit, the day, and who decided and where. **Record** (⌘↵ from the words) runs `decisions.add`; a refusal stays in the dialog.
- **Commands** (`features/decisions.ts`, main, explicit targets): `decisions.add { epicKey, text, decidedAt?, decidedBy?, source? }` → `{ id }`, `decisions.edit { id, text?, decidedAt?, decidedBy? }`, `decisions.remove { id }`; from a window an undo step ("Recorded “…” on NW-100"), from MCP or automation not recorded. The window's `decisions.openEditor { epicKey, id }` opens the dialog on a recorded one (Save runs `decisions.edit`).
- **Reading** (removed from the app on Dec 3, 2026: the epic's page has no rail; decisions are read through MCP's `list_decisions`): the epic's rail (`EpicRail`, after Releases) had **Decisions** (`EpicDecisionsContainer`, `useEpicDecisions`, `IssueDecisionsPresenter`, `DecisionRowPresenter` on the rail's `RailItem` in a `RailListContainer`): each row the face of who decided, the text, `12 Nov · Priya Nair`, the text and source as its tooltip. A click or ↵ opens its source issue; its menu opens it, opens the comment in the browser, copies the text, **Edit Decision…** and **Remove Decision**. With none, a hint on how to record one.
- **Suggested by a model** (when one is set up): change sets' op `addDecision` (also read as `decision.add`; docs/plans/change-sets.md). The default skill _Decisions and changes of plan_ proposes one for each actual decision, on the issue it was made on; its epic is that issue's (never the proposer's word for it), so it can't widen the set's scope. Applied, it records the decision from the comment it names, else the one on its issue that holds its quote, else the issue. It's one of the set's operations: one undo step with the rest.
- **MCP** (and the Assistant through it): `decisions_list { epicKey }` (read; an issue's key reads its epic's) and `decisions_add` (`local`: it never reaches Jira, so a client that only reads may record one too).

---

## 5. Where it lives

| Part         | Where                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Model        | `src/shared/decisions.ts`                                                                                                                    |
| Storage      | `src/main/db/decisions.ts`, `src/main/db/migrations/0044_decisions.sql`                                                                      |
| Reads/writes | `src/main/data/decision-queries.ts`, `decision-mutations.ts`; `src/renderer/data/useDecisions.ts`                                            |
| Commands     | `src/main/features/decisions.ts`; window: `useWindowDialogs` (`decisions.record`, `decisions.openEditor`)                                    |
| UI           | `useActivityMenu` (Record as Decision…), `DecisionDialogContainer`, `EpicDecisionsContainer`, `useEpicDecisions`, `view-models/decisions.ts` |
| Change sets  | `addDecision` in `src/shared/change-sets/*`, `src/main/data/change-sets.ts`; the skill in `src/shared/skills.ts`                             |
| MCP          | `src/main/mcp/tools/decisions.ts`                                                                                                            |

Tests: `src/shared/__tests__/decisions.test.ts`, the change-set tests (`addDecision`), `src/main/data/__tests__/decisions.test.ts` (commands and mutations with undo, a set applying one), `src/main/mcp/__tests__/decision-tools.test.ts`, `src/renderer/containers/__tests__/decisions.test.tsx`, e2e `e2e/flows/decisions.spec.ts` (written, not run yet: packaging needs Electron's download).

---

## 6. Left out

- **Who decided** isn't picked in the dialog: it's the comment's author, or `decidedBy` from MCP or a command. A hand-written one has no one.
- **No page or list across epics**, and no search over decisions: the record is read per epic (rail, MCP).
- **A decision belongs to one epic**; an issue in no epic can't keep one. Moving an issue to another epic doesn't move its decisions.
- **Opening the source** opens its issue, not scrolled to the comment; the menu's _Open comment in browser_ goes to the comment in Jira.
- **The skill's new prompt** reaches a stored copy of _Decisions and changes of plan_ only when it is restored to its default (Skills › Restore defaults); the answer's form (`addDecision`) reaches every change-set skill at once.
- **Clear data** doesn't list decisions; signing out keeps them, like the rest of the account's folder.
- **The demo** seeds no decisions; the e2e records one.
